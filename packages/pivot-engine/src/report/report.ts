// The report laid out from a cube (ADR-0059/0060): its label columns, its value columns and the Header Group
// spans over them, and its rows — group rows, Item rows, subtotals and the grand total — in the Compact,
// Outline or Tabular form, each Item in its field's order; and the value at each row and column, as the
// Value Field shows it. The C# engine's ReportBuilder, CellReader, ValueCaptions, PivotReport and PivotRowKey.

import { readsOwnField } from '../aggregates/expression';
import type { PivotCube } from '../cube/cube';
import { cubeParts, placedMetas, type AxisNode, type CubeAxis, type CubeWindow, type ItemRef } from '../cube/cube';
import { detailsHidingOf, everyRecord, pivotDetailsQuery, type PivotDetailsQuery, type PivotFieldItem } from '../cube/query';
import type { FieldMeta } from '../fields/pivot-field';
import { fromPublicKey, itemKeysEqual, itemKeyText, keyIdOf, publicKeyId, sameItem, type PivotItemKey } from '../items/item-key';
import { computedBy, type PivotCalculatedField } from '../layout/calculated-field';
import type { PivotAxis, PivotColumnRole, PivotRowRole } from '../layout/pivot-enums';
import { isPivotPercentage, itemKindOrder } from '../layout/pivot-enums';
import { takenBaseItem, valuesPlace, type PivotFieldPlacement, type PivotLayout, type PivotValueField } from '../layout/pivot-layout';
import { defined, elementAt } from '../must';
import { Slicer, checkedSlicing, inPieces, pieceUnits, runWhole, sortedSteps, type PivotSlicing } from '../source/slicing';
import { escapeDataString, foldedText, upperInvariant } from '../text/casing';
import { captionId, fillWord, pivotWordIds } from '../words/pivot-words';
import { ItemLabels, ItemOrder, type ResolvedOptions } from './labels';
import { basePlaceOf, CellReader, type ValueFieldPlan } from './shown-values';
import { pivotValueOf, type PivotValue } from './value';

// ---- Value Field captions -----------------------------------------------------------------------

/**
 * Each Value Field's caption (ADR-0060): a caption of its own, which must be non-empty, unique ignoring case
 * and no Pivot Field's caption; or the default, `Sum of Amount` in the report's words, numbered 2, 3 … to stay
 * unique.
 */
export function valueCaptions(values: readonly PivotValueField[], fields: ReadonlyMap<string, FieldMeta>, options: ResolvedOptions,
    calculated: readonly PivotCalculatedField[] | undefined): readonly string[] {
    const captions: (string | undefined)[] = values.map(() => undefined);
    const taken = new Set<string>();
    const fieldCaptions = new Set([...fields.values()].map(meta => foldedText(meta.field.caption)));
    calculated?.forEach(({ name }) => fieldCaptions.add(foldedText(name)));
    values.forEach((value, i) => {
        const own = value.caption;
        if (own === undefined) return;
        if (own.length === 0) throw new Error(`The Value Field of '${value.field}' has an empty caption (ADR-0060).`);
        const folded = foldedText(own);
        if (taken.has(folded)) throw new Error(`Two Value Fields are captioned '${own}' (ADR-0060).`);
        taken.add(folded);
        if (fieldCaptions.has(folded)) {
            throw new Error(`The Value Field of '${value.field}' is captioned '${own}', which is a Pivot Field's caption (ADR-0060).`);
        }
        captions[i] = own;
    });
    values.forEach((value, i) => {
        if (captions[i] !== undefined) return;
        const meta = fields.get(value.field);
        const fieldCaption = meta === undefined ? value.field : meta.field.caption;
        const custom = value.customAggregation;
        const basis = custom === undefined ? fillWord(options.word(captionId(value.aggregation)), fieldCaption)
            : readsOwnField(custom.expression) ? fillWord(options.word('caption-custom'), fieldCaption, custom.name) : custom.name;
        let caption = basis;
        for (let n = 2; taken.has(foldedText(caption)) || fieldCaptions.has(foldedText(caption)); n++) caption = basis + String(n);
        taken.add(foldedText(caption));
        captions[i] = caption;
    });
    return Object.freeze(captions.map(caption => {
        if (caption === undefined) throw new Error('Internal: a Value Field was left without a caption.');
        return caption;
    }));
}

// ---- What a report is made of -------------------------------------------------------------------

/** The button beside an outer row Item, which collapses or expands it. */
export interface PivotToggle {
    /** The row field whose Item it is. */
    readonly field: string;
    /** The Item it collapses or expands. */
    readonly item: PivotItemKey;
    /** The Item's label, for the button's accessible name. */
    readonly itemLabel: string;
    /** Whether the Item is collapsed now. */
    readonly isCollapsed: boolean;
}

/** A row's label in one label column: its text, its indent in levels, and its button. */
export interface PivotRowLabel {
    /** The text, or `undefined` for an empty label cell. */
    readonly text: string | undefined;
    /** The indent, in levels. */
    readonly indent: number;
    /** The collapse button, beside an outer Item that has Items under it. */
    readonly toggle?: PivotToggle;
    /** The number a number Item's label shows, in full, which its copy carries. */
    readonly number?: number;
}

/** Whether two labels are alike as C#'s records compare them: text, indent, number and toggle, the toggle's Item as
 * it is spelt. */
export function rowLabelsAlike(a: PivotRowLabel, b: PivotRowLabel): boolean {
    if (a.text !== b.text || a.indent !== b.indent || a.number !== b.number) return false;
    if (a.toggle === undefined || b.toggle === undefined) return a.toggle === b.toggle;
    return a.toggle.field === b.toggle.field && a.toggle.item.kind === b.toggle.item.kind && a.toggle.item.value === b.toggle.item.value
        && a.toggle.itemLabel === b.toggle.itemLabel && a.toggle.isCollapsed === b.toggle.isCollapsed;
}

/** A row's role, Value Field and Items written in one form, each Item as Items match: two keys that stand for one
 * row are one text, however their Items are spelt. */
export function rowIdOf(role: PivotRowRole, valueField: number, items: readonly PivotItemKey[]): string {
    return `${role}\u0001${valueField}\u0001${items.map(publicKeyId).join('\u0001')}`;
}

const noLabel: PivotRowLabel = Object.freeze({ text: undefined, indent: 0 });

function rowLabel(text: string, indent = 0, toggle?: PivotToggle, number?: number): PivotRowLabel {
    const label: { -readonly [K in keyof PivotRowLabel]: PivotRowLabel[K] } = { text, indent };
    if (toggle !== undefined) label.toggle = toggle;
    if (number !== undefined) label.number = number;
    return Object.freeze(label);
}

/** A label column: `row-labels` in the Compact form, `row:<field>` a field in the others. */
export interface PivotLabelColumn {
    /** Its name, stable across reports, so a width survives. */
    readonly name: string;
    /** Its header's text. */
    readonly header: string;
    /** The row field it labels, or `undefined` for Compact's one column and for Σ Values's. */
    readonly field: string | undefined;
}

/** A Header Group span: a label over `columnCount` value columns from `firstColumn`, at a tier of the
 * header, `tierSpan` tiers tall. */
export interface PivotHeaderSpan {
    /** The text over the span. */
    readonly label: string;
    /** The first value column under it. */
    readonly firstColumn: number;
    /** How many value columns it spans. */
    readonly columnCount: number;
    /** Its tier, from 0 at the top. */
    readonly tier: number;
    /** How many tiers tall it is. */
    readonly tierSpan: number;
}

let makeColumn: (name: string, header: string, role: PivotColumnRole, valueField: number, node: AxisNode, headerNumber?: number) => PivotReportColumn;
let columnNode: (column: PivotReportColumn) => AxisNode;

/** A value column of a report. */
export class PivotReportColumn {
    /** Its role, its Items and its Value Field's caption: stable across reports, so a width survives. */
    readonly name: string;
    /** Its leaf header's text. */
    readonly header: string;
    /** An Item's column, a subtotal's, or the grand total's. */
    readonly role: PivotColumnRole;
    /** The Value Field it shows, or −1 when its rows say. */
    readonly valueField: number;
    /** The number a number column Item's leaf header shows, in full, for its copy. */
    readonly headerNumber: number | undefined;
    readonly #node: AxisNode;

    private constructor(name: string, header: string, role: PivotColumnRole, valueField: number, node: AxisNode, headerNumber?: number) {
        this.name = name;
        this.header = header;
        this.role = role;
        this.valueField = valueField;
        this.#node = node;
        this.headerNumber = headerNumber;
        Object.freeze(this);
    }

    static {
        makeColumn = (name, header, role, valueField, node, headerNumber) => new PivotReportColumn(name, header, role, valueField, node, headerNumber);
        columnNode = column => column.#node;
    }
}

/** What a row of a report stands for, across reports: its role, its Value Field and its Items. */
export class PivotRowKey {
    /** The row's role. */
    readonly role: PivotRowRole;
    /** The Value Field the row shows, or −1 when its columns say. */
    readonly valueField: number;
    /** The row's Items, outermost first. */
    readonly items: readonly PivotItemKey[];

    /** A key of a row's role, Value Field and Items. */
    constructor(role: PivotRowRole, valueField: number, items: readonly PivotItemKey[]) {
        this.role = role;
        this.valueField = valueField;
        this.items = Object.freeze([...items]);
    }

    /** Whether two keys stand for one row: the same role, Value Field and Items. */
    equals(other: PivotRowKey): boolean {
        return this === other
            || (this.role === other.role && this.valueField === other.valueField && this.items.length === other.items.length
                && this.items.every((item, i) => itemKeysEqual(item, elementAt(other.items, i))));
    }

    /** `item -1 [Text:East / Text:Apples]`, for messages and logs. */
    toString(): string {
        return `${this.role} ${this.valueField} [${this.items.map(itemKeyText).join(' / ')}]`;
    }
}

let makeRow: (role: PivotRowRole, node: AxisNode, valueField: number, carriesValues: boolean, labels: readonly PivotRowLabel[], lineage: object,
    sibling?: number) => PivotReportRow;
let rowNode: (row: PivotReportRow) => AxisNode;
let rowSibling: (row: PivotReportRow) => number;
let lineageOf: (row: PivotReportRow) => object | undefined;

/** A row of a report. */
export class PivotReportRow {
    /** A group row, an Item's, a subtotal's or the grand total's. */
    readonly role: PivotRowRole;
    /** The Value Field the row shows, or −1 when its columns say. */
    readonly valueField: number;
    /** Its label in each label column. */
    readonly labels: readonly PivotRowLabel[];
    /** Whether the row carries values: a group row whose subtotal stands at the bottom carries none. */
    readonly carriesValues: boolean;
    readonly #node: AxisNode;
    // A Pending Row's sibling, by its place among its parent's siblings from 0, its node being the parent; −1 for
    // any other row.
    readonly #sibling: number;
    // The reports that may read the row: the one that laid it out, and those updated from it. A field of the row,
    // not an entry in a map beside it, so that a million rows cost no table of a million entries to grow.
    readonly #lineage: object;
    #key: PivotRowKey | undefined;

    private constructor(role: PivotRowRole, node: AxisNode, valueField: number, carriesValues: boolean, labels: readonly PivotRowLabel[], lineage: object,
        sibling: number) {
        this.role = role;
        this.#node = node;
        this.#sibling = sibling;
        this.valueField = valueField;
        this.carriesValues = carriesValues;
        // Labels already frozen are shared, as the Pending Rows of a set share theirs.
        this.labels = Object.isFrozen(labels) ? labels : Object.freeze([...labels]);
        this.#lineage = lineage;
    }

    static {
        makeRow = (role, node, valueField, carriesValues, labels, lineage, sibling = -1) =>
            new PivotReportRow(role, node, valueField, carriesValues, labels, lineage, sibling);
        rowNode = row => row.#node;
        rowSibling = row => row.#sibling;
        // A row-like object a caller made, not one a report laid out, has none.
        lineageOf = row => #lineage in row ? row.#lineage : undefined;
    }

    /** What the row stands for, across reports. */
    get key(): PivotRowKey {
        if (this.#key === undefined) {
            const items: PivotItemKey[] = [];
            for (let at: AxisNode | undefined = this.#node; at?.item !== undefined; at = at.parent) items.unshift(at.item.publicKey);
            this.#key = new PivotRowKey(this.role, this.valueField, items);
        }
        return this.#key;
    }
}

// ---- The report ---------------------------------------------------------------------------------

function sameRows(mine: PivotReport, other: PivotReport, from: number, to: number): boolean {
    for (let i = from; i < to; i++) {
        const row = elementAt(mine.rows, i);
        const theirs = elementAt(other.rows, i);
        if (row.role === 'pending' || theirs.role === 'pending') {
            // A Pending Row stands for the sibling at its place, which the same data puts at the same place
            // whichever window was answered (ADR-0370 section 3).
            const parent = siblingsParent(row);
            const theirParent = siblingsParent(theirs);
            if (mine.cube.sourceVersion !== other.cube.sourceVersion || parent === undefined || theirParent === undefined || !samePath(parent, theirParent)) return false;
        } else if (row.role !== theirs.role || row.valueField !== theirs.valueField || !samePath(rowNode(row), rowNode(theirs))) {
            return false;
        }
    }
    return true;
}

// The parent of the sibling a row stands for: a Pending Row's own node, any other row's node's parent, and none
// for a row of the grand total, which stands for no sibling.
function siblingsParent(row: PivotReportRow): AxisNode | undefined {
    const node = rowNode(row);
    return row.role === 'pending' ? node : node.parent;
}

/** Whether the other report's rows stand, one for one, for what this one's do, compared a piece at a time. */
export function* sameRowsSteps(mine: PivotReport, other: PivotReport | undefined): Generator<void, boolean> {
    if (other === undefined || other.rows.length !== mine.rows.length) return false;
    if (other === mine) return true;
    // A row is worth a unit for each level its path is compared at.
    const size = Math.max(1, Math.floor(pieceUnits / (mine.layout.rows.length + 1)));
    for (let from = 0; from < mine.rows.length; from += size) {
        if (from > 0) yield;
        if (!sameRows(mine, other, from, Math.min(mine.rows.length, from + size))) return false;
    }
    return true;
}

let reportOptions: (report: PivotReport) => ResolvedOptions;
let reportLineage: (report: PivotReport) => object;
let reportRanks: (report: PivotReport) => ReadonlyMap<number, number>;
let makeReport: (cube: PivotCube, layout: PivotLayout, options: ResolvedOptions, reader: CellReader, labelColumns: readonly PivotLabelColumn[],
    valueColumns: readonly PivotReportColumn[], headerSpans: readonly PivotHeaderSpan[], headerTierCount: number,
    rows: readonly PivotReportRow[], lineage: object, ranks: ReadonlyMap<number, number>) => PivotReport;

/** A report: its columns, its rows, and the value at each row and column. */
export class PivotReport {
    /** The layout it was laid out under. */
    readonly layout: PivotLayout;
    /** The label columns, left to right. */
    readonly labelColumns: readonly PivotLabelColumn[];
    /** The value columns, left to right. */
    readonly valueColumns: readonly PivotReportColumn[];
    /** The Header Group spans over the value columns. */
    readonly headerSpans: readonly PivotHeaderSpan[];
    /** How many tiers the column header has above the leaf headers. */
    readonly headerTierCount: number;
    /** The rows, top to bottom. */
    readonly rows: readonly PivotReportRow[];
    /** Each Value Field's caption. */
    readonly valueCaptions: readonly string[];
    /** The cube it was laid out from. */
    readonly cube: PivotCube;
    readonly #options: ResolvedOptions;
    readonly #reader: CellReader;
    readonly #lineage: object;
    readonly #ranks: ReadonlyMap<number, number>;

    private constructor(cube: PivotCube, layout: PivotLayout, options: ResolvedOptions, reader: CellReader, labelColumns: readonly PivotLabelColumn[],
        valueColumns: readonly PivotReportColumn[], headerSpans: readonly PivotHeaderSpan[], headerTierCount: number,
        rows: readonly PivotReportRow[], lineage: object, ranks: ReadonlyMap<number, number>) {
        this.cube = cube;
        this.layout = layout;
        this.#options = options;
        this.#reader = reader;
        this.labelColumns = Object.freeze([...labelColumns]);
        this.valueColumns = Object.freeze([...valueColumns]);
        this.headerSpans = Object.freeze([...headerSpans]);
        this.headerTierCount = headerTierCount;
        this.rows = Object.freeze([...rows]);
        this.#lineage = lineage;
        this.#ranks = ranks;
        this.valueCaptions = Object.freeze(reader.values.map(v => v.caption));
    }

    static {
        makeReport = (...args) => new PivotReport(...args);
        reportOptions = report => report.#options;
        reportLineage = report => report.#lineage;
        reportRanks = report => report.#ranks;
    }

    /** The locale the report is written in. */
    get locale(): string {
        return this.#options.culture.name;
    }

    /** Whether the layout places no field at all. */
    get isEmpty(): boolean {
        return this.layout.rows.length === 0 && this.layout.columns.length === 0 && this.layout.values.length === 0;
    }

    /** Whether the other report's rows stand, one for one, for what this one's do. */
    hasSameRowsAs(other: PivotReport | undefined): boolean {
        if (other === undefined || other.rows.length !== this.rows.length) return false;
        return other === this || sameRows(this, other, 0, this.rows.length);
    }

    /**
     * {@link PivotReport.hasSameRowsAs} in slices (ADR-0066, PV-40): the rows compared a piece at a time, yielding
     * between slices as `slicing` paces them — a refresh of a large report compares every row. Once `signal` is
     * aborted, it stops at the next slice and rejects with the signal's reason.
     */
    async hasSameRowsAsAsync(other: PivotReport | undefined, slicing?: PivotSlicing, signal?: AbortSignal): Promise<boolean> {
        const slicer = new Slicer(checkedSlicing(slicing), signal);
        return slicer.run(sameRowsSteps(this, other));
    }

    /** The row's Items, outermost first, each with its field. */
    rowPath(row: PivotReportRow): readonly PivotFieldItem[] {
        this.#answered(row);
        return path(rowNode(row), this.layout.rows, cubeParts(this.cube).rows);
    }

    /** The value column's Items, outermost first, each with its field. */
    columnPath(valueColumn: number): readonly PivotFieldItem[] {
        return path(columnNode(elementAt(this.valueColumns, valueColumn)), this.layout.columns, cubeParts(this.cube).columns);
    }

    /** The question for the records behind a cell (ADR-0063): its row's and its column's Items, and every
     * placed field's Hidden Items, under the cube's Source Version. A column of −1 asks for the row's. */
    detailsQuery(row: PivotReportRow, valueColumn: number, start = 0, count: number = everyRecord): PivotDetailsQuery {
        if (!this.rows.includes(row)) throw new TypeError('The row belongs to another report.');
        this.#answered(row);
        if (!Number.isInteger(valueColumn) || valueColumn < -1 || valueColumn >= this.valueColumns.length) {
            throw new RangeError('Not a value column of the report, nor −1.');
        }
        return pivotDetailsQuery({
            sourceVersion: this.cube.sourceVersion,
            rowItems: this.rowPath(row),
            columnItems: valueColumn < 0 ? [] : this.columnPath(valueColumn),
            ...detailsHidingOf(this.cube.query),
            start,
            count,
        });
    }

    /** The Value Field a cell shows: its row's, its column's, the one Value Field, or −1 for none. */
    valueFieldAt(row: PivotReportRow, valueColumn: number): number {
        this.#answered(row);
        if (row.valueField >= 0) return row.valueField;
        const column = elementAt(this.valueColumns, valueColumn);
        if (column.valueField >= 0) return column.valueField;
        return this.#reader.values.length === 1 ? 0 : -1;
    }

    /** The value at a row and a value column as the report shows it, or `undefined` for an empty cell. */
    valueAt(row: PivotReportRow, valueColumn: number): PivotValue | undefined {
        this.#answered(row);
        if (!Number.isInteger(valueColumn) || valueColumn < 0 || valueColumn >= this.valueColumns.length) {
            throw new RangeError(`The report has ${this.valueColumns.length} value columns.`);
        }
        if (!row.carriesValues) return undefined;
        const vf = this.valueFieldAt(row, valueColumn);
        if (vf < 0) return undefined;
        const value = this.#reader.shown(rowNode(row), columnNode(elementAt(this.valueColumns, valueColumn)), vf);
        if (value.kind === 'empty') return undefined;
        const plan = elementAt(this.#reader.values, vf);
        return pivotValueOf(value, plan.numberFormat, isPivotPercentage(plan.showValuesAs), this.#options.culture);
    }

    /** The figure at a row and a value column as `valueAt` answers its number, without writing its text; `undefined` for an
     * empty cell and an Error Value. @internal */
    figureAt(row: PivotReportRow, valueColumn: number): number | undefined {
        const vf = this.valueFieldAt(row, valueColumn);
        if (!row.carriesValues || vf < 0) return undefined;
        const value = this.#reader.shown(rowNode(row), columnNode(elementAt(this.valueColumns, valueColumn)), vf);
        return value.kind === 'empty' || value.kind === 'error' ? undefined : value.number;
    }

    // A row of this report's lineage, or the refusal that names it.
    #own(row: PivotReportRow): void {
        if (lineageOf(row) !== this.#lineage) {
            throw new TypeError(`The row ${row.key.toString()} is not a row of this report: it was laid out by another report, `
                + 'whose Value Fields and Items it names. Read a row through the report it came from.');
        }
    }

    // A row of this report that was answered: a Pending Row has no Items, no Value Field and no value to read.
    #answered(row: PivotReportRow): void {
        this.#own(row);
        if (row.role === 'pending') {
            const parent = path(rowNode(row), this.layout.rows, cubeParts(this.cube).rows).map(step => itemKeyText(step.item)).join(' / ');
            throw new RangeError(`The row stands for a sibling the Pivot Source has not answered: the siblings under ${parent === '' ? 'the grand total' : parent} `
                + 'were answered as a window that does not hold it. Ask for a report Window that reaches it, and the window moves there (ADR-0370 section 3).');
        }
    }
}

/** A Sibling Window's set as a range of a report's rows reaches it: its parent's Items, the first and the last
 * sibling the rows stand for, each by its place from 0, and how many siblings the set has. */
export interface PendingSpan {
    readonly parent: readonly PivotItemKey[];
    readonly first: number;
    readonly last: number;
    readonly siblings: number;
}

/** The Sibling Windows' sets whose Pending Rows lie among the rows from `from` to before `to`, each with the
 * siblings those rows stand for, answered or not (ADR-0370 section 3); none when every row there was answered.
 * Not part of the public surface. */
export function pendingSpans(report: PivotReport, from: number, to: number): readonly PendingSpan[] {
    const parts = cubeParts(report.cube);
    if (parts.windows.size === 0) return [];
    const ranks = reportRanks(report);
    const spans = new Map<AxisNode, { first: number; last: number; pending: boolean }>();
    for (let i = from; i < to; i++) {
        const row = elementAt(report.rows, i);
        const node = rowNode(row);
        const pending = row.role === 'pending';
        const rank = pending ? rowSibling(row) : ranks.get(node.id);
        if (rank === undefined || (!pending && (row.role === 'subtotal' || row.role === 'grandTotal'))) continue;
        const parent = pending ? node : parentOf(node);
        const held = spans.get(parent);
        if (held === undefined) spans.set(parent, { first: rank, last: rank, pending });
        else {
            held.first = Math.min(held.first, rank);
            held.last = Math.max(held.last, rank);
            held.pending ||= pending;
        }
    }
    const found: PendingSpan[] = [];
    for (const [parent, reached] of spans) {
        if (!reached.pending) continue;
        const window = defined(parts.windows.get(parent.id), "a Pending Row's window");
        found.push(Object.freeze({
            parent: path(parent, report.layout.rows, parts.rows).map(step => step.item),
            first: reached.first,
            last: reached.last,
            siblings: window.before + shownCount(parts.rows.childrenOf(parent).length, window) + window.after,
        }));
    }
    return Object.freeze(found);
}

// Each report's Pending Rows as runs of consecutive rows, from the first to before the end, made once asked for.
const pendingRuns = new WeakMap<PivotReport, readonly (readonly [number, number])[]>();

/** Whether any row from `top` to `bottom`, both included, is a Pending Row. Not part of the public surface. */
export function reachesPending(report: PivotReport, top: number, bottom: number): boolean {
    if (cubeParts(report.cube).windows.size === 0) return false;
    let runs = pendingRuns.get(report);
    if (runs === undefined) {
        const made: [number, number][] = [];
        report.rows.forEach((row, i) => {
            if (row.role !== 'pending') return;
            const run = made.at(-1);
            if (run?.[1] === i) run[1] = i + 1;
            else made.push([i, i + 1]);
        });
        runs = made;
        pendingRuns.set(report, runs);
    }
    // The first run that ends after `top`.
    let low = 0;
    let high = runs.length;
    while (low < high) {
        const middle = (low + high) >>> 1;
        if (elementAt(runs, middle)[1] <= top) low = middle + 1;
        else high = middle;
    }
    const run = runs[low];
    return run !== undefined && run[0] <= bottom;
}

// A row parent's Items, as one text: two reports' parents of the same Items are one text.
function parentText(node: AxisNode, report: PivotReport): string {
    return path(node, report.layout.rows, cubeParts(report.cube).rows).map(step => publicKeyId(step.item)).join('\u0000');
}

/** The place of the sibling an answered row of a Sibling Window's set stands for: its parent's Items as one text,
 * and its place among the set's siblings from 0; none for any other row. Not part of the public surface. */
export function siblingPlace(report: PivotReport, row: PivotReportRow): { readonly parent: string; readonly rank: number } | undefined {
    if (row.role === 'pending' || row.role === 'subtotal' || row.role === 'grandTotal') return undefined;
    const node = rowNode(row);
    const rank = reportRanks(report).get(node.id);
    return rank === undefined ? undefined : { parent: parentText(parentOf(node), report), rank };
}

/** The siblings a report's Sibling Window under a parent, given by its Items as one text, shows: from the first to
 * before the end, by their places from 0; none where the parent's set was answered whole. Not part of the public
 * surface. */
export function shownSiblings(report: PivotReport, parent: string): readonly [number, number] | undefined {
    const parts = cubeParts(report.cube);
    for (const [id, window] of parts.windows) {
        const node = parts.rows.node(id);
        if (parentText(node, report) === parent) return [window.before, window.before + shownCount(parts.rows.childrenOf(node).length, window)];
    }
    return undefined;
}

// How many of a windowed parent's children are shown: all but its margins.
function shownCount(children: number, window: CubeWindow): number {
    return children - (window.before > 0 ? 1 : 0) - (window.after > 0 ? 1 : 0);
}

function samePath(one: AxisNode, other: AxisNode): boolean {
    let a: AxisNode | undefined = one;
    let b: AxisNode | undefined = other;
    while (a !== undefined && b !== undefined) {
        if (a.level !== b.level) return false;
        if (a.item === undefined) return b.item === undefined;
        if (b.item === undefined || !sameItem(a.item.key, b.item.key)) return false;
        a = a.parent;
        b = b.parent;
    }
    return a === b;
}

// A node's Items, outermost first, each spelled as the cube's version holds it.
function path(node: AxisNode, placements: readonly PivotFieldPlacement[], axis: CubeAxis): readonly PivotFieldItem[] {
    const steps: PivotFieldItem[] = [];
    for (let at: AxisNode | undefined = node; at?.item !== undefined; at = at.parent) {
        steps.unshift(Object.freeze({ field: elementAt(placements, at.level).field, item: itemOf(axis.nodeOf(at)).publicKey }));
    }
    return Object.freeze(steps);
}

// ---- Laying it out ------------------------------------------------------------------------------

/** Whether a placement's Item is collapsed, its Items compared as the engine tells them apart. */
export class CollapseState {
    readonly #collapsed: boolean;
    readonly #toggled: ReadonlySet<string>;

    constructor(placement: PivotFieldPlacement) {
        this.#collapsed = placement.collapsed;
        this.#toggled = new Set(placement.toggledItems.map(key => keyIdOf(fromPublicKey(key))));
    }

    isCollapsed(item: ItemRef): boolean {
        return this.#collapsed !== this.#toggled.has(keyIdOf(item.key));
    }
}

/** Lays a report out from a cube and a layout the cube holds. */
export function buildReport(cube: PivotCube, layout: PivotLayout, options: ResolvedOptions): PivotReport {
    return runWhole(new ReportBuilder(cube, layout, options, false).build());
}

/** {@link buildReport}, a step at a time (PV-40): each tree walked a node at a time and a node's children
 * ordered a piece at a time, yielding once a piece of work is done, for a caller to slice. Siblings are merged
 * in order a piece at a time where {@link buildReport} sorts them at once, and both sort stably, so the two
 * give one order. */
export function buildReportSteps(cube: PivotCube, layout: PivotLayout, options: ResolvedOptions): Generator<void, PivotReport> {
    return new ReportBuilder(cube, layout, options, true).build();
}

// Which side of a Sibling Window's shown siblings Pending Rows stand on, and a node's Pending Rows there, made a
// piece at a time; undefined where it has none.
type PendingSide = 'before' | 'after';
type PendingSteps = (node: AxisNode, block: number, side: PendingSide) => Generator<void, void> | undefined;

// The steps of a node's Pending Rows, none where it has none.
function* allSteps(steps: Generator<void, void> | undefined): Generator<void, void> {
    if (steps !== undefined) yield* steps;
}

// How deep a place of the rows stands, Σ Values counted as a level where it divides them into blocks (ADR-0782): a
// node's level, one more inside a block, and a block's own just below the node it is of.
export function rowDepth(node: AxisNode, block: number): number {
    return block < 0 ? node.level : node.level + 1;
}

// What a step of the walk is worth, in the units a piece counts: a node entered or left, each row it emits,
// and each column, whose name is written from its Items.
const rowUnits = 4;
const columnUnits = 8;

/** Lays a report out from a cube: the walk {@link buildReportSteps} takes, and the steps a computation lays a
 * report out with node by node (ADR-0153). Not part of the public surface. */
export class ReportBuilder {
    readonly #cube: PivotCube;
    readonly #layout: PivotLayout;
    readonly #options: ResolvedOptions;
    readonly #labels: ItemLabels;
    readonly #reader: CellReader;
    readonly #values: readonly ValueFieldPlan[];
    readonly #rowPlacements: readonly PivotFieldPlacement[];
    readonly #columnPlacements: readonly PivotFieldPlacement[];
    readonly #rowMeta: readonly FieldMeta[];
    readonly #columnMeta: readonly FieldMeta[];
    readonly #rowCollapse: readonly CollapseState[];
    readonly #columnCollapse: readonly CollapseState[];
    readonly #valuesOnRows: boolean;
    readonly #valuesOnColumns: boolean;
    // How many fields stand above the Value Fields' blocks on each axis, where Σ Values stands there above its innermost
    // field (ADR-0782); undefined where there are no blocks. A node of a level below it is laid out once in each block,
    // so the walks name a place by its node and its block: the Value Field, or −1 above the blocks.
    readonly #rowBlocksAt: number | undefined;
    readonly #columnBlocksAt: number | undefined;
    readonly #labelColumnCount: number;
    readonly #pending: (AxisNode | undefined)[];
    readonly #lineage: object;
    readonly #sliced: boolean;
    readonly #rowAxis: CubeAxis;
    readonly #columnAxis: CubeAxis;
    // Each shown sibling of a Sibling Window's set, by its node id: its place among all the set's siblings.
    readonly #ranks = new Map<number, number>();

    /** A builder of `cube` under `layout`, which the cube holds; its rows are of `lineage`, a report's that it
     * lays out again, or of a lineage of their own. */
    constructor(cube: PivotCube, layout: PivotLayout, options: ResolvedOptions, sliced: boolean, lineage: object = {}) {
        this.#lineage = lineage;
        this.#cube = cube;
        this.#sliced = sliced;
        this.#rowAxis = cubeParts(cube).rows;
        this.#columnAxis = cubeParts(cube).columns;
        this.#layout = layout;
        this.#options = options;
        this.#labels = new ItemLabels(options);
        this.#rowPlacements = layout.rows;
        this.#columnPlacements = layout.columns;
        const metas = placedMetas(cubeParts(cube), layout);
        const metaOf = (field: string): FieldMeta => {
            const meta = metas.get(field);
            if (meta === undefined) throw new Error(`Internal: '${field}' has no meta.`);
            return meta;
        };
        this.#rowMeta = layout.rows.map(p => metaOf(p.field));
        this.#columnMeta = layout.columns.map(p => metaOf(p.field));
        this.#rowCollapse = layout.rows.map(p => new CollapseState(p));
        this.#columnCollapse = layout.columns.map(p => new CollapseState(p));
        const captions = valueCaptions(layout.values, cubeParts(cube).meta, options, layout.calculatedFields);
        this.#values = layout.values.map((value, i) => Object.freeze({
            value,
            computed: computedBy(layout, value),
            caption: elementAt(captions, i),
            showValuesAs: value.showValuesAs,
            numberFormat: value.numberFormat,
            base: basePlaceOf(layout, value),
            baseItem: takenBaseItem(value),
        }));
        this.#reader = new CellReader(cube, this.#values, (parent, rows) => this.#sortAtOnce(parent, rows));
        this.#valuesOnRows = this.#values.length >= 2 && layout.valuesAxis === 'rows';
        this.#valuesOnColumns = this.#values.length >= 2 && layout.valuesAxis === 'columns';
        const blocksAt = (axis: PivotAxis, fields: number): number | undefined => {
            const place = valuesPlace(layout, axis);
            return place !== undefined && place < fields ? place : undefined;
        };
        this.#rowBlocksAt = blocksAt('rows', layout.rows.length);
        this.#columnBlocksAt = blocksAt('columns', layout.columns.length);
        this.#labelColumnCount = this.#countLabelColumns();
        this.#pending = Array.from({ length: layout.rows.length + 1 }, () => undefined);
    }

    get #rowLevels(): number {
        return this.#rowPlacements.length;
    }

    get #columnLevels(): number {
        return this.#columnPlacements.length;
    }

    get #valueCount(): number {
        return this.#values.length;
    }

    get #empty(): boolean {
        return this.#layout.rows.length === 0 && this.#layout.columns.length === 0 && this.#layout.values.length === 0;
    }

    #countLabelColumns(): number {
        if (this.#empty) return 0;
        if (this.#layout.form === 'compact') return this.#rowLevels > 0 || this.#valuesOnRows ? 1 : 0;
        return this.#rowLevels + (this.#valuesOnRows ? 1 : 0);
    }

    /** A builder that lays `cube` out again as `previous` was laid out: under its layout and options, its rows of
     * its lineage, so that a row it shares is the report's own (ADR-0153). */
    static again(cube: PivotCube, previous: PivotReport): ReportBuilder {
        return new ReportBuilder(cube, previous.layout, reportOptions(previous), true, reportLineage(previous));
    }

    /** The cube laid out. */
    get cube(): PivotCube {
        return this.#cube;
    }

    /** The layout laid out. */
    get layout(): PivotLayout {
        return this.#layout;
    }

    /** The report around `rows`, which this builder laid out node by node ({@link rowsOf}): the value columns and
     * their spans laid out as {@link build} lays them out. */
    *buildAround(rows: readonly PivotReportRow[]): Generator<void, PivotReport> {
        const columns: PivotReportColumn[] = [];
        const spans: PivotHeaderSpan[] = [];
        if (!this.#empty) yield* this.#emitColumns(columns, spans);
        return makeReport(this.#cube, this.#layout, this.#options, this.#reader, this.#labelColumnList(), columns, spans, this.#tiers(), rows, this.#lineage, this.#ranks);
    }

    /** `previous` with `rows` laid out by this builder: its label columns, and its value columns and spans unless
     * the columns changed — laid out again then, each column `previous` showed alike kept. */
    *withRows(previous: PivotReport, rows: readonly PivotReportRow[], columnsChanged: boolean): Generator<void, PivotReport> {
        // Only a cube of leaves is updated, and only its answer has no Sibling Window: the places of a window's
        // siblings are each report's own.
        if (cubeParts(this.#cube).windows.size > 0) throw new Error('Internal: a report with Sibling Windows is laid out afresh, never updated.');
        if (!columnsChanged) {
            return makeReport(this.#cube, this.#layout, this.#options, this.#reader, previous.labelColumns, previous.valueColumns, previous.headerSpans,
                previous.headerTierCount, rows, this.#lineage, this.#ranks);
        }
        const columns: PivotReportColumn[] = [];
        const spans: PivotHeaderSpan[] = [];
        if (!this.#empty) yield* this.#emitColumns(columns, spans);
        const old = new Map(previous.valueColumns.map(column => [column.name, column]));
        const kept = columns.map(column => {
            const held = old.get(column.name);
            return held !== undefined && held.header === column.header ? held : column;
        });
        return makeReport(this.#cube, this.#layout, this.#options, this.#reader, previous.labelColumns, kept, spans, previous.headerTierCount, rows,
            this.#lineage, this.#ranks);
    }

    /** How many blocks a row node below Σ Values is laid out in, one a Value Field; 0 where Σ Values stands in Columns,
     * or innermost, and each node is laid out once (ADR-0782). */
    get rowBlocks(): number {
        return this.#rowBlocksAt === undefined ? 0 : this.#valueCount;
    }

    /** The first level whose nodes stand in the blocks of {@link rowBlocks}; none where there are none. */
    get rowBlocksAt(): number | undefined {
        return this.#rowBlocksAt;
    }

    /** Whether what stands under a place of the rows is the blocks of its node, one a Value Field, and not its Items. */
    hasRowBlocks(node: AxisNode, block: number): boolean {
        return this.#divides(node, block, true);
    }

    /**
     * One place's own rows, as the walk lays it out (ADR-0153): those before its children's, those after, and whether its
     * children are laid out. A place is a node and the block it stands in, −1 above the blocks; a node just above
     * Σ Values with a block is that block (ADR-0782). In the Tabular form an outer Item's label stands on the first row
     * of what it heads: `pendingFrom` is the first depth whose label is still to be shown — the place's own for one that
     * is not its parent's first child, its parent's for one that is.
     */
    *rowsOf(node: AxisNode, block: number, pendingFrom: number): Generator<void, { readonly before: PivotReportRow[]; readonly after: PivotReportRow[]; readonly descend: boolean }> {
        const before: PivotReportRow[] = [];
        const after: PivotReportRow[] = [];
        if (this.#empty) return { before, after, descend: false };
        if (node.item === undefined && block < 0) {
            if (this.#rowLevels === 0) {
                runWhole(this.#emitRows(before));
                return { before, after, descend: false };
            }
            yield* allSteps(this.#pendingRows(node, block, 'before', before));
            yield* allSteps(this.#pendingRows(node, block, 'after', after));
            this.#grandTotalRows(after);
            return { before, after, descend: true };
        }
        this.#pending.fill(undefined);
        const own = rowDepth(node, block);
        for (let depth = pendingFrom; depth < own; depth++) this.#pending[depth] = this.#ancestorAt(node, this.#levelAt(depth));
        const tabular = this.#layout.form === 'tabular';
        const descend = (tabular ? this.#enterTabular(node, block, before) : this.#enterGrouped(node, block, before)) >= 0;
        if (descend) yield* allSteps(this.#pendingRows(node, block, 'before', before));
        this.#pending.fill(undefined);
        if (descend) {
            yield* allSteps(this.#pendingRows(node, block, 'after', after));
            if (tabular) this.#leaveTabular(node, block, after);
            else this.#leaveGrouped(node, block, after);
        }
        return { before, after, descend };
    }

    /** Where a place's child starts to show labels, as {@link rowsOf} takes it: where the place does for its first
     * child, unless Pending Rows stand before that child and took them; at its child's depth for any other. */
    childPendingFrom(node: AxisNode, block: number, index: number, pendingFrom: number): number {
        const window = this.hasRowBlocks(node, block) ? undefined : cubeParts(this.#cube).windows.get(node.id);
        return index === 0 && (window === undefined || window.before === 0) ? pendingFrom : rowDepth(node, block) + 1;
    }

    /** A row node's children in their field's order, ordered a piece at a time. */
    orderedChildren(node: AxisNode): Generator<void, readonly AxisNode[]> {
        return this.#order(node, true);
    }

    // Whether what stands under a place is the blocks of its node: a node just above Σ Values, not yet in a block.
    #divides(node: AxisNode, block: number, rows: boolean): boolean {
        return block < 0 && node.level + 1 === (rows ? this.#rowBlocksAt : this.#columnBlocksAt);
    }

    // Whether a place is a Value Field's block itself: the node just above Σ Values, with the Value Field.
    #isBlock(node: AxisNode, block: number, rows: boolean): boolean {
        return block >= 0 && node.level + 1 === (rows ? this.#rowBlocksAt : this.#columnBlocksAt);
    }

    // The level of the Items at a depth of the rows, Σ Values' depth being the level just above it: the node a block is of.
    #levelAt(depth: number): number {
        return this.#rowBlocksAt === undefined || depth < this.#rowBlocksAt ? depth : depth - 1;
    }

    #tiers(): number {
        return this.#columnLevels === 0 ? 0 : this.#valuesOnColumns ? this.#columnLevels : this.#columnLevels - 1;
    }

    *build(): Generator<void, PivotReport> {
        const columns: PivotReportColumn[] = [];
        const spans: PivotHeaderSpan[] = [];
        const rows: PivotReportRow[] = [];
        if (!this.#empty) {
            yield* this.#emitColumns(columns, spans);
            yield* this.#emitRows(rows);
        }
        return makeReport(this.#cube, this.#layout, this.#options, this.#reader, this.#labelColumnList(), columns, spans, this.#tiers(), rows, this.#lineage, this.#ranks);
    }

    #word(id: string): string {
        return this.#options.word(id);
    }

    #label(node: AxisNode, meta: FieldMeta): string {
        return this.#labels.of(itemOf(node), meta);
    }

    #itemLabel(node: AxisNode, level: number, indent = 0, toggle?: PivotToggle): PivotRowLabel {
        const meta = elementAt(this.#rowMeta, level);
        return rowLabel(this.#label(node, meta), indent, toggle, ItemLabels.numberOf(itemOf(node), meta));
    }

    #labelColumnList(): PivotLabelColumn[] {
        if (this.#labelColumnCount === 0) return [];
        if (this.#layout.form === 'compact') return [Object.freeze({ name: 'row-labels', header: this.#word(pivotWordIds.rowLabels), field: undefined })];
        const columns: PivotLabelColumn[] = this.#rowPlacements.map((placement, i) =>
            Object.freeze({ name: `row:${placement.field}`, header: elementAt(this.#rowMeta, i).field.caption, field: placement.field }));
        if (this.#valuesOnRows) columns.splice(this.#captionColumn, 0, Object.freeze({ name: 'row:#values', header: this.#word(pivotWordIds.values), field: undefined }));
        return columns;
    }

    // ---- The walk ----

    // Depth first, in the Items' order: each node entered, its children ordered and walked, then left. A
    // step — a node entered or left, or a piece of its children ordered — is worth a unit and each row or
    // column it emits more; once a piece's worth is done, the walk yields. A node's Pending Rows, made just
    // after it is entered and just before it is left, are steps of their own, made a piece at a time. A node just
    // above Σ Values has its blocks for children, each the same node with its Value Field, and each block the
    // node's children (ADR-0782).
    *#walk(root: AxisNode, rows: boolean, enter: (node: AxisNode, block: number) => number, leave: (node: AxisNode, mark: number, block: number) => void,
        emitted: () => number, unitsEach: number, pending?: PendingSteps): Generator<void, void> {
        if (!this.#sliced) {
            this.#walkAtOnce(root, -1, rows, enter, leave, pending);
            return;
        }
        const frames: WalkFrame[] = [];
        let units = 0;
        const entered = (node: AxisNode, block: number): number => {
            const before = emitted();
            const mark = enter(node, block);
            units += 1 + ((emitted() - before) * unitsEach);
            return mark;
        };
        // A node's Pending Rows: every piece but the last a step of its own, the last counted toward the step it ends.
        const pendingRows = function* (node: AxisNode, block: number, side: PendingSide): Generator<void, void> {
            const before = emitted();
            yield* allSteps(pending?.(node, block, side));
            units += (emitted() - before) * unitsEach;
        };
        const rootMark = entered(root, -1);
        if (rootMark < 0) return;
        yield* pendingRows(root, -1, 'before');
        frames.push({ node: root, block: -1, mark: rootMark, children: yield* this.#under(root, -1, rows), next: 0 });
        for (let top = frames.at(-1); top !== undefined; top = frames.at(-1)) {
            const child = top.children[top.next];
            if (child === undefined) {
                yield* pendingRows(top.node, top.block, 'after');
                const before = emitted();
                leave(top.node, top.mark, top.block);
                units += 1 + ((emitted() - before) * unitsEach);
                frames.pop();
            } else {
                const block = this.#divides(top.node, top.block, rows) ? top.next : top.block;
                top.next++;
                const mark = entered(child, block);
                if (mark >= 0) {
                    yield* pendingRows(child, block, 'before');
                    frames.push({ node: child, block, mark, children: yield* this.#under(child, block, rows), next: 0 });
                }
            }
            if (units >= pieceUnits) {
                units = 0;
                yield;
            }
        }
    }

    // The nodes of the places under one: its node once for each of its blocks, or its node's children in their order.
    *#under(node: AxisNode, block: number, rows: boolean): Generator<void, readonly AxisNode[]> {
        if (this.#divides(node, block, rows)) return this.#values.map(() => node);
        return this.#atOnce(node, rows) ? this.#orderAtOnce(node, rows) : yield* this.#order(node, rows);
    }

    // The same walk at once, for a report laid out at once.
    #walkAtOnce(node: AxisNode, block: number, rows: boolean, enter: (node: AxisNode, block: number) => number,
        leave: (node: AxisNode, mark: number, block: number) => void, pending: PendingSteps | undefined): void {
        const mark = enter(node, block);
        if (mark < 0) return;
        runWhole(allSteps(pending?.(node, block, 'before')));
        if (this.#divides(node, block, rows)) this.#values.forEach((_, vf) => this.#walkAtOnce(node, vf, rows, enter, leave, pending));
        else for (const child of this.#orderAtOnce(node, rows)) this.#walkAtOnce(child, block, rows, enter, leave, pending);
        runWhole(allSteps(pending?.(node, block, 'after')));
        leave(node, mark, block);
    }

    // ---- Columns ----

    // The tier of a level of Items: one is taken by Σ Values, above the levels it stands above.
    #tierOf(level: number): number {
        const below = this.#columnLevels - 1 - level;
        return this.#valuesOnColumns && level < this.#valuesLevel ? below + 1 : below;
    }

    // How many column fields stand above Σ Values, and the tier it takes: 0, the leaf, where it is innermost.
    get #valuesLevel(): number {
        return this.#columnBlocksAt ?? this.#columnLevels;
    }

    get #valuesTier(): number {
        return this.#columnLevels - this.#valuesLevel;
    }

    *#emitColumns(columns: PivotReportColumn[], spans: PivotHeaderSpan[]): Generator<void, void> {
        const root = this.#columnAxis.root;
        if (this.#columnLevels === 0) {
            if (this.#valueCount === 0) return;
            if (this.#valuesOnColumns) {
                this.#values.forEach((plan, vf) => columns.push(this.#column('item', root, vf, plan.caption)));
            } else {
                // One value column: the one Value Field's caption, or "Values" when several stand in rows.
                columns.push(this.#column('item', root, -1, this.#valueCount === 1 ? elementAt(this.#values, 0).caption : this.#word(pivotWordIds.values)));
            }
            return;
        }
        yield* this.#walk(root, false, (node, block) => this.#enterColumn(node, block, columns, spans),
            (node, start, block) => this.#leaveColumn(node, block, start, columns, spans), () => columns.length + spans.length, columnUnits);
        if (this.#layout.grandTotalColumn && this.#valueCount > 0) {
            const label = this.#word(pivotWordIds.grandTotal);
            if (this.#valuesOnColumns && this.#valuesLevel === 0) {
                // Σ Values is outermost: no tier is left for a rectangle over the captions, and each says its total.
                this.#values.forEach((plan, vf) => columns.push(this.#column('grandTotal', root, vf, fillWord(this.#word(pivotWordIds.totalOf), plan.caption))));
            } else if (this.#valuesOnColumns) {
                this.#eachValueField('grandTotal', root, label, this.#tierOf(0), columns, spans);
            } else {
                columns.push(this.#column('grandTotal', root, -1, label));
            }
        }
    }

    // One column a Value Field under a rectangle with `label`, which reaches from `tier` down to the captions at
    // Σ Values' own tier.
    #eachValueField(role: PivotColumnRole, node: AxisNode, label: string, tier: number, columns: PivotReportColumn[], spans: PivotHeaderSpan[]): void {
        const first = columns.length;
        this.#values.forEach((plan, vf) => columns.push(this.#column(role, node, vf, plan.caption)));
        spans.push(span(label, first, this.#valueCount, tier, tier - this.#valuesTier));
    }

    // An innermost or collapsed column Item emits its columns, and its children are not walked; any other is
    // left with the first column under it, and so is a Value Field's block.
    #enterColumn(node: AxisNode, block: number, columns: PivotReportColumn[], spans: PivotHeaderSpan[]): number {
        if (this.#isBlock(node, block, false)) return columns.length;
        if (node.item === undefined) return 0;
        const level = node.level;
        const innermost = level === this.#columnLevels - 1;
        const collapsed = !innermost && (this.#columnAxis.isBare(node) || elementAt(this.#columnCollapse, level).isCollapsed(node.item));
        if (!innermost && !collapsed) return columns.length;
        const meta = elementAt(this.#columnMeta, level);
        const label = this.#label(node, meta);
        if (this.#valuesOnColumns && block < 0) this.#eachValueField('item', node, label, this.#tierOf(level), columns, spans);
        else columns.push(makeColumn(this.#columnName('item', node, block), label, 'item', block, node, ItemLabels.numberOf(node.item, meta)));
        return -1;
    }

    #leaveColumn(node: AxisNode, block: number, start: number, columns: PivotReportColumn[], spans: PivotHeaderSpan[]): void {
        if (this.#isBlock(node, block, false)) {
            spans.push(span(this.#caption(block), start, columns.length - start, this.#valuesTier, 1));
            return;
        }
        if (node.item === undefined) return;
        const level = node.level;
        const label = this.#label(node, elementAt(this.#columnMeta, level));
        const tier = this.#tierOf(level);
        spans.push(span(label, start, columns.length - start, tier, 1));
        if (elementAt(this.#columnPlacements, level).subtotals && this.#valueCount > 0) {
            const total = fillWord(this.#word(pivotWordIds.itemTotal), label);
            if (this.#valuesOnColumns && block < 0) this.#eachValueField('subtotal', node, total, tier, columns, spans);
            else columns.push(this.#column('subtotal', node, block, total));
        }
    }

    #column(role: PivotColumnRole, node: AxisNode, vf: number, header: string): PivotReportColumn {
        return makeColumn(this.#columnName(role, node, vf), header, role, vf, node);
    }

    // A column's name is its role, its Items and its Value Field's caption — stable across reports for the
    // same column, so a width the user gave it survives a refresh (ADR-0016).
    #columnName(role: PivotColumnRole, node: AxisNode, vf: number): string {
        const parts: string[] = [];
        for (let at: AxisNode | undefined = node; at?.item !== undefined; at = at.parent) {
            const key = itemOf(this.#columnAxis.nodeOf(at)).publicKey;
            const text = key.kind === 'text' ? upperInvariant(key.value ?? '') : key.value ?? ''; // oxlint-disable-line ex-grid/no-stand-in-default -- a Blank's key has no text, and its name's part is empty as C# writes it
            parts.unshift(`${itemKindOrder(key.kind)}:${escapeDataString(text)}`);
        }
        let name = `v:${role === 'item' ? 'i' : role === 'subtotal' ? 's' : 'g'}`;
        for (const part of parts) name += `/${part}`;
        if (vf >= 0) name += `#${escapeDataString(elementAt(this.#values, vf).caption)}`;
        return name;
    }

    // ---- Rows ----

    #row(role: PivotRowRole, node: AxisNode, valueField: number, carriesValues: boolean, labels: readonly PivotRowLabel[]): PivotReportRow {
        return makeRow(role, node, valueField, carriesValues, labels, this.#lineage);
    }

    *#emitRows(rows: PivotReportRow[]): Generator<void, void> {
        const root = this.#rowAxis.root;
        if (this.#rowLevels === 0) {
            if (this.#valueCount === 0) return;
            if (this.#valuesOnRows) {
                this.#values.forEach((plan, vf) => {
                    const labels = this.#newLabels();
                    labels[this.#labelColumnCount - 1] = rowLabel(plan.caption);
                    rows.push(this.#row('item', root, vf, true, labels));
                });
            } else {
                rows.push(this.#row('grandTotal', root, -1, true, this.#newLabels()));
            }
            return;
        }
        const tabular = this.#layout.form === 'tabular';
        const enter = (node: AxisNode, block: number): number => tabular ? this.#enterTabular(node, block, rows) : this.#enterGrouped(node, block, rows);
        const leave = (node: AxisNode, _mark: number, block: number): void => {
            if (tabular) this.#leaveTabular(node, block, rows);
            else this.#leaveGrouped(node, block, rows);
        };
        yield* this.#walk(root, true, enter, leave, () => rows.length, rowUnits, (node, block, side) => this.#pendingRows(node, block, side, rows));
        this.#grandTotalRows(rows);
    }

    // A Sibling Window's Pending Rows on one side of its shown siblings (ADR-0370 section 3): each sibling there
    // the rows it would have, as its siblings shown have them, with no label and no value. In the Tabular form the
    // first of them, which stands first in its parent's block, takes the labels that block's first row shows.
    // Undefined where there are none; otherwise made a piece at a time, since a window may stand over millions
    // of siblings (PV-40). Siblings inside a block are never asked as a window (ADR-0782), so none stand there.
    #pendingRows(node: AxisNode, block: number, side: PendingSide, rows: PivotReportRow[]): Generator<void, void> | undefined {
        const window = cubeParts(this.#cube).windows.get(node.id);
        if (window === undefined) return undefined;
        if (block >= 0 || this.#divides(node, block, true)) throw new Error('Internal: a Sibling Window stands inside a Value Field\'s block (ADR-0782).');
        const count = side === 'before' ? window.before : window.after;
        if (count === 0) return undefined;
        const tabular = this.#layout.form === 'tabular';
        if (side === 'before' && tabular && node.item !== undefined) this.#tabularLabels(node, block, node.level);
        const first = side === 'before' ? 0 : window.before + shownCount(this.#rowAxis.childrenOf(node).length, window);
        const each = this.#valuesOnRows ? (tabular ? this.#valueCount : 1 + this.#valueCount) : 1;
        const labels = Object.freeze(this.#newLabels());
        return inPieces(count * each, rowUnits, (from, to) => {
            for (let at = from; at < to; at++) rows.push(makeRow('pending', node, -1, false, labels, this.#lineage, first + Math.floor(at / each)));
        });
    }

    #grandTotalRows(rows: PivotReportRow[]): void {
        if (!this.#layout.grandTotalRow || this.#valueCount === 0) return;
        const root = this.#rowAxis.root;
        if (this.#valuesOnRows) {
            for (let vf = 0; vf < this.#valueCount; vf++) rows.push(this.#row('grandTotal', root, vf, true, this.#grandTotalLabels(vf)));
        } else {
            rows.push(this.#row('grandTotal', root, -1, true, this.#grandTotalLabels(-1)));
        }
    }

    #newLabels(): PivotRowLabel[] {
        return Array.from({ length: this.#labelColumnCount }, () => noLabel);
    }

    #caption(vf: number): string {
        return elementAt(this.#values, vf).caption;
    }

    #grandTotalLabels(vf: number): PivotRowLabel[] {
        const labels = this.#newLabels();
        if (this.#layout.form === 'compact') {
            labels[0] = rowLabel(vf < 0 ? this.#word(pivotWordIds.grandTotal) : fillWord(this.#word(pivotWordIds.totalOf), this.#caption(vf)));
            return labels;
        }
        if (vf >= 0 && this.#captionColumn === 0) {
            // Σ Values is outermost: its column is the first, and says both.
            labels[0] = rowLabel(fillWord(this.#word(pivotWordIds.totalOf), this.#caption(vf)));
            return labels;
        }
        labels[0] = rowLabel(this.#word(pivotWordIds.grandTotal));
        if (vf >= 0) labels[this.#captionColumn] = rowLabel(this.#caption(vf));
        return labels;
    }

    // The label column of the Value Fields' captions in the Outline and Tabular forms: where Σ Values stands among them.
    get #captionColumn(): number {
        return this.#rowBlocksAt ?? this.#rowLevels;
    }

    #toggleOf(node: AxisNode): PivotToggle | undefined {
        const level = node.level;
        if (level >= this.#rowLevels - 1 || this.#rowAxis.isBare(node)) return undefined;
        const item = itemOf(node);
        return Object.freeze({
            field: elementAt(this.#rowPlacements, level).field,
            item: item.publicKey,
            itemLabel: this.#label(node, elementAt(this.#rowMeta, level)),
            isCollapsed: elementAt(this.#rowCollapse, level).isCollapsed(item),
        });
    }

    // The node's ancestor at a level, as the cube's version holds it.
    #ancestorAt(node: AxisNode, level: number): AxisNode {
        let at = node;
        while (at.level > level) at = parentOf(at);
        return this.#rowAxis.nodeOf(at);
    }

    // The Compact and Outline forms: a group row heads each outer Item's block. An innermost or collapsed
    // Item, or one with no data and nothing under it (ADR-0885), is its rows, and its children are not walked; an outer one is its group row, then its children,
    // then — when they stand at the bottom — its subtotals.
    // A Value Field's block is headed by its caption's row.
    #enterGrouped(node: AxisNode, block: number, rows: PivotReportRow[]): number {
        if (this.#isBlock(node, block, true)) {
            rows.push(this.#row('group', node, block, false, this.#captionLabels(node, block)));
            return 0;
        }
        if (node.item === undefined) return 0;
        const level = node.level;
        const innermost = level === this.#rowLevels - 1;
        const collapsed = !innermost && (this.#rowAxis.isBare(node) || elementAt(this.#rowCollapse, level).isCollapsed(node.item));
        if (innermost || collapsed) {
            if (this.#valuesOnRows && block < 0) {
                rows.push(this.#row('group', node, -1, false, this.#itemLabels(node, block)));
                for (let vf = 0; vf < this.#valueCount; vf++) rows.push(this.#row('item', node, vf, true, this.#captionLabels(node, vf)));
            } else {
                rows.push(this.#row(innermost ? 'item' : 'group', node, block, true, this.#itemLabels(node, block)));
            }
            return -1;
        }
        const { atTop } = this.#subtotalsOf(level, block);
        rows.push(this.#row('group', node, block, atTop, this.#itemLabels(node, block)));
        return 0;
    }

    #leaveGrouped(node: AxisNode, block: number, rows: PivotReportRow[]): void {
        if (node.item === undefined || this.#isBlock(node, block, true)) return;
        const { subtotals, atTop } = this.#subtotalsOf(node.level, block);
        if (!subtotals || atTop) return;
        if (this.#valuesOnRows && block < 0) {
            for (let vf = 0; vf < this.#valueCount; vf++) rows.push(this.#row('subtotal', node, vf, true, this.#subtotalLabels(node, block, vf)));
        } else {
            rows.push(this.#row('subtotal', node, block, true, this.#subtotalLabels(node, block, -1)));
        }
    }

    // One group row cannot carry a subtotal for each Value Field, so one that splits stands at the bottom.
    #subtotalsOf(level: number, block: number): { readonly subtotals: boolean; readonly atTop: boolean } {
        const subtotals = elementAt(this.#rowPlacements, level).subtotals && this.#valueCount > 0;
        return { subtotals, atTop: subtotals && this.#layout.subtotalsAtTop && (!this.#valuesOnRows || block >= 0) };
    }

    #itemLabels(node: AxisNode, block: number): PivotRowLabel[] {
        const labels = this.#newLabels();
        const level = node.level;
        const depth = rowDepth(node, block);
        if (this.#layout.form === 'compact') {
            labels[0] = this.#itemLabel(node, level, depth, this.#toggleOf(node));
            return labels;
        }
        labels[depth] = this.#itemLabel(node, level, 0, this.#toggleOf(node));
        this.#repeatOuter(labels, node, block, depth - 1);
        return labels;
    }

    #captionLabels(node: AxisNode, vf: number): PivotRowLabel[] {
        const labels = this.#newLabels();
        if (this.#layout.form === 'compact') {
            labels[0] = rowLabel(this.#caption(vf), node.level + 1);
            return labels;
        }
        labels[this.#captionColumn] = rowLabel(this.#caption(vf));
        this.#repeatOuter(labels, node, -1, node.level);
        return labels;
    }

    #subtotalLabels(node: AxisNode, block: number, vf: number): PivotRowLabel[] {
        const labels = this.#newLabels();
        const depth = rowDepth(node, block);
        const label = this.#label(node, elementAt(this.#rowMeta, node.level));
        if (this.#layout.form === 'compact') {
            labels[0] = rowLabel(vf < 0
                ? fillWord(this.#word(pivotWordIds.itemTotal), label)
                : fillWord(this.#word(pivotWordIds.itemValue), label, this.#caption(vf)), depth);
            return labels;
        }
        labels[depth] = rowLabel(fillWord(this.#word(pivotWordIds.itemTotal), label));
        if (vf >= 0) labels[this.#captionColumn] = rowLabel(this.#caption(vf));
        this.#repeatOuter(labels, node, block, depth - 1);
        return labels;
    }

    #repeatOuter(labels: PivotRowLabel[], node: AxisNode, block: number, upToDepth: number): void {
        if (!this.#layout.repeatItemLabels) return;
        for (let depth = 0; depth <= upToDepth; depth++) labels[depth] = this.#outerLabel(node, block, depth, false);
    }

    // The label at a depth above a place: its ancestor's, or its block's caption at Σ Values' depth.
    #outerLabel(node: AxisNode, block: number, depth: number, toggles: boolean): PivotRowLabel {
        if (block >= 0 && depth === this.#rowBlocksAt) return rowLabel(this.#caption(block));
        const level = this.#levelAt(depth);
        const ancestor = this.#ancestorAt(node, level);
        return this.#itemLabel(ancestor, level, 0, toggles ? this.#toggleOf(ancestor) : undefined);
    }

    // The Tabular form: no group rows — an outer Item's label stands on the first row of its block, and its
    // subtotal at the bottom.
    #enterTabular(node: AxisNode, block: number, rows: PivotReportRow[]): number {
        const depth = rowDepth(node, block);
        if (this.#isBlock(node, block, true)) {
            this.#pending[depth] = this.#rowAxis.nodeOf(node);
            return 0;
        }
        if (node.item === undefined) return 0;
        const level = node.level;
        this.#pending[depth] = node;
        const innermost = level === this.#rowLevels - 1;
        const collapsed = !innermost && (this.#rowAxis.isBare(node) || elementAt(this.#rowCollapse, level).isCollapsed(node.item));
        if (!innermost && !collapsed) return 0;
        const role: PivotRowRole = innermost ? 'item' : 'group';
        if (this.#valuesOnRows && block < 0) {
            for (let vf = 0; vf < this.#valueCount; vf++) {
                const labels = this.#tabularLabels(node, block, depth);
                labels[this.#captionColumn] = rowLabel(this.#caption(vf));
                rows.push(this.#row(role, node, vf, true, labels));
            }
        } else {
            rows.push(this.#row(role, node, block, true, this.#tabularLabels(node, block, depth)));
        }
        return -1;
    }

    #leaveTabular(node: AxisNode, block: number, rows: PivotReportRow[]): void {
        if (node.item === undefined || this.#isBlock(node, block, true)) return;
        const level = node.level;
        const depth = rowDepth(node, block);
        if (!elementAt(this.#rowPlacements, level).subtotals || this.#valueCount === 0) return;
        const total = fillWord(this.#word(pivotWordIds.itemTotal), this.#label(node, elementAt(this.#rowMeta, level)));
        const splits = this.#valuesOnRows && block < 0;
        for (let vf = splits ? 0 : block; vf < (splits ? this.#valueCount : block + 1); vf++) {
            const labels = this.#tabularLabels(node, block, depth - 1);
            labels[depth] = rowLabel(total);
            if (splits) labels[this.#captionColumn] = rowLabel(this.#caption(vf));
            rows.push(this.#row('subtotal', node, vf, true, labels));
        }
    }

    #tabularLabels(node: AxisNode, block: number, upToDepth: number): PivotRowLabel[] {
        const labels = this.#newLabels();
        for (let depth = 0; depth <= upToDepth; depth++) {
            if (this.#pending[depth] === this.#ancestorAt(node, this.#levelAt(depth))) {
                labels[depth] = this.#outerLabel(node, block, depth, true);
                this.#pending[depth] = undefined;
            } else if (this.#layout.repeatItemLabels) {
                labels[depth] = this.#outerLabel(node, block, depth, false);
            }
        }
        return labels;
    }

    // ---- Order ----

    // A node's children in their field's order (ADR-0060). A short list is ordered at once, and so is every
    // list when the report is laid out at once; a long one in slices is ordered a piece at a time — its Order
    // Keys asked, the values it is ordered by read, and the sort — yielding once a piece's worth is done. Both
    // sort stably, so the two give one order.
    *#order(node: AxisNode, rows: boolean): Generator<void, readonly AxisNode[]> {
        if (this.#atOnce(node, rows)) return this.#orderAtOnce(node, rows);
        const children = this.#childrenOf(node, rows);
        const ordering = this.#ordering(node, rows);
        yield* inPieces(children.length, 2, ordering.prepare);
        const order = yield* sortedSteps(children.map((_, i) => i), ordering.compare);
        return this.#shown(node, rows, order.map(i => elementAt(children, i)));
    }

    // A row node's children as the report shows them: under a Sibling Window, all but its margins, which the cube
    // checked sort strictly beyond the window's edges, and each shown sibling's place among the set's kept.
    #shown(node: AxisNode, rows: boolean, ordered: readonly AxisNode[]): readonly AxisNode[] {
        const window = rows ? cubeParts(this.#cube).windows.get(node.id) : undefined;
        if (window === undefined) return ordered;
        const shown = ordered.slice(window.before > 0 ? 1 : 0, ordered.length - (window.after > 0 ? 1 : 0));
        shown.forEach((child, i) => this.#ranks.set(child.id, window.before + i));
        return shown;
    }

    #atOnce(node: AxisNode, rows: boolean): boolean {
        return !this.#sliced || this.#childrenOf(node, rows).length <= pieceUnits / 8;
    }

    #childrenOf(node: AxisNode, rows: boolean): readonly AxisNode[] {
        return (rows ? this.#rowAxis : this.#columnAxis).childrenOf(node);
    }

    // At once, the order is made as directly as it can be: this is every node's order in a report laid out at
    // once, and a few hundred thousand nodes' in a large one.
    #orderAtOnce(node: AxisNode, rows: boolean): readonly AxisNode[] {
        return this.#shown(node, rows, this.#sortAtOnce(node, rows));
    }

    #sortAtOnce(node: AxisNode, rows: boolean): readonly AxisNode[] {
        const level = node.level + 1;
        const placement = elementAt(rows ? this.#rowPlacements : this.#columnPlacements, level);
        if (placement.sort.byValue !== undefined) {
            const children = this.#childrenOf(node, rows);
            const ordering = this.#ordering(node, rows);
            ordering.prepare(0, children.length);
            return children.map((_, i) => i).toSorted(ordering.compare).map(i => elementAt(children, i));
        }
        const meta = elementAt(rows ? this.#rowMeta : this.#columnMeta, level);
        const order = new ItemOrder(meta, this.#labels, this.#options.culture, placement.sort.direction === 'descending');
        const children = this.#childrenOf(node, rows);
        for (const child of children) order.prepare(itemOf(child));
        return children.toSorted((a, b) => order.compare(itemOf(a), itemOf(b)));
    }

    // How a node's children are ordered: what is read of each child first — its Order Key, or the value it is
    // ordered by — and the comparison of two children by their places among them.
    #ordering(node: AxisNode, rows: boolean): ChildOrdering {
        const level = node.level + 1;
        const placement = elementAt(rows ? this.#rowPlacements : this.#columnPlacements, level);
        const meta = elementAt(rows ? this.#rowMeta : this.#columnMeta, level);
        const children = this.#childrenOf(node, rows);
        const descending = placement.sort.direction === 'descending';
        const culture = this.#options.culture;
        const byValue = placement.sort.byValue;
        if (byValue !== undefined) {
            const other = rows ? this.#columnAxis.root : this.#rowAxis.root;
            const byLabel = new ItemOrder(meta, this.#labels, culture, false, false);
            const keys: (number | undefined)[] = [];
            return {
                prepare: (from, to) => {
                    for (let i = from; i < to; i++) {
                        const child = elementAt(children, i);
                        const value = rows ? this.#reader.orderValue(child, other, byValue) : this.#reader.orderValue(other, child, byValue);
                        keys.push(value.kind === 'number' ? value.number : undefined);
                    }
                },
                compare: (i, j) => {
                    const x = keys[i];
                    const y = keys[j];
                    const xItem = itemOf(elementAt(children, i));
                    const yItem = itemOf(elementAt(children, j));
                    if (x === undefined || y === undefined) {
                        if (x === undefined && y === undefined) return byLabel.compare(xItem, yItem);
                        return x === undefined ? 1 : -1;
                    }
                    let compared = x < y ? -1 : x > y ? 1 : 0;
                    if (descending) compared = -compared;
                    return compared !== 0 ? compared : byLabel.compare(xItem, yItem);
                },
            };
        }
        const order = new ItemOrder(meta, this.#labels, culture, descending);
        return {
            prepare: (from, to) => {
                for (let i = from; i < to; i++) order.prepare(itemOf(elementAt(children, i)));
            },
            compare: (i, j) => order.compare(itemOf(elementAt(children, i)), itemOf(elementAt(children, j))),
        };
    }
}

interface ChildOrdering {
    readonly prepare: (from: number, to: number) => void;
    readonly compare: (i: number, j: number) => number;
}

interface WalkFrame {
    readonly node: AxisNode;
    readonly block: number;
    readonly mark: number;
    readonly children: readonly AxisNode[];
    next: number;
}

function span(label: string, firstColumn: number, columnCount: number, tier: number, tierSpan: number): PivotHeaderSpan {
    return Object.freeze({ label, firstColumn, columnCount, tier, tierSpan });
}

function itemOf(node: AxisNode): ItemRef {
    if (node.item === undefined) throw new Error('Internal: the root has no Item.');
    return node.item;
}

function parentOf(node: AxisNode): AxisNode {
    if (node.parent === undefined) throw new Error('Internal: the root has no parent.');
    return node.parent;
}
