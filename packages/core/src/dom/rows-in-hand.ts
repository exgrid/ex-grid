// The rows the grid has in hand (ADR-0001). The source hands the Window; beside it a Pinned Row (ADR-0600) and a group row the Window's stand under
// (ADR-0711), and beyond it the few rows the grid still answers for though it paints none of them (ADR-0440 section 5, ADR-0051, ADR-0877).

import { itemAt } from '../must';
import type { CellPosition } from '../selection/cell';
import type { GridHost } from './grid-host';

/** What the rows in hand ask of the grid. */
export type RowsInHandHost<Row> = Pick<GridHost<Row>,
    'bands' | 'scroll' | 'state'>;

/** The row in hand at a place in the result: in the Window, or handed beside it or beyond it. */
export class RowsInHand<Row> {
    readonly #grid: RowsInHandHost<Row>;

    constructor(grid: RowsInHandHost<Row>) {
        this.#grid = grid;
    }

    /** The row an edit on a cell would be of: none while the rows fly past, but for a Pinned Row's (ADR-0004, ADR-0600). */
    forEdit(at: CellPosition): { readonly row: Row } | undefined {
        return this.#grid.scroll.placeholderMode && this.#grid.bands.bandOf(at.row) === undefined ? undefined : this.of(at);
    }

    /** The row the Window holds at a position, or a Pinned Row the source hands beside it, or none. */
    at(row: number): { readonly row: Row } | undefined {
        const slice = row - this.#grid.state.windowStart;
        if (slice >= 0 && slice < this.#grid.state.window.length) return { row: itemAt(this.#grid.state.window, slice) };
        // A Pinned Row the source hands beside its Window is a row in hand, wherever the Window stands (ADR-0600).
        const pinned = this.#grid.state.pinned?.find(held => held.position === row);
        if (pinned !== undefined) return { row: pinned.row };
        // So is a group row it hands with the rows it stands over (ADR-0711).
        const group = this.#grid.state.groupSpans?.spans.find(span => span.position === row)?.row;
        return group === undefined ? undefined : { row: group };
    }

    /** The row at a position of the result: in the Window, or among the rows the source names beyond the rows it hands over,
     * the one an open edit's key follows (ADR-0440 section 5) and the Focus's (ADR-0051's section of 2026-12-25). The Formula
     * Bar shows a cell there, an edit of it is read and lands there, and a Merged Cell is read there (`of`); nothing else of
     * the grid reads a row it does not show. */
    heldAt(row: number): { readonly row: Row } | undefined {
        const held = this.at(row);
        if (held !== undefined) return held;
        const beyond = this.#grid.state.beyond?.find(other => other.position === row);
        return beyond === undefined ? undefined : { row: beyond.row };
    }

    /** The row in hand that answers for the cell at a position: its own, or, for a Merged Cell that runs on into the Window from a
     * first row above it, that row as the source hands it beyond the Window (ADR-0877 section 4). The cell is in sight then, so
     * the Formula Bar shows it and typing opens it, as they do any other's. */
    of(at: CellPosition): { readonly row: Row } | undefined {
        return this.#grid.state.mergedCells?.at(at) === undefined ? this.at(at.row) : this.heldAt(at.row);
    }
}
