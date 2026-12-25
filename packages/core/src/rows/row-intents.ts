// What adding and deleting rows say to the Consumer (ADR-0858): an intent each, as a paste's and a clear's are. The grid adds
// and deletes nothing; the rows are the Consumer's, and arrive or go when its source says so.

import { itemAt } from '../must';
import { bottomRow, type SelectionRange } from '../selection/range';
import { rowRange, type RowRange } from '../viewport/row-range';

/** Why rows were neither added nor deleted, with nothing raised (ADR-0858). */
export type RowsRefusalReason =
    /** Nothing is selected, so no row is named. */
    | 'emptySelection'
    /** Whole columns are selected, and not whole rows: every row would be named by a gesture that names columns. */
    | 'wholeColumns';

/** Where the rows added are to be shown, as `added` or `addedAt` said it. */
export type RowsAdded<Row> =
    | { readonly rows: readonly Row[] }
    | { readonly position: number | undefined; readonly count: number; readonly hidden: boolean };

/**
 * The user asked for new rows (ADR-0858): Ctrl+Shift+Plus, or *Insert rows above* and *Insert rows below* on the Context
 * Menu. As many as the rows selected, as in Excel. The Consumer makes them, puts them in its data, and says so with
 * {@link GridInsertRowsIntent.added}, and the grid goes to the first of them.
 */
export class GridInsertRowsIntent<Row> {
    /** Which side of `beside` they come. */
    readonly side: 'above' | 'below';
    /** The row they come beside, the first selected or the last; `undefined` in a grid with no rows, or where the Window
     * does not hold it. */
    readonly beside: Row | undefined;
    /** Where the first of them would stand in the result, under `rowSequenceVersion`. */
    readonly position: number;
    /** How many the user asked for, at least 1. Add fewer, or more, where that suits the data. */
    readonly count: number;
    /** The order the position is written in (ADR-0011). */
    readonly rowSequenceVersion: number;
    #added: RowsAdded<Row> | undefined;

    /** @internal */
    constructor(side: 'above' | 'below', beside: Row | undefined, position: number, count: number, rowSequenceVersion: number) {
        this.side = side;
        this.beside = beside;
        this.position = position;
        this.count = count;
        this.rowSequenceVersion = rowSequenceVersion;
    }

    /** Says which rows were added, the objects the source holds, before the handler returns or its promise settles. The grid
     * puts the Focus on the first of them it shows and says how many there are, and says so where a Filter hides some. */
    added(rows: readonly Row[]): void {
        if (rows.length === 0) throw new RangeError('No row was added: where none was, say nothing (ADR-0858).');
        this.#added = Object.freeze({ rows: Object.freeze([...rows]) });
    }

    /** Says where the first row added stands in the result now, for a source whose Window may not hold it: `undefined`
     * where the Filter leaves every one of them out. `count` is how many were added, where that is not
     * {@link GridInsertRowsIntent.count}, and `hidden` whether a Filter leaves some of them out. */
    addedAt(position: number | undefined, { count = this.count, hidden = false }: { readonly count?: number; readonly hidden?: boolean } = {}): void {
        if (!Number.isSafeInteger(count) || count < 1) throw new RangeError(`The rows added are a whole number of at least 1, not ${String(count)} (ADR-0858).`);
        if (position !== undefined && (!Number.isSafeInteger(position) || position < 0)) {
            throw new RangeError(`A row stands at a whole number of at least 0, not ${String(position)} (ADR-0858).`);
        }
        this.#added = Object.freeze({ position, count, hidden: hidden || position === undefined });
    }

    /** What was said. @internal */
    get said(): RowsAdded<Row> | undefined {
        return this.#added;
    }
}

/**
 * The user asked for rows to go (ADR-0858): Ctrl+Minus, or *Delete rows* on the Context Menu, over every row the Selection
 * touches. By position, as a clear's cells are, since rows off screen may be among them; `GridSource.from`'s `ownRowsAt` reads
 * them. Whether to ask the user first is the Consumer's.
 */
export class GridDeleteRowsIntent {
    /** The rows, as neighbours, from the top, none named twice. */
    readonly ranges: readonly RowRange[];
    /** The order they are written in (ADR-0011). */
    readonly rowSequenceVersion: number;
    #deleted: number | undefined;

    /** @internal */
    constructor(ranges: readonly RowRange[], rowSequenceVersion: number) {
        this.ranges = ranges;
        this.rowSequenceVersion = rowSequenceVersion;
    }

    /** How many rows are named. */
    get count(): number {
        return this.ranges.reduce((sum, range) => sum + range.count, 0);
    }

    /** Says the rows are deleted, before the handler returns or its promise settles, and how many went where that is not
     * {@link GridDeleteRowsIntent.count}. The grid puts the Focus on the row that took the first one's place and says how
     * many went. One that deletes nothing, as where the user was asked and said no, does not call it. */
    deleted(count: number = this.count): void {
        if (!Number.isSafeInteger(count) || count < 1) {
            throw new RangeError(`The rows deleted are a whole number of at least 1, not ${String(count)}: where none went, say nothing (ADR-0858).`);
        }
        this.#deleted = count;
    }

    /** What was said. @internal */
    get said(): number | undefined {
        return this.#deleted;
    }
}

/** The rows some ranges touch, top to bottom, neighbours joined and none twice. */
export function rowsTouched(ranges: readonly SelectionRange[]): readonly RowRange[] {
    const spans: { start: number; end: number }[] = [];
    for (const range of ranges.toSorted((a, b) => a.topRow - b.topRow)) {
        const end = bottomRow(range) + 1;
        const last = spans.at(-1);
        if (last !== undefined && range.topRow <= last.end) last.end = Math.max(last.end, end);
        else spans.push({ start: range.topRow, end });
    }
    return Object.freeze(spans.map(({ start, end }) => rowRange(start, end - start)));
}

/** Why a Selection names no rows to add beside or to delete, or `undefined` where it does. */
export function rowsRefusal(ranges: readonly SelectionRange[], rowCount: number, columnCount: number): RowsRefusalReason | undefined {
    if (ranges.length === 0) return 'emptySelection';
    const [touched] = rowsTouched(ranges);
    const every = rowCount > 1 && touched !== undefined && touched.count === rowCount;
    return every && !ranges.some(range => range.columnCount === columnCount) ? 'wholeColumns' : undefined;
}

/** What inserting beside the Selection's Focus asks for: the range that holds the Focus says how many and where. */
export function insertionBeside(range: SelectionRange, side: 'above' | 'below'): { readonly beside: number; readonly position: number; readonly count: number } {
    const count = bottomRow(range) - range.topRow + 1;
    return side === 'above' ? { beside: range.topRow, position: range.topRow, count } : { beside: bottomRow(range), position: bottomRow(range) + 1, count };
}

/** Where the Focus goes once rows are added or deleted: the row, and how many of the rows added are not shown. */
export function placeOfAdded<Row>(said: RowsAdded<Row>, window: readonly Row[], windowStart: number): { readonly row: number | undefined; readonly hidden: boolean } {
    if ('position' in said) return { row: said.position, hidden: said.hidden };
    const added = new Set(said.rows);
    const at = window.flatMap((row, index) => added.has(row) ? [index] : []);
    return { row: at.length === 0 ? undefined : windowStart + itemAt(at, 0), hidden: at.length < added.size };
}
