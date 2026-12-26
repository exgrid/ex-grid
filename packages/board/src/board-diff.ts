// What the user changed in a running Board (ADR-0340, Q7): C#'s BoardDiff, read and written as the same text, and laid
// against a Board with what no longer fits dropped by name. The shared cases of tests/cases/board/diff.json hold the two
// to one another.

import { isPeriod, type AxisScale, type ChartPeriod, type ChartRange, type Sketch } from '@ex-grid/chart';
import {
    foldCase, GridViewState, GridViewStateJsonError, readGridViewStateJson, sameGridFilter, writeGridViewStateJson,
    type ColumnViewState, type FilterSpec, type GridFilter, type SortSpec,
} from '@ex-grid/core';
import {
    BoardInput, BoardRefusedError, boardKindNames, isJsonArray, isJsonObject, jsonDoubleText, jsonMember, jsonMemberNames, jsonRawText,
    jsonStringText, JsonNumber, JsonTextError, readJsonText, shapeColumn, writeJsonText,
    type DataShape, type JsonObject, type JsonValue, type SnapshotKind,
} from '@ex-grid/data';
import {
    pivotTakesBaseField, PivotFormatError, PivotVersionError, readPivotLayoutJson, writePivotLayoutJson, type PivotLayout,
} from '@ex-grid/pivot-engine';
import { SheetDocumentError, WorkbookDocument } from '@ex-grid/sheet-engine';
import { valueJson } from './board-output';
import { orderedSketches, readSketches, sayDroppedSketches, sketchesJson, sketchesSince, sketchesWithin, writtenSketches, type SketchesChange } from './chart-sketches';
import { drawingRefusal } from './chart-view';
import { declaredInput, sourceField, type BoardChartView, type BoardGridView, type BoardReading, type BoardView } from './board-spec';
import type { GridViewSpecReading } from './grid-view-spec';
import { members } from './json-members';
import { tupleKey, valueAt, type BoardValue } from './link-condition';
import { defined, elementAt } from './must';
import { sayConflicts } from './sheet-said';
import { sameWorkbook, sheetOver } from './sheet-workbook';
import { and, count } from './words';

const rootKeys = ['version', 'views', 'inputs'];
const enteredKeys = ['key', 'kinds', 'rows', 'answered'];
const answerKeys = ['key', 'value', 'of'];
const enteredRowKeys = ['key', 'values'];
const partKinds = ['grid', 'pivot', 'chart', 'sheet'] as const;
const gridKeys = ['viewState', 'hidden', 'kinds', 'groups'];
const groupKeys = ['by', 'openLevels', 'toggled'];
const pivotKeys = ['layout', 'kinds'];
const chartKeys = ['hidden', 'range', 'scale', 'opened', 'sketches', 'sketchesRemoved'];
const sheetKeys = ['written', 'workbook', 'moved'];
const endKeys = ['from', 'to', 'yFrom', 'yTo'] as const;
const rangeKeys = ['period', ...endKeys];
const scales: readonly AxisScale[] = Object.freeze(['proportional', 'categories', 'logarithmic']);

/** The kinds a part depends on, by column. */
export type BoardColumnKinds = ReadonlyMap<string, SnapshotKind>;

/** The groups the user opened or closed in a Board's grid (ADR-0801): those that stand otherwise than the Board's
 * `openLevels` has them, each named by the values of its path. They are said of a grid grouped by these columns with this
 * many levels open, and mean nothing in another. */
export class BoardGridGroups {
    /** The columns the grid was grouped by, outermost first. */
    readonly by: readonly string[];
    /** How many levels the Board opened, from the outermost. */
    readonly openLevels: number;
    /** Each group opened or closed, by its values from the outermost level down to its own, once, in the order the user did. */
    readonly toggled: readonly (readonly BoardValue[])[];

    /** Groups of a grid grouped by `by`, `openLevels` of its levels open. No column, one named twice, a count its levels do
     * not have, and a path of no value or of more than the levels are refused with a `RangeError`. */
    constructor(by: readonly string[], openLevels: number, toggled: Iterable<readonly BoardValue[]>) {
        if (by.length === 0) throw new RangeError('A grid of groups is grouped by one column at least.');
        if (new Set(by).size !== by.length) throw new RangeError('A grid is grouped by a column once.');
        if (!Number.isInteger(openLevels) || openLevels < 0 || openLevels > by.length) throw new RangeError(`A grid of ${by.length} levels opens 0 to ${by.length} of them, not ${openLevels}.`);
        this.by = Object.freeze([...by]);
        this.openLevels = openLevels;
        const paths = new Map<string, readonly BoardValue[]>();
        for (const path of toggled) {
            if (path.length === 0 || path.length > by.length) throw new RangeError(`A group is named by 1 to ${by.length} values, and ${path.length} are given.`);
            const key = tupleKey(path);
            if (!paths.has(key)) paths.set(key, Object.freeze([...path]));
        }
        this.toggled = Object.freeze([...paths.values()]);
        Object.freeze(this);
    }
}

/** A grid's part of a Board Diff: the View State it is shown under, the columns the user hid, which the View State leaves out
 * — so that a column the Board adds later is shown, not taken for one hidden — and the groups the user opened or closed. */
export class BoardGridChange {
    /** The columns shown, their order, widths and pinning, and the sort and the filter. */
    readonly viewState: GridViewState;
    /** The columns the user hid, in the order of their names. */
    readonly hidden: readonly string[];
    /** The kinds of the columns its filter reads and of those its groups are by, as the input declared them when they were set,
     * so a filter on a column declared another kind since is dropped, not laid over it. A filter's where they are not known are
     * left out, which checks nothing. */
    readonly kinds: BoardColumnKinds;
    /** The groups the user opened or closed, or undefined where every group stands as the Board has it (ADR-0801). */
    readonly groups: BoardGridGroups | undefined;

    /** A grid's part. A column both shown and hidden, and a column of `groups` whose kind `kinds` does not say, by which its
     * values are read, are refused with a `TypeError`, and so is one pinned at the trailing
     * edge, which a Board's view does not hold (ADR-0857). */
    constructor(viewState: GridViewState, hidden: Iterable<string>, kinds: BoardColumnKinds = new Map(), groups?: BoardGridGroups) {
        this.viewState = viewState;
        this.hidden = Object.freeze(ordinal(new Set(hidden)));
        const both = this.hidden.find(column => viewState.columns.some(shown => shown.column === column));
        if (both !== undefined) throw new TypeError(`Column '${both}' is both shown and hidden.`);
        if (viewState.pinnedTrailingColumnCount > 0) throw new TypeError("A Board's grid pins no column at the trailing edge (ADR-0857).");
        this.kinds = new Map(kinds);
        const unknown = groups?.by.find(column => !kinds.has(column));
        if (unknown !== undefined) throw new TypeError(`The groups are by column '${unknown}', whose kind is not given.`);
        this.groups = groups;
        Object.freeze(this);
    }
}

/** A pivot's part of a Board Diff: the layout the user made, and the kinds of the fields it places, as the input
 * declared them then. */
export class BoardPivotChange {
    /** The layout. */
    readonly layout: PivotLayout;
    /** The kinds of the fields it places, as declared when it was made; empty where they are not known. */
    readonly kinds: BoardColumnKinds;

    /** A pivot's part. */
    constructor(layout: PivotLayout, kinds: BoardColumnKinds = new Map()) {
        this.layout = layout;
        this.kinds = new Map(kinds);
        Object.freeze(this);
    }
}

/** A chart's part of a Board Diff (ADR-0272), in the data's terms. */
export class BoardChartChange {
    /** The keys of the series hidden, in order. */
    readonly hiddenSeries: readonly string[];
    /**
     * The range the user made of the chart's, or undefined while it stands where the Board opens it: at the whole, or at the period its axis `shows` (ADR-0939). An
     * empty range is the whole, of a chart that opens at a period. One that says a period says no ends beside it: they are counted from the data it is laid over.
     */
    readonly range: ChartRange | undefined;
    /** The axis the user switched to, or undefined for the declared one. */
    readonly scale: AxisScale | undefined;
    /** The names of the positions gone into, outermost first (ADR-0937); none at the chart's top. */
    readonly opened: readonly string[];
    /** What the user drew (ADR-0966): those of the Board's Sketches they changed, each by its identity `s1`, `s2`… in the order its spec writes them, then their own. */
    readonly sketches: readonly Sketch[];
    /** The identities of the Board's Sketches the user took off. */
    readonly sketchesRemoved: readonly string[];

    /** A chart's part: the series hidden, the range narrowed to, the axis switched to, the names gone into, and what the user drew and took off. */
    constructor(hiddenSeries: Iterable<string>, range?: ChartRange, scale?: AxisScale, opened: readonly string[] = [], sketches: Iterable<Sketch> = [], sketchesRemoved: Iterable<string> = []) {
        this.hiddenSeries = Object.freeze(ordinal(new Set(hiddenSeries)));
        this.range = range === undefined ? undefined : periodAlone(range);
        this.scale = scale;
        this.opened = Object.freeze([...opened]);
        const drawn = orderedSketches(sketches, sketchesRemoved);
        this.sketches = drawn.sketches;
        this.sketchesRemoved = drawn.removed;
        Object.freeze(this);
    }

    /** Whether the part changes nothing. */
    get isNone(): boolean {
        return this.hiddenSeries.length === 0 && this.range === undefined && this.scale === undefined && this.opened.length === 0
            && this.sketches.length === 0 && this.sketchesRemoved.length === 0;
    }
}

/** A sheet's part of a Board Diff (ADR-0800): the Workbook as the Board wrote it when the user changed it, and as the user
 * left it. Over a Board that writes the sheet otherwise, each cell is merged (ADR-0804). */
export class BoardSheetChange {
    /** The Workbook Document the Board wrote. */
    readonly written: WorkbookDocument;
    /** The Workbook Document as the user left it. */
    readonly workbook: WorkbookDocument;
    /** Whether the user moved cells, inserting, deleting or sorting rows or columns, or renamed a Sheet: an address then names
     * other cells in the two documents, so the part is laid only over a Board that writes the same sheet. */
    readonly moved: boolean;

    /** A sheet's part. */
    constructor(written: WorkbookDocument, workbook: WorkbookDocument, moved = false) {
        this.written = written;
        this.workbook = workbook;
        this.moved = moved;
        Object.freeze(this);
    }
}

/** What the user filled in of one row (ADR-0806). */
export interface BoardEnteredRow {
    /** The row's values in the key's columns, in its order. */
    readonly key: readonly BoardValue[];
    /** What was written, by the Entered Column; none of them a Blank, which is a column left out. */
    readonly values: ReadonlyMap<string, Exclude<BoardValue, null>>;
}

/** What an AI answered of one row, for an AI Column (ADR-0893). */
export interface BoardAnswer {
    /** The row's values in the key's columns, in its order. */
    readonly key: readonly BoardValue[];
    /** The value, of the column's kind; `null` where the AI said that the row does not tell. */
    readonly value: BoardValue;
    /** A digest of the question and of the values the row was read by: the answer is dropped once either has moved. */
    readonly of: string;
}

/** An input's part of a Board Diff (ADR-0806): what the user filled in of its rows, each known by its key, and what an AI answered. */
export class BoardEnteredChange {
    /** The columns of the key, as the input declared them then. */
    readonly key: readonly string[];
    /** The kinds of the key's columns and of those filled in, as the input declared them then. */
    readonly kinds: BoardColumnKinds;
    /** The rows filled in. */
    readonly rows: readonly BoardEnteredRow[];
    /** What an AI answered, by its AI Column (ADR-0893); a column with no answer is left out. */
    readonly answered: ReadonlyMap<string, readonly BoardAnswer[]>;

    /** An input's part. A key of no column, a row whose key has another number of values, two rows with one key, a row with
     * nothing filled in and a column whose kind `kinds` does not say are refused with a `TypeError`. */
    constructor(key: readonly string[], kinds: BoardColumnKinds, rows: Iterable<BoardEnteredRow>, answered: ReadonlyMap<string, readonly BoardAnswer[]> = new Map()) {
        if (key.length === 0) throw new TypeError('A key names one column at least.');
        this.key = Object.freeze([...key]);
        this.kinds = new Map(kinds);
        const met = new Set<string>();
        this.rows = Object.freeze([...rows].map(row => {
            if (row.key.length !== key.length) throw new TypeError(`A row's key holds ${key.length} values, and ${row.key.length} are given.`);
            const text = tupleKey(row.key);
            if (met.has(text)) throw new TypeError('Two rows filled in have one key.');
            met.add(text);
            if (row.values.size === 0) throw new TypeError('A row filled in holds one value at least.');
            const unknown = [...key, ...row.values.keys()].find(column => !kinds.has(column));
            if (unknown !== undefined) throw new TypeError(`The kind of column '${unknown}' is not given.`);
            return Object.freeze({ key: Object.freeze([...row.key]), values: new Map(row.values) });
        }));
        this.answered = new Map([...answered].filter(([, answers]) => answers.length > 0).map(([column, answers]) => {
            if (!kinds.has(column)) throw new TypeError(`The kind of column '${column}' is not given.`);
            const of = new Set<string>();
            return [column, Object.freeze(answers.map(({ key: own, value, of: digest }) => {
                if (own.length !== key.length) throw new TypeError(`A row's key holds ${key.length} values, and ${own.length} are given.`);
                if (of.has(tupleKey(own))) throw new TypeError(`Two answers in column '${column}' have one key.`);
                of.add(tupleKey(own));
                return Object.freeze({ key: Object.freeze([...own]), value, of: digest });
            }))];
        }));
        Object.freeze(this);
    }
}

/** @internal A range that says a period, without where that began in the data it was raised over (ADR-0939); any other as it is. */
export function periodAlone(range: ChartRange): ChartRange {
    return Object.freeze(range.period === undefined ? { ...range } : Object.fromEntries(Object.entries(range).filter(([key]) => key !== 'from' && key !== 'to')));
}

const isWhole = (range: ChartRange | undefined): boolean => range === undefined || rangeKeys.every(key => !Object.hasOwn(range, key));

/** @internal What a chart's part says of the range shown, where the chart opens at `shows`: nothing where it stands there, and an empty one for the whole of a chart
 * that opens at a period (ADR-0939). */
export function rangeSaid(range: ChartRange | undefined, shows: ChartPeriod | undefined): ChartRange | undefined {
    if (range === undefined || isWhole(range)) return shows === undefined ? undefined : {};
    return shows !== undefined && range.period === shows && range.yFrom === undefined && range.yTo === undefined ? undefined : range;
}

/** @internal The range a chart that opens at `shows` is drawn at under a part that says `said`; undefined for the whole. */
export function rangeShown(said: ChartRange | undefined, shows: ChartPeriod | undefined): ChartRange | undefined {
    if (said === undefined) return shows === undefined ? undefined : Object.freeze({ period: shows });
    return isWhole(said) ? undefined : said;
}

/** The parts of a Board Diff, each keyed by its view's id; a view has one part at most. */
export interface BoardDiffParts {
    /** The grids' parts. */
    readonly grids?: ReadonlyMap<string, BoardGridChange>;
    /** The pivots' parts. */
    readonly pivots?: ReadonlyMap<string, BoardPivotChange>;
    /** The charts' parts. */
    readonly charts?: ReadonlyMap<string, BoardChartChange>;
    /** The sheets' parts. */
    readonly sheets?: ReadonlyMap<string, BoardSheetChange>;
    /** What the user filled in of each input (ADR-0806), by the input's name. */
    readonly inputs?: ReadonlyMap<string, BoardEnteredChange>;
}

/** A Board Diff laid against a Board ({@link BoardDiff.fitTo}). */
export interface BoardDiffReading {
    /** The parts that still fit. */
    readonly diff: BoardDiff;
    /** One sentence per part, or part of one, that no longer fits, naming its path. */
    readonly dropped: readonly string[];
}

/**
 * What the user changed in a running Board (ADR-0340, Q7), one part per view that differs from what the Board writes:
 * a grid's View State, the columns hidden from it and the groups opened or closed in it (ADR-0801), a pivot's layout, a chart's hidden series, range and axis
 * (ADR-0272), and a sheet's Workbook Document (ADR-0800); and what the user filled in of each input's rows (ADR-0806). Running a Board never rewrites it; the host may keep this per user ({@link BoardDiff.toJson}), read it
 * back ({@link BoardDiff.read}) and lay it over the Board next time ({@link BoardDiff.fitTo}). Making it the default
 * is writing a new Board.
 */
export class BoardDiff {
    /** The version this writer writes and the only one this reader reads. */
    static readonly version = 1;
    /** A Diff of nothing: the Board as it is written. */
    static readonly empty = new BoardDiff({});

    /** The grids' parts, by view id. */
    readonly grids: ReadonlyMap<string, BoardGridChange>;
    /** The pivots' parts, by view id. */
    readonly pivots: ReadonlyMap<string, BoardPivotChange>;
    /** The charts' parts, by view id. */
    readonly charts: ReadonlyMap<string, BoardChartChange>;
    /** The sheets' parts, by view id. */
    readonly sheets: ReadonlyMap<string, BoardSheetChange>;
    /** What the user filled in, by the input's name (ADR-0806). */
    readonly inputs: ReadonlyMap<string, BoardEnteredChange>;

    /** A Diff of these parts. A view with more than one part is refused with a `TypeError`. */
    constructor(parts: BoardDiffParts) {
        this.grids = new Map(parts.grids);
        this.pivots = new Map(parts.pivots);
        this.charts = new Map(parts.charts);
        this.sheets = new Map(parts.sheets);
        this.inputs = new Map([...(parts.inputs === undefined ? [] : parts.inputs)].filter(([, change]) => change.rows.length > 0 || change.answered.size > 0));
        const named = new Set<string>();
        for (const id of this.#ids()) {
            if (named.has(id)) throw new TypeError(`View '${id}' has more than one part; a view is one of grid, pivot, chart and sheet.`);
            named.add(id);
        }
        Object.freeze(this);
    }

    /** Whether the user changed nothing. */
    get isEmpty(): boolean {
        return this.grids.size === 0 && this.pivots.size === 0 && this.charts.size === 0 && this.sheets.size === 0 && this.inputs.size === 0;
    }

    /** Whether the user changed view `id`. */
    has(id: string): boolean {
        return this.grids.has(id) || this.pivots.has(id) || this.charts.has(id) || this.sheets.has(id);
    }

    #ids(): string[] {
        return [...this.grids.keys(), ...this.pivots.keys(), ...this.charts.keys(), ...this.sheets.keys()];
    }

    /**
     * The Diff as JSON, byte for byte as ExBoard writes it, its views in the order of their ids:
     * `{"version":1,"views":{"blotter":{"grid":{"viewState":{…},"hidden":[…],"kinds":{"pnl":"decimal"}}},…}}`. A grid's
     * View State is the core's View State JSON, a pivot's layout the Pivot Layout's and a sheet's `written` and `workbook`
     * are Workbook Documents, each with its own version;
     * `kinds` are the kinds the input declared the columns a part depends on as, when it was made. A grid whose groups the
     * user opened or closed has `"groups":{"by":["desk","trader"],"toggled":[["Rates","Ann"],["FX"]]}` after them, its
     * values written as an output's are ({@link BoardOutput.toJson}), with `openLevels` where the Board opens a level. What the
     * user filled in stands after the views, `"inputs":{"breaks":{"key":["id"],"kinds":{…},"rows":[{"key":["B-7"],"values":{"decision":"Approve"}}]}}`,
     * where anything is.
     */
    toJson(): string {
        const ids = ordinal(this.#ids());
        const views = ids.map(id => `${jsonStringText(id)}:${this.#part(id)}`);
        const inputs = ordinal([...this.inputs.keys()]).map(name => `${jsonStringText(name)}:${enteredJson(present(this.inputs, name))}`);
        return `{"version":${BoardDiff.version},"views":{${views.join(',')}}${inputs.length === 0 ? '' : `,"inputs":{${inputs.join(',')}}`}}`;
    }

    #part(id: string): string {
        const grid = this.grids.get(id);
        if (grid !== undefined) {
            return `{"grid":{"viewState":${writeGridViewStateJson(grid.viewState)},"hidden":${strings(grid.hidden)},"kinds":${kindsJson(grid.kinds)}`
                + `${grid.groups === undefined ? '' : `,"groups":${groupsJson(grid.groups, grid.kinds)}`}}}`;
        }
        const pivot = this.pivots.get(id);
        if (pivot !== undefined) {
            // The Pivot Layout's own writer, its strings written again as ExBoard writes them.
            return `{"pivot":{"layout":${writeJsonText(readJsonText(writePivotLayoutJson(pivot.layout)))},"kinds":${kindsJson(pivot.kinds)}}}`;
        }
        const sheet = this.sheets.get(id);
        if (sheet !== undefined) return `{"sheet":{"written":${workbookJson(sheet.written)},"workbook":${workbookJson(sheet.workbook)}${sheet.moved ? ',"moved":true' : ''}}}`;
        const chart = this.charts.get(id);
        if (chart === undefined) throw new Error(`Internal: view '${id}' has no part.`);
        const written = [`"hidden":${strings(chart.hiddenSeries)}`];
        const { range } = chart;
        if (range !== undefined) {
            const ends = endKeys.flatMap(key => {
                const end = range[key];
                return end === undefined ? [] : [`${jsonStringText(key)}:${jsonDoubleText(end)}`];
            });
            written.push(`"range":{${[...(range.period === undefined ? [] : [`"period":${jsonStringText(range.period)}`]), ...ends].join(',')}}`);
        }
        if (chart.scale !== undefined) written.push(`"scale":${jsonStringText(chart.scale)}`);
        if (chart.opened.length > 0) written.push(`"opened":${strings(chart.opened)}`);
        if (chart.sketches.length > 0) written.push(`"sketches":${sketchesJson(chart.sketches)}`);
        if (chart.sketchesRemoved.length > 0) written.push(`"sketchesRemoved":${strings(chart.sketchesRemoved)}`);
        return `{"chart":{${written.join(',')}}}`;
    }

    /** Whether `other` holds the same parts: what {@link BoardDiff.toJson} writes is the same. */
    sameAs(other: BoardDiff | undefined): boolean {
        return other !== undefined && (other === this || other.toJson() === this.toJson());
    }

    /**
     * The Diff `json` holds, as {@link BoardDiff.toJson} wrote it. It is not yet laid against a Board:
     * {@link BoardDiff.fitTo} does that, and says what no longer fits. Refused, with a
     * {@link @ex-grid/data#BoardRefusedError} naming the path as a Board's refusal does: text that is not JSON, a
     * version other than {@link BoardDiff.version}, a member it does not have, a view that is not one of grid, pivot,
     * chart and sheet, a column both shown and hidden, a group named by no value of its columns' kinds, or a part its own
     * reader refuses.
     */
    static read(json: string): BoardDiff {
        let root: JsonValue;
        try {
            root = readJsonText(json);
        } catch (error) {
            if (!(error instanceof JsonTextError)) throw error;
            throw new BoardRefusedError('', `A Board Diff is JSON: ${error.message}`, { cause: error });
        }
        if (!isJsonObject(root)) throw new BoardRefusedError('', 'A Board Diff is an object.');
        members(root, rootKeys, '', 'A Board Diff');
        const version = jsonMember(root, 'version');
        const number = version instanceof JsonNumber ? version.int32 : undefined;
        if (number === undefined) throw new BoardRefusedError('version', `A Board Diff names its version; this reader reads version ${BoardDiff.version}.`);
        if (number !== BoardDiff.version) {
            throw new BoardRefusedError('version', `Version ${number} is not one this reader reads; it reads version ${BoardDiff.version}.`);
        }
        const views = jsonMember(root, 'views');
        if (!isJsonObject(views)) throw new BoardRefusedError('views', "A Board Diff holds its views' parts in 'views', an object keyed by view id.");

        const grids = new Map<string, BoardGridChange>();
        const pivots = new Map<string, BoardPivotChange>();
        const charts = new Map<string, BoardChartChange>();
        const sheets = new Map<string, BoardSheetChange>();
        for (const id of jsonMemberNames(views)) {
            const part = jsonMember(views, id);
            const names = isJsonObject(part) ? jsonMemberNames(part) : [];
            const kind = partKinds.find(k => names.length === 1 && names[0] === k);
            if (!isJsonObject(part) || kind === undefined) {
                throw new BoardRefusedError(`views.${id}`, `View '${id}''s part is an object holding one of grid, pivot, chart and sheet.`);
            }
            const path = `views.${id}.${kind}`;
            const inner = jsonMember(part, kind);
            switch (kind) {
                case 'grid': grids.set(id, readGrid(inner, path)); break;
                case 'pivot': pivots.set(id, readPivot(inner, path)); break;
                case 'chart': charts.set(id, readChart(inner, path)); break;
                case 'sheet': sheets.set(id, readSheet(inner, path)); break;
                default: throw new Error(`Internal: ${String(kind satisfies never)} is not a kind of view.`);
            }
        }
        const inputs = new Map<string, BoardEnteredChange>();
        const entered = jsonMember(root, 'inputs');
        if (entered !== undefined) {
            if (!isJsonObject(entered)) throw new BoardRefusedError('inputs', "What the user filled in stands in 'inputs', an object keyed by input.");
            for (const name of jsonMemberNames(entered)) inputs.set(name, readEntered(jsonMember(entered, name), `inputs.${name}`));
        }
        return new BoardDiff({ grids, pivots, charts, sheets, inputs });
    }

    /**
     * This Diff laid against `board`: each part kept where it still fits, and what does not dropped by name, never
     * applied to something else (spine rule 1). A part of a view the Board no longer has, or no longer has of that
     * kind, is dropped; so is a column, a sort level or a column's filter on a column the grid no longer shows, a filter
     * set on a column declared another kind since, and a pivot layout placing a field its input no longer declares, or
     * declares another kind, and each cell of a sheet the Board now writes otherwise too, or beside other labels
     * (ADR-0804), and the groups opened or
     * closed in a grid the Board groups by other columns, or by them to other levels; a group the data no longer has is kept,
     * and matches nothing until it comes back. A column the grid shows that the part neither shows nor hides — one the Board has added
     * since — is shown, last. What the user filled in of an input the Board no longer declares, or whose rows it names by another
     * key, is dropped, as is a column no longer filled in, one of another kind, and a text no longer among its choices
     * (ADR-0806). A part that comes to what the Board writes is left out.
     */
    fitTo(board: BoardReading): BoardDiffReading {
        const dropped: string[] = [];
        const grids = new Map<string, BoardGridChange>();
        const pivots = new Map<string, BoardPivotChange>();
        const charts = new Map<string, BoardChartChange>();
        const sheets = new Map<string, BoardSheetChange>();
        for (const [id, change] of this.grids) {
            const view = viewOf(board, id, 'grid', dropped);
            if (view?.kind !== 'grid') continue;
            const fitted = fitGrid(view, change, dropped);
            if (fitted !== undefined) grids.set(id, fitted);
        }
        for (const [id, change] of this.pivots) {
            const view = viewOf(board, id, 'pivot', dropped);
            if (view?.kind !== 'pivot') continue;
            const declared = declaredInput(board, view.input).shape;
            const misfit = pivotMisfit(change, declared, view.input);
            if (misfit !== undefined) dropped.push(`views.${id}.pivot: ${misfit}`);
            else if (writePivotLayoutJson(change.layout) !== writePivotLayoutJson(view.layout)) {
                pivots.set(id, new BoardPivotChange(change.layout, kindsOf(declared, placed(change.layout))));
            }
        }
        for (const [id, change] of this.charts) {
            const view = viewOf(board, id, 'chart', dropped);
            if (view?.kind === 'pivotChart') {
                // A pivot's chart opens into nothing (ADR-0895), and nothing is drawn on it (ADR-0966).
                if (change.sketches.length > 0) dropped.push(`views.${id}.chart.sketches: the chart is a pivot's now, whose positions move with its layout, so what the user had drawn on it is dropped.`);
                const fitted = new BoardChartChange(change.hiddenSeries, change.range, change.scale, change.opened);
                if (!fitted.isNone) charts.set(id, fitted);
            }
            if (view?.kind !== 'chart') continue;
            if (view.isSurface) {
                dropped.push(`views.${id}.chart: the chart is a 3D surface now, which has none of what the user had changed in it.`);
                continue;
            }
            const { length } = drillOf(view.spec);
            const fits = change.opened.length <= length;
            if (!fits) dropped.push(`views.${id}.chart.opened: the chart opens into ${count(length, 'column')}, and the user had gone into ${change.opened.join(' › ')}.`);
            // The range is of the positions that stood there (ADR-0937), so it goes with them.
            let range = fits ? change.range : undefined;
            if (range?.period !== undefined && view.axis !== 'dates') {
                dropped.push(`views.${id}.chart.range: the chart's axis places no dates, and the user's range, ${range.period}, is counted back over them.`);
                range = undefined;
            }
            const drawn = sketchesFitted(board, view, change, dropped);
            const fitted = new BoardChartChange(change.hiddenSeries, range === undefined ? undefined : rangeSaid(range, view.shows), change.scale, fits ? change.opened : [], drawn.sketches, drawn.removed);
            if (!fitted.isNone) charts.set(id, fitted);
        }
        for (const [id, change] of this.sheets) {
            const view = viewOf(board, id, 'sheet', dropped);
            if (view?.kind !== 'sheet') continue;
            const laid = sheetOver(board, view, change);
            if (laid === undefined) dropped.push(`views.${id}.sheet: the Board writes this sheet anew, and the user had moved cells of it, so what the user changed in it is dropped.`);
            else {
                if (laid.conflicts.length > 0) dropped.push(`views.${id}.sheet: ${sayConflicts(laid.change, change.workbook, laid.conflicts)}; what the Board writes is shown.`);
                if (!sameWorkbook(laid.change.workbook, laid.change.written)) sheets.set(id, laid.change);
            }
        }
        const inputs = new Map<string, BoardEnteredChange>();
        for (const [name, change] of this.inputs) {
            const input = board.inputs.find(one => one.name === name);
            if (input === undefined) {
                if (change.rows.length > 0) dropped.push(`inputs.${name}: the Board no longer declares input '${name}', which the user filled in ${count(change.rows.length, 'row')} of.`);
                if (change.answered.size > 0) dropped.push(`inputs.${name}: the Board no longer declares input '${name}', of which an AI answered ${sayAnswers(change)}.`);
                continue;
            }
            const fitted = fitEntered(input, change, dropped);
            if (fitted !== undefined) inputs.set(name, fitted);
        }
        return Object.freeze({ diff: new BoardDiff({ grids, pivots, charts, sheets, inputs }), dropped: Object.freeze(dropped) });
    }

    /**
     * This Diff, made on the Board `drawn`, laid against `board`, the Board sent since (ADR-0722): each part `board` sets
     * differently from `drawn` is the Board's newer word and drops the user's change to it — a grid's sorts, its filter,
     * its columns' order, a column's width or pin, the groups opened or closed; a pivot's layout; a chart's range, scale and what was gone into, when its axis changed, and what the user did to a Sketch the Board now writes otherwise (ADR-0966) —
     * and every other part is kept. A part dropped where the user had changed it is named; one where the user had not is
     * the Board's own and goes unsaid. A sheet's part is merged cell by cell by {@link BoardDiff.fitTo}, which needs no Board drawn: the part holds what it was made on (ADR-0804). What no longer fits `board` at all is {@link BoardDiff.fitTo}'s, laid after this.
     */
    since(drawn: BoardReading, board: BoardReading): BoardDiffReading {
        const dropped: string[] = [];
        const grids = new Map<string, BoardGridChange>();
        const pivots = new Map<string, BoardPivotChange>();
        const charts = new Map<string, BoardChartChange>();
        const sheets = this.sheets;
        for (const [id, change] of this.grids) {
            const was = drawn.views.find(view => view.id === id);
            const now = board.views.find(view => view.id === id);
            grids.set(id, was?.kind === 'grid' && now?.kind === 'grid' ? gridSince(id, change, was.grid, now.grid, dropped) : change);
        }
        for (const [id, change] of this.pivots) {
            const was = drawn.views.find(view => view.id === id);
            const now = board.views.find(view => view.id === id);
            if (was?.kind === 'pivot' && now?.kind === 'pivot' && writePivotLayoutJson(was.layout) !== writePivotLayoutJson(now.layout)) {
                if (writePivotLayoutJson(change.layout) !== writePivotLayoutJson(was.layout)) dropped.push(`views.${id}.pivot.layout: the Board lays this pivot out anew.`);
            } else pivots.set(id, change);
        }
        for (const [id, change] of this.charts) {
            const was = drawn.views.find(view => view.id === id);
            const now = board.views.find(view => view.id === id);
            const [before, after] = [was === undefined ? undefined : axisOf(drawn, was), now === undefined ? undefined : axisOf(board, now)];
            // A chart that is a 3D surface now has none of it, which `fitTo` says once (ADR-0965).
            if (before === undefined || after === undefined || (now?.kind === 'chart' && now.isSurface)) {
                charts.set(id, change);
                continue;
            }
            const { sketches, removed } = was?.kind === 'chart' && now?.kind === 'chart' ? sketchesUnder(was, now, change, dropped) : { sketches: change.sketches, removed: change.sketchesRemoved };
            let { range, scale, opened } = change;
            if (before !== after && !new BoardChartChange([], range, scale, opened).isNone) {
                dropped.push(`views.${id}.chart.axis: the Board sets this chart's axis anew, so the range and the scale the user chose${change.opened.length === 0 ? '' : ', and what they had gone into,'} are dropped.`);
                [range, scale, opened] = [undefined, undefined, []];
            } else if (change.opened.length > 0 && was?.kind === 'chart' && now?.kind === 'chart' && acrossOf(was) !== acrossOf(now)) {
                dropped.push(`views.${id}.chart.opened: the Board stands this chart's series at other columns, so what the user had gone into is dropped.`);
                [range, opened] = [undefined, []];
            }
            charts.set(id, new BoardChartChange(change.hiddenSeries, range, scale, opened, sketches, removed));
        }
        return Object.freeze({ diff: new BoardDiff({ grids, pivots, charts, sheets, inputs: this.inputs }), dropped: Object.freeze(dropped) });
    }

    /** This Diff without the parts of the views and the inputs `ids` names: what the user changed or filled in there is dropped, as
     * a call's `reset` asks (ADR-0722, ADR-0806). */
    without(ids: Iterable<string>): BoardDiff {
        const gone = new Set(ids);
        const kept = <T>(parts: ReadonlyMap<string, T>) => new Map([...parts].filter(([id]) => !gone.has(id)));
        return new BoardDiff({ grids: kept(this.grids), pivots: kept(this.pivots), charts: kept(this.charts), sheets: kept(this.sheets), inputs: kept(this.inputs) });
    }
}

// What the user filled in of `input`, as far as it still takes it; undefined where nothing of it does.
function fitEntered(input: BoardInput, change: BoardEnteredChange, dropped: string[]): BoardEnteredChange | undefined {
    const path = `inputs.${input.name}`;
    const { key, entered } = input;
    if (key.length !== change.key.length || key.some((name, i) => change.key[i] !== name || input.column(name)?.kind !== change.kinds.get(name))) {
        if (change.rows.length > 0) {
            dropped.push(entered.length === 0 ? `${path}: the user fills in no column of input '${input.name}' now, and had filled in ${count(change.rows.length, 'row')}.`
                : `${path}: the Board names the rows of input '${input.name}' by another key, so what the user filled in of ${count(change.rows.length, 'row')} is dropped.`);
        }
        if (change.answered.size > 0) dropped.push(`${path}: the rows of input '${input.name}' are named by another key now, or by none, so what an AI answered of ${sayAnswers(change)} is dropped.`);
        return undefined;
    }
    const taken = new Set<string>();
    for (const column of ordinal(new Set(change.rows.flatMap(row => [...row.values.keys()])))) {
        const now = entered.find(({ name }) => name === column);
        const was = kindAt(change.kinds, column);
        const held = count(change.rows.filter(row => row.values.has(column)).length, 'row');
        if (now === undefined) dropped.push(`${path}: the user no longer fills in column '${column}', and had in ${held}.`);
        else if (now.kind !== was) dropped.push(`${path}: column '${column}', filled in as ${was} in ${held}, is now ${now.kind}.`);
        else taken.add(column);
    }
    // A text is held to the choices as they are now, and written as they write it.
    const refused = new Map<string, string>();
    const rows = change.rows.flatMap((row): readonly BoardEnteredRow[] => {
        const values = new Map([...row.values].flatMap(([column, value]) => {
            if (!taken.has(column)) return [];
            const choices = entered.find(({ name }) => name === column)?.choices;
            if (choices === undefined) return [[column, value] as const];
            if (typeof value !== 'string') throw new Error(`Internal: column '${column}' has choices and holds no text.`);
            const chosen = choiceOf(choices, value);
            if (chosen === undefined) refused.set(`${column}\u0000${value}`, `${path}: '${value}' is no longer a choice of column '${column}'.`);
            return chosen === undefined ? [] : [[column, chosen] as const];
        }));
        return values.size === 0 ? [] : [{ key: row.key, values }];
    });
    dropped.push(...refused.values());
    // Whether an answer is still to the question the Board asks is known once the data is bound.
    const answered = new Map(ordinal(change.answered.keys()).flatMap(column => {
        const answers = present(change.answered, column);
        const now = entered.find(({ name }) => name === column);
        if (now?.ask !== undefined && now.kind === kindAt(change.kinds, column)) return [[column, answers] as const];
        dropped.push(`${path}: an AI no longer answers column '${column}'${now?.ask === undefined ? '' : ` as ${kindAt(change.kinds, column)}`}, and had in ${count(answers.length, 'row')}.`);
        return [];
    }));
    if (rows.length === 0 && answered.size === 0) return undefined;
    const named = new Set([...key, ...rows.flatMap(row => [...row.values.keys()]), ...answered.keys()]);
    return new BoardEnteredChange(key, new Map([...change.kinds].filter(([column]) => named.has(column))), rows, answered);
}

// The columns an AI answered, each with how many rows: `team in 40 rows`.
function sayAnswers({ answered }: BoardEnteredChange): string {
    return and(ordinal(answered.keys()).map(column => `${column} in ${count(present(answered, column).length, 'row')}`));
}

/** The choice `text` names, without regard to case, or undefined for none of them. */
export function choiceOf(choices: readonly string[], text: string): string | undefined {
    return choices.find(choice => foldCase(choice) === foldCase(text));
}

function present<T>(held: ReadonlyMap<string, T>, name: string): T {
    const value = held.get(name);
    if (value === undefined) throw new Error(`Internal: '${name}' is not held.`);
    return value;
}

function enteredJson({ key, kinds, rows, answered }: BoardEnteredChange): string {
    const written = (value: BoardValue, column: string): string => valueJson(value, kindAt(kinds, column), jsonStringText, jsonDoubleText);
    const lines = rows.map(row => `{"key":[${row.key.map((value, i) => written(value, elementAt(key, i))).join(',')}],`
        + `"values":{${ordinal(row.values.keys()).map(column => `${jsonStringText(column)}:${written(present(row.values, column), column)}`).join(',')}}}`);
    const answers = ordinal(answered.keys()).map(column => `${jsonStringText(column)}:[${present(answered, column).map(answer =>
        `{"key":[${answer.key.map((value, i) => written(value, elementAt(key, i))).join(',')}],"value":${written(answer.value, column)},"of":${jsonStringText(answer.of)}}`).join(',')}]`);
    return `{"key":${strings(key)},"kinds":${kindsJson(kinds)},"rows":[${lines.join(',')}]${answers.length === 0 ? '' : `,"answered":{${answers.join(',')}}`}}`;
}

function readEntered(node: JsonValue | undefined, path: string): BoardEnteredChange {
    if (!isJsonObject(node)) throw new BoardRefusedError(path, "An input's part is an object holding its 'key', its 'kinds' and the 'rows' filled in.");
    members(node, enteredKeys, path, "An input's part");
    const key = texts(jsonMember(node, 'key'), `${path}.key`, enteredKeyList);
    if (key.length === 0) throw new BoardRefusedError(`${path}.key`, enteredKeyList);
    const kinds = readKinds(jsonMember(node, 'kinds'), `${path}.kinds`);
    const of = (column: string, at: string): { readonly name: string; readonly kind: SnapshotKind } => {
        const kind = kinds.get(column);
        if (kind === undefined) throw new BoardRefusedError(at, `The kind of column '${column}' is not said in 'kinds'.`);
        return { name: column, kind };
    };
    const keyed = key.map((column, i) => of(column, `${path}.key[${i}]`));
    const list = jsonMember(node, 'rows');
    if (!isJsonArray(list)) throw new BoardRefusedError(`${path}.rows`, "An input's part lists the rows the user filled in, in 'rows'.");
    const met = new Set<string>();
    return new BoardEnteredChange(key, kinds, list.map((row, r): BoardEnteredRow => {
        const at = `${path}.rows[${r}]`;
        if (!isJsonObject(row)) throw new BoardRefusedError(at, "A row filled in is an object holding its 'key' and its 'values'.");
        members(row, enteredRowKeys, at, 'A row filled in');
        const own = jsonMember(row, 'key');
        if (!isJsonArray(own) || own.length !== key.length) throw new BoardRefusedError(`${at}.key`, `A row's key holds a value for each column of the input's, ${key.length} here.`);
        const tuple = own.map((value, i) => readValue(value, elementAt(keyed, i), `${at}.key[${i}]`));
        if (met.has(tupleKey(tuple))) throw new BoardRefusedError(`${at}.key`, 'Two rows filled in have one key.');
        met.add(tupleKey(tuple));
        const written = jsonMember(row, 'values');
        if (!isJsonObject(written) || jsonMemberNames(written).length === 0) throw new BoardRefusedError(`${at}.values`, "A row filled in holds what was written, by column, in 'values'.");
        const values = new Map(jsonMemberNames(written).map(column => {
            const where = `${at}.values.${column}`;
            const value = readValue(defined(jsonMember(written, column), `column '${column}'`), of(column, where), where);
            if (value === null) throw new BoardRefusedError(where, `Column '${column}' is left out where nothing was written, and never null.`);
            return [column, value] as const;
        }));
        return { key: tuple, values };
    }), readAnswered(jsonMember(node, 'answered'), `${path}.answered`, keyed, of));
}

function readAnswered(node: JsonValue | undefined, path: string, keyed: readonly { readonly name: string; readonly kind: SnapshotKind }[],
    of: (column: string, at: string) => { readonly name: string; readonly kind: SnapshotKind }): ReadonlyMap<string, readonly BoardAnswer[]> {
    if (node === undefined) return new Map();
    if (!isJsonObject(node)) throw new BoardRefusedError(path, "What an AI answered stands in 'answered', an object keyed by column.");
    return new Map(jsonMemberNames(node).map(column => {
        const list = jsonMember(node, column);
        const declared = of(column, `${path}.${column}`);
        if (!isJsonArray(list)) throw new BoardRefusedError(`${path}.${column}`, `What an AI answered in column '${column}' is a list of rows.`);
        const met = new Set<string>();
        return [column, list.map((answer, i): BoardAnswer => {
            const at = `${path}.${column}[${i}]`;
            if (!isJsonObject(answer)) throw new BoardRefusedError(at, "An answer is an object holding its row's 'key', its 'value' and what it is 'of'.");
            members(answer, answerKeys, at, 'An answer');
            const own = jsonMember(answer, 'key');
            if (!isJsonArray(own) || own.length !== keyed.length) throw new BoardRefusedError(`${at}.key`, `A row's key holds a value for each column of the input's, ${keyed.length} here.`);
            const key = own.map((value, k) => readValue(value, elementAt(keyed, k), `${at}.key[${k}]`));
            if (met.has(tupleKey(key))) throw new BoardRefusedError(`${at}.key`, 'Two answers have one key.');
            met.add(tupleKey(key));
            const value = jsonMember(answer, 'value');
            if (value === undefined) throw new BoardRefusedError(`${at}.value`, "An answer holds its 'value', null where the row does not tell.");
            const digest = jsonMember(answer, 'of');
            if (typeof digest !== 'string') throw new BoardRefusedError(`${at}.of`, "An answer says what it is 'of', by a digest.");
            return { key, value: readValue(value, declared, `${at}.value`), of: digest };
        })];
    }));
}

const enteredKeyList = "An input's part names the columns of its key, in 'key'.";

// A grid's part laid against a Board that sets its grid as `now`, where it set it as `was` when the user changed it.
function gridSince(id: string, change: BoardGridChange, drawn: GridViewSpecReading, sent: GridViewSpecReading, dropped: string[]): BoardGridChange {
    const path = `views.${id}.grid`;
    const [was, now] = [drawn.viewState, sent.viewState];
    const state = change.viewState;
    let sorts = state.sorts;
    if (!sameSorts(was.sorts, now.sorts)) {
        if (!sameSorts(state.sorts, was.sorts)) dropped.push(`${path}.sorts: the Board sorts this grid anew.`);
        sorts = now.sorts;
    }
    let filter = state.filter;
    if (!sameGridFilter(was.filter, now.filter)) {
        if (!sameGridFilter(state.filter, was.filter)) dropped.push(`${path}.filter: the Board filters this grid anew.`);
        filter = now.filter;
    }
    const wasColumn = new Map(was.columns.map(column => [column.column, column]));
    const nowColumn = new Map(now.columns.map(column => [column.column, column]));
    let columns = state.columns.map(column => {
        const before = wasColumn.get(column.column);
        const after = nowColumn.get(column.column);
        if (before === undefined || after === undefined) return column;
        let { width, pinned } = column;
        if (!sameWidth(before.width, after.width)) {
            if (!sameWidth(column.width, before.width)) dropped.push(`${path}.columns.${column.column}.width: the Board sets this column's width anew.`);
            width = after.width;
        }
        if (before.pinned !== after.pinned) {
            if (column.pinned !== before.pinned) dropped.push(`${path}.columns.${column.column}.pinned: the Board pins this column anew.`);
            pinned = after.pinned;
        }
        return { column: column.column, width, pinned };
    });
    // The order of the columns both Boards show: one the Board reorders is laid out in its new order.
    const wasNames = new Set(wasColumn.keys());
    const nowNames = new Set(nowColumn.keys());
    if (orderOf(was.columns, nowNames) !== orderOf(now.columns, wasNames)) {
        // The user reordered when the columns they show stand otherwise than the Board drawn stood them.
        const userNames = new Set(columns.map(column => column.column));
        if (orderOf(columns, wasNames, nowNames) !== orderOf(was.columns, nowNames, userNames)) dropped.push(`${path}.columns: the Board orders this grid's columns anew.`);
        // A column the new Board no longer shows goes last, where fitTo drops it by name.
        const byName = new Map(columns.map(column => [column.column, column]));
        columns = [
            ...now.columns.flatMap(column => { const user = byName.get(column.column); return user === undefined ? [] : [user]; }),
            ...columns.filter(column => !nowColumn.has(column.column)),
        ];
    }
    // The pinned columns are the leading ones (ADR-0004): a pin the new order leaves behind a column not pinned is let go.
    let unpinnedSeen = false;
    columns = columns.map(column => {
        if (!column.pinned) {
            unpinnedSeen = true;
            return column;
        }
        if (!unpinnedSeen) return column;
        if (nowColumn.get(column.column)?.pinned !== true) dropped.push(`${path}.columns.${column.column}.pinned: the Board orders the columns anew, and a pinned column stands before every other.`);
        return { ...column, pinned: false };
    });
    const viewState = new GridViewState(filter === undefined ? { columns, sorts } : { columns, sorts, filter });
    let { groups } = change;
    if (groups !== undefined && !sameGroups(drawn, sent)) {
        dropped.push(groupedAnew(path));
        groups = undefined;
    }
    const read = new Set([...(filter === undefined ? [] : Object.keys(filter.columns)), ...(groups === undefined ? [] : groups.by)]);
    return new BoardGridChange(viewState, change.hidden, new Map([...change.kinds].filter(([column]) => read.has(column))), groups);
}

// Whether two grids gather their rows alike: by the same columns, in the same order, and to the same levels.
function sameGroups(a: Pick<GridViewSpecReading, 'groupBy' | 'openLevels'>, b: Pick<GridViewSpecReading, 'groupBy' | 'openLevels'>): boolean {
    return a.openLevels === b.openLevels && a.groupBy.length === b.groupBy.length && a.groupBy.every((column, level) => column === b.groupBy[level]);
}

const groupedAnew = (path: string): string => `${path}.groups: the Board groups this grid anew.`;

// The order of the columns of `list` that every set of `among` names, as one text.
function orderOf(list: readonly ColumnViewState[], ...among: readonly ReadonlySet<string>[]): string {
    return list.filter(column => among.every(names => names.has(column.column))).map(column => column.column).join('\u0000');
}

/** @internal Whether two lists of sort levels are the same, level by level. */
export function sameSorts(a: readonly SortSpec[], b: readonly SortSpec[]): boolean {
    return a.length === b.length && a.every((sort, i) => {
        const other = b[i];
        return other !== undefined && sort.column === other.column && sort.direction === other.direction;
    });
}

function sameWidth(a: ColumnViewState['width'], b: ColumnViewState['width']): boolean {
    return 'px' in a ? 'px' in b && a.px === b.px : !('px' in b);
}

// What a chart's positions are, as text to compare: a Chart Spec's axis, where none is the empty text, or the layout of the pivot
// whose chart it is (ADR-0895); a view that is no chart has none.
function axisOf(board: BoardReading, view: BoardView): string | undefined {
    if (view.kind === 'pivotChart') {
        const pivot = board.views.find(one => one.id === view.chart.pivot);
        if (pivot?.kind !== 'pivot') throw new Error(`Internal: chart '${view.id}' is of no pivot.`);
        return `${view.chart.across} ${writePivotLayoutJson(pivot.layout)}`;
    }
    if (view.kind !== 'chart') return undefined;
    const root = readJsonText(view.spec);
    const axis = isJsonObject(root) ? jsonMember(root, 'axis') : undefined;
    return axis === undefined ? '' : writeJsonText(axis);
}

// The columns a Chart Spec's bars open into, in order (ADR-0937): its reader has read them.
function drillOf(spec: string): readonly JsonValue[] {
    const root = readJsonText(spec);
    const axis = isJsonObject(root) ? jsonMember(root, 'axis') : undefined;
    const drill = isJsonObject(axis) ? jsonMember(axis, 'drill') : undefined;
    return isJsonArray(drill) ? drill : [];
}

// What a chart's part says is drawn, as far as `view` still takes it (ADR-0966).
function sketchesFitted(board: BoardReading, view: BoardChartView, change: BoardChartChange, dropped: string[]): SketchesChange {
    const drawn = { sketches: change.sketches, removed: change.sketchesRemoved };
    if (drawn.sketches.length === 0 && drawn.removed.length === 0) return drawn;
    const path = `views.${view.id}.chart.sketches`;
    const written = writtenSketches(view.spec);
    if (!written.isDrawnOn) {
        const refusal = drawingRefusal(view.spec, name => declaredInput(board, name).shape);
        if (refusal !== undefined) {
            if (drawn.sketches.length > 0) dropped.push(`${path}: what the user had drawn on the chart is dropped, since ${refusal}`);
            return { sketches: [], removed: [] };
        }
    }
    const { change: within, dropped: gone } = sketchesWithin(drawn, written.texts.length);
    if (gone > 0) dropped.push(`${path}: ${sayDroppedSketches(gone)}`);
    return within;
}

// What a chart's part says is drawn, made on the view `was`, laid on `now` (ADR-0966).
function sketchesUnder(was: BoardChartView, now: BoardChartView, { sketches, sketchesRemoved: removed }: BoardChartChange, dropped: string[]): SketchesChange {
    const drawn = { sketches, removed };
    if (sketches.length === 0 && removed.length === 0) return drawn;
    const path = `views.${now.id}.chart.sketches`;
    if (now.axis !== undefined && was.axis !== now.axis) {
        if (sketches.length > 0) dropped.push(`${path}: the chart's axis is of ${now.axis} now, so what the user had drawn on it is dropped.`);
        return { sketches: [], removed: [] };
    }
    const { change, dropped: gone } = sketchesSince(drawn, writtenSketches(was.spec).texts, writtenSketches(now.spec).texts);
    if (gone > 0) dropped.push(`${path}: ${sayDroppedSketches(gone)}`);
    return change;
}

// The columns a chart's series stand at, as text to compare: a name gone into is of theirs.
const acrossOf = (view: BoardChartView): string => JSON.stringify([...new Set(view.series.map(s => s.x))]);

/** The input's columns a layout reads: its filters, rows, columns and values, in that order, and the Base Fields its
 * values are calculated in (ADR-0780), which it need not place. A Field Group's is the field it groups (ADR-0783). */
export function placed(layout: PivotLayout): readonly string[] {
    const bases = layout.values.flatMap(({ showValuesAs, baseField }) => (baseField === undefined || !pivotTakesBaseField(showValuesAs) ? [] : [baseField]));
    const named = [...layout.filters, ...layout.rows, ...layout.columns].map(field => field.field);
    return [...named.map(name => sourceField(layout, name)), ...layout.values.map(value => value.field), ...bases.map(name => sourceField(layout, name))];
}

/** The kinds `shape` declares `columns` as, leaving out a column it does not declare. */
export function kindsOf(shape: DataShape, columns: Iterable<string>): BoardColumnKinds {
    const found = new Map<string, SnapshotKind>();
    for (const column of columns) {
        const declared = shapeColumn(shape, column);
        if (declared !== undefined) found.set(column, declared.kind);
    }
    return found;
}


function pivotMisfit(change: BoardPivotChange, declared: DataShape, input: string): string | undefined {
    for (const field of new Set(placed(change.layout))) {
        const column = shapeColumn(declared, field);
        if (column === undefined) return `the layout places field '${field}', which input '${input}' no longer declares.`;
        const was = change.kinds.get(field);
        if (was !== undefined && was !== column.kind) {
            return `the layout places field '${field}' as ${was}, which input '${input}' now declares ${column.kind}.`;
        }
    }
    return undefined;
}

function viewOf(board: BoardReading, id: string, kind: BoardView['kind'], dropped: string[]): BoardView | undefined {
    const view = board.views.find(one => one.id === id);
    if (view === undefined) {
        dropped.push(`views.${id}.${kind}: the Board no longer has view '${id}'.`);
        return undefined;
    }
    const now = view.kind === 'pivotChart' ? 'chart' : view.kind;
    if (now !== kind) {
        dropped.push(`views.${id}.${kind}: view '${id}' is now a ${now}, not a ${kind}.`);
        return undefined;
    }
    return view;
}

function fitGrid(view: BoardGridView, change: BoardGridChange, dropped: string[]): BoardGridChange | undefined {
    const path = `views.${view.id}.grid`;
    const declared = new Map(view.grid.columns.map(column => [column.column, column.kind]));
    const state = change.viewState;
    const columns: ColumnViewState[] = [];
    for (const column of state.columns) {
        if (declared.has(column.column)) columns.push(column);
        else dropped.push(`${path}: column '${column.column}' is no longer shown by view '${view.id}'.`);
    }
    const hidden: string[] = [];
    for (const column of change.hidden) {
        if (view.grid.groupBy.includes(column)) {
            // A group's row would stand with no name (ADR-0801).
            dropped.push(`${path}.hidden: the Board groups this grid by column '${column}'.`);
            showAgain(columns, column, view.grid.viewState.columns);
        } else if (declared.has(column)) hidden.push(column);
        else dropped.push(`${path}: column '${column}', hidden, is no longer shown by view '${view.id}'.`);
    }
    const placedColumns = new Set([...columns.map(column => column.column), ...hidden]);
    for (const added of view.grid.viewState.columns) {
        if (!placedColumns.has(added.column)) columns.push({ column: added.column, width: added.width, pinned: false });
    }
    if (columns.length === 0) {
        dropped.push(`${path}: none of the columns it shows is shown by view '${view.id}' now, and a grid shows one at least.`);
        return undefined;
    }
    const sorts: SortSpec[] = [];
    for (const sort of state.sorts) {
        if (declared.has(sort.column)) sorts.push(sort);
        else dropped.push(`${path}: the sort on column '${sort.column}', which view '${view.id}' no longer shows.`);
    }
    const filter = fitFilter(state.filter, change.kinds, declared, path, view.id, dropped);
    const viewState = new GridViewState(filter === undefined ? { columns, sorts } : { columns, sorts, filter });
    const groups = fitGroups(change, view.grid, declared, path, dropped);
    const read = [...(filter === undefined ? [] : Object.keys(filter.columns)), ...(groups === undefined ? [] : groups.by)];
    const fitted = new BoardGridChange(viewState, hidden, new Map(read.map(column => [column, kindAt(declared, column)])), groups);
    return viewState.equals(view.grid.viewState) && hidden.length === 0 && groups === undefined ? undefined : fitted;
}

// The groups the user opened or closed, where the grid is grouped as it was then, by columns of the same kinds: opened means
// closed where the Board opens another number of levels, and a value of another kind names no group.
function fitGroups(
    { groups, kinds }: BoardGridChange, grid: GridViewSpecReading, declared: ReadonlyMap<string, SnapshotKind>, path: string, dropped: string[],
): BoardGridGroups | undefined {
    if (groups === undefined || groups.toggled.length === 0) return undefined;
    if (sameGroups({ groupBy: groups.by, openLevels: groups.openLevels }, grid) && groups.by.every(column => kinds.get(column) === declared.get(column))) return groups;
    dropped.push(groupedAnew(path));
    return undefined;
}

// Puts column `name` back among `columns`, after the nearest one before it in the Board's order, as the Board pins and
// sizes it, but never pinned past one that is not nor left between two that are: the pinned lead.
function showAgain(columns: ColumnViewState[], name: string, declared: readonly ColumnViewState[]): void {
    const at = declared.findIndex(column => column.column === name);
    const own = elementAt(declared, at);
    const before = declared.slice(0, at).map(({ column }) => columns.findIndex(shown => shown.column === column)).filter(position => position >= 0).at(-1);
    const to = before === undefined ? 0 : before + 1;
    const pinned = columns[to]?.pinned === true || (own.pinned && columns.slice(0, to).every(column => column.pinned));
    columns.splice(to, 0, { column: name, width: own.width, pinned });
}

function fitFilter(
    held: GridFilter | undefined, was: BoardColumnKinds, declared: ReadonlyMap<string, SnapshotKind>, path: string, id: string, dropped: string[],
): GridFilter | undefined {
    if (held === undefined) return undefined;
    const kept: Record<string, FilterSpec> = {};
    for (const [column, spec] of Object.entries(held.columns)) {
        const then = was.get(column);
        // A filter's operands are of its column's kind: one set on a column declared another kind then would be laid over
        // a column it no longer reads (spine rule 1).
        if (!declared.has(column)) dropped.push(`${path}: the filter on column '${column}', which view '${id}' no longer shows.`);
        else if (then !== undefined && then !== kindAt(declared, column)) {
            dropped.push(`${path}: the filter on column '${column}', set on ${then}, which the column now is not; it is ${kindAt(declared, column)}.`);
        } else kept[column] = spec;
    }
    if (Object.keys(kept).length === 0 && held.opaque === undefined && held.search === undefined) return undefined;
    return { ...held, columns: kept };
}

function kindAt(declared: ReadonlyMap<string, SnapshotKind>, column: string): SnapshotKind {
    const kind = declared.get(column);
    if (kind === undefined) throw new Error(`Internal: column '${column}' was kept and is not shown.`);
    return kind;
}

function readGrid(node: JsonValue | undefined, path: string): BoardGridChange {
    if (!isJsonObject(node)) throw new BoardRefusedError(path, "A grid's part is an object holding its 'viewState' and its 'hidden' columns.");
    members(node, gridKeys, path, "A grid's part");
    const viewState = jsonMember(node, 'viewState');
    if (!isJsonObject(viewState)) throw new BoardRefusedError(`${path}.viewState`, "A grid's part holds its View State in 'viewState'.");
    let state: GridViewState;
    try {
        // Read against the names it holds itself: whether each is still the grid's is fitTo's, which drops by name what
        // this reader would refuse whole.
        state = readGridViewStateJson(jsonRawText(viewState), namesIn(viewState));
    } catch (error) {
        if (!(error instanceof GridViewStateJsonError)) throw error;
        throw new BoardRefusedError(`${path}.viewState`, error.message, { cause: error });
    }
    const hidden = texts(jsonMember(node, 'hidden'), `${path}.hidden`, "A grid's 'hidden' is a list of column names.");
    const both = hidden.find(column => state.columns.some(shown => shown.column === column));
    if (both !== undefined) throw new BoardRefusedError(`${path}.hidden`, `Column '${both}' is both shown and hidden.`);
    const kinds = readKinds(jsonMember(node, 'kinds'), `${path}.kinds`);
    const groups = jsonMember(node, 'groups');
    return groups === undefined || groups === null ? new BoardGridChange(state, hidden, kinds)
        : new BoardGridChange(state, hidden, kinds, readGroups(groups, kinds, `${path}.groups`));
}

function readGroups(node: JsonValue, kinds: BoardColumnKinds, path: string): BoardGridGroups {
    if (!isJsonObject(node)) throw new BoardRefusedError(path, "A grid's 'groups' is an object: the columns it is grouped 'by', and the groups 'toggled'.");
    members(node, groupKeys, path, "A grid's 'groups'");
    const by = texts(jsonMember(node, 'by'), `${path}.by`, groupedByList);
    if (by.length === 0) throw new BoardRefusedError(`${path}.by`, groupedByList);
    const columns = by.map((column, i) => {
        if (by.indexOf(column) !== i) throw new BoardRefusedError(`${path}.by[${i}]`, `The grid groups by column '${column}' twice.`);
        const kind = kinds.get(column);
        if (kind === undefined) throw new BoardRefusedError(`${path}.by[${i}]`, `The grid groups by column '${column}', whose kind its 'kinds' does not say.`);
        return { name: column, kind };
    });
    // Left out, as a Board leaves it out, it is none.
    const levels = jsonMember(node, 'openLevels');
    const openLevels = levels === undefined || levels === null ? 0 : levels instanceof JsonNumber ? levels.int32 : undefined;
    if (openLevels === undefined || openLevels < 0 || openLevels > by.length) {
        throw new BoardRefusedError(`${path}.openLevels`, `The grid opens a number of its ${by.length} ${by.length === 1 ? 'level' : 'levels'}, 0 to ${by.length}.`);
    }
    const toggled = jsonMember(node, 'toggled');
    if (!isJsonArray(toggled)) throw new BoardRefusedError(`${path}.toggled`, toggledList);
    return new BoardGridGroups(by, openLevels, toggled.map((group, i) => {
        const at = `${path}.toggled[${i}]`;
        if (!isJsonArray(group)) throw new BoardRefusedError(at, toggledList);
        if (group.length === 0 || group.length > by.length) {
            throw new BoardRefusedError(at, `A group's path holds a value for each level down to its own, at most ${by.length}, and this one holds ${group.length}.`);
        }
        return group.map((value, level) => readValue(value, elementAt(columns, level), `${at}[${level}]`));
    }));
}

const groupedByList = "A grid's groups name the columns they are 'by', outermost first.";
const toggledList = "The groups 'toggled' are a list, each the list of its values from the outermost level down.";

// A value written as an output's is, read as a Board Input reads one of its column (ADR-0341).
function readValue(value: JsonValue, column: { readonly name: string; readonly kind: SnapshotKind }, path: string): BoardValue {
    try {
        return valueAt(new BoardInput('groups', [column]).fromJson(`[{${jsonStringText(column.name)}:${jsonRawText(value)}}]`).column(column.name), 0);
    } catch (error) {
        if (!(error instanceof BoardRefusedError)) throw error;
        throw new BoardRefusedError(path, `Column '${column.name}' is ${column.kind}, and this value is not.`, { cause: error });
    }
}

// The column names a View State's JSON writes in its columns, its sorts and its filter.
function namesIn(viewState: JsonObject): Set<string> {
    const names = new Set<string>();
    for (const list of [jsonMember(viewState, 'columns'), jsonMember(viewState, 'sorts')]) {
        if (!isJsonArray(list)) continue;
        for (const item of list) {
            const name = isJsonObject(item) ? jsonMember(item, 'column') : undefined;
            if (typeof name === 'string') names.add(name);
        }
    }
    const filter = jsonMember(viewState, 'filter');
    const filtered = isJsonObject(filter) ? jsonMember(filter, 'columns') : undefined;
    if (isJsonObject(filtered)) for (const name of jsonMemberNames(filtered)) names.add(name);
    return names;
}

function readPivot(node: JsonValue | undefined, path: string): BoardPivotChange {
    if (!isJsonObject(node)) throw new BoardRefusedError(path, "A pivot's part is an object holding its 'layout'.");
    members(node, pivotKeys, path, "A pivot's part");
    const layout = jsonMember(node, 'layout');
    if (!isJsonObject(layout)) throw new BoardRefusedError(`${path}.layout`, "A pivot's part holds its Pivot Layout in 'layout'.");
    let read: PivotLayout;
    try {
        read = readPivotLayoutJson(jsonRawText(layout));
    } catch (error) {
        if (!(error instanceof PivotFormatError || error instanceof PivotVersionError || error instanceof TypeError || error instanceof RangeError)) throw error;
        throw new BoardRefusedError(`${path}.layout`, `The pivot's layout cannot be read: ${error.message}`, { cause: error });
    }
    return new BoardPivotChange(read, readKinds(jsonMember(node, 'kinds'), `${path}.kinds`));
}

function readKinds(node: JsonValue | undefined, path: string): BoardColumnKinds {
    if (node === undefined || node === null) return new Map();
    if (!isJsonObject(node)) throw new BoardRefusedError(path, "A part's 'kinds' is an object naming each column's kind.");
    const read = new Map<string, SnapshotKind>();
    for (const column of jsonMemberNames(node)) {
        const name = jsonMember(node, column);
        const kind = boardKindNames.find(k => k === name);
        if (kind === undefined) throw new BoardRefusedError(`${path}.${column}`, `A column's kind is one of ${boardKindNames.join(', ')}.`);
        read.set(column, kind);
    }
    return read;
}

function readChart(node: JsonValue | undefined, path: string): BoardChartChange {
    if (!isJsonObject(node)) throw new BoardRefusedError(path, "A chart's part is an object.");
    members(node, chartKeys, path, "A chart's part");
    const hidden = texts(jsonMember(node, 'hidden'), `${path}.hidden`, "A chart's 'hidden' is a list of series keys.");
    let range: ChartRange | undefined;
    const rangeNode = jsonMember(node, 'range');
    if (rangeNode !== undefined && rangeNode !== null) {
        if (!isJsonObject(rangeNode)) throw new BoardRefusedError(`${path}.range`, "A chart's range is an object.");
        members(rangeNode, rangeKeys, `${path}.range`, "A chart's range");
        const ends: Partial<Record<(typeof endKeys)[number], number>> = {};
        for (const key of endKeys) {
            const end = jsonMember(rangeNode, key);
            if (end === undefined || end === null) continue;
            const value = end instanceof JsonNumber ? Number(end.raw) : Number.NaN;
            if (!Number.isFinite(value)) throw new BoardRefusedError(`${path}.range.${key}`, "An end of a range is a number in the axis' values.");
            ends[key] = value;
        }
        const period = jsonMember(rangeNode, 'period');
        if (period === undefined || period === null) range = ends;
        else {
            if (typeof period !== 'string' || !isPeriod(period)) throw new BoardRefusedError(`${path}.range.period`, "A range's period is a text such as '3 months' or 'year to date'.");
            for (const key of ['from', 'to'] as const) {
                if (ends[key] !== undefined) throw new BoardRefusedError(`${path}.range.${key}`, "A range that says a period says no 'from' and no 'to': it is counted back from the end of the data.");
            }
            range = { period, ...ends };
        }
    }
    let scale: AxisScale | undefined;
    const scaleNode = jsonMember(node, 'scale');
    if (scaleNode !== undefined && scaleNode !== null) {
        scale = scales.find(known => known === scaleNode);
        if (scale === undefined) throw new BoardRefusedError(`${path}.scale`, `A chart's scale is one of ${scales.join(', ')}.`);
    }
    const opened = texts(jsonMember(node, 'opened'), `${path}.opened`, "A chart's 'opened' is a list of the names gone into, outermost first.");
    const sketches = readSketches(jsonMember(node, 'sketches'), `${path}.sketches`);
    const removed = texts(jsonMember(node, 'sketchesRemoved'), `${path}.sketchesRemoved`, "A chart's 'sketchesRemoved' is a list of the Board's drawings the user took off, each by its id.");
    return new BoardChartChange(hidden, range, scale, opened, sketches, removed);
}

function readSheet(node: JsonValue | undefined, path: string): BoardSheetChange {
    if (!isJsonObject(node)) throw new BoardRefusedError(path, "A sheet's part is an object holding the Workbook Documents 'written' and 'workbook'.");
    members(node, sheetKeys, path, "A sheet's part");
    const [written, workbook] = (['written', 'workbook'] as const).map(name => {
        const document = jsonMember(node, name);
        if (!isJsonObject(document)) throw new BoardRefusedError(`${path}.${name}`, `A sheet's part holds a Workbook Document in '${name}'.`);
        try {
            return WorkbookDocument.fromJson(jsonRawText(document));
        } catch (error) {
            if (!(error instanceof SheetDocumentError)) throw error;
            throw new BoardRefusedError(`${path}.${name}`, error.message, { cause: error });
        }
    });
    if (written === undefined || workbook === undefined) throw new Error('Internal: a sheet\'s part holds two documents.');
    const moved = jsonMember(node, 'moved');
    if (moved !== undefined && typeof moved !== 'boolean') throw new BoardRefusedError(`${path}.moved`, "A sheet's part says whether the user moved cells of it in 'moved', true or false.");
    return new BoardSheetChange(written, workbook, moved === true);
}

// ExSheet's own writer, its strings written again as ExBoard writes them.
function workbookJson(document: WorkbookDocument): string {
    return writeJsonText(readJsonText(document.toJson()));
}

function texts(node: JsonValue | undefined, path: string, message: string): readonly string[] {
    if (node === undefined || node === null) return [];
    if (!isJsonArray(node)) throw new BoardRefusedError(path, message);
    return node.map(item => {
        if (typeof item !== 'string') throw new BoardRefusedError(path, message);
        return item;
    });
}

function kindsJson(kindsHeld: BoardColumnKinds): string {
    return `{${ordinal([...kindsHeld.keys()]).map(column => `${jsonStringText(column)}:${jsonStringText(kindAt(kindsHeld, column))}`).join(',')}}`;
}

function groupsJson({ by, openLevels, toggled }: BoardGridGroups, kinds: BoardColumnKinds): string {
    const paths = toggled.map(path => `[${path.map((value, level) => valueJson(value, kindAt(kinds, elementAt(by, level)), jsonStringText, jsonDoubleText)).join(',')}]`);
    return `{"by":${strings(by)}${openLevels === 0 ? '' : `,"openLevels":${openLevels}`},"toggled":[${paths.join(',')}]}`;
}

function strings(values: readonly string[]): string {
    return `[${values.map(jsonStringText).join(',')}]`;
}

// Sorted by UTF-16 code units, as StringComparer.Ordinal sorts.
function ordinal(values: Iterable<string>): string[] {
    return [...values].toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
