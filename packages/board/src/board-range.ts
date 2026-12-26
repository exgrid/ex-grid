// A range of a column's values (ADR-0762): what a figure keeps between two ends, as the rows held here are read by it and
// as a source that executes ranges is handed it. C#'s BoardRange.

import { decimalCompare, type SnapshotDecimal } from '@ex-grid/data';
import type { BoardValue } from './link-condition';

/** A value a range ends at, as a Snapshot hands it out: a Decimal, a double, an Integer or a Date's ticks as a `bigint`. */
export type BoardRangeEnd = SnapshotDecimal | number | bigint;

/** The ends of a {@link BoardRange}, each as it says there. */
export type BoardRangeEnds = Partial<Pick<BoardRange, 'from' | 'to' | 'before'>>;

/**
 * The rows whose value in one column lies between two ends (ADR-0762), either left out and never both. A row passes when
 * its value is at least {@link BoardRange.from}, and at most {@link BoardRange.to} or less than {@link BoardRange.before}.
 * A Blank and a NaN lie in no range.
 *
 * An end is told as the comparison a database makes: a date the spec wrote without a time stands for its whole day, so
 * the rows up to 31 December are those `before` 1 January, whatever fraction of a second the column holds.
 */
export class BoardRange {
    /** The column. */
    readonly column: string;
    /** The least value kept, or undefined for no least. */
    readonly from: BoardRangeEnd | undefined;
    /** The greatest value kept, or undefined where {@link BoardRange.before} says the end, or there is none. */
    readonly to: BoardRangeEnd | undefined;
    /** The value every one kept is less than, or undefined where {@link BoardRange.to} says the end, or there is none. */
    readonly before: BoardRangeEnd | undefined;

    /** The range of `column` between the ends given. No end, or both a `to` and a `before`, is refused with a `RangeError`. */
    constructor(column: string, ends: BoardRangeEnds) {
        const { from, to, before } = ends;
        if (from === undefined && to === undefined && before === undefined) throw new RangeError(`The range of column '${column}' has no end.`);
        if (to !== undefined && before !== undefined) throw new RangeError(`The range of column '${column}' ends at a value or before one, not both.`);
        this.column = column;
        this.from = from;
        this.to = to;
        this.before = before;
        Object.freeze(this);
    }

    /** Whether `value`, of the column's kind, lies in the range. */
    keeps(value: BoardValue): boolean {
        if (value === null || typeof value === 'string' || typeof value === 'boolean') return false;
        if (typeof value === 'number' && Number.isNaN(value)) return false;
        return (this.from === undefined || compareValues(value, this.from) >= 0)
            && (this.to === undefined || compareValues(value, this.to) <= 0)
            && (this.before === undefined || compareValues(value, this.before) < 0);
    }
}

/** The order of two values of one kind, neither a Blank: negative where `a` is the lesser. */
export function compareValues(a: BoardRangeEnd, b: BoardRangeEnd): number {
    if (typeof a === 'object' && typeof b === 'object') return decimalCompare(a, b);
    if (typeof a === 'object' || typeof b === 'object' || typeof a !== typeof b) throw new TypeError('A value and the end of a range of its column are of two kinds.');
    return a < b ? -1 : a > b ? 1 : 0;
}
