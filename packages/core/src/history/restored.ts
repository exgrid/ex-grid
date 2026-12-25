// What a step put back, as a Grid Source says it and as a grid shows it (ADR-0790 section 3).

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

/** Where the cells a step put back stand, for a source that works them out itself. */
export interface GridRestoredCells {
    /** The cells, under the Row Sequence Version of the state that says so, top to bottom. */
    readonly ranges: readonly SelectionRange[];
    /** Whether some of what the step put back is shown nowhere: its row filtered out or in a closed group, or its column
     * hidden. */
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
    /** The rows the step put back. */
    readonly rows: readonly GridRestoredRow<Row>[];
    /** The cells, where the source works them out itself; the grid then reads no row. */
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
): GridRestoredCells {
    const standing = new Map<Row, GridRestoredRow<Row>>();
    for (const row of rows) if (row.after !== undefined) standing.set(row.after, row);
    let hidden = false;
    const ranges: { readonly left: number; readonly count: number; readonly top: number; bottom: number }[] = [];
    // The ranges that end on the row before, by their columns: one whose row below changed in the same columns grows.
    let above = new Map<string, typeof ranges[number]>();
    let found = 0;
    for (const [at, row] of window.entries()) {
        const restored = standing.get(row);
        if (restored === undefined) continue;
        found += 1;
        const position = windowStart + at;
        const runs = runsOf(restored, row, columns);
        if (runs.length === 0) hidden = true;
        const now = new Map<string, typeof ranges[number]>();
        for (const { left, count } of runs) {
            const key = `${String(left)}+${String(count)}`;
            const grown = above.get(key);
            if (grown?.bottom === position - 1) {
                grown.bottom = position;
                now.set(key, grown);
                continue;
            }
            const range = { left, count, top: position, bottom: position };
            ranges.push(range);
            now.set(key, range);
        }
        above = now;
    }
    return Object.freeze({
        ranges: Object.freeze(ranges.map(({ left, count, top, bottom }) => selectionRange(top, left, bottom - top + 1, count))),
        hidden: hidden || found < standing.size,
    });
}

/** The runs of neighbouring columns a step changed in one row. */
function runsOf<Row>({ before }: GridRestoredRow<Row>, after: Row, columns: readonly RestorableColumn<Row>[]): readonly { readonly left: number; readonly count: number }[] {
    if (before === undefined) return [{ left: 0, count: columns.length }];
    const differs = ({ value }: RestorableColumn<Row>): boolean => value !== undefined && !sameCell(value(before), value(after));
    let changed = columns.map(column => column.editable && differs(column));
    if (!changed.includes(true)) changed = columns.map(differs);
    const runs: { readonly left: number; count: number }[] = [];
    for (const [at, is] of changed.entries()) {
        if (!is) continue;
        const last = runs.at(-1);
        if (last !== undefined && last.left + last.count === at) last.count += 1;
        else runs.push({ left: at, count: 1 });
    }
    return runs;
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
