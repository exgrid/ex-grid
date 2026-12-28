// Where a selected rectangle is painted, written as an inline style (ADR-0008): the C# core's
// SelectionStyles. A tint and a box per range in each layer it reaches (ADR-0206), so what this costs
// depends on how many rectangles there are and never on how many cells they cover — which is the whole
// reason selection is an overlay and not a class on every selected cell.
//
// Coordinates are relative to the painted slice rather than to the content, because the overlay lives
// inside the row Viewport: that element carries the scroll translation, and being inside it is what lets
// a rectangle pass under the Pinned Columns instead of over them.
//
// A rectangle is clipped to the painted rows, one row beyond each end (ADR-0053): a whole-column
// selection is a million rows tall, and a browser clamps a layout length under its Layout Ceiling. The
// extra row on each side keeps a clipped edge out of the readable area.
//
// A range spanning the pinned boundary is painted in two layers (ADR-0004): its pinned part travels with
// the Pinned Columns while the rest pans underneath. The fill handle stands in whichever layer its corner
// does (ADR-0050, item 5). The layer held with the Pinned Columns paints both blocks, a rectangle for each it
// reaches: the trailing block's stand where the furthest scroll would put them (ADR-0857), so its `band` is
// named here and never which element paints it.

import type { ColumnBand, ColumnGeometry } from '../columns/column-geometry';
import { itemAt, unreachable } from '../must';
import type { CellPosition } from '../selection/cell';
import type { FillHandleCorner } from '../selection/fill-rules';
import { selectionHandleCell, type SelectionHandleCorner } from '../selection/selection-handle';
import { bottomRow, rangeContains, rightColumn, sameRange, selectionRange, type SelectionRange } from '../selection/range';
import type { RowPlacement } from '../viewport/row-heights';
import type { RowRange } from '../viewport/row-range';

/**
 * What ends a selection layer at its edges at the moment (ADR-0008, 2026-10-01 and 2026-12-28): `firstOpenRow`
 * is the first row whose top edge lies below the top of the readable area, and `lastOpenRow` the last one whose
 * bottom edge lies above its end, with more of the grid below: never the last row the grid scrolls to.
 * `scrollLeftPx` is the horizontal scroll offset, which takes a scrollable column's edges under the Row Headings
 * or a pinned block, or to the Viewport's edge, and `hasHeader` whether a Heading Mark can replace the covered
 * top side. `rows` are the rows the layer is over, where Pinned Rows keep others from it (ADR-0600): a range
 * with none of them is outlined in the band that holds it alone, and none of its outline shows here.
 */
export interface OutlineCover {
    readonly firstOpenRow: number;
    readonly lastOpenRow: number;
    readonly scrollLeftPx: number;
    readonly hasHeader: boolean;
    readonly rows?: RowRange | undefined;
}

/**
 * Where the readable area begins, for a fill handle held at its edge (ADR-0050, item 5): `topPx` is its top in
 * the selection layers' coordinates, measured from the painted slice's top, so the part of the first painted
 * row under the header; and `leftPx` its left in the scrollable layer's, the content's, which is the horizontal
 * scroll offset plus the Row Headings and the pinned block that cover the edge. `lastRow` is the last row the
 * grid scrolls to, the page's under a pager (ADR-0015): nothing of the grid lies below it.
 */
export interface ReadableEdge {
    readonly topPx: number;
    readonly leftPx: number;
    readonly lastRow: number;
}

// The sides of the Selection's outline that stay inside the range, as the stylesheet reads them
// (ex-grid.css): written once, and none when every side lies outside, as Excel's does.
const outlineSideStyles: readonly string[] = Object.freeze(Array.from({ length: 64 }, (_, flags) =>
    ((flags & 1) === 0 ? '' : '; --ex-outline-in-t: 1')
    + ((flags & 2) === 0 ? '' : '; --ex-outline-in-l: 1')
    + ((flags & 4) === 0 ? '' : '; --ex-outline-heading-t: 1')
    + ((flags & 8) === 0 ? '' : '; --ex-outline-heading-l: 1')
    + ((flags & 16) === 0 ? '' : '; --ex-outline-in-r: 1')
    + ((flags & 32) === 0 ? '' : '; --ex-outline-in-b: 1')));

// A pixel's hundredth: a row's top edge or a column's left edge this close to what covers it is flush
// with it.
const flushPx = 0.01;

/** The columns of a rectangle in one band. */
interface Side {
    readonly first: number;
    readonly last: number;
}

/** The rows of a rectangle that are painted. */
interface ClippedRows {
    readonly top: number;
    readonly count: number;
}

/** The Focus as a rectangle, so one cell and a block are the same arithmetic. */
export function cellRange(cell: CellPosition): SelectionRange {
    return selectionRange(cell.row, cell.column, 1, 1);
}

/** The cells the Focus takes: its own, or those of the Merged Cell it is on (ADR-0877). */
export type FocusCells = CellPosition | SelectionRange;

function cellsOf(focus: FocusCells): SelectionRange {
    return 'topRow' in focus ? focus : cellRange(focus);
}

/**
 * A selected range's box as one layer paints it (ADR-0008; ADR-0206): the element that keeps the class
 * `ex-range` and draws the outline, or `undefined` when the layer holds no part of the range, and for a
 * range that is the Focus's cell alone, which the Focus outline marks. A range that spans the pinned
 * boundary has its box drawn whole in both layers, each clipped to its own side, so the two parts meet
 * with no seam. The clip lets a row's height past the range's edges on every side but the boundary, more
 * than any outline is wide.
 */
export function box(
    range: SelectionRange, focus: FocusCells, columns: ColumnGeometry, placement: RowPlacement, painted: RowRange,
    band: ColumnBand, cover: OutlineCover,
): string | undefined {
    if (sameRange(range, cellsOf(focus))) return undefined;
    return outlined(range, columns, placement, painted, band, cover, true);
}

/**
 * A selected range's tint as one layer paints it (ADR-0206): its part on the layer's side of the pinned
 * boundary, cut at the boundary, or `undefined` when the layer holds no part of it, or when that part is
 * the Focus's cell alone. A range holding the Focus carries a hole where the Focus is, in the layer the
 * Focus's cell belongs to, as the polygon the stylesheet clips the tint with; it is left out while the
 * Focus's row is not among the painted rows.
 */
export function tint(
    range: SelectionRange, focus: FocusCells, columns: ColumnGeometry, placement: RowPlacement, painted: RowRange,
    band: ColumnBand,
): string | undefined {
    const side = sideOf(range, columns, band);
    const cells = cellsOf(focus);
    if (side === undefined || focusAlone(range, side, cells)) return undefined;
    const rows = clip(range, painted);
    if (rows === undefined) return undefined;
    const leftPx = columns.offsetPxOf(side.first);
    let style = rect(leftPx + columns.heldOriginPx(band), columns.offsetPxOf(side.last + 1) - leftPx, rows, placement, painted.start);
    // The part of the Focus's cells in this layer: a Merged Cell may lie on both sides of the boundary, and whole columns may
    // hold a part of one (ADR-0877).
    const first = Math.max(cells.leftColumn, side.first);
    const last = Math.min(rightColumn(cells), side.last);
    const top = Math.max(cells.topRow, rows.top);
    const bottom = Math.min(bottomRow(cells), rows.top + rows.count - 1);
    if (rangeContains(range, { row: cells.topRow, column: cells.leftColumn }) && first <= last && top <= bottom) {
        const holeLeftPx = columns.offsetPxOf(first) - leftPx;
        const holeRightPx = columns.offsetPxOf(last + 1) - leftPx;
        const holeTopPx = placement.spanPx(rows.top, top);
        const holeBottomPx = holeTopPx + placement.throughPx(top, bottom);
        // evenodd: the box, then the Focus's cell inside it, is the box less the cell.
        style += `; --ex-range-hole: polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${holeLeftPx}px ${holeTopPx}px, `
            + `${holeRightPx}px ${holeTopPx}px, ${holeRightPx}px ${holeBottomPx}px, ${holeLeftPx}px ${holeBottomPx}px, ${holeLeftPx}px ${holeTopPx}px)`;
    }
    return style;
}

/** Whether one layer paints a tint for a selected range, exactly when {@link tint} answers one: what
 * decides whether the pinned shade layer is emitted at all (ADR-0206). */
export function tinted(range: SelectionRange, focus: FocusCells, columns: ColumnGeometry, painted: RowRange, band: ColumnBand): boolean {
    const side = sideOf(range, columns, band);
    return side !== undefined && !focusAlone(range, side, cellsOf(focus)) && clip(range, painted) !== undefined;
}

/** Whether a rectangle has a part in one layer among the painted rows. */
export function reaches(range: SelectionRange, columns: ColumnGeometry, painted: RowRange, band: ColumnBand): boolean {
    return sideOf(range, columns, band) !== undefined && clip(range, painted) !== undefined;
}

/**
 * A rectangle painted whole in one layer and clipped to that layer's side of the pinned boundary, or
 * `undefined` when the layer holds no part of it: how a selected range's box is painted, and how a
 * Reference Outline is (ADR-0057). The clip lets what is drawn past the edges show for `outsidePx` on
 * every side but a boundary it crosses: zero for what is drawn inside the edge.
 */
export function whole(
    range: SelectionRange, columns: ColumnGeometry, placement: RowPlacement, painted: RowRange, band: ColumnBand,
    outsidePx = 0,
): string | undefined {
    const rows = clip(range, painted);
    if (sideOf(range, columns, band) === undefined || rows === undefined) return undefined;
    const leftPx = columns.offsetPxOf(range.leftColumn);
    const rightPx = columns.offsetPxOf(rightColumn(range) + 1);
    const style = rect(leftPx + columns.heldOriginPx(band), rightPx - leftPx, rows, placement, painted.start);
    // Cut at each edge of the band the range runs on past, and open by `outsidePx` at the others.
    const [firstOfBand, endOfBand] = extentOf(columns, band);
    const cutLeft = range.leftColumn < firstOfBand;
    const cutRight = rightColumn(range) >= endOfBand;
    if (!cutLeft && !cutRight) return style;
    const open = outsidePx > 0 ? `${-outsidePx}px` : '0';
    const right = cutRight ? `${rightPx - columns.offsetPxOf(endOfBand)}px` : open;
    const left = cutLeft ? `${columns.offsetPxOf(firstOfBand) - leftPx}px` : open;
    return `${style}; clip-path: inset(${open} ${right} ${open} ${left})`;
}

/** A rectangle of the Copied Range as one layer paints it (ADR-0170): whole and clipped to the layer's
 * side, as a selected range is, with covered sides kept inside so the dashes stay visible. */
export function copied(
    range: SelectionRange, columns: ColumnGeometry, placement: RowPlacement, painted: RowRange, band: ColumnBand, cover: OutlineCover,
): string | undefined {
    return outlined(range, columns, placement, painted, band, cover, false);
}

/** The Focus as one layer paints it: its cell, with the sides of its outline that stay inside the cell; `undefined` when
 * the layer holds no part of it. A Merged Cell on both sides of the pinned boundary is outlined whole in both layers, each
 * clipped to its own, as a range's box is (ADR-0877). */
export function focusStyle(
    focus: FocusCells, columns: ColumnGeometry, placement: RowPlacement, painted: RowRange, band: ColumnBand, cover: OutlineCover,
): string | undefined {
    return outlined(cellsOf(focus), columns, placement, painted, band, cover, true);
}

/** Where a Reference Outline is grabbed (ADR-0480): an edge, which moves the Reference, or a corner square, which
 * resizes it from the opposite corner. */
export type ReferenceGripKind = 'top' | 'bottom' | 'left' | 'right' | 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight';

/** Whether a grip is a corner square, which resizes, rather than an edge, which moves (ADR-0480). */
export function gripResizes(kind: ReferenceGripKind): kind is 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight' {
    return kind === 'topLeft' || kind === 'topRight' || kind === 'bottomLeft' || kind === 'bottomRight';
}

/** One grip of a Reference Outline in one layer: its kind, and its box in that layer's coordinates. */
export interface ReferenceGripBox {
    readonly kind: ReferenceGripKind;
    readonly leftPx: number;
    readonly topPx: number;
    readonly widthPx: number;
    readonly heightPx: number;
}

/** The margin of the grid's ground round a Reference Outline's corner square (ADR-0480), emitted inline with its box. */
export const referenceSquareMarginPx = 1;

/** The cursor a grip is dragged under (ADR-0480): a move over an edge, and a resize along the corner's diagonal. */
export function gripCursor(kind: ReferenceGripKind): 'move' | 'nwse' | 'nesw' {
    if (kind === 'topLeft' || kind === 'bottomRight') return 'nwse';
    return kind === 'topRight' || kind === 'bottomLeft' ? 'nesw' : 'move';
}

/**
 * The grips of a Reference Outline as one layer draws them (ADR-0480): a strip of `gripPx` along each edge, centred
 * on the range's edge, and a square of `squarePx` with a margin of `referenceSquareMarginPx` at each corner, centred
 * on the range's corner. The outline's line lies just inside that edge, so both cover it without the grid knowing how
 * wide the stylesheet draws it.
 * Only real edges have grips: an edge is drawn in the layer its column (a side) or its columns (the top and bottom,
 * cut to the layer's side of the pinned boundary) belong to, and only while its row is among the painted rows, so a
 * cut never offers a grip; nor does an edge where the grid's extent cut `named`, the range the Reference names, to
 * `range`. Nothing is drawn left of `readableLeftPx`, the edge of what covers the layer there (the
 * Row Headings, and in the scrollable layer the pinned block), where a grip could be neither seen nor meant. The
 * squares come last, so a corner is a corner's.
 */
export function referenceGrips(
    range: SelectionRange, columns: ColumnGeometry, placement: RowPlacement, painted: RowRange, band: ColumnBand,
    gripPx: number, squarePx: number, readableLeftPx: number, named: SelectionRange = range,
): readonly ReferenceGripBox[] {
    const side = sideOf(range, columns, band);
    const rows = clip(range, painted);
    if (side === undefined || rows === undefined) return [];
    const rowPainted = (row: number): boolean => row >= painted.start - 1 && row <= painted.start + painted.count;
    const hasLeft = sideOf(cellRange({ row: range.topRow, column: range.leftColumn }), columns, band) !== undefined
        && range.leftColumn === named.leftColumn;
    const hasRight = sideOf(cellRange({ row: range.topRow, column: rightColumn(range) }), columns, band) !== undefined
        && rightColumn(range) === rightColumn(named);
    // An edge where the grid's extent cut the range, the Reference naming cells past it, is no edge of the Reference.
    const hasTop = rowPainted(range.topRow) && range.topRow === named.topRow;
    const hasBottom = rowPainted(bottomRow(range)) && bottomRow(range) === bottomRow(named);
    const originPx = columns.heldOriginPx(band);
    const leftX = columns.offsetPxOf(range.leftColumn) + originPx;
    const rightX = columns.offsetPxOf(rightColumn(range) + 1) + originPx;
    const topY = placement.spanPx(painted.start, range.topRow);
    const bottomY = placement.throughPx(painted.start, bottomRow(range));
    const spanLeft = Math.max(columns.offsetPxOf(side.first) + originPx, readableLeftPx);
    const spanRight = columns.offsetPxOf(side.last + 1) + originPx;
    const spanTop = placement.spanPx(painted.start, rows.top);
    const spanBottom = spanTop + placement.throughPx(rows.top, rows.top + rows.count - 1);
    const half = gripPx / 2;
    const grips: ReferenceGripBox[] = [];
    const strip = (kind: ReferenceGripKind, leftPx: number, topPx: number, widthPx: number, heightPx: number): void => {
        const clippedLeft = Math.max(leftPx, readableLeftPx);
        const clippedWidth = widthPx - (clippedLeft - leftPx);
        if (clippedWidth > 0 && heightPx > 0) grips.push(Object.freeze({ kind, leftPx: clippedLeft, topPx, widthPx: clippedWidth, heightPx }));
    };
    if (hasTop) strip('top', spanLeft, topY - half, spanRight - spanLeft, gripPx);
    if (hasBottom) strip('bottom', spanLeft, bottomY - half, spanRight - spanLeft, gripPx);
    if (hasLeft) strip('left', leftX - half, spanTop, gripPx, spanBottom - spanTop);
    if (hasRight) strip('right', rightX - half, spanTop, gripPx, spanBottom - spanTop);
    // A square is the colour's `squarePx` and the margin round it.
    const squareBox = squarePx + (2 * referenceSquareMarginPx);
    const square = (kind: ReferenceGripKind, x: number, y: number): void => {
        if (x < readableLeftPx) return;
        grips.push(Object.freeze({ kind, leftPx: x - (squareBox / 2), topPx: y - (squareBox / 2), widthPx: squareBox, heightPx: squareBox }));
    };
    if (hasTop && hasLeft) square('topLeft', leftX, topY);
    if (hasTop && hasRight) square('topRight', rightX, topY);
    if (hasBottom && hasLeft) square('bottomLeft', leftX, bottomY);
    if (hasBottom && hasRight) square('bottomRight', rightX, bottomY);
    return grips;
}

/**
 * The fill handle (ADR-0050, item 5): a square of `sizePx` at the `corner` of the range `fillHandleCorner`
 * chose, in the layer that corner's cell belongs to, the pinned one when its column is pinned, the scrollable
 * one otherwise. `undefined` for the other layer, so the handle is one element and never two, and while that
 * cell is not among the painted rows (ADR-0053), where it could not be seen or grabbed; but a whole column's
 * first row scrolled above them leaves its handle held at the readable area's top, as Excel's stayed in view
 * with row 1 scrolled away. Where it lies about the corner is `handleCentrePx`'s.
 */
export function handle(
    range: SelectionRange, corner: FillHandleCorner, columns: ColumnGeometry, placement: RowPlacement, painted: RowRange,
    sizePx: number, band: ColumnBand, readable: ReadableEdge,
): string | undefined {
    const cell = handleCell(range, corner);
    if (sideOf(cellRange(cell), columns, band) === undefined) return undefined;
    const heldAtTheTop = corner === 'topRight';
    if ((!heldAtTheTop && cell.row < painted.start - 1) || cell.row > painted.start + painted.count) return undefined;
    const [leftPx, topPx] = handleCentrePx(range, corner, columns, placement, painted.start, sizePx, readable);
    return `left: ${leftPx - (sizePx / 2)}px; top: ${topPx - (sizePx / 2)}px; width: ${sizePx}px; height: ${sizePx}px`;
}

/** The cell whose corner the handle stands at: the range's last row and last column, its first row and last
 * column for whole columns, its last row and first column for whole rows. Its column decides the layer, and its
 * row whether the handle is painted. */
export function handleCell(range: SelectionRange, corner: FillHandleCorner): CellPosition {
    switch (corner) {
        case 'topRight': return Object.freeze({ row: range.topRow, column: rightColumn(range) });
        case 'bottomLeft': return Object.freeze({ row: bottomRow(range), column: range.leftColumn });
        case 'bottomRight': return Object.freeze({ row: bottomRow(range), column: rightColumn(range) });
        default: return unreachable(corner);
    }
}

/**
 * The handle's centre, `[left, top]`, in the coordinates its layer paints in: the painted slice's top, and the
 * content's (or the pinned layer's) left. At the bottom-right it is centred on the range's corner, the
 * outline's outer corner (ADR-0008). At the top-right of whole columns and the bottom-left of whole rows it is
 * centred on the edge that runs along the range and lies wholly inside the range across the other, so the
 * header and the Row Headings, which stand above the selection layer, cover none of it; and wholly inside the
 * range's last row where a Row Panel is open under it, which covers the half below (ADR-0876). On the grid's last
 * row and in its last column it lies wholly inside too, or half of it would lie past the grid and scroll it
 * (2026-12-28). Held at the readable area's edge: a whole column's top never lies above the readable area's top, and
 * a whole row's left in the scrollable layer never lies left of the Row Headings' and the pinned block's edge.
 */
export function handleCentrePx(
    range: SelectionRange, corner: FillHandleCorner, columns: ColumnGeometry, placement: RowPlacement, firstPaintedRow: number,
    sizePx: number, readable: ReadableEdge,
): readonly [number, number] {
    const half = sizePx / 2;
    const [leftEdgePx, rightEdgePx] = heldEdgesPx(range, columns, readable);
    const rightPx = rightEdgePx - (rightColumn(range) === columns.count - 1 ? half : 0);
    const bottomPx = bottomEdgePx(range, placement, firstPaintedRow, half, readable.lastRow);
    switch (corner) {
        case 'topRight':
            return [rightPx, Math.max(placement.spanPx(firstPaintedRow, range.topRow), readable.topPx) + half];
        case 'bottomLeft':
            return [leftEdgePx + half, bottomPx];
        case 'bottomRight':
            return [rightPx, bottomPx];
        default:
            return unreachable(corner);
    }
}

// Whether a Row Panel is open under a row (ADR-0876): what stands on that row's lower edge would lie half under it.
function panelUnder(row: number, placement: RowPlacement): boolean {
    return row >= 0 && placement.spanPx(row, row + 1) > placement.throughPx(row, row);
}

// Where a mark centred on a range's lower edge has its centre: on it, or `halfPx` inside where a Row Panel covers what is below, and
// on `lastRow`, below which the grid has nothing.
function bottomEdgePx(range: SelectionRange, placement: RowPlacement, firstPaintedRow: number, halfPx: number, lastRow?: number): number {
    const inside = bottomRow(range) === lastRow || panelUnder(bottomRow(range), placement);
    return placement.throughPx(firstPaintedRow, bottomRow(range)) - (inside ? halfPx : 0);
}

/**
 * The Selection Handle's box (ADR-0045 Q6, ADR-0700): a square of `grabPx` that takes a finger, centred on the
 * corner of the range across from the Focus, in the layer that corner's cell belongs to; `undefined` for the other
 * layer and while that cell is not among the painted rows, as the fill handle's. The dot drawn in it is `dotPx` across,
 * given to the stylesheet as a custom property, so the stylesheet holds no length of its own. Whole columns hold it
 * at the readable area's top and whole rows at its left, inside the range, where the header and the Row Headings
 * cover none of it. Its box's top-left comes with the style, so a contact on it is read without the layout.
 */
export function selectionHandle(
    range: SelectionRange, corner: SelectionHandleCorner, columns: ColumnGeometry, placement: RowPlacement, painted: RowRange,
    grabPx: number, dotPx: number, band: ColumnBand, readable: ReadableEdge,
): { readonly style: string; readonly leftPx: number; readonly topPx: number } | undefined {
    const cell = selectionHandleCell(range, corner);
    if (sideOf(cellRange(cell), columns, band) === undefined) return undefined;
    if ((!corner.wholeColumns && cell.row < painted.start - 1) || cell.row > painted.start + painted.count) return undefined;
    const [centreX, centreY] = selectionHandleCentrePx(range, corner, columns, placement, painted.start, dotPx, readable);
    const leftPx = centreX - (grabPx / 2);
    const topPx = centreY - (grabPx / 2);
    return Object.freeze({
        style: `left: ${String(leftPx)}px; top: ${String(topPx)}px; width: ${String(grabPx)}px; height: ${String(grabPx)}px; `
            + `--ex-selection-handle-dot: ${String(dotPx)}px`,
        leftPx, topPx,
    });
}

/**
 * The Selection's actions button's box (ADR-0045 Q5, ADR-0700 section 14): a square of `grabPx` that opens the Context
 * Menu on a tap, standing off the range at the Focus's corner, across from the Selection Handle, so the two never meet.
 * Across, it stands outside the range beside its Focus's edge, held at the readable area's left where that edge is the
 * grid's first; down, it stands above the range where the readable area has room, and below it otherwise, or, where a Row
 * Panel lies there and would cover it (ADR-0876), beside the range's last row. In the layer
 * of the column it stands against; `undefined` for the other layer, while the row it stands against is not painted,
 * and for whole columns or whole rows, whose header or Row Heading opens their own menu. Its box's top-left comes with
 * the style, as the handle's does.
 */
export function selectionActions(
    range: SelectionRange, corner: SelectionHandleCorner, columns: ColumnGeometry, placement: RowPlacement, painted: RowRange,
    grabPx: number, band: ColumnBand, readable: ReadableEdge,
): { readonly style: string; readonly leftPx: number; readonly topPx: number } | undefined {
    if (corner.wholeColumns || corner.wholeRows) return undefined;
    const onLeft = corner.horizontal === 'right';
    const column = onLeft ? range.leftColumn : rightColumn(range);
    if (sideOf(cellRange({ row: range.topRow, column }), columns, band) === undefined) return undefined;
    const aboveTopPx = placement.spanPx(painted.start, range.topRow) - grabPx;
    const above = corner.vertical === 'bottom' && aboveTopPx >= readable.topPx && !panelUnder(range.topRow - 1, placement);
    const row = above ? range.topRow : bottomRow(range);
    if (row < painted.start - 1 || row > painted.start + painted.count) return undefined;
    const firstLeftPx = band === 'scrollable' ? readable.leftPx : columns.offsetPxOf(0);
    const originPx = columns.heldOriginPx(band);
    const leftPx = onLeft ? Math.max(columns.offsetPxOf(range.leftColumn) + originPx - grabPx, firstLeftPx)
        : columns.offsetPxOf(rightColumn(range) + 1) + originPx;
    const topPx = above ? aboveTopPx : bottomEdgePx(range, placement, painted.start, grabPx);
    return Object.freeze({
        style: `left: ${String(leftPx)}px; top: ${String(topPx)}px; width: ${String(grabPx)}px; height: ${String(grabPx)}px`,
        leftPx, topPx,
    });
}

/**
 * The place of a Cell Button that stands beside the Focus (ADR-0774): a square of `sizePx`, down the middle of the cell's
 * row, its left at the cell's right edge, over the next cell's left end, as Excel's drop-down stands. `rightPx` is where
 * the readable area ends in the layer's coordinates: past it, past the last column, or where the trailing Pinned Columns
 * begin (ADR-0857), the button is held inside, over its own cell. Beside a Merged Cell it stands at the middle of the whole, by its right edge (ADR-0877).
 * In the layer of the column at that edge; `undefined` for the other layers, and while no row of the cell is painted.
 */
export function buttonBesideCell(
    at: FocusCells, columns: ColumnGeometry, placement: RowPlacement, painted: RowRange, sizePx: number, band: ColumnBand, rightPx: number,
): string | undefined {
    const cells = cellsOf(at);
    const column = rightColumn(cells);
    if (sideOf(cellRange({ row: cells.topRow, column }), columns, band) === undefined) return undefined;
    if (bottomRow(cells) < painted.start || cells.topRow >= painted.start + painted.count) return undefined;
    const originPx = columns.heldOriginPx(band);
    const besidePx = columns.offsetPxOf(column + 1) + originPx;
    const endPx = column === columns.count - 1 || column === columns.firstTrailing - 1 ? besidePx : rightPx;
    const leftPx = Math.max(Math.min(besidePx, endPx - sizePx), columns.offsetPxOf(column) + originPx);
    const topPx = placement.spanPx(painted.start, cells.topRow) + ((placement.throughPx(cells.topRow, bottomRow(cells)) - sizePx) / 2);
    return `left: ${String(leftPx)}px; top: ${String(topPx)}px`;
}

/** The Selection Handle's centre, `[left, top]`, in the coordinates its layer paints in, as `handleCentrePx`'s. */
export function selectionHandleCentrePx(
    range: SelectionRange, corner: SelectionHandleCorner, columns: ColumnGeometry, placement: RowPlacement, firstPaintedRow: number,
    dotPx: number, readable: ReadableEdge,
): readonly [number, number] {
    const half = dotPx / 2;
    const [leftEdgePx, rightEdgePx] = heldEdgesPx(range, columns, readable);
    const leftCornerPx = columns.offsetPxOf(range.leftColumn) + columns.heldOriginPx(columns.bandOf(range.leftColumn));
    const cornerPx = corner.horizontal === 'left' ? leftCornerPx : rightEdgePx;
    const left = corner.wholeRows ? leftEdgePx + half : cornerPx;
    const top = corner.wholeColumns
        ? Math.max(placement.spanPx(firstPaintedRow, range.topRow), readable.topPx) + half
        : corner.vertical === 'top' ? placement.spanPx(firstPaintedRow, range.topRow) + (panelUnder(range.topRow - 1, placement) ? half : 0)
            : bottomEdgePx(range, placement, firstPaintedRow, half);
    return [left, top];
}

// A range's left and right edges, each in the coordinates of the layer its own column is painted in, the left one
// held clear of what covers the scrollable columns.
function heldEdgesPx(range: SelectionRange, columns: ColumnGeometry, readable: ReadableEdge): readonly [number, number] {
    const leftBand = columns.bandOf(range.leftColumn);
    const leftPx = columns.offsetPxOf(range.leftColumn) + columns.heldOriginPx(leftBand);
    return [
        leftBand === 'scrollable' ? Math.max(leftPx, readable.leftPx) : leftPx,
        columns.offsetPxOf(rightColumn(range) + 1) + columns.heldOriginPx(columns.bandOf(rightColumn(range))),
    ];
}

// A rectangle whose outline the stylesheet draws round it, whole and clipped to the layer's side, with the sides that stay inside.
function outlined(
    range: SelectionRange, columns: ColumnGeometry, placement: RowPlacement, painted: RowRange, band: ColumnBand, cover: OutlineCover,
    headingMark: boolean,
): string | undefined {
    if (cover.rows !== undefined && (bottomRow(range) < cover.rows.start || range.topRow >= cover.rows.start + cover.rows.count)) return undefined;
    const style = whole(range, columns, placement, painted, band, placement.baseRowHeightPx);
    const side = sideOf(range, columns, band);
    if (style === undefined || side === undefined) return undefined;
    return style + outlineSides(range, side.first, columns, band, cover, headingMark);
}

// The sides that need their outline inside (ADR-0008, D2, 2026-10-14). A Heading Mark replaces the side
// hidden beneath a header or Row Headings; a pinned block's boundary and an unheaded grid edge have no
// replacing mark, so their outline stays inside. Copied Range dashes have no replacing mark. On the last row
// and the last column nothing lies past the edge: a side drawn there would reach past what the grid scrolls, and
// give a grid as large as its rows something to scroll to (2026-12-28). So it is in every band: a range across the
// pinned boundary is drawn whole in each, and the clip that hides a side leaves it among what the browser scrolls.
// The bottom and the right stay inside too where the readable area ends on them, at pinned rows or columns or at the
// Viewport's own edge, as the top and the left do where it begins.
function outlineSides(range: SelectionRange, firstColumn: number, columns: ColumnGeometry, band: ColumnBand, cover: OutlineCover, headingMark: boolean): string {
    const top = range.topRow < cover.firstOpenRow;
    // The trailing block lies over the scrollable columns, so its own left side is never covered (ADR-0857).
    const left = band !== 'trailing' && (band === 'leading'
        ? columns.offsetPxOf(firstColumn) <= columns.leadWidthPx + flushPx
        : columns.offsetPxOf(firstColumn) - cover.scrollLeftPx <= columns.pinnedWidthPx + flushPx);
    const endPx = Math.min(columns.totalWidthPx, columns.viewportWidthPx) - columns.pinnedTrailingWidthPx;
    const right = rightColumn(range) === columns.count - 1
        || (band === 'scrollable' && columns.offsetPxOf(rightColumn(range) + 1) - cover.scrollLeftPx >= endPx - flushPx);
    const headingTop = top && headingMark && cover.hasHeader;
    const headingLeft = left && headingMark && columns.leadWidthPx > 0 && (band === 'leading' || columns.pinnedCount === 0);
    const flags = (top && !headingTop ? 1 : 0) | (left && !headingLeft ? 2 : 0) | (headingTop ? 4 : 0) | (headingLeft ? 8 : 0)
        | (right ? 16 : 0) | (bottomRow(range) > cover.lastOpenRow ? 32 : 0);
    return itemAt(outlineSideStyles, flags);
}

// Whether a range's part on one side of the boundary is the Focus's cells and nothing else.
function focusAlone(range: SelectionRange, side: Side, focus: SelectionRange): boolean {
    return focus.topRow <= range.topRow && bottomRow(focus) >= bottomRow(range) && focus.leftColumn <= side.first && rightColumn(focus) >= side.last;
}

/** A rectangle's part in one band, cut at the band's edges, or `undefined` where it has none among the painted
 * rows. */
export function part(range: SelectionRange, columns: ColumnGeometry, placement: RowPlacement, painted: RowRange, band: ColumnBand): string | undefined {
    const side = sideOf(range, columns, band);
    const rows = clip(range, painted);
    if (side === undefined || rows === undefined) return undefined;
    return rect(columns.offsetPxOf(side.first) + columns.heldOriginPx(band), columns.offsetPxOf(side.last + 1) - columns.offsetPxOf(side.first), rows, placement, painted.start);
}

// The columns a band holds: its first, and the one past its last.
function extentOf(columns: ColumnGeometry, band: ColumnBand): readonly [number, number] {
    switch (band) {
        case 'leading': return [0, columns.pinnedCount];
        case 'scrollable': return [columns.pinnedCount, columns.firstTrailing];
        case 'trailing': return [columns.firstTrailing, columns.count];
        default: return unreachable(band);
    }
}

// The columns of a rectangle in one band, or none there: the one place the split is decided.
function sideOf(range: SelectionRange, columns: ColumnGeometry, band: ColumnBand): Side | undefined {
    const [start, end] = extentOf(columns, band);
    const first = Math.max(range.leftColumn, start);
    const last = Math.min(rightColumn(range), end - 1);
    return first > last ? undefined : { first, last };
}

// The rows of a range that are painted, one row beyond each end of the painted slice (ADR-0053).
function clip(range: SelectionRange, painted: RowRange): ClippedRows | undefined {
    const top = Math.max(range.topRow, painted.start - 1);
    const bottom = Math.min(bottomRow(range), painted.start + painted.count);
    return bottom < top ? undefined : { top, count: bottom - top + 1 };
}

function rect(leftPx: number, widthPx: number, rows: ClippedRows, placement: RowPlacement, firstPaintedRow: number): string {
    const topPx = placement.spanPx(firstPaintedRow, rows.top);
    return `left: ${leftPx}px; top: ${topPx}px; width: ${widthPx}px; height: ${placement.throughPx(rows.top, rows.top + rows.count - 1)}px`;
}
