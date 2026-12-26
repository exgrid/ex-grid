// The hover band (ADR-0029): the row under the pointer, found by the arithmetic a press goes through. Only a move onto another row
// paints anything.

import { isA } from './any-window';
import type { GridHost } from './grid-host';

/** What the hover band asks of the grid. */
export type HoverBandHost<Row> = Pick<GridHost<Row>,
    'invalidate' | 'pointer' | 'rowPanels' | 'viewport'>;

/** Follows the pointer from row to row, so the row under it can be painted as hovered. */
export class HoverBand<Row> {
    readonly #grid: HoverBandHost<Row>;
    // The row under the pointer, while the hover band is on and the pointer is over a row (ADR-0029).
    #over: number | undefined;

    constructor(grid: HoverBandHost<Row>) {
        this.#grid = grid;
    }

    get row(): number | undefined {
        return this.#over;
    }

    /** The hover band (ADR-0029): the pointer moving onto another row moves it, by the same arithmetic a press
     * goes through; a move within the row it stands on paints nothing. Cells take no pointer events, so a move
     * over the rows lands on the Viewport. Inside it but on an element of its own, the editor or a Consumer's
     * control, the band stands; on the header, a scrollbar or a Row Panel no row is under the pointer, and it goes. */
    readonly onMove = (event: MouseEvent): void => {
        if (event.target !== this.#grid.viewport) {
            if (!(isA(event.target, 'Node') && this.#grid.viewport.contains(event.target)) || this.#grid.rowPanels.contains(event.target)) this.drop();
            return;
        }
        const row = this.#grid.pointer.cellUnder(event)?.row;
        if (row === this.#over) return;
        this.#over = row;
        this.#grid.invalidate();
    };

    /** The band gone in the pass under way, or before one asked for already. */
    forget(): void {
        this.#over = undefined;
    }

    /** The pointer leaving the rows, or the rows moving under it, takes the band with it. */
    readonly drop = (): void => {
        if (this.#over === undefined) return;
        this.#over = undefined;
        this.#grid.invalidate();
    };
}
