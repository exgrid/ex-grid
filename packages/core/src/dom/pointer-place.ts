// Where a pointer is (ADR-0012). An event's offsets are the browser's fact: the cell under it is read from them, the scroll offsets the grid holds and
// the geometry it paints by, and no layout is asked for.

import { cell as cellPosition, type CellPosition } from '../selection/cell';
import type { GridHost } from './grid-host';

/** What reading a pointer's place asks of the grid. */
export type PointerPlaceHost<Row> = Pick<GridHost<Row>,
    'bandHeightPx' | 'columnWidths' | 'headerPx' | 'metaIsPrimary' | 'options' | 'presses' | 'rowHeadings' | 'scroll'
    | 'spacer'>;

/** Where a pointer event is, among the cells and over the header, by arithmetic on its offsets: nothing is measured. */
export class PointerPlace<Row> {
    readonly #grid: PointerPlaceHost<Row>;

    constructor(grid: PointerPlaceHost<Row>) {
        this.#grid = grid;
    }

    /** Whether a press adds or takes out (ADR-0012): Ctrl, or Meta where Meta is Command; Shift outranks it. */
    toggles(event: MouseEvent): boolean {
        return !event.shiftKey && (event.ctrlKey || (event.metaKey && this.#grid.metaIsPrimary));
    }

    /** The column a press or a click on the header names, or none: the corner where the Headings meet names
     * none, nor does the dead space past the last column, where columnAt would clamp for a drag, nor a Header
     * Group's rectangle, which is not the leaf under it (ADR-0032). */
    headerColumnAt(event: MouseEvent): number | undefined {
        const column = this.columnUnderHeader(event);
        if (column === undefined) return undefined;
        const layout = this.#grid.options.headerLayout;
        if (layout.tierCount > 0 && event.offsetY < this.#grid.headerPx - (layout.leafTierSpanOf(column) * this.#grid.options.metrics.headerHeightPx)) {
            return undefined;
        }
        return column;
    }

    /** The column under a press on the header, whatever tier it is in: none in the corner where the Headings
     * meet, or past the last column, where columnAt would clamp for a drag. */
    columnUnderHeader(event: MouseEvent): number | undefined {
        const geometry = this.#grid.columnWidths.styles.geometry;
        const x = event.offsetX;
        if (!Number.isFinite(x) || !Number.isFinite(event.offsetY) || geometry.isInLead(x, this.#grid.scroll.leftPx)
            || x < 0 || x >= geometry.totalWidthPx) return undefined;
        return geometry.columnAt(x, this.#grid.scroll.leftPx);
    }

    /** Whether a pointer on the rows or the header is over the Row Headings' strip, which names no column (ADR-0050, item 1). */
    inRowHeadings(at: { readonly offsetX: number }): boolean {
        return this.#grid.rowHeadings.style !== undefined && this.#grid.columnWidths.styles.geometry.isInLead(at.offsetX, this.#grid.scroll.leftPx);
    }

    /** Where a pointer on the Viewport stands in its readable box, down from the top of the rows, or none
     * with no rows painted to read it against. */
    viewportYOf(event: MouseEvent): number | undefined {
        const geometry = this.#grid.scroll.geometry;
        const visible = this.#grid.scroll.visible;
        const point = this.pointOf(event);
        return geometry === undefined || visible === undefined || point === undefined
            ? undefined
            : point.y + geometry.offsetPxOf(visible.start) - geometry.contentOffsetAt(this.#grid.scroll.topPx);
    }

    /** The cell under a pointer on the Viewport, by arithmetic on its offsets (ADR-0012): rows counted from
     * the row painted first, columns from the content's left edge. */
    cellUnder(event: MouseEvent): CellPosition | undefined {
        const point = this.pointOf(event);
        return point === undefined ? undefined : this.cellAt(point.x, point.y);
    }

    /** Where a pointer event is, in offsets into the Viewport. A press on the scroll content itself is one the browser
     * aimed before the grid had painted at a scroll it had not reported yet: GridPresses.onRootPress reads that scroll first, and
     * the press is then read where it was made, from the content's own offsets, the scroll offset and the header band,
     * as the Viewport's offsets would read it (ADR-0012, 2026-10-29 and 2026-12-14). Its place in the content is the
     * browser's fact, not a measurement. Outside the readable box there is no cell to read. */
    pointOf(event: MouseEvent): { readonly x: number; readonly y: number } | undefined {
        if (event.target !== this.#grid.spacer) return { x: event.offsetX, y: event.offsetY };
        const geometry = this.#grid.scroll.geometry;
        const visible = this.#grid.scroll.visible;
        if (geometry === undefined || visible === undefined) return undefined;
        const readable = event.offsetY - this.#grid.scroll.topPx - this.#grid.bandHeightPx;
        if (readable < 0 || readable >= geometry.viewportHeightPx) return undefined;
        return { x: event.offsetX, y: readable - geometry.offsetPxOf(visible.start) + geometry.contentOffsetAt(this.#grid.scroll.topPx) };
    }

    /** The cell at a pair of offsets into the Viewport, whose top edge is the first painted row's. */
    cellAt(x: number, y: number): CellPosition | undefined {
        const geometry = this.#grid.scroll.geometry;
        const visible = this.#grid.scroll.visible;
        if (geometry === undefined || visible === undefined) return undefined;
        // Read in the readable area, where a band's pixels are its Pinned Row's (ADR-0600).
        const row = geometry.rowAtReadable(y + geometry.offsetPxOf(visible.start) - geometry.contentOffsetAt(this.#grid.scroll.topPx), this.#grid.scroll.topPx,
            this.#grid.presses.draggedFrom);
        const column = this.#grid.columnWidths.styles.geometry.columnAt(x, this.#grid.scroll.leftPx);
        return row === undefined || column === undefined ? undefined : cellPosition(row, column);
    }
}
