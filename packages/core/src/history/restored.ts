// What a step put back, as a Grid Source says it and as a grid shows it (ADR-0790 section 3).

import { itemAt } from '../must';
import type { QueryColumn } from '../query/columns';
import { selectionRange, type SelectionRange } from '../selection/range';
import { sameValue } from '../source/filters';
import type { GridStepDirection } from './grid-history';

/** One row a step put back: as it stood, and as it stands now. */
export interface GridRestoredRow<Row> {
    /** The row before the step; left out for one the step brought back. */
    readonly before?: Row;
    /** The row now, the object the source holds; left out for one the step took away. */
    readonly after?: Row;
}

/** Neighbouring rows of the result a step put the same columns back in. */
export interface GridRestoredRun {
    /** The position of the first of them in the whole filtered result, under the Sort in force. */
    readonly start: number;
    /** How many rows there are, one or more. */
    readonly count: number;
    /** The columns put back in them, by name, in any order. A grid that does not show one of them says that some of the
     * step is not shown. Left out for rows the step brought back: every column. */
    readonly columns?: readonly string[];
}

/** Where the cells a step put back stand, for a source that knows it: one whose rows are on a server, say. */
export interface GridRestoredCells {
    /** The cells, under the Row Sequence Version of the state that says so. In any order; one named twice is one. */
    readonly runs: readonly GridRestoredRun[];
    /** Whether some of what the step put back is not in the result now: its row filtered out, or in a closed group. */
    readonly hidden: boolean;
}

/** The cells a step put back as a grid shows them: by their places among its columns, top to bottom. */
export interface RestoredRanges {
    readonly ranges: readonly SelectionRange[];
    /** Whether some of what the step put back is shown nowhere. */
    readonly hidden: boolean;
}

/**
 * What the last undo or redo put back (ADR-0790): in a Grid Source's state, a new object for each step, kept until the
 * next. A grid that reads one it has not seen selects the cells, brings the first into view and says so. A source says
 * the rows, and the grid finds the cells, or `cells` where the source knows them.
 */
export interface GridRestored<Row> {
    /** Which way the step went. */
    readonly direction: GridStepDirection;
    /** The rows the step put back; none from a source that says the `cells` instead. */
    readonly rows: readonly GridRestoredRow<Row>[];
    /** Where the cells stand, from a source that knows it; the grid then reads no row. */
    readonly cells?: GridRestoredCells;
    /** Where it took rows out and put nothing else back, the position the first of them stood at: the grid takes the Focus to
     * the row that stands there now, as after a deletion. */
    readonly wentFrom?: number;
}

/** A column as the cells a step put back are found by. */
export interface RestorableColumn<Row> {
    /** The column's value, or `undefined` for one that has none. */
    readonly value: ((row: Row) => unknown) | undefined;
    /** Whether the column declares that it is edited, by some rows or by all. */
    readonly editable: boolean;
}

/**
 * The cells of `rows` a step changed, by where they stand in a Window (ADR-0790 section 3): of the Editable columns the
 * ones whose value differs, so a figure computed from what was put back is not selected beside it; in a row where none
 * does, whatever else differs; and a row that came back, whole.
 */
export function restoredCells<Row>(
    rows: readonly GridRestoredRow<Row>[], columns: readonly RestorableColumn<Row>[], window: readonly Row[], windowStart: number,
): RestoredRanges {
    const standing = new Map<Row, GridRestoredRow<Row>>();
    for (const row of rows) if (row.after !== undefined) standing.set(row.after, row);
    const byColumn = columns.map((): Span[] => []);
    let hidden = false;
    let found = 0;
    for (const [at, row] of window.entries()) {
        const restored = standing.get(row);
        if (restored === undefined) continue;
        found += 1;
        const changed = changedColumns(restored, row, columns);
        if (!changed.includes(true)) hidden = true;
        const span: Span = [windowStart + at, windowStart + at + 1];
        for (const [column, spans] of byColumn.entries()) if (changed[column] === true) spans.push(span);
    }
    return Object.freeze({ ranges: rangesOf(byColumn), hidden: hidden || found < standing.size });
}

/** Which columns a step changed in one row. */
function changedColumns<Row>({ before }: GridRestoredRow<Row>, after: Row, columns: readonly RestorableColumn<Row>[]): readonly boolean[] {
    if (before === undefined) return columns.map(() => true);
    const differs = ({ value }: RestorableColumn<Row>): boolean => value !== undefined && !sameCell(value(before), value(after));
    const edited = columns.map(column => column.editable && differs(column));
    return edited.includes(true) ? edited : columns.map(differs);
}

/**
 * The cells a source said by name (ADR-0790 section 8), by where they stand among `columns`, the names of the grid's own
 * from left to right. A server may say them row by row and in any order; a cell named twice is one, and a column the grid
 * does not show leaves its cells hidden.
 */
export function placedCells({ runs, hidden }: GridRestoredCells, columns: readonly string[]): RestoredRanges {
    const byColumn = new Map(columns.map(name => [name, [] as Span[]]));
    let missing = hidden;
    for (const { start, count, columns: named = columns } of runs) {
        const span: Span = [start, start + count];
        for (const name of named) {
            const spans = byColumn.get(name);
            if (spans === undefined) missing = true;
            else spans.push(span);
        }
    }
    return Object.freeze({ ranges: rangesOf([...byColumn.values()]), hidden: missing });
}

/** Rows from the first to the one past the last. */
type Span = readonly [top: number, end: number];

/** The rows named in each column, left to right, as ranges from top to bottom: in one row neighbouring columns are one
 * range, and one whose row below has the same columns grows. */
function rangesOf(byColumn: readonly (readonly Span[])[]): readonly SelectionRange[] {
    interface Growing { readonly left: number; readonly count: number; readonly top: number; end: number }
    const columns = byColumn.map(spans => ({ spans: joined(spans), at: 0 }));
    // Where the columns with something in them can change: between two of these every row has the same ones.
    const edges = [...new Set(columns.flatMap(({ spans }) => spans.flat()))].toSorted((a, b) => a - b);
    const ranges: Growing[] = [];
    let above = new Map<string, Growing>();
    for (const [i, top] of edges.slice(0, -1).entries()) {
        const end = itemAt(edges, i + 1);
        const now = new Map<string, Growing>();
        let left = 0;
        const close = (right: number): void => {
            if (right === left) return;
            const key = `${String(left)}+${String(right)}`;
            const range = above.get(key) ?? { left, count: right - left, top, end };
            if (range.top === top) ranges.push(range);
            range.end = end;
            now.set(key, range);
        };
        for (const [column, held] of columns.entries()) {
            while (held.at < held.spans.length && itemAt(held.spans, held.at)[1] <= top) held.at += 1;
            if (held.at < held.spans.length && itemAt(held.spans, held.at)[0] <= top) continue;
            close(column);
            left = column + 1;
        }
        close(columns.length);
        above = now;
    }
    return Object.freeze(ranges.map(({ left, count, top, end }) => selectionRange(top, left, end - top, count)));
}

/** Spans, sorted, with the ones that touch or overlap made one. */
function joined(spans: readonly Span[]): readonly Span[] {
    const whole: Span[] = [];
    for (const [top, end] of spans.toSorted((a, b) => a[0] - b[0])) {
        const last = whole.at(-1);
        if (last !== undefined && top <= last[1]) whole[whole.length - 1] = [last[0], Math.max(last[1], end)];
        else whole.push([top, end]);
    }
    return whole;
}

/**
 * A server's word on where the cells a step put back stand, checked where it arrives (ADR-0790 section 8), and kept as a
 * copy: a run that names no row of a result of `totalCount` rows, or a column by no name, would select cells the step
 * never touched.
 */
export function checkedRestoredCells(cells: GridRestoredCells, totalCount: number): GridRestoredCells {
    const given: unknown = cells;
    if (typeof given !== 'object' || given === null) {
        throw new TypeError('An answer to readRestored says what the step put back: `restored`, with its runs and whether some of it is hidden (ADR-0790).');
    }
    const { runs, hidden } = cells;
    if (!Array.isArray(runs)) throw new TypeError('What a step put back is said as an array of runs (ADR-0790).');
    if (typeof hidden !== 'boolean') throw new TypeError('Whether some of what a step put back is hidden is true or false (ADR-0790).');
    return Object.freeze({
        runs: Object.freeze(cells.runs.map((run, at) => {
            const { start, count, columns } = run;
            if (!Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(count) || count < 1 || start + count > totalCount) {
                throw new RangeError(`Run ${at} of what a step put back is ${String(count)} rows at ${String(start)}, in a result of ${totalCount} rows (ADR-0790).`);
            }
            if (columns === undefined) return Object.freeze({ start, count });
            const names: readonly unknown[] | undefined = Array.isArray(columns) ? columns : undefined;
            if (names === undefined || names.length === 0 || names.some(name => typeof name !== 'string' || name === '')) {
                throw new TypeError(`Run ${at} of what a step put back names its columns, one or more, or leaves them out for a row that came back (ADR-0790).`);
            }
            return Object.freeze({ start, count, columns: Object.freeze(columns.slice()) });
        })),
        hidden,
    });
}

/** Whether two values are one cell's value: equal, or both a Blank. */
export function sameCell(a: unknown, b: unknown): boolean {
    return isBlank(a) ? isBlank(b) : sameValue(a, b);
}

function isBlank(value: unknown): boolean {
    return value === null || value === undefined;
}

/**
 * A row put back over a newer version of it (ADR-0790 section 6), as the source's `restoreRow` answers it: `now` with
 * what differs between `from` and `to`, or `undefined` where that cannot be done. For a row that is a plain object,
 * property by property: each that differs between `from` and `to` has to stand in `now` as it does in `from`.
 */
export function restoredProperties<Row>(now: Row, from: Row, to: Row): Row | undefined {
    if (!isPlain(now) || !isPlain(from) || !isPlain(to)) return undefined;
    const put: Record<string, unknown> = { ...now };
    for (const name of new Set([...Object.keys(from), ...Object.keys(to)])) {
        const was: unknown = from[name];
        const is: unknown = to[name];
        const had = Object.hasOwn(from, name);
        const has = Object.hasOwn(to, name);
        if (had === has && sameValue(was, is)) continue;
        if (Object.hasOwn(now, name) !== had || !sameValue(now[name], was)) return undefined;
        if (has) put[name] = is;
        else Reflect.deleteProperty(put, name);
    }
    return put as Row; // oxlint-disable-line typescript/no-unsafe-type-assertion -- the properties of `now`, some of them as `to` held them
}

function isPlain(value: unknown): value is Readonly<Record<string, unknown>> {
    if (typeof value !== 'object' || value === null) return false;
    const prototype: unknown = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

/** The first column whose cell stands in the way of putting `to` back over `now`: one the step changed that no longer
 * holds what the step wrote. */
export function columnInTheWay<Row>(columns: readonly QueryColumn<Row>[], now: Row, from: Row, to: Row): string | undefined {
    return columns.find(({ queryable, value }) => queryable !== false && !sameCell(value(from), value(to)) && !sameCell(value(now), value(from)))?.name;
}
