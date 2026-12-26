// What copying a Formula does to its References (C#'s ReferenceShift.cs; ADR-0048): each relative part moves by
// the distance copied, each absolute part (`$`) stays. A Reference moved off the Sheet names no cells, and Excel
// writes it `#REF!`.
import { columnCount, rowCount } from '../cell-address';
import type { Reference } from './reference';

/** The Reference moved `rows` down and `columns` across; `undefined` where it is moved off the Sheet. */
export function shiftReference(reference: Reference, rows: number, columns: number): Reference | undefined {
    let r1 = reference.row1Absolute ? reference.row1 : reference.row1 + rows;
    let r2 = reference.row2Absolute ? reference.row2 : reference.row2 + rows;
    let c1 = reference.column1Absolute ? reference.column1 : reference.column1 + columns;
    let c2 = reference.column2Absolute ? reference.column2 : reference.column2 + columns;
    // A whole column spans every row whatever is copied, and a whole row every column.
    if (reference.shape === 'columns') [r1, r2] = [reference.row1, reference.row2];
    if (reference.shape === 'rows') [c1, c2] = [reference.column1, reference.column2];
    if (!inside(r1, rowCount) || !inside(r2, rowCount) || !inside(c1, columnCount) || !inside(c2, columnCount)) return undefined;

    return ordered(reference, r1, r2, c1, c2);
}

/** The Reference at these places, written from its top-left corner: `A$1:A3` copied down past row 1 is written from its top, `A$1` first only while it is on top. */
function ordered(reference: Reference, row1: number, row2: number, column1: number, column2: number): Reference {
    let [r1, r2, c1, c2] = [row1, row2, column1, column2];
    let r1Absolute = reference.row1Absolute;
    let r2Absolute = reference.row2Absolute;
    let c1Absolute = reference.column1Absolute;
    let c2Absolute = reference.column2Absolute;
    if (r2 < r1) [r1, r1Absolute, r2, r2Absolute] = [r2, r2Absolute, r1, r1Absolute];
    if (c2 < c1) [c1, c1Absolute, c2, c2Absolute] = [c2, c2Absolute, c1, c1Absolute];
    return reference.with({
        row1: r1, row2: r2, column1: c1, column2: c2,
        row1Absolute: r1Absolute, row2Absolute: r2Absolute, column1Absolute: c1Absolute, column2Absolute: c2Absolute,
    });
}

function inside(position: number, size: number): boolean {
    return position >= 0 && position < size;
}

function wrapped(at: number, by: number, size: number): number {
    return (((at + by) % size) + size) % size;
}

/**
 * The Reference moved as `shiftReference` moves it, wrapping at the Sheet's edges: what a relative Reference of a
 * Conditional Format's Formula names from another cell the rule applies to (ADR-0770). One above row 1 is counted from
 * the last row, as Excel's is.
 */
export function wrapReference(reference: Reference, rows: number, columns: number): Reference {
    if (rows === 0 && columns === 0) return reference;
    let r1 = reference.row1Absolute ? reference.row1 : wrapped(reference.row1, rows, rowCount);
    let r2 = reference.row2Absolute ? reference.row2 : wrapped(reference.row2, rows, rowCount);
    let c1 = reference.column1Absolute ? reference.column1 : wrapped(reference.column1, columns, columnCount);
    let c2 = reference.column2Absolute ? reference.column2 : wrapped(reference.column2, columns, columnCount);
    if (reference.shape === 'columns') [r1, r2] = [reference.row1, reference.row2];
    if (reference.shape === 'rows') [c1, c2] = [reference.column1, reference.column2];
    return ordered(reference, r1, r2, c1, c2);
}
