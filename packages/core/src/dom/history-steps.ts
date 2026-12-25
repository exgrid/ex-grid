// Undo and redo (ADR-0790). The history is the Consumer's: a key asks a step of it, and the source says in its state what the step
// put back, which is selected, brought into view and said, whoever asked for it.

import { filledWords } from '../chrome/filled-words';
import { historyLabelIds } from '../chrome/history-words';
import type { GridHistory, GridStepDirection, GridStepOutcome } from '../history/grid-history';
import { placedCells, restoredCells, type GridRestored } from '../history/restored';
import { isThenable } from '../thenable';
import { cell as cellPosition } from '../selection/cell';
import { rangeCellCount } from '../selection/range';
import { Selection } from '../selection/selection';
import type { GridSource } from '../source/grid-source';
import { InMemoryGridSource } from '../source/in-memory-source';
import { headerOf } from './grid-column';
import type { GridHost } from './grid-host';

/** What the history's steps ask of the grid. */
export type HistoryStepsHost<Row> = Pick<GridHost<Row>,
    'buttons' | 'destroyed' | 'editor' | 'extent' | 'kept' | 'labelOf' | 'live' | 'options' | 'popovers' | 'presses'
    | 'reveals' | 'rowsAsked' | 'source' | 'state' | 'totalRows' | 'works'>;

function isInMemory<Row>(source: GridSource<Row>): source is InMemoryGridSource<Row> {
    return source instanceof InMemoryGridSource;
}

/** The history's steps, undo and redo, and what a step put back. */
export class HistorySteps<Row> {
    readonly #grid: HistoryStepsHost<Row>;
    // What a step put back, as the source's state last said it, and the one still to be shown (ADR-0790 section 3). One
    // the state already held as the source was taken is an earlier step's, and is not shown.
    #seen: GridRestored<Row> | undefined;
    #owed: GridRestored<Row> | undefined;

    constructor(grid: HistoryStepsHost<Row>) {
        this.#grid = grid;
    }

    /** Ctrl+Z or Ctrl+Y asked of the history. One answered later is waited for in the Input Order, as a declared key's
     * answer is: the inputs made meanwhile land where they would had it come at once. */
    step(history: GridHistory, direction: GridStepDirection): void {
        // What a live source gathered is on screen first, as before a commit (ADR-0142 D5): a cell a step is refused over is
        // one the user can see.
        this.#grid.source.publishGathered?.();
        const can: unknown = direction === 'undo' ? history.canUndo : history.canRedo;
        if (typeof can !== 'boolean') {
            throw new TypeError(`The grid's history answered ${String(can)} for ${direction === 'undo' ? 'canUndo' : 'canRedo'}: it is true or false (ADR-0790).`);
        }
        if (!can) {
            this.#grid.live.sayOver(this.#grid.labelOf(historyLabelIds[direction].nothing));
            return;
        }
        const seen = this.#seen;
        const answer = direction === 'undo' ? history.undo() : history.redo();
        if (isThenable(answer)) {
            this.#grid.works.place(async () => {
                this.#stepped(direction, await answer, seen);
                await this.#stepShown(seen);
            });
            return;
        }
        this.#stepped(direction, answer, seen);
        const shown = this.#stepShown(seen);
        if (shown !== undefined) this.#grid.works.place(() => shown);
    }

    // A step may bring the Focus to a row the Window does not hold yet, and what is typed next is typed into it: an edit
    // cannot start before the row is there (ADR-0012), so the step is out until it is, or until nothing brings it any more.
    #stepShown(seen: GridRestored<Row> | undefined): Promise<void> | undefined {
        const { window, totalCount } = this.#grid.state;
        return this.#grid.destroyed || this.#seen === seen || window.length === totalCount ? undefined : this.#grid.rowsAsked.focusRowAnswered();
    }

    // What became of a step. One that the source has said more of, by the cells it put back, is said by those.
    #stepped(direction: GridStepDirection, outcome: GridStepOutcome | void, seen: GridRestored<Row> | undefined): void {
        if (this.#grid.destroyed) return;
        const ids = historyLabelIds[direction];
        if (typeof outcome !== 'object' || outcome.kind === 'done') {
            if (this.#seen === seen) this.#grid.live.sayOver(this.#grid.labelOf(ids.done));
            return;
        }
        if (outcome.kind === 'nothing') {
            this.#grid.live.sayOver(this.#grid.labelOf(ids.nothing));
            return;
        }
        const { row, column, message } = outcome;
        const { window, windowStart } = this.#grid.state;
        const at = window.indexOf(row as Row); // oxlint-disable-line typescript/no-unsafe-type-assertion -- looked for among the rows, not read as one
        const named = column === undefined ? undefined : this.#grid.options.columns.find(each => each.column.name === column);
        this.#grid.live.sayOver(message ?? (named === undefined ? this.#grid.labelOf(ids.refused)
            : filledWords(this.#grid.labelOf(at < 0 ? ids.refusedColumn : ids.refusedCell), { column: headerOf(named), row: String(windowStart + at + 1) })));
        this.#grid.options.onRefused?.({ kind: 'history', reason: 'stepRefused', direction, row: at < 0 ? undefined : window[at], column, message });
    }

    /** Another source: what it says a step put back is an earlier step's, and is not shown. */
    begin(restored: GridRestored<Row> | undefined): void {
        this.#seen = restored;
        this.#owed = undefined;
    }

    /** The source's state says what a step put back: shown once, by the pass that takes the state in. */
    takeIn(restored: GridRestored<Row> | undefined): void {
        if (restored === undefined || restored === this.#seen) return;
        this.#seen = restored;
        this.#owed = restored;
    }

    /** Shows what a step put back (ADR-0790 section 3), whoever asked for it: its cells selected, the first of them brought
     * into view, and the step said. An edit open keeps the Selection where it is, and the step is said over it. */
    show(was: Selection): void {
        const restored = this.#owed;
        if (restored === undefined) return;
        this.#owed = undefined;
        const { window, windowStart } = this.#grid.state;
        const { ranges, hidden } = restored.cells === undefined
            ? restoredCells(restored.rows, this.#grid.options.columns.map(({ column, editable }) => ({ value: column.value, editable })), this.#rowsHeld(window), windowStart)
            : placedCells(restored.cells, this.#grid.options.columns.map(({ column }) => column.name));
        const first = ranges[0];
        if (first !== undefined && this.#grid.editor.open === undefined) {
            const target = cellPosition(first.topRow, first.leftColumn);
            const placed = Selection.empty.placeRanges(ranges, target, this.#grid.extent);
            // As a Consumer's placement does: a drag's next move does not reshape the place from the old anchor, and the
            // Context Menu's commands were opened over other cells. The find panel stands.
            this.#grid.presses.setDragging(false);
            this.#grid.buttons.leaveCell();
            if (this.#grid.popovers.kind === 'context') this.#grid.popovers.close(true);
            this.#grid.kept.apply(placed);
            // Brought into view though the Selection is the one that stood: the user may have scrolled away from it.
            this.#grid.reveals.show(target);
        }
        const { wentFrom } = restored;
        // Rows that went leave nothing to select, and the keyboard is not left nowhere: the row in their place has it (ADR-0858).
        if (first === undefined && wentFrom !== undefined && this.#grid.editor.open === undefined && this.#grid.totalRows > 0 && this.#grid.options.columns.length > 0) {
            const column = was.focus === undefined ? 0 : Math.min(was.focus.column, this.#grid.options.columns.length - 1);
            this.#grid.kept.focusAt(cellPosition(Math.min(wentFrom, this.#grid.totalRows - 1), column));
        }
        const ids = historyLabelIds[restored.direction];
        const count = ranges.reduce((cells, range) => cells + rangeCellCount(range), 0);
        this.#grid.live.sayOver(filledWords(this.#grid.labelOf(count === 0 ? hidden ? ids.hidden : ids.done : hidden ? ids.partHidden : ids.cells), { count: String(count) }));
    }

    // The Window as the source holds it: a tree's parent is painted with the figures of the rows under it (ADR-0861), and a
    // step puts back the row held.
    #rowsHeld(window: readonly Row[]): readonly Row[] {
        const source = this.#grid.source;
        return isInMemory(source) && source.tree !== undefined ? window.map(row => source.ownRowOf(row)) : window;
    }
}
