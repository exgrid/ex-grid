// Where Ctrl+arrow stops on the Sheet shown (ADR-0050 item 2): the edges of its filled cells, indexed on the first
// Ctrl+arrow and kept in step with every change after.

import type { CellPosition, GridDirection } from '@ex-grid/core';
import type { SheetChange } from '@ex-grid/sheet-engine';
import { SheetEdges } from '../sheet-edges';
import type { SheetHost } from './sheet-host';

/** What the walk of Ctrl+arrow asks of the Sheet. */
export type DataEdgesHost = Pick<SheetHost,
    'source' | 'workbook'>;

/** The edges of the data on the Sheet shown. */
export class DataEdges {
    readonly #sheet: DataEdgesHost;
    // Where Ctrl+arrow stops on the Sheet shown: its filled cells, indexed on the first Ctrl+arrow and kept in step
    // with every change after (ADR-0050, item 2).
    #edges: SheetEdges | undefined;

    constructor(sheet: DataEdgesHost) {
        this.#sheet = sheet;
    }

    /** The cell Ctrl+arrow stops on from `from`, as the grid asks (ADR-0050 item 2). */
    readonly dataEdge = (from: CellPosition, direction: GridDirection): CellPosition => {
        const sheet = this.#sheet.source.sheet;
        this.#edges ??= SheetEdges.of(sheet);
        // Read over the cells the grid shows, as the arrows move (ADR-0731 section 4; what Excel does beside a hidden run is
        // asked of Excel).
        const places = this.#sheet.source.places;
        const at = this.#edges.find(places.place(from), direction, this.#sheet.workbook.size, places.hiddenRows, places.hiddenColumns, places.mergedCells);
        // The cell it stopped on, itself: a covered cell of a Merged Cell has no position of its own, and its row and column have.
        const row = places.gridRow(at.row);
        const column = places.gridColumn(at.column);
        if (row === undefined || column === undefined) throw new Error('Internal: Ctrl+arrow stopped on a cell the Sheet does not show.');
        return { row, column };
    };

    /** The Sheet shown is another, or its rows and columns stand elsewhere: its cells are indexed again at the next
     * Ctrl+arrow. */
    forget(): void {
        this.#edges = undefined;
    }

    /** Cells of the Sheet shown were filled or emptied. */
    moved(changes: readonly SheetChange[]): void {
        const edges = this.#edges;
        if (edges !== undefined) for (const change of changes) edges.update(this.#sheet.source.sheet, change);
    }
}
