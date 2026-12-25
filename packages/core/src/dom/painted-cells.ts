// Which cells are in the document (ADR-0004, ADR-0033), told by the rows and columns the last pass painted and never by looking for their elements.

import { cell as cellPosition, type CellPosition } from '../selection/cell';
import { bottomRow, rightColumn } from '../selection/range';
import { spanOf } from '../selection/selection';
import type { GridHost } from './grid-host';

/** What the painted cells ask of the grid. */
export type PaintedCellsHost<Row> = Pick<GridHost<Row>,
    'bands' | 'columnWidths' | 'extent' | 'ids' | 'inHand' | 'scroll' | 'state'>;

/** Which rows and cells are in the document now, by what the last pass painted. */
export class PaintedCells<Row> {
    readonly #grid: PaintedCellsHost<Row>;

    constructor(grid: PaintedCellsHost<Row>) {
        this.#grid = grid;
    }

    /** The id a cell's element carries while it is painted, which the Keyboard Field names the Focus by (ADR-0033). */
    idOf(position: CellPosition): string {
        return `${this.#grid.ids}r${position.row}c${position.column}`;
    }

    /** Whether a row is among those painted now, its data in hand. */
    hasRow(row: number): boolean {
        // A Pinned Row is painted in its band whenever it is in hand (ADR-0600).
        if (this.#grid.bands.bandOf(row) !== undefined) return this.#grid.inHand.at(row) !== undefined;
        const visible = this.#grid.scroll.visible;
        if (visible === undefined || row < visible.start || row >= visible.start + visible.count) return false;
        const slice = row - this.#grid.state.windowStart;
        return slice >= 0 && slice < this.#grid.state.window.length;
    }

    /** Whether a cell is in the DOM now: its row painted with its data, and its column pinned or in the horizontal slice,
     * never mid-fling, when the scrollable cells are skipped (ADR-0004, ADR-0033). */
    hasCell(position: CellPosition): boolean {
        if (!this.hasRow(position.row)) return false;
        if (this.#grid.columnWidths.styles.geometry.isHeld(position.column)) return true;
        const columns = this.#grid.scroll.scrollable;
        return !this.#grid.scroll.placeholderMode && columns !== undefined
            && position.column >= columns.start && position.column < columns.start + columns.count;
    }

    /** The painted cell that stands for the Focus to assistive technology: its own, or, on a Merged Cell whose first cell is
     * scrolled away, the first of its cells on screen (ADR-0877 section 5). Undefined where none of it is painted. */
    naming(focus: CellPosition): CellPosition | undefined {
        if (this.hasCell(focus)) return focus;
        const span = spanOf(focus, this.#grid.extent);
        if (span.rowCount === 1 && span.columnCount === 1) return undefined;
        const { topRow, leftColumn } = span;
        const rows = this.#grid.scroll.visible === undefined ? [topRow] : [topRow, Math.min(Math.max(topRow, this.#grid.scroll.visible.start), bottomRow(span)), bottomRow(span)];
        const columns = this.#grid.scroll.scrollable === undefined ? [leftColumn] : [leftColumn, Math.min(Math.max(leftColumn, this.#grid.scroll.scrollable.start), rightColumn(span))];
        for (const row of rows) for (const column of columns) if (this.hasCell(cellPosition(row, column))) return cellPosition(row, column);
        return undefined;
    }
}
