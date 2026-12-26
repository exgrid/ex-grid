// The user's own writes count as seen, for the Overwrite Notice (ADR-0142, D1).
//
// A write the grid raises for the user's own gesture is followed from the moment it is raised until it settles, by the
// positions it covers. An editor opened over one of its cells while it has not settled awaits it, and when it settles the
// editor's seen text becomes what the cell paints then: the change it brings is the user's own. After that, any change
// under the editor is told. A write settles at a point in the grid's order of events, never at a time and never by
// comparing text: once its handler has returned unrefused and a new Window, another list or another start, has been taken
// in since it was raised. A bound source is asked to put out what it gathered as the handler returns (D5), so a source that
// publishes the Consumer's write at once settles it at once. An order move or another source lets it go, as does a Window
// that holds none of its rows; an editor that awaited it reads the cell then too.

import { defined, itemAt } from '../must';
import type { CellPosition } from '../selection/cell';
import { bottomRow, type SelectionRange } from '../selection/range';
import { sameItems } from '../same-items';
import type { GridHost } from './grid-host';

/**
 * A write the grid raised for one of the user's own gestures (ADR-0142, D1) — an Edit Intent, a paste or fill
 * intent, a Clear Intent — until it settles: the source, the order and the columns its positions are written
 * in, and the cells of it the Window held when it was raised. Positions only, never a row or a string
 * (ADR-0160).
 */
export interface UserWrite {
    readonly source: unknown;
    readonly sequence: number;
    /** The columns its positions are written among, by name: other columns name other cells. */
    readonly columnNames: readonly string[];
    /** Its cells, by row and then column. */
    readonly cells: Map<number, Set<number>>;
    /** How many cells it follows. */
    cellCount: number;
    /** Whether its intent's handler has returned, and did not refuse it. */
    answered: boolean;
    /** Whether a new Window has been taken in since it was raised. */
    windowTakenIn: boolean;
}

/** What the following of the user's own writes asks of the grid. */
export type UserWritesHost<Row> = Pick<GridHost<Row>,
    'editedRow' | 'inHand' | 'kept' | 'options' | 'scroll' | 'sequence' | 'source' | 'state' | 'statusLine'>;

// The bounds on what D1 follows, for a Consumer that never hands over a new Window: cells per write, the
// painted rows first, and writes kept. Beyond them a cell is not followed, and an editor opened on it tells
// the user's own write arriving under it as a change, erring towards a notice (ADR-0142).
const userWriteCellsFollowed = 1024;
const userWritesKept = 64;

/** The writes of the user's own that have not settled yet. */
export class UserWrites<Row> {
    readonly #grid: UserWritesHost<Row>;
    // Oldest first.
    readonly #kept: UserWrite[] = [];

    constructor(grid: UserWritesHost<Row>) {
        this.#grid = grid;
    }

    /** Notes a write as it is raised, before the Consumer hears it: the cells of it the Window holds, the
     * painted rows first, as far as the bound. */
    note(targets: readonly SelectionRange[]): UserWrite {
        const write: UserWrite = {
            source: this.#grid.source, sequence: this.#grid.sequence(), columnNames: this.#grid.kept.columnNames, cells: new Map(), cellCount: 0,
            answered: false, windowTakenIn: false,
        };
        const visible = this.#grid.scroll.visible;
        if (visible !== undefined) this.#follow(targets, visible.start, visible.start + visible.count - 1, write);
        const { window, windowStart } = this.#grid.state;
        this.#follow(targets, windowStart, windowStart + window.length - 1, write);
        // The values summed may move with it (ADR-0130).
        this.#grid.statusLine.askSummaryAgain();
        if (write.cellCount > 0) {
            this.#kept.push(write);
            if (this.#kept.length > userWritesKept) {
                // Past the bound: no longer followed, and an editor that awaited it keeps what it saw.
                this.#grid.editedRow.awaitNoMore(defined(this.#kept.shift(), 'the oldest write followed'), false);
            }
        }
        return write;
    }

    #follow(targets: readonly SelectionRange[], fromRow: number, toRow: number, write: UserWrite): void {
        const columnCount = this.#grid.options.columns.length;
        for (const range of targets) {
            for (let row = Math.max(range.topRow, fromRow); row <= Math.min(bottomRow(range), toRow); row++) {
                if (this.#grid.inHand.at(row) === undefined) continue;
                let columns = write.cells.get(row);
                for (let column = Math.max(range.leftColumn, 0); column < Math.min(range.leftColumn + range.columnCount, columnCount); column++) {
                    if (write.cellCount >= userWriteCellsFollowed) return;
                    if (columns === undefined) {
                        columns = new Set();
                        write.cells.set(row, columns);
                    }
                    if (columns.has(column)) continue;
                    columns.add(column);
                    write.cellCount += 1;
                }
            }
        }
    }

    /** The unsettled writes of the user's own over a cell an editor opens on, under the source, the order and
     * the columns now. */
    over(at: CellPosition): Set<UserWrite> {
        const sequence = this.#grid.sequence();
        return new Set(this.#kept.filter(write => write.source === this.#grid.source && write.sequence === sequence
            && sameItems(write.columnNames, this.#grid.kept.columnNames) && write.cells.get(at.row)?.has(at.column) === true));
    }

    /** A write's handler is done (D1, D5), after the source put out what it gathered. One refused, or whose
     * handler threw, is taken back: nothing says it wrote. An accepted one settles now if a new Window was
     * taken in since it was raised, and otherwise with the first one taken in after this. */
    answered(write: UserWrite, refused: boolean): void {
        const kept = this.#kept.indexOf(write);
        if (refused) {
            if (kept >= 0) this.#kept.splice(kept, 1);
            this.#grid.editedRow.awaitNoMore(write, false);
            return;
        }
        write.answered = true;
        if (!write.windowTakenIn || kept < 0) return;
        this.#kept.splice(kept, 1);
        this.#grid.editedRow.awaitNoMore(write, true);
    }

    /** The user's own writes against the Window just taken in (D1). Under another source or another order a
     * write's positions name other rows, and it goes. A new Window lets go of the cells whose rows it no
     * longer holds, and is the one a write waits for: one whose handler has returned settles. The same
     * Window again settles nothing. */
    takenIn(previous: readonly Row[], previousStart: number): void {
        if (this.#kept.length === 0) return;
        const { window, windowStart } = this.#grid.state;
        const newWindow = previous !== window || previousStart !== windowStart;
        const sequence = this.#grid.sequence();
        for (let i = this.#kept.length - 1; i >= 0; i--) {
            const write = itemAt(this.#kept, i);
            let goes: boolean;
            if (write.source !== this.#grid.source || write.sequence !== sequence) {
                goes = true;
            } else if (!newWindow) {
                goes = false;
            } else {
                for (const [row, columns] of write.cells) {
                    if (this.#grid.inHand.at(row) !== undefined) continue;
                    write.cells.delete(row);
                    write.cellCount -= columns.size;
                }
                write.windowTakenIn = true;
                goes = write.answered || write.cellCount === 0;
            }
            if (!goes) continue;
            this.#kept.splice(i, 1);
            this.#grid.editedRow.awaitNoMore(write, true);
        }
    }
}
