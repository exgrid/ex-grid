// What two ranges of a sheet are to each other.

/** A range by its first and its last cell, as the sheet engine's `CellRange` holds one. */
interface Cells {
    readonly first: { readonly row: number; readonly column: number };
    readonly last: { readonly row: number; readonly column: number };
}

/** Whether two ranges share a cell. */
export function overlaps(a: Cells, b: Cells): boolean {
    return a.first.row <= b.last.row && b.first.row <= a.last.row && a.first.column <= b.last.column && b.first.column <= a.last.column;
}
