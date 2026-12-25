// The Pivot Report as ExGrid's Consumer draws it (ADR-0059, ADR-0063): its rows a Window the report source
// answers, its label columns pinned and its value columns under Header Groups. Nothing is held here but what
// one report's metadata says; the rows stay with the report source, asked for as the grid scrolls, so the
// DOM and the memory grow with the rows on screen, not with the report (ADR-0151, ADR-0027 P1).

import {
    GridSource, findMatches, gridHeaderRequiredPx, type FetchingGridSource, type GridColumn, type GridColumnWidth, type GridHeaderGroup, type GridTextOptions,
    type GridFindAllPage, type GridFindAllRequest, type GridFindPattern, type GridFindRequest, type GridFindResult, type GridPage, type GridQuery, type GridSelection, type GridTemplate,
    type RowKind,
} from '@ex-grid/core';
import { decimalText } from '@ex-grid/data';
import {
    PivotRowKey, pivotItemKeyId, type PivotDisplayColumn, type PivotDisplayRow, type PivotFieldItem, type PivotItemKey, type PivotLabelColumn, type PivotLayout, type PivotReportMetadata, type PivotReportSettings, type PivotReportSource,
    type PivotReportState, type PivotToggle, type PivotValue,
} from '@ex-grid/pivot-engine';
import { columnLabelsGroup, headerFieldsAt } from './header-dropdowns';
import { elementAt, unreachable } from './must';
import { findAllInReport, findInReport, type ReportFindAllMatches, type ReportFindGivenUp } from './report-find';
import { summarizeReport } from './report-summary';
import { valuesPlaceOn } from './values-place';
import type { PivotScreenWords } from './words';

/**
 * A value cell's value as the grid holds it: the report's own text is what the cell paints, and the value's
 * own text, which the grid copies as the raw flavour and a spreadsheet reads back as the same number, is the
 * exact decimal's digits where there is one, the double's shortest text otherwise, and an error's text for an
 * error (ADR-0005, ADR-0060). The grid reads an object's text through `toString`, as C#'s reads `ToString`.
 */
export class ReportCellValue {
    readonly #value: PivotValue;

    constructor(value: PivotValue) {
        this.#value = value;
    }

    /** The text the report shows. */
    get text(): string {
        return this.#value.text;
    }

    /** The raw text the clipboard carries. */
    toString(): string {
        const { error, exact, number } = this.#value;
        if (error !== undefined) return error;
        return exact === undefined ? String(number) : decimalText(exact);
    }
}

/**
 * The Match Mark's rule over the report (ADR-0332 §4): the reference rule over the text a cell shows, which is the
 * text its Copy reads and `findInReport` finds by, so the mark and the step agree. One function for every pivot:
 * its identity reaches the grid (ADR-0003).
 */
export function reportMatch(row: PivotDisplayRow, column: GridColumn<PivotDisplayRow>, pattern: GridFindPattern): boolean {
    const value = column.value(row);
    // A label with no text, or a cell with no value, shows nothing.
    if (value === undefined) return findMatches('', pattern);
    if (value instanceof ReportCellValue) return findMatches(value.text, pattern);
    if (typeof value === 'string') return findMatches(value, pattern);
    throw new TypeError(`Internal: the report column '${column.name}' holds neither a label nor a value.`);
}

/**
 * The Row Kind a report row is painted as (ADR-0024, ADR-0059): an Item's row is a detail row, a group row a group,
 * and a subtotal or the grand total a total, as Excel sets them apart. A Pending Row has no label and no value and is
 * never painted, since a Window that reaches one asks again (ADR-0370 section 3): it is no group and no total, so it
 * is read as what it would be painted as, a detail row. One function for every pivot: its identity reaches the grid
 * (ADR-0003).
 */
export function reportRowKind(row: PivotDisplayRow): RowKind {
    switch (row.role) {
        case 'item': case 'pending': return 'detail';
        case 'group': return 'group';
        case 'subtotal': case 'grandTotal': return 'total';
        default: return unreachable(row.role);
    }
}

// Each display row's key, made at its first read and held while the row is: the grid reads the painted rows' keys on
// every pass, and a read after the first makes nothing (PV-43, ADR-0140).
const rowKeys = new WeakMap<PivotDisplayRow, string>();

/** A display row's identity across Windows and reports: its role, its Value Field and its Items. Made once for each
 * row: reading it again allocates nothing. */
export function reportRowKey(row: PivotDisplayRow): string {
    const held = rowKeys.get(row);
    if (held !== undefined) return held;
    const key = new PivotRowKey(row.role, row.valueField, row.items).toString();
    rowKeys.set(row, key);
    return key;
}

/**
 * The expand / collapse buttons the label cells paint, each with the Item and the row it toggles. Nothing is bound to
 * a button: one listener for each of its three events stands on the report grid's root for the pivot's life, and
 * finds the button pressed here (ADR-0350 section 6: nothing per cell is bound to a listener; PF-2).
 */
export class ReportToggles {
    readonly #buttons = new WeakMap<Element, { readonly toggle: PivotToggle; readonly row: PivotDisplayRow }>();

    /** A button painted for `toggle` on `row`. */
    painted(button: HTMLButtonElement, toggle: PivotToggle, row: PivotDisplayRow): void {
        this.#buttons.set(button, { toggle, row });
    }

    /** A button taken away with its cell. */
    removed(button: HTMLButtonElement): void {
        this.#buttons.delete(button);
    }

    /**
     * Listens on `root`, the report grid's own, until `signal`: a press on a button keeps the keyboard where it was,
     * as the grid's own buttons do; a click on one toggles its Item on its row; and a double click on one stops
     * there, since its offsets are the button's (ADR-0063). Taken in the capture phase, before the grid hears the
     * event, as a listener on the button was.
     */
    listen(root: HTMLElement, signal: AbortSignal, toggled: (toggle: PivotToggle, row: PivotDisplayRow) => void): void {
        const pressed = (event: Event): { readonly toggle: PivotToggle; readonly row: PivotDisplayRow } | undefined => {
            const { target } = event;
            const button = target instanceof Element ? target.closest('.ex-pivot-toggle') : null;
            return button === null ? undefined : this.#buttons.get(button);
        };
        root.addEventListener('mousedown', event => { if (pressed(event) !== undefined) event.preventDefault(); }, { capture: true, signal });
        root.addEventListener('click', event => {
            const on = pressed(event);
            if (on !== undefined) toggled(on.toggle, on.row);
        }, { capture: true, signal });
        root.addEventListener('dblclick', event => { if (pressed(event) !== undefined) event.stopPropagation(); }, { capture: true, signal });
    }
}

/** What a label cell paints beside its text: a level's indent, and the expand / collapse button's name and press. */
export interface LabelPainter {
    /** A level's indent, in pixels: the em of the grid's font, as the report source charges it (ADR-0151). */
    readonly indentPx: number;
    /** The button's accessible name: "Expand East", "Collapse East". */
    readonly toggleName: (toggle: PivotToggle) => string;
    /** The buttons painted, which a press on one is found among. */
    readonly toggles: ReportToggles;
}

/**
 * One label column's cells (ADR-0059), the Razor component's markup: the indent, the expand / collapse button
 * of an outer Item, and the label. The button is pressed, never reached by Tab, and takes the keyboard when
 * Space asks the cell to (ADR-0037); what a press on it does is {@link ReportToggles}'s, heard on the grid's root.
 */
function labelTemplate(index: number, painter: LabelPainter): GridTemplate<PivotDisplayRow> {
    // A button pressed by Enter or Space asks the report again, and is painted anew: the grid takes back the
    // keyboard it held (ADR-0037).
    return (slot, cell) => {
        const label = elementAt(cell.row.labels, index);
        const document = slot.ownerDocument;
        const box = document.createElement('span');
        box.className = 'ex-pivot-label';
        if (label.indent > 0) box.style.paddingLeft = `${label.indent * painter.indentPx}px`;
        const { toggle } = label;
        let button: HTMLButtonElement | undefined;
        if (toggle !== undefined) {
            const made = document.createElement('button');
            made.type = 'button';
            made.className = toggle.isCollapsed ? 'ex-pivot-toggle ex-interactive ex-pivot-toggle-collapsed' : 'ex-pivot-toggle ex-interactive';
            made.tabIndex = -1;
            made.setAttribute('data-ex-claims', 'click');
            made.setAttribute('aria-expanded', toggle.isCollapsed ? 'false' : 'true');
            made.setAttribute('aria-label', painter.toggleName(toggle));
            made.textContent = toggle.isCollapsed ? '+' : '\u2212';
            painter.toggles.painted(made, toggle, cell.row);
            box.append(made);
            button = made;
        }
        if (label.text !== undefined) {
            const text = document.createElement('span');
            text.className = 'ex-pivot-label-text';
            text.textContent = label.text;
            box.append(text);
        }
        slot.append(box);
        if (button !== undefined && cell.focusRequest !== 0) cell.takeKeyboard(button);
        return () => {
            if (button !== undefined) painter.toggles.removed(button);
            box.remove();
        };
    };
}

function labelColumn(name: string, header: string, index: number, width: GridColumnWidth, painter: LabelPainter): GridColumn<PivotDisplayRow> {
    return Object.freeze({
        name,
        header,
        type: 'text',
        width,
        // A label is Text; an Item the report shows as a number is still a label, aligned as text (ADR-0059).
        align: 'left',
        queryable: false,
        value: (row: PivotDisplayRow) => elementAt(row.labels, index).text,
        template: labelTemplate(index, painter),
    });
}

function cellValueOf(value: unknown): string {
    if (value instanceof ReportCellValue) return value.text;
    if (typeof value === 'string') return value;
    throw new TypeError('Internal: a value cell holds a report value, or the text of an empty one.');
}

// `empty` is what a cell with no value shows, in a row that shows values (ADR-0885).
function valueColumn(name: string, header: string, index: number, width: GridColumnWidth | undefined, empty: string | undefined): GridColumn<PivotDisplayRow> {
    const values = new WeakMap<PivotDisplayRow, ReportCellValue | string | undefined>();
    return Object.freeze({
        name,
        header,
        type: 'number',
        ...(width === undefined ? {} : { width }),
        queryable: false,
        value: (row: PivotDisplayRow) => {
            if (values.has(row)) return values.get(row);
            const shown = row.values[index];
            const cell = shown === undefined ? row.carriesValues ? empty : undefined : new ReportCellValue(shown);
            values.set(row, cell);
            return cell;
        },
        format: cellValueOf,
    });
}

/** What the grid is handed for one report: its columns, its Header Groups and how many columns are pinned; and the
 * column Item each Header Group's toggle was painted for, by the group's `id` (ADR-0781). */
export interface ReportColumnSet {
    readonly columns: readonly GridColumn<PivotDisplayRow>[];
    readonly headerGroups: readonly GridHeaderGroup[];
    readonly pinnedColumnCount: number;
    readonly toggles: ReadonlyMap<string, ColumnToggle>;
}

/** An outer column Item as its Header Group shows it (ADR-0781): the Item, and whether it is collapsed. */
export interface ColumnToggle {
    readonly field: string;
    readonly item: PivotItemKey;
    readonly isCollapsed: boolean;
}

/** The outer Item a value column stands under at `level`, or none: the innermost field's Items have nothing under
 * them, and a subtotal's column and the grand total's stand for no Item to open or close. */
function columnToggleOf(column: PivotDisplayColumn, level: number, fields: number): ColumnToggle | undefined {
    if (column.role !== 'item' || level >= fields - 1) return undefined;
    const { field, item } = elementAt(column.columnPath, level);
    return Object.freeze({ field, item, isCollapsed: column.columnPath.length === level + 1 });
}

/** A Header Group's `id`: its Item's place among the column Items, so it names the same group in every report, and inside
 * a Value Field's block, where an Item stands once in each (ADR-0782), the Value Field. */
function columnGroupId(column: PivotDisplayColumn, level: number, inBlock: boolean): string {
    const path = column.columnPath.slice(0, level + 1).map(step => `${step.field}\u001F${pivotItemKeyId(step.item)}`).join('\u001E');
    return inBlock ? `${column.valueField}\u001D${path}` : path;
}

/** The narrowest and the widest a label column is laid out at when the user has not set its width (ADR-0059). */
const minLabelWidthPx = 60;
const maxLabelWidthPx = 480;

/** A value column's bounds where nothing asks for others: the grid's own of an Auto width (ADR-0016). */
const minColumnWidthPx = 40;
const maxColumnWidthPx = 400;

function autoWidth(minPx: number): GridColumnWidth {
    return Object.freeze({ auto: true, minPx, maxPx: maxColumnWidthPx });
}

/** The Header Groups of one report, and what its value columns take from them: the least width of a column that stands
 * alone under Item labels, and the columns whose leaf header stands empty under a collapsed Item's. */
interface HeaderGroupsMade {
    readonly groups: readonly GridHeaderGroup[];
    readonly toggles: ReadonlyMap<string, ColumnToggle>;
    readonly alone: ReadonlyMap<number, number>;
    readonly unheaded: ReadonlySet<number>;
}

function fixedWidth(px: number): GridColumnWidth {
    return Object.freeze({ px, minPx: Math.min(minColumnWidthPx, px), maxPx: Math.max(maxColumnWidthPx, px) });
}

/**
 * The grid's columns for each report, made once for each name, header, place and width and held, so a report
 * that keeps a column hands the grid the same column, and its cells are not painted again (ADR-0003). Made
 * anew when what a label cell paints with changes.
 */
export class ReportColumns {
    readonly #painter: LabelPainter;
    readonly #text: GridTextOptions;
    readonly #made = new Map<string, GridColumn<PivotDisplayRow>>();

    constructor(painter: LabelPainter, text: GridTextOptions) {
        this.#painter = painter;
        this.#text = text;
    }

    /**
     * The grid's columns for a report: each label column, then each value column, with any width the user
     * dragged a column of that name to (ADR-0016), and the column Items as Header Groups over the value columns,
     * never over the pinned labels (ADR-0032). A label column the user has not sized is as wide as its header
     * or its widest label, which the report source estimated under the grid's text geometry, between 60 and 480
     * pixels, since its cells paint a template that no Auto width observes. With `dropdowns`, the headers carry the fields'
     * dropdowns (ADR-0912): the label columns keep room for a button, and the column fields' stands on a Header Group over
     * the label columns, captioned `columnLabels`, where the report has column fields.
     */
    of(metadata: PivotReportMetadata, userWidths: ReadonlyMap<string, number>, dropdowns?: { readonly columnLabels: string }): ReportColumnSet {
        const columns: GridColumn<PivotDisplayRow>[] = [];
        const columnLabels = dropdowns !== undefined && metadata.layout.columns.length > 0 ? dropdowns.columnLabels : undefined;
        const labelWidths = metadata.labelColumns.map((label, index) => userWidths.get(label.name)
            ?? this.#labelWidth(label.header, metadata.labelWidths[index], dropdowns !== undefined && headerFieldsAt(metadata, { column: label.name }) !== undefined));
        const lastLabel = labelWidths.length - 1;
        if (columnLabels !== undefined && lastLabel >= 0 && !userWidths.has(elementAt(metadata.labelColumns, lastLabel).name)) {
            // A Header Group's label charges no column (ADR-0032): the last label column makes up what the caption lacks.
            const lacks = this.#labelWidth(columnLabels, undefined, true) - labelWidths.reduce((sum, px) => sum + px, 0);
            if (lacks > 0) labelWidths[lastLabel] = elementAt(labelWidths, lastLabel) + lacks;
        }
        metadata.labelColumns.forEach((label, index) => {
            const px = elementAt(labelWidths, index);
            columns.push(this.#held(`l\u001F${label.name}\u001F${label.header}\u001F${index}\u001F${px}`,
                () => labelColumn(label.name, label.header, index, fixedWidth(px), this.#painter)));
        });
        const { groups, toggles, alone, unheaded } = this.#headerGroups(metadata, columnLabels);
        const empty = metadata.layout.emptyCells;
        metadata.valueColumns.forEach((value, index) => {
            const user = userWidths.get(value.name);
            // An Auto width charges the leaf header and the cells, never a Header Group's label (ADR-0032): a column
            // that stands alone under Item labels is kept wide enough for them.
            const least = user === undefined ? alone.get(index) : undefined;
            const header = unheaded.has(index) ? '' : value.header;
            columns.push(this.#held(`v\u001F${value.name}\u001F${header}\u001F${index}\u001F${user}\u001F${least}\u001F${empty}`,
                () => valueColumn(value.name, header, index, user === undefined ? least === undefined ? undefined : autoWidth(least) : fixedWidth(user), empty)));
        });
        // Columns no report has kept are let go once they outnumber the ones in use, as the Razor component's are.
        if (this.#made.size > (4 * columns.length) + 64) {
            const used = new Set(columns);
            for (const [key, column] of this.#made) if (!used.has(column)) this.#made.delete(key);
        }
        return Object.freeze({
            columns: Object.freeze(columns), headerGroups: groups, pinnedColumnCount: metadata.labelColumns.length, toggles,
        });
    }

    // The column Items over the value columns (ADR-0059), each outer one with the toggle that collapses or expands it
    // (ADR-0781). A collapsed Item of one column, which the report heads with the Item's label, is a rectangle at its
    // field's own tier over a leaf header left empty, as Excel lays it out: a leaf header carries no toggle.
    // Over the label columns, the column fields' caption (ADR-0912), as tall as the tiers the Items stand in; one tier where
    // the Items are the leaf headers themselves. A report with no label column has it over its first value column, in a tier
    // of its own above the Items'.
    #headerGroups(metadata: PivotReportMetadata, columnLabels: string | undefined): HeaderGroupsMade {
        const { valueColumns, headerSpans, headerTierCount } = metadata;
        const fields = metadata.layout.columns.length;
        // Σ Values takes a tier of its own where it stands among the column fields (ADR-0782): the levels above it stand
        // one tier higher, and its own rectangles, a Value Field's caption over its block, stand for no Item.
        const values = valuesPlaceOn(metadata.layout, 'columns');
        const levelAt = (tier: number): number | undefined => {
            const depth = headerTierCount - tier;
            return values === undefined || depth < values ? depth : depth === values ? undefined : depth - 1;
        };
        const groups: GridHeaderGroup[] = [];
        const toggles = new Map<string, ColumnToggle>();
        const alone = new Map<number, number>();
        const unheaded = new Set<number>();
        const [leading] = valueColumns;
        if (columnLabels !== undefined && metadata.labelColumns.length > 0) {
            const tiers = Math.max(1, headerTierCount);
            groups.push(Object.freeze({
                id: columnLabelsGroup, label: columnLabels, columns: Object.freeze(metadata.labelColumns.map(({ name }) => name)), tier: tiers, tierSpan: tiers,
            }));
        } else if (columnLabels !== undefined && leading !== undefined) {
            groups.push(Object.freeze({ id: columnLabelsGroup, label: columnLabels, columns: Object.freeze([leading.name]), tier: headerTierCount + 1, tierSpan: 1 }));
            alone.set(0, Math.max(minColumnWidthPx, this.#labelWidth(columnLabels, undefined, true)));
        }
        // Where the caption brings the header's only tier, the Items stay level with the label headers, as Excel has them:
        // a spacer stands over them beside the caption.
        const beside = metadata.labelColumns.length > 0 ? valueColumns : valueColumns.slice(1);
        if (columnLabels !== undefined && headerTierCount === 0 && beside.length > 0) {
            groups.push(Object.freeze({ label: '', columns: Object.freeze(beside.map(({ name }) => name)), tier: 1, tierSpan: 1 }));
        }
        const add = (label: string, first: number, count: number, tier: number, tierSpan: number, level: number | undefined): void => {
            const column = elementAt(valueColumns, first);
            const toggle = level === undefined ? undefined : columnToggleOf(column, level, fields);
            const columns = Object.freeze(valueColumns.slice(first, first + count).map(each => each.name));
            // A Header Group with no label is a spacer, which takes no toggle (ADR-0400 section 2).
            if (level === undefined || toggle === undefined || label === '') {
                groups.push(Object.freeze({ label, columns, tier, tierSpan }));
                return;
            }
            const id = columnGroupId(column, level, values !== undefined && level >= values);
            toggles.set(id, toggle);
            groups.push(Object.freeze({ label, columns, tier, tierSpan, id, expanded: !toggle.isCollapsed }));
            if (count === 1) {
                const px = Math.min(maxColumnWidthPx, Math.ceil(gridHeaderRequiredPx(label, { ...this.#text, menuButton: false, sortable: false, toggle: true })));
                alone.set(first, Math.max(minColumnWidthPx, px, alone.get(first) ?? 0)); // oxlint-disable-line ex-grid/no-stand-in-default -- the first label over the column is the widest so far
            }
        };
        for (const span of headerSpans) add(span.label, span.firstColumn, span.columnCount, span.tier, span.tierSpan, levelAt(span.tier));
        // A collapsed Item above Σ Values in Columns is already a span over its Value Fields' columns.
        valueColumns.forEach((column, index) => {
            const level = column.columnPath.length - 1;
            const inBlock = values !== undefined && level >= values;
            if (level < 0 || (values !== undefined && !inBlock) || column.header === '' || columnToggleOf(column, level, fields) === undefined) return;
            unheaded.add(index);
            const tier = headerTierCount - level - (inBlock ? 1 : 0);
            add(column.header, index, 1, tier, tier, level);
        });
        return { groups: Object.freeze(groups), toggles, alone, unheaded };
    }

    #labelWidth(header: string, label: number | undefined, button: boolean): number {
        const headerPx = gridHeaderRequiredPx(header, { ...this.#text, menuButton: button, sortable: false });
        // A report answered without label geometry has no estimate, and its header alone sizes it.
        const widest = label === undefined ? headerPx : Math.max(headerPx, label);
        return Math.min(maxLabelWidthPx, Math.max(minLabelWidthPx, Math.ceil(widest)));
    }

    #held(key: string, make: () => GridColumn<PivotDisplayRow>): GridColumn<PivotDisplayRow> {
        let column = this.#made.get(key);
        if (column === undefined) {
            column = make();
            this.#made.set(key, column);
        }
        return column;
    }
}

/** Thrown when a Window is answered from another report than the one the grid shows: the data moved on, and
 * the report is asked again rather than shown with rows of two reports (spine rule 6). */
export class ReportMovedError extends Error {
    constructor() {
        super('The report source answered a Window of another report than the one shown: the report is asked again.');
        this.name = 'ReportMovedError';
    }
}

function pageOf(state: PivotReportState): GridPage<PivotDisplayRow> {
    return Object.freeze({
        rows: state.rows,
        start: state.window.start,
        totalCount: state.metadata.rowCount,
        orderToken: state.metadata.rowSequenceVersion,
    });
}

/** What the rows of one report are asked under. */
export interface ReportRowsRequest {
    readonly source: PivotReportSource;
    readonly layout: PivotLayout;
    readonly settings: PivotReportSettings;
    readonly maxLeaves: number;
    /** The answer the report was shown from, whose rows are served without asking again. */
    readonly answered: PivotReportState;
    /** A request identity for each Window asked. */
    readonly nextRequestId: () => string;
    /** Told when a Window came from another report: the report is to be asked again. */
    readonly moved: () => void;
    /** Told when a Find step over the report cannot go on, before the step is given up (ADR-0332 §1). */
    readonly findGivenUp: (why: ReportFindGivenUp) => void;
    /** The pivot's words as they stand when a Selection Summary is declined (ADR-0060). */
    readonly words: () => PivotScreenWords;
}

/**
 * The rows of one report as a Grid Source (ADR-0350 section 16): each range the grid asks for is a Window of
 * the same report, under the layout and settings it was answered under, named by its Report Version, and a
 * Window of any other report is refused rather than shown beside it.
 */
export function reportRows(request: ReportRowsRequest): FetchingGridSource<PivotDisplayRow> {
    const { answered } = request;
    const version = answered.metadata.version;
    const fetch = async (query: GridQuery, signal: AbortSignal): Promise<GridPage<PivotDisplayRow>> => {
        const { start, count } = query.range;
        const held = answered.window;
        // The rows the report has end at its row count: a range past it is held when what of it there is, is.
        const end = Math.min(start + count, answered.metadata.rowCount);
        if (start >= held.start && end <= held.start + answered.rows.length) return pageOf(answered);
        const update = await request.source.window(Object.freeze({
            requestId: request.nextRequestId(),
            layout: request.layout,
            settings: request.settings,
            window: Object.freeze({ start, count }),
            baseline: version,
            markChanges: false,
            maxLeaves: request.maxLeaves,
        }), signal);
        if (update.refusal !== undefined) throw new Error(update.refusal.message);
        if (update.metadata.version !== version) throw new ReportMovedError();
        return pageOf(update);
    };
    // A step that cannot go on is given up: nothing moves, and nothing claims "no match" for cells it could not read
    // (ADR-0025). The grid takes an AbortError as a step its Consumer gave up; the pivot says why while the report is
    // the one shown, and over one since replaced the grid says its source changed.
    const find = async (step: GridFindRequest, _query: unknown, signal: AbortSignal): Promise<GridFindResult> => {
        const read = await findInReport(request.source, answered.metadata, step, signal);
        if (read.kind === 'answered') return read.answer;
        request.findGivenUp(read);
        throw new DOMException('The Find step over the report was given up.', 'AbortError');
    };
    // Find All over the report as shown (ADR-0470 §7): the report is read to its end once for a question, and its
    // pages are read from what was found while the question stands. A report that moves is another source.
    let listed: { readonly key: string; readonly matches: ReportFindAllMatches } | undefined;
    const findAll = async (asked: GridFindAllRequest, _query: unknown, signal: AbortSignal): Promise<GridFindAllPage> => {
        const key = JSON.stringify([asked.text, asked.matchCase, asked.wholeCell, asked.scope, asked.columns]);
        if (listed?.key !== key) {
            const read = await findAllInReport(request.source, answered.metadata, asked, signal);
            if (read.kind !== 'answered') {
                request.findGivenUp(read);
                throw new DOMException('The Find All over the report was given up.', 'AbortError');
            }
            listed = { key, matches: read.matches };
        }
        return listed.matches.page(asked.start, asked.count, asked.rowSequenceVersion);
    };
    return GridSource.fetch(fetch, {
        rowKey: reportRowKey,
        readAheadRows: 60,
        find,
        findAll,
        // The Selection Summary is the report source's, over the report the selection was made on (ADR-0130).
        summarize: (summary, _query, signal) => summarizeReport(request.source, version, summary, request.words(), signal),
        // A Window of another report is never shown beside this one's rows: the pivot asks again, and the grid
        // stands on what it holds meanwhile. Any other failure is the grid's to say (ADR-0025).
        onFetchFailed: ({ error }) => {
            if (!(error instanceof ReportMovedError)) throw error;
            request.moved();
        },
    });
}

/** What one cell of the report stands for (ADR-0340): its row's Items and, for a value cell, its column's. */
export interface PivotCellItems {
    /** The Items its row's path names, outermost first. */
    readonly row: readonly PivotFieldItem[];
    /** The Items its column's path names, outermost first; none for a label cell. */
    readonly column: readonly PivotFieldItem[];
}

// A label column of its own field (outline and tabular forms) shows that field's Item, so its cell stands for the
// path down to it; the compact form's one column shows the row's own.
function labelPath(path: readonly PivotFieldItem[], column: PivotLabelColumn): readonly PivotFieldItem[] {
    const at = column.field === undefined ? -1 : path.findIndex(item => item.field === column.field);
    return at < 0 ? path : Object.freeze(path.slice(0, at + 1));
}

const noItems: readonly PivotFieldItem[] = Object.freeze([]);

/**
 * What each cell of a selection of the report grid stands for (ADR-0340, Q5), as the Razor component's `ItemsOf`
 * reads it: each cell once, in the order selected. `undefined` when the selection reaches a row the grid does not
 * hold drawn now, or a column past the report's, which is read from no Items rather than from some of them
 * (spine rule 1).
 */
export function cellItems(
    selection: GridSelection, metadata: PivotReportMetadata, rows: readonly PivotDisplayRow[], windowStart: number,
): readonly PivotCellItems[] | undefined {
    const labels = metadata.labelColumns.length;
    // A cell two ranges both hold is said once; one range holds each of its cells once.
    const seen = selection.ranges.length > 1 ? new Set<string>() : undefined;
    const cells: PivotCellItems[] = [];
    for (const range of selection.ranges) {
        const bottom = range.topRow + range.rowCount - 1;
        const right = range.leftColumn + range.columnCount - 1;
        if (range.topRow < windowStart || bottom >= windowStart + rows.length || right >= labels + metadata.valueColumns.length) return undefined;
        for (let r = range.topRow; r <= bottom; r++) {
            const row = elementAt(rows, r - windowStart);
            for (let c = range.leftColumn; c <= right; c++) {
                if (seen !== undefined) {
                    const key = `${r},${c}`;
                    if (seen.has(key)) continue;
                    seen.add(key);
                }
                cells.push(Object.freeze(c < labels
                    ? { row: labelPath(row.rowPath, elementAt(metadata.labelColumns, c)), column: noItems }
                    : { row: row.rowPath, column: elementAt(metadata.valueColumns, c - labels).columnPath }));
            }
        }
    }
    return Object.freeze(cells);
}
