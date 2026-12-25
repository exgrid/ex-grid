// Scrolling at the edge (ADR-0008). A drag whose pointer stands in the band along an edge scrolls the page at a rate that grows
// toward the edge, by a timer, since a pointer that rests raises no event; what is dragged follows the cell under it.

import { cell as cellPosition } from '../selection/cell';
import { edgeBandRowsPerTick } from '../selection/edge-band';
import type { GridHost } from './grid-host';

/** What scrolling at the edge asks of the grid. */
export type EdgeScrollHost<Row> = Pick<GridHost<Row>,
    'destroyed' | 'extent' | 'fillHandle' | 'geometry' | 'headings' | 'invalidate' | 'kept' | 'options' | 'presses'
    | 'referenceDrag' | 'reports' | 'scrollLeftPx' | 'scrollTopPx' | 'selection' | 'stepScroll' | 'styles' | 'touch'
    | 'visible' | 'visibleWidthPx'>;

/** How often a drag held in an edge band scrolls a step (ADR-0008). */
const edgeScrollTickMs = 50;

/** Scrolls the page a step at a time while a drag's pointer stands in the band at the grid's edge, and takes the drag along. */
export class EdgeScroll<Row> {
    readonly #grid: EdgeScrollHost<Row>;
    // Where the pointer stands in the Viewport's readable box, and the step each tick takes.
    #at: { readonly x: number; readonly y: number; readonly rows: number; readonly stepXPx: number } | undefined;
    #cancelTick: (() => void) | undefined;

    constructor(grid: EdgeScrollHost<Row>) {
        this.#grid = grid;
    }

    // The pointer of a drag is at (x, y) in the Viewport's readable box: scrolling begins, goes on at another rate, or ends. Sideways the unit is a row
    // height a rate step: columns are of unequal width, and the band has no column unit. A Heading drag
    // scrolls along its Heading's axis only (ADR-0050, item 1).
    pointerAt(viewportX: number, viewportY: number): void {
        const geometry = this.#grid.geometry;
        if (geometry === undefined || this.#grid.visible === undefined) return;
        const along = this.#grid.headings.along;
        const rows = along === 'columns' ? 0 : edgeBandRowsPerTick(viewportY, geometry.viewportHeightPx, geometry.rowsPerViewport);
        const stepXPx = along === 'rows' ? 0 : edgeBandRowsPerTick(viewportX, this.#grid.visibleWidthPx, Number.MAX_SAFE_INTEGER) * this.#grid.options.metrics.rowHeightPx;
        if (rows === 0 && stepXPx === 0) {
            this.stop();
            return;
        }
        this.#at = { x: viewportX, y: viewportY, rows, stepXPx };
        this.#cancelTick ??= this.#grid.reports.clock.setTimer(this.#onTick, edgeScrollTickMs);
    }

    // The drag ended, or its pointer left the band or the grid.
    stop(): void {
        this.#cancelTick?.();
        this.#cancelTick = undefined;
        this.#at = undefined;
    }

    // A tick: the model moves a step first, so the ticks compound deterministically, and the pass writes
    // the offset with the rows it paints there. The pointer has not moved; the cell under it has, and the
    // Extent follows it. The rate stays under the fling threshold, so the rows never turn to Placeholders.
    readonly #onTick = (): void => {
        this.#cancelTick = undefined;
        const edge = this.#at;
        if (this.#grid.destroyed || !this.#grid.presses.dragging || edge === undefined || this.#grid.geometry === undefined) return;
        this.#cancelTick = this.#grid.reports.clock.setTimer(this.#onTick, edgeScrollTickMs);
        // No rows to step is no vertical move at all: through a compressed mapping a step of nothing could
        // come back an ulp away, and the rows would drift under a Heading drag (ADR-0053).
        const top = edge.rows === 0 ? this.#grid.scrollTopPx
            : this.#grid.geometry.scrollTopStepped(this.#grid.scrollTopPx, edge.rows * this.#grid.options.metrics.rowHeightPx);
        const left = Math.min(Math.max(this.#grid.scrollLeftPx + edge.stepXPx, 0), this.#grid.styles.geometry.maxScrollLeftPx);
        const moved = this.#grid.stepScroll(top, left);
        const geometry = this.#grid.geometry;
        const row = geometry.rowAtReadable(edge.y, top, this.#grid.presses.draggedFrom);
        const column = this.#grid.styles.geometry.columnAt(edge.x + left, left);
        let changed = false;
        if (row !== undefined && column !== undefined) {
            const at = cellPosition(row, column);
            changed = this.#grid.referenceDrag.dragging ? this.#grid.referenceDrag.move(at)
                : this.#grid.fillHandle.dragging ? this.#grid.fillHandle.move(at)
                : this.#grid.touch.handleDragged ? this.#grid.touch.moveHandle(at)
                : this.#grid.headings.along === undefined ? this.#grid.kept.apply(this.#grid.selection.extendTo(at, this.#grid.extent))
                : this.#grid.headings.extendTo(row, column);
        }
        if (moved || changed) this.#grid.invalidate();
    };
}
