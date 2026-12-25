// The Selection the grid keeps (ADR-0011). It is written in positions, so it stands only while the rows' order and the columns do; what is dropped leaves
// its traces to what waits for it. A view read of the grid is shown again with the rows it was read over (ADR-0331), and what a Consumer
// places is judged against the order the Consumer read (ADR-0050).

import { defined } from '../must';
import { sameCell, type CellPosition } from '../selection/cell';
import { HeldSelection } from '../selection/held';
import type { MergedRanges } from '../selection/merged-ranges';
import { bottomRow, type SelectionRange } from '../selection/range';
import { Selection } from '../selection/selection';
import type { GridSource, GridSourceState } from '../source/grid-source';
import { sameItems } from '../same-items';
import type { GridViewRead, ViewPlace } from './grid-options';
import type { GridHost } from './grid-host';

/** What the kept Selection asks of the grid. */
export type KeptSelectionHost<Row> = Pick<GridHost<Row>,
    'aims' | 'buttons' | 'commits' | 'copies' | 'editedRow' | 'extent' | 'handedVersion' | 'history' | 'inputOrder'
    | 'invalidate' | 'live' | 'message' | 'options' | 'popovers' | 'presses' | 'reveals' | 'rowEdits' | 'scroll'
    | 'sequence' | 'source' | 'state' | 'toggledFocus'>;

// Whether a placement names a list of ranges, placed as handed, and not the one range a click leaves (ADR-0050 item 4).
const isRangeList = (place: SelectionRange | readonly SelectionRange[]): place is readonly SelectionRange[] => Array.isArray(place);

// A place a Consumer hands is refused by name where it holds no cell, or its Focus lies outside it.
function checkPlace({ range, focus }: ViewPlace): void {
    if (!Number.isInteger(range.topRow) || !Number.isInteger(range.leftColumn) || range.topRow < 0 || range.leftColumn < 0
        || !Number.isInteger(range.rowCount) || !Number.isInteger(range.columnCount) || range.rowCount < 1 || range.columnCount < 1) {
        throw new RangeError('A range starts at row and column 0 or after and holds a cell at least (ADR-0050).');
    }
    if (!Number.isInteger(focus.row) || !Number.isInteger(focus.column)
        || focus.row < range.topRow || focus.row > bottomRow(range) || focus.column < range.leftColumn || focus.column >= range.leftColumn + range.columnCount) {
        throw new RangeError('The Focus is placed inside the range it belongs to (ADR-0050, ADR-0052).');
    }
}

/** Holds the grid's Selection against the order and the columns it was made under, and drops it when either moves. */
export class KeptSelection<Row> {
    readonly #grid: KeptSelectionHost<Row>;
    // The Selection, under the version it was made under (ADR-0011).
    #held = HeldSelection.empty(0);
    // The source the held Selection was last reconciled with, to tell another source from a moved order.
    #source: GridSource<Row> | undefined;
    // The columns it was last reconciled with, by name, in their order.
    #columnNames: readonly string[] = [];
    // The Selection the Consumer last heard.
    #raised: Selection = Selection.empty;
    // The cells merged when the Selection was last fitted to them.
    #mergedCells: MergedRanges | undefined;
    // The views this grid read (`read`), each holding the grid's own Selection and the set of rows it was read of; the
    // one handed back to be shown when the grid takes the version it names, in place of the empty Selection a new
    // version leaves (ADR-0331). A view of rows never shown (`showUnread`) brings a set of its own.
    readonly #viewsRead = new WeakMap<GridViewRead, { readonly selection: Selection; readonly set: number }>();
    #viewAhead: {
        readonly selection: Selection | ViewPlace | undefined; readonly set: number | undefined;
        readonly version: number; readonly topPx: number; readonly leftPx: number;
    } | undefined;
    // The state the Selection was last reconciled under: the Window an edit leaving its set is read from.
    #reconciledState: GridSourceState<Row> | undefined;

    constructor(grid: KeptSelectionHost<Row>) {
        this.#grid = grid;
    }

    /** The Selection as it stands, whatever order it was made under. */
    get selection(): Selection {
        return this.#held.selection;
    }

    get columnNames(): readonly string[] {
        return this.#columnNames;
    }

    get held(): HeldSelection {
        return this.#held;
    }

    /** Places what a Consumer asks for, or says why it cannot be (ADR-0050, item 4). Whether it was placed. */
    place(ranges: SelectionRange | readonly SelectionRange[], focus: CellPosition, rowSequenceVersion: number): boolean {
        // Changes a live source gathered are the order's before the check, as a commit's are (ADR-0142 D5).
        this.#grid.source.publishGathered?.();
        const extent = this.#grid.extent;
        if (extent.rowCount === 0 || extent.columnCount === 0) {
            throw new RangeError(`The grid has no cells to place a Selection on (${String(extent.rowCount)} rows × ${String(extent.columnCount)} columns) (ADR-0050).`);
        }
        // Checked first, and before anything changes: a place outside the grid is the Consumer's mistake, whatever
        // else holds, and commits nothing. The Selection is made here, once, from what was handed as the call was
        // made: a handler the open edit's commit calls below may write to the Consumer's own list, ranges or Focus.
        const placed = isRangeList(ranges) ? this.selection.placeRanges(ranges, focus, extent) : this.selection.place(ranges, focus, extent);
        const target = defined(placed.focus, 'the Focus placed');
        // The version the grid hands, which is the source's own and the one a Consumer reads.
        if (rowSequenceVersion !== this.#grid.handedVersion()) {
            this.#grid.options.onRefused?.({ kind: 'placement', reason: 'orderMoved' });
            return false;
        }
        // The source and the columns the request was made under: the version alone cannot tell a replaced source
        // (ADR-0142), and column positions name other columns once the columns move (ADR-0011).
        const source = this.#grid.source;
        const names = this.#grid.options.columns.map(({ column }) => column.name);
        this.#grid.inputOrder.count();
        this.#grid.invalidate();
        // The Consumer's call is answered here: a commit pending makes it false, and nothing takes it again.
        if (!this.#grid.commits.commit(false)) return false;
        // A menu standing at the old place closes, and a drag ends, so its next move does not reshape the place
        // from the old anchor.
        this.#grid.popovers.close(true);
        this.#grid.presses.setDragging(false);
        this.#grid.buttons.leaveCell();
        // The commit's intent may have moved the order or handed over another source: the positions name other
        // rows now (ADR-0011, ADR-0142).
        if (source !== this.#grid.source) {
            this.#grid.options.onRefused?.({ kind: 'placement', reason: 'sourceChanged' });
            return false;
        }
        if (!sameItems(names, this.#grid.options.columns.map(({ column }) => column.name))) {
            this.#grid.options.onRefused?.({ kind: 'placement', reason: 'columnsMoved' });
            return false;
        }
        if (rowSequenceVersion !== this.#grid.handedVersion()) {
            this.#grid.options.onRefused?.({ kind: 'placement', reason: 'orderMoved' });
            return false;
        }
        this.reconcile();
        // The commit may have changed how many rows there are under the same order, as a fetching source's total
        // can: a place that no longer fits names rows that are not there, which the order moving says.
        const now = this.#grid.extent;
        if (placed.ranges.some(range => range.topRow + range.rowCount > now.rowCount || range.leftColumn + range.columnCount > now.columnCount)) {
            this.#grid.options.onRefused?.({ kind: 'placement', reason: 'orderMoved' });
            return false;
        }
        // Revealed in the Viewport; the page is not moved for it, as a Consumer's placement is no move the grid made
        // (ADR-0204): a Name Box's Go To scrolls the grid, never the page under it.
        if (this.apply(placed)) {
            this.#grid.reveals.show(target);
        }
        return true;
    }

    /** Drops the Selection when the positions it is written in stop meaning what they meant (ADR-0011): the
     * Row Sequence Version for the rows, which moves on with another source too, and the columns by name,
     * in order, never the array's identity, which a Framework Adapter hands afresh on every render. */
    reconcile(): void {
        const left = this.#reconciledState;
        this.#reconciledState = this.#grid.state;
        const version = this.#grid.sequence();
        const names = this.#grid.options.columns.map(({ column }) => column.name);
        const columnsMoved = !sameItems(names, this.#columnNames);
        const was = this.selection;
        this.#grid.toggledFocus.review(was);
        this.#held = columnsMoved ? HeldSelection.empty(version) : this.#held.under(version);
        const kept = columnsMoved ? this.#grid.toggledFocus.afterColumns(names) : this.#grid.toggledFocus.afterRows();
        if (kept !== undefined) this.#held = HeldSelection.of(version, Selection.empty.click(kept, this.#grid.extent));
        // A view handed ahead is taken with the version it names, so the Selection and the version arrive together
        // and nothing between them meets an empty one (ADR-0331). One that does not fit the rows shown is not.
        const ahead = this.#viewAhead;
        if (ahead !== undefined && ahead.version === this.#grid.handedVersion()) {
            this.#viewAhead = undefined;
            this.#grid.editedRow.showSet(ahead.set, left);
            const extent = this.#grid.extent;
            const fits = (range: SelectionRange): boolean => bottomRow(range) < extent.rowCount && range.leftColumn + range.columnCount <= extent.columnCount;
            // Rows never shown with no place given are left with nothing selected, as a new version leaves them.
            const shown = ahead.selection;
            if (!columnsMoved && shown !== undefined) {
                if (shown instanceof Selection) {
                    if (shown.ranges.every(fits)) this.#held = HeldSelection.of(version, shown);
                } else if (fits(shown.range)) {
                    this.#held = HeldSelection.of(version, Selection.empty.place(shown.range, shown.focus, extent));
                    // A place handed with the rows is gone to, as a placement among the rows shown reveals its Focus.
                    this.#grid.reveals.show(shown.focus);
                }
            }
            // The offsets come back either way: the browser keeps them inside the rows shown.
            this.#grid.scroll.standAt(ahead.topPx, ahead.leftPx);
        }
        this.#grid.rowEdits.takenIn(was, columnsMoved);
        this.#grid.history.show(was);
        // Cells merged or unmerged under a Selection that stands: its ranges hold whole merges again (ADR-0877).
        const { mergedCells } = this.#grid.state;
        if (mergedCells !== this.#mergedCells || ahead !== undefined) {
            this.#mergedCells = mergedCells;
            this.#held = this.#held.with(this.selection.refitted(this.#grid.extent));
        }
        if (!was.isEmpty && this.selection.isEmpty) {
            this.#grid.aims.lost({
                focus: columnsMoved ? undefined : was.focus,
                reason: this.#grid.source === this.#source ? 'orderMoved' : 'sourceChanged',
                chosenAction: columnsMoved || was.focus === undefined ? undefined : this.#grid.buttons.chosenAt(was.focus),
                told: false,
            });
        }
        this.#source = this.#grid.source;
        this.#columnNames = names;
        this.#grid.popovers.reconcile(columnsMoved);
        this.#grid.editedRow.reconcile();
        // The Copied Range is written in the same coordinates and dropped on the same triggers; it also goes
        // when a copied cell the Window holds comes to read otherwise (ADR-0170).
        this.#grid.copies.reviewOutline();
    }

    /** Takes a gesture's Selection; whether it changed anything. */
    apply(next: Selection): boolean {
        this.#grid.aims.taken();
        if (next.equals(this.selection)) return false;
        this.#held = this.#held.with(next);
        return true;
    }

    /** The set of rows a view handed back is about to show (ADR-0331), or none. */
    get rowSetAhead(): number | undefined {
        return this.#viewAhead?.set;
    }

    /** The Consumer hears the Selection the pass painted, once however many gestures made it, and the live
     * region is armed for it (ADR-0033). */
    raise(): void {
        const selection = this.selection;
        if (selection === this.#raised) return;
        const before = this.#raised.focus;
        this.#raised = selection;
        const { focus } = selection;
        if (before === undefined ? focus !== undefined : focus === undefined || !sameCell(before, focus)) this.#grid.message.focusMoved(focus);
        this.#grid.live.follow(selection);
        this.#grid.options.onSelectionChanged?.(selection);
    }

    /** The view as it stands, known again when it is handed back. */
    read(): GridViewRead {
        this.reconcile();
        const selection = this.selection;
        const view: GridViewRead = Object.freeze({
            rowSequenceVersion: this.#grid.handedVersion(), selection, scrollTopPx: this.#grid.scroll.topPx, scrollLeftPx: this.#grid.scroll.leftPx,
        });
        this.#viewsRead.set(view, { selection, set: this.#grid.editedRow.set });
        return view;
    }

    /** A view this grid read is shown once the grid takes rows under `rowSequenceVersion`, with `place` in place of its Selection. */
    showRead(view: GridViewRead, rowSequenceVersion: number, place: ViewPlace | undefined): void {
        const read = this.#viewsRead.get(view);
        if (read === undefined) throw new TypeError('A view handed back is one this grid read with readView (ADR-0331).');
        if (!Number.isInteger(rowSequenceVersion)) throw new TypeError('rowSequenceVersion is a whole number.');
        if (place !== undefined) checkPlace(place);
        this.#viewAhead = {
            selection: place ?? read.selection, set: read.set, version: rowSequenceVersion, topPx: view.scrollTopPx, leftPx: view.scrollLeftPx,
        };
        this.#grid.invalidate();
    }

    /** Rows this grid holds no view of are shown from their start once the grid takes them under `rowSequenceVersion`. */
    showUnread(rowSequenceVersion: number, place: ViewPlace | undefined): void {
        if (!Number.isInteger(rowSequenceVersion)) throw new TypeError('rowSequenceVersion is a whole number.');
        if (place !== undefined) checkPlace(place);
        this.#viewAhead = { selection: place, set: undefined, version: rowSequenceVersion, topPx: 0, leftPx: 0 };
        this.#grid.invalidate();
    }

    /** One cell selected and brought into view, where the rows it was found among have just been taken in. */
    focusAt(target: CellPosition): void {
        this.#held = HeldSelection.of(this.#grid.sequence(), Selection.empty.click(target, this.#grid.extent));
        this.#grid.reveals.show(target);
    }
}
