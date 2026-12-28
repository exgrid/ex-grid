// Where a cell stands in the grid's box, worked out from the resolved geometry and the offsets the grid stands scrolled at, never measured (ADR-0012, ADR-0734).

import { cell as cellPosition, type CellPosition } from '../selection/cell';
import { bottomRow, rightColumn, type SelectionRange } from '../selection/range';
import type { ReadableEdge } from '../paint/selection-styles';
import { rowRange, type RowRange } from '../viewport/row-range';
import type { ViewportGeometry } from '../viewport/viewport-geometry';
import type { CellBoxPx } from './menu-popover';
import type { GridHost } from './grid-host';

/** What the cells' places ask of the grid. */
export type CellPlacesHost<Row> = Pick<GridHost<Row>,
    'bandHeightPx' | 'bands' | 'columnWidths' | 'editor' | 'pager' | 'scroll'>;

/** Where a cell stands in the grid's box, which cells stand first in view, and what is drawn over the rows' edges. */
export class CellPlaces<Row> {
    readonly #grid: CellPlacesHost<Row>;

    constructor(grid: CellPlacesHost<Row>) {
        this.#grid = grid;
    }

    /** A cell's box in the grid's box, from the column offsets, the row's place and the scroll the grid holds (ADR-0734
     * section 5): nothing is measured. None while no geometry is resolved. */
    boxPxOf(row: number, column: number): CellBoxPx | undefined {
        const geometry = this.#grid.scroll.geometry;
        if (geometry === undefined) return undefined;
        const leftPx = this.leftPxOf(column);
        const topPx = this.#grid.bandHeightPx + geometry.viewportTopPxOf(row, this.#grid.scroll.topPx);
        return { leftPx, rightPx: leftPx + this.#grid.columnWidths.styles.geometry.widthPxOf(column), topPx, bottomPx: topPx + geometry.heightPxOf(row) };
    }

    /** The cell a key pressed with nothing selected starts at: the first on screen (ADR-0012), in the first
     * Pinned Column, or the first scrollable column painted; with neither, there is no column at all. */
    firstCell(): CellPosition | undefined {
        const visible = this.#grid.scroll.visible;
        if (visible === undefined) return undefined;
        const scrollable = this.#grid.scroll.scrollable;
        return cellPosition(visible.start, this.#grid.columnWidths.styles.geometry.pinnedCount > 0 || scrollable === undefined ? 0 : scrollable.start);
    }

    /** A cell's left edge in the Viewport's readable box, as the C# core's CellCorner reads it: a Pinned
     * Column's stands still, any other's moves with the scroll. */
    leftPxOf(column: number): number {
        const columns = this.#grid.columnWidths.styles.geometry;
        return columns.offsetPxOf(column) + columns.heldShiftPx(column, this.#grid.scroll.leftPx) - this.#grid.scroll.leftPx;
    }

    /** Where the readable area begins over the painted rows, for a handle held at its edge: its top below the first
     * painted row's top, and its left in the content's coordinates; and the last row there is to scroll to. */
    readableEdge(visible: RowRange, geometry: ViewportGeometry): ReadableEdge {
        const columns = this.#grid.columnWidths.styles.geometry;
        return {
            topPx: Math.max(0, -geometry.scrolledTopPxOf(visible.start, this.#grid.scroll.topPx)),
            leftPx: Math.min(Math.max(this.#grid.scroll.leftPx, 0), columns.maxScrollLeftPx) + columns.pinnedWidthPx,
            lastRow: this.#grid.pager.lastRow,
        };
    }

    /** The row the Focus lands on when a Column Heading is pressed: the first on screen, so the Viewport
     * does not move for a press on the header (KB-9). */
    get firstRow(): number {
        return this.#grid.scroll.visible?.start ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- KB-9: with no row painted the Focus goes on the first row, as the C# core puts it
    }

    /** The column the Focus lands in when a Row Heading is pressed: the first on screen, so the Viewport does not
     * move for a press on the band (KB-9). */
    get firstColumn(): number {
        return this.firstCell()?.column ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- KB-9: with no row painted the Focus goes on the first column, as the C# core puts it
    }

    /** Whether any rectangle meets the painted rows and, on them, a pinned column or the painted slice of the others.
     * Before the first pass nothing is known to be out of view, and nothing is said. */
    anyInView(ranges: readonly SelectionRange[]): boolean {
        const visible = this.#grid.scroll.visible;
        if (visible === undefined) return true;
        const { pinnedCount, pinnedTrailingCount, firstTrailing } = this.#grid.columnWidths.styles.geometry;
        const scrollable = this.#grid.scroll.scrollable;
        // The rows of the bands of Pinned Rows are painted wherever the others stand (ADR-0600).
        const painted = [visible, this.#grid.bands.rowsOf(this.#grid.bands.top), this.#grid.bands.rowsOf(this.#grid.bands.bottom), ...this.#grid.bands.heldRows.map(row => rowRange(row, 1))].flatMap(rows => (rows === undefined ? [] : [rows]));
        return ranges.some(range => painted.some(rows => range.topRow < rows.start + rows.count && bottomRow(range) >= rows.start)
            && (range.leftColumn < pinnedCount || (pinnedTrailingCount > 0 && rightColumn(range) >= firstTrailing)
                || (scrollable !== undefined && range.leftColumn < scrollable.start + scrollable.count && rightColumn(range) >= scrollable.start)));
    }

    /** What covers the scroller's box, for a scroll the browser makes by itself (ADR-0204's note of 2026-12-10): the
     * header band over its top, and the Pinned Columns with the Row Headings over its left, from the resolved
     * geometry (ADR-0027, ADR-0028). Scrolling what holds the keyboard into view (a focus without preventScroll, a
     * key typed in a field out of view, the root moved in the document), the browser knows nothing of either and
     * would bring the cell in under them (ADR-0021). Nothing sideways for a Pinned Column, which is held in place
     * and never needs revealing: told the Pinned Columns cover it, the browser scrolls the rest under it for
     * nothing, at every key typed (measured, Chrome 158). The bands of Pinned Rows cover its top below the header
     * and its bottom, and nothing is declared for a cell held in a band, for the same reason (ADR-0600). */
    clearance(at: CellPosition | undefined, pinnedColumn: boolean): string {
        const geometry = this.#grid.scroll.geometry;
        const held = at !== undefined && this.#grid.bands.bandOf(at.row) !== undefined;
        const top = this.#grid.bandHeightPx + (held || geometry === undefined ? 0
            : geometry.leadingBandPx + (at === undefined ? 0 : geometry.groupRowsClearancePx(at.row)));
        const bottom = held || geometry === undefined ? 0 : geometry.trailingBandPx;
        const { pinnedWidthPx, pinnedTrailingWidthPx } = this.#grid.columnWidths.styles.geometry;
        return `${top}px ${pinnedColumn ? 0 : pinnedTrailingWidthPx}px ${bottom}px ${pinnedColumn ? 0 : pinnedWidthPx}px`;
    }

    /** The scroller declares it as its scroll padding only while the Cell Editor stands, which is when a caret is
     * revealed in it. At any other time it would have the browser scroll the rows for a control of the header's, or
     * of a Pinned Column's, that took the keyboard: both are held in place, inside what the padding calls covered.
     * With no edit open the Keyboard Field carries its own, as a scroll margin (KeyboardField). */
    padding(): string {
        const edit = this.#grid.editor.open;
        return edit === undefined ? '' : `; scroll-padding: ${this.clearance(edit.cell, this.#grid.columnWidths.styles.geometry.isHeld(edit.cell.column))}`;
    }
}
