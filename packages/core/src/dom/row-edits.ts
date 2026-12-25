// Rows added and deleted from the grid (ADR-0858): the grid asks, the Consumer writes and says what it did, and the Focus is
// placed once the rows on screen are those its answer left.

import { filledWords } from '../chrome/filled-words';
import { defined, itemAt } from '../must';
import { isThenable } from '../thenable';
import { cell as cellPosition } from '../selection/cell';
import { rangeContains } from '../selection/range';
import type { Selection } from '../selection/selection';
import type { GridSource } from '../source/grid-source';
import { InMemoryGridSource } from '../source/in-memory-source';
import {
    GridDeleteRowsIntent, GridInsertRowsIntent, insertionBeside, placeOfAdded, rowsRefusal, rowsTouched, type RowsAdded,
    type RowsRefusalReason,
} from '../rows/row-intents';
import { rowLabelIds, rowsRefusalLabelIds } from '../chrome/row-words';
import type { GridHost } from './grid-host';

/** What adding and deleting rows asks of the grid. */
export type RowEditsHost<Row> = Pick<GridHost<Row>,
    'destroyed' | 'focusAt' | 'gate' | 'handedVersion' | 'invalidate' | 'labelOf' | 'live' | 'options'
    | 'reconcileSelection' | 'selection' | 'sequence' | 'source' | 'state' | 'totalRows' | 'works'>;

/** What the Consumer said it did with a rows' intent, and where the Focus goes for it (ADR-0858). */
type RowsDone<Row> =
    | { readonly kind: 'added'; readonly said: RowsAdded<Row>; readonly column: number }
    | { readonly kind: 'deleted'; readonly count: number; readonly row: number; readonly column: number };

/** The same, with what the gesture was made over, until the rows it left arrive. */
interface RowsPlaced<Row> {
    readonly source: GridSource<Row>;
    readonly version: number;
    readonly selection: Selection;
    readonly done: RowsDone<Row>;
}

/** Asks the Consumer to add rows or to delete them, and places the Focus by what it says it did. */
export class RowEdits<Row> {
    readonly #grid: RowEditsHost<Row>;
    // Where the Focus goes with the next order, once rows were added or deleted by a gesture (ADR-0858).
    #placed: RowsPlaced<Row> | undefined;

    constructor(grid: RowEditsHost<Row>) {
        this.#grid = grid;
    }

    insert(side: 'above' | 'below'): void {
        this.#grid.source.publishGathered?.();
        this.#grid.reconcileSelection();
        const heard = this.#grid.options.onInsertRows;
        if (heard === undefined) return;
        const { focus, ranges } = this.#grid.selection;
        // A grid with no rows has nothing to select, and its first row is asked for all the same.
        const empty = this.#grid.totalRows === 0;
        const refused = empty ? undefined : rowsRefusal(ranges, this.#grid.totalRows, this.#grid.options.columns.length);
        const range = focus === undefined ? undefined : ranges.find(each => rangeContains(each, focus));
        if (refused !== undefined || (!empty && range === undefined)) {
            this.#refuse(refused === undefined ? 'emptySelection' : refused);
            return;
        }
        const at = range === undefined ? { beside: undefined, position: 0, count: 1 } : insertionBeside(range, side);
        const { window, windowStart } = this.#grid.state;
        const intent = new GridInsertRowsIntent<Row>(side, at.beside === undefined ? undefined : window[at.beside - windowStart], at.position, at.count, this.#grid.handedVersion());
        const column = focus === undefined ? 0 : focus.column;
        this.#ask(() => heard(intent), () => intent.said === undefined ? undefined : { kind: 'added', said: intent.said, column });
    }

    delete(): void {
        this.#grid.source.publishGathered?.();
        this.#grid.reconcileSelection();
        const heard = this.#grid.options.onDeleteRows;
        if (heard === undefined) return;
        const selection = this.#grid.selection;
        const refused = rowsRefusal(selection.ranges, this.#grid.totalRows, this.#grid.options.columns.length);
        if (refused !== undefined) {
            this.#refuse(refused);
            return;
        }
        const intent = new GridDeleteRowsIntent(rowsTouched(selection.ranges), this.#grid.handedVersion());
        const column = defined(selection.focus, 'the Focus of a Selection that names rows').column;
        const top = itemAt(intent.ranges, 0).start;
        this.#ask(() => heard(intent), () => intent.said === undefined ? undefined : { kind: 'deleted', count: intent.said, row: top, column });
    }

    // Raises a rows' intent, and owes the Focus its place once the Consumer has said what it did. An answer that comes later
    // is waited for in the Input Order, so what is typed after the key lands where it would had it come at once.
    #ask(raise: () => void | PromiseLike<void>, done: () => RowsDone<Row> | undefined): void {
        const asked = { source: this.#grid.source, version: this.#grid.sequence(), selection: this.#grid.selection };
        const answered = (): void => {
            if (this.#grid.destroyed) return;
            const said = done();
            if (said === undefined) return;
            this.#grid.source.publishGathered?.();
            this.#placed = { ...asked, done: said };
            this.#grid.reconcileSelection();
            this.#grid.invalidate();
        };
        const answer = this.#grid.gate.asOneStep(raise);
        if (isThenable(answer)) this.#grid.works.place(async () => { await answer; answered(); });
        else answered();
    }

    // As the grid takes in rows: once those the Consumer's answer left are among them, the Focus has its place, except where
    // the columns moved with them. `was` is the Selection before they came.
    takenIn(was: Selection, columnsMoved: boolean): void {
        const placed = this.#placed;
        if (placed === undefined || !this.#arrived(placed)) return;
        this.#placed = undefined;
        if (!columnsMoved) this.#place(placed, was);
    }

    // Whether the rows on screen are those the Consumer's answer left. A source of `GridSource.from` has them as it answers,
    // a Filter that hides them included. Rows given as `rows` come with the next options, as another source, and one that
    // fetches brings them under a new order: until then the place is owed. Rows none of which is shown have no place to wait for.
    #arrived({ source, version, done }: RowsPlaced<Row>): boolean {
        if (done.kind === 'added' && 'position' in done.said && done.said.position === undefined) return true;
        return this.#grid.source !== source || this.#grid.sequence() !== version || (this.#grid.options.own === undefined && source instanceof InMemoryGridSource);
    }

    #refuse(reason: RowsRefusalReason): void {
        this.#grid.live.sayRefusal(this.#grid.labelOf(rowsRefusalLabelIds[reason]));
        this.#grid.options.onRefused?.({ kind: 'rows', reason });
    }

    // The Focus on the first row added, or on the row that took a deleted one's place, and what was done said. The order the
    // rows arrived in dropped the Selection (ADR-0011); this places it anew by the rows. A Selection the user placed since
    // the gesture is theirs, and stays.
    #place({ done, selection }: RowsPlaced<Row>, was: Selection): void {
        const { window, windowStart } = this.#grid.state;
        const { row, hidden } = done.kind === 'added' ? placeOfAdded(done.said, window, windowStart)
            : { row: this.#grid.totalRows === 0 ? undefined : Math.min(done.row, this.#grid.totalRows - 1), hidden: false };
        if ((was === selection || was.isEmpty) && row !== undefined && row < this.#grid.totalRows && done.column < this.#grid.options.columns.length) {
            this.#grid.focusAt(cellPosition(row, done.column));
        }
        if (done.kind === 'deleted') {
            this.#grid.live.sayRefusal(filledWords(this.#grid.labelOf(rowLabelIds.deleted), { count: String(done.count) }));
        } else {
            // A source that fetches may hold a row outside its Window: only one that has every row, or the Consumer, can say
            // that one is hidden.
            const known = 'position' in done.said || this.#grid.source instanceof InMemoryGridSource;
            const count = 'position' in done.said ? done.said.count : done.said.rows.length;
            this.#grid.live.sayRefusal(filledWords(this.#grid.labelOf(hidden && known ? rowLabelIds.addedHidden : rowLabelIds.added), { count: String(count) }));
        }
    }
}
