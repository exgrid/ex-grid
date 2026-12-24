// How a Merged Cell is painted (ADR-0877 section 5): each painted cell of it holds the whole merge's box, moved by the
// distance between the two, and shows the part inside itself, as a cell a text runs over does (ADR-0874). So no box lies over
// the rows, a Frozen Pane's edge cuts nothing it should not, and a merge a thousand rows tall costs the rows on screen.

import type { ColumnGeometry, ColumnRange } from '../columns/column-geometry';
import type { MergedRanges } from '../selection/merged-ranges';
import { bottomRow, rightColumn, selectionRange, type SelectionRange } from '../selection/range';
import type { RowPlacement } from '../viewport/row-heights';

/** The part of one merge a painted row holds. */
export interface MergedPiece {
    readonly range: SelectionRange;
    /** From the row's top edge to the merge's: 0 on its first row, and negative below it. */
    readonly topPx: number;
    readonly heightPx: number;
    /** Its columns as they are painted, and as they were declared, which is what a text is judged by (ADR-0090). */
    readonly widthPx: number;
    readonly declaredWidthPx: number;
}

/** What a painted row holds of the grid's merges. */
export interface MergedRow {
    /** By the painted column. */
    readonly pieces: ReadonlyMap<number, MergedPiece>;
    /** Everything the pieces are placed by, so that a row paints again when any of it changes, and not otherwise. */
    readonly key: string;
}

const noPieces: MergedRow = Object.freeze({ pieces: new Map<number, MergedPiece>(), key: '' });

/** The pieces of the merges that cross the row `index`, in the columns it paints. */
export function mergedRowOf(
    merged: MergedRanges | undefined, index: number, scrollable: ColumnRange | undefined, columns: ColumnGeometry, placement: RowPlacement,
): MergedRow {
    if (merged === undefined || merged.isEmpty) return noPieces;
    const { pinnedCount, firstTrailing, count } = columns;
    const painted: (readonly [number, number])[] = [];
    if (pinnedCount > 0) painted.push([0, pinnedCount]);
    if (scrollable !== undefined && scrollable.count > 0) painted.push([scrollable.start, scrollable.start + scrollable.count]);
    if (firstTrailing < count) painted.push([firstTrailing, count]);
    const pieces = new Map<number, MergedPiece>();
    const made = new Map<SelectionRange, MergedPiece>();
    for (const [first, end] of painted) {
        for (const range of merged.touching(selectionRange(index, first, 1, end - first))) {
            let piece = made.get(range);
            if (piece === undefined) {
                piece = pieceOf(range, index, columns, placement);
                made.set(range, piece);
            }
            for (let c = Math.max(first, range.leftColumn); c < Math.min(end, rightColumn(range) + 1); c++) pieces.set(c, piece);
        }
    }
    if (made.size === 0) return noPieces;
    const key = Array.from(made.values(), ({ range, topPx, heightPx }) =>
        `${range.topRow},${range.leftColumn},${range.rowCount},${range.columnCount}:${topPx},${heightPx}`).join(';');
    return { pieces, key };
}

function pieceOf(range: SelectionRange, index: number, columns: ColumnGeometry, placement: RowPlacement): MergedPiece {
    return {
        range,
        topPx: index === range.topRow ? 0 : -placement.spanPx(range.topRow, index),
        heightPx: placement.throughPx(range.topRow, bottomRow(range)),
        widthPx: columns.offsetPxOf(rightColumn(range) + 1) - columns.offsetPxOf(range.leftColumn),
        declaredWidthPx: declaredWidthPxOf(range, columns),
    };
}

/** The width of a merge's columns together, as they were declared. */
export function declaredWidthPxOf(range: SelectionRange, columns: ColumnGeometry): number {
    let widthPx = 0;
    for (let c = range.leftColumn; c <= rightColumn(range); c++) widthPx += columns.declaredWidthPxOf(c);
    return widthPx;
}

/** The classes a painted cell of a merge wears beside its own: the merge's gridlines are its outer edge's alone. */
export function mergedClasses({ range }: MergedPiece, index: number, c: number): readonly string[] {
    return [
        'ex-merged',
        ...(range.rowCount > 1 ? ['ex-merged-rows'] : []),
        ...(c < rightColumn(range) ? ['ex-merged-on'] : []),
        ...(index < bottomRow(range) ? ['ex-merged-down'] : []),
    ];
}

/** Whether the painted cell is the merge's first, which holds its text; every other shows its part and holds none. */
export function isFirstOf({ range }: MergedPiece, index: number, c: number): boolean {
    return index === range.topRow && c === range.leftColumn;
}
