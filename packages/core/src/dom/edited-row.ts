// An open edit and the rows it stands among (ADR-0142, ADR-0331). The source goes on handing over rows while an edit is open: the edit follows
// its row by its key, or stands at its position while the order it was opened under holds; it ends with another source or other columns
// (ADR-0011); and it is set aside while a view of other rows is shown.

import type { EditDiscardReason } from '../cells/edit-intent';
import { defined, itemAt } from '../must';
import { cell as cellPosition, sameCell, type CellPosition } from '../selection/cell';
import { Selection } from '../selection/selection';
import type { GridSource, GridSourceState } from '../source/grid-source';
import { keyOf, type RowKey } from '../source/row-key';
import { sameItems } from '../same-items';
import { fieldText } from './editor-lines';
import type { GridHost } from './grid-host';
import type { UserWrite } from './user-writes';
import type { OpenEdit } from './open-edit';

/** What following the edited row asks of the grid. */
export type EditedRowHost<Row> = Pick<GridHost<Row>,
    'colouredText' | 'editor' | 'editText' | 'entries' | 'extent' | 'inHand' | 'inputOrder' | 'invalidate' | 'kept'
    | 'options' | 'point' | 'sequence' | 'source' | 'state'>;

/** The row an open edit stands on, followed as the source hands over other rows, and where its commit lands. */
export class EditedRow<Row> {
    readonly #grid: EditedRowHost<Row>;
    // The key an open edit follows, and the source it was told to (ADR-0440 section 5).
    #heldKey: { readonly source: GridSource<Row>; readonly key: RowKey } | undefined;
    // The set of rows shown, by a number the grid gives each set a view brings in, and the numbers given so far. Rows
    // the source hands under a new version with no view are the same set, in another order (ADR-0331 §5).
    #set = 1;
    #setsGiven = 1;

    constructor(grid: EditedRowHost<Row>) {
        this.#grid = grid;
    }

    /** The set of rows shown, by a number each set a view brings in is given (ADR-0331 section 5). */
    get set(): number {
        return this.#set;
    }

    /** A write of the user's own is followed no further, and an editor that awaited it awaits it no more: where the write
     * settled, it reads its cell again, once it has followed its row. */
    awaitNoMore(write: UserWrite, settled: boolean): void {
        const edit = this.#grid.editor.open;
        if (edit === undefined || !edit.awaits.delete(write) || !settled) return;
        edit.rebaseOwed = true;
        this.#grid.invalidate();
    }

    // The editor's seen text moves to what its cell paints now, read from the edited row only: by its Row
    // Key, or by its position while the order it opened under holds. While the Window does not hold that
    // row, the editor keeps what it saw before, never another row's text; the commit may then tell the user's
    // own write as a change, which errs towards a notice (ADR-0142's accepted limits).
    #rebase(edit: OpenEdit<Row>): void {
        // Away, the cell is not painted: the reading stays owed until its own rows come back (ADR-0331 §5).
        if (this.away(edit)) return;
        edit.rebaseOwed = false;
        const held = this.#grid.inHand.heldAt(edit.cell.row);
        if (held === undefined) return;
        const rowKey = this.#grid.source.rowKey;
        const own = edit.key === undefined
            ? this.#grid.sequence() === edit.sequence
            : rowKey !== undefined && keyOf(rowKey, held.row, 'A row of the Window') === edit.key;
        if (own) edit.seenText = this.#grid.entries.paintedTextAt(edit.cell);
    }

    /** Where a commit lands (ADR-0142, LV-20): on the row the editor opened on, by its Row Key wherever the
     * Window holds it now, or, without one, at the editor's position while the order it opened under holds, in the Window
     * or as the source names the Focus's row beyond it. Without a Row Key, a row that left the Window of a source that
     * names none takes the typing with it (ED-21). */
    landingOf(edit: OpenEdit<Row>):
        | { readonly kind: 'row'; readonly row: Row; readonly cell: CellPosition }
        | { readonly kind: 'refused'; readonly reason: 'rowLeftTheWindow' | 'orderMoved' }
        | { readonly kind: 'discard'; readonly reason: EditDiscardReason } {
        // Away among rows another set replaced (ADR-0331 §5): the commit lands on the row the edit was opened on, as the
        // grid last held it, at the edit's own cell among those rows. Gone before the set was replaced, the grid never
        // held it away, and the typing goes with it (ED-21).
        if (this.away(edit)) {
            return edit.awayRow === undefined ? { kind: 'discard', reason: 'rowLeftTheWindow' } : { kind: 'row', row: edit.awayRow, cell: edit.cell };
        }
        if (edit.key !== undefined) {
            const at = this.positionOfKey(edit.key, edit.cell.row);
            if (at === undefined) return { kind: 'refused', reason: 'rowLeftTheWindow' };
            const cell = cellPosition(at, edit.cell.column);
            return { kind: 'row', row: defined(this.#grid.inHand.heldAt(at), 'the row a key was found at').row, cell };
        }
        if (this.#grid.sequence() !== edit.sequence) return { kind: 'refused', reason: 'orderMoved' };
        const held = this.#grid.inHand.heldAt(edit.cell.row);
        return held === undefined ? { kind: 'discard', reason: 'rowLeftTheWindow' } : { kind: 'row', row: held.row, cell: edit.cell };
    }

    /** Where the Window holds the row with `key` now, looked for first where it stood: a row met under its key
     * more than once cannot be told apart from another, and is not followed (ADR-0140). */
    positionOfKey(key: RowKey, near: number): number | undefined {
        const rowKey = this.#grid.source.rowKey;
        if (rowKey === undefined) return undefined;
        const { window, windowStart } = this.#grid.state;
        const slice = near - windowStart;
        if (slice >= 0 && slice < window.length && keyOf(rowKey, itemAt(window, slice), 'A row of the Window') === key) return near;
        let found: number | undefined;
        for (let i = 0; i < window.length; i++) {
            if (keyOf(rowKey, itemAt(window, i), 'A row of the Window') !== key) continue;
            if (found !== undefined) return undefined;
            found = windowStart + i;
        }
        // Beyond the slice handed over, where the source's Window holds the row an open edit follows (ADR-0440 section 5).
        for (const held of this.#grid.state.beyond ?? []) { // oxlint-disable-line ex-grid/no-stand-in-default -- a source that hands over its whole Window holds no row beyond it
            if (keyOf(rowKey, held.row, 'A row beyond the Window') !== key) continue;
            if (found !== undefined) return undefined;
            found = held.position;
        }
        return found;
    }

    /** Whether the open edit is away: opened among rows another set has replaced (ADR-0331 §5). */
    away(edit: OpenEdit<Row>): boolean {
        return edit.set !== this.#set;
    }

    /** The rows of `set` are shown now (ADR-0331 §5). An open edit leaving its own set is set aside with them: its row
     * as last held, and Point's outline, which stood over the rows left, goes while what it wrote stays, for the next
     * point to replace. Back among its own set, the edit stands over its cell under the version they are shown under
     * now, as when it was opened: the Consumer vouches that a view handed back is of the same rows in the same order.
     * 
     * `left` is the state the grid last reconciled under, the edit's own rows: the edited row is read from its Window,
     * the one row the grid holds beyond its Window while the edit is away (ADR-0160), by its key, or without one at
     * its position while the order it opened under holds. A Window that no longer held it leaves none, and a commit
     * away then has no row to land on (ED-21); an order that had moved leaves its position naming no row of its own,
     * back among those rows too, so the commit there is refused as before (LV-20). */
    showSet(shown: number | undefined, left: GridSourceState<Row> | undefined): void {
        const set = shown ?? ++this.#setsGiven;
        if (set === this.#set) return;
        const edit = this.#grid.editor.open;
        const wasAway = edit !== undefined && this.away(edit);
        this.#set = set;
        if (edit === undefined) return;
        if (set === edit.set) {
            if (edit.leftInOrder) edit.sequence = this.#grid.sequence();
            edit.awayRow = undefined;
        } else if (!wasAway) {
            const inOrder = left !== undefined && this.#grid.sequence(left) === edit.sequence;
            edit.leftInOrder = edit.key !== undefined || inOrder;
            edit.awayRow = left === undefined ? undefined : this.#rowAmong(edit, left, inOrder);
        }
        this.#grid.point.setAside(edit);
    }

    // The row the open edit was opened on among the rows of `state`: under its key wherever it stands, met once; or,
    // without one, at the edit's position while `inOrder`, the order it was opened under holding there.
    #rowAmong(edit: OpenEdit<Row>, state: GridSourceState<Row>, inOrder: boolean): Row | undefined {
        const { window, windowStart } = state;
        const rowKey = this.#grid.source.rowKey;
        if (edit.key !== undefined) {
            if (rowKey === undefined) return undefined;
            const found = [...window, ...(state.beyond ?? []).map(held => held.row)] // oxlint-disable-line ex-grid/no-stand-in-default -- a source that hands over its whole Window holds no row beyond it
                .filter(row => keyOf(rowKey, row, 'A row of the Window') === edit.key);
            return found.length === 1 ? found[0] : undefined;
        }
        if (!inOrder) return undefined;
        const slice = edit.cell.row - windowStart;
        return slice >= 0 && slice < window.length ? itemAt(window, slice) : state.beyond?.find(held => held.position === edit.cell.row)?.row;
    }

    /** What took the open edit's rows or columns away: another source, or other columns (ADR-0011, ADR-0142). */
    outlivedBy(edit: OpenEdit<Row>): EditDiscardReason | undefined {
        if (edit.source !== this.#grid.source) return 'sourceChanged';
        // The columns in force, not as last reconciled: a handler may have handed over others just now.
        if (!sameItems(edit.columnNames, this.#grid.options.columns.map(({ column: { name } }) => name))) return 'columnsChanged';
        return undefined;
    }

    /** Answers what the rows and columns did to an open edit, as the Selection is answered (ADR-0011): taken
     * away with another source or other columns, and, with a Row Key, followed to where its row stands now,
     * the Focus with it, while the Selection the order move dropped stays dropped. The grid does not scroll
     * to follow it; a row the Window no longer holds leaves the editor where it is. */
    reconcile(): void {
        const edit = this.#grid.editor.open;
        if (edit === undefined) return;
        const outlived = this.outlivedBy(edit);
        // Under an intent's answer, what the Consumer hands over is the commit's own doing, answered when it lands.
        const { pending } = this.#grid.inputOrder;
        const answering = pending?.edit === edit && pending.phase === 'intent';
        if (outlived !== undefined && !answering) {
            this.#grid.editor.end(outlived);
            return;
        }
        // Away, the rows shown are another set's, and no key among them names the edit's row.
        if (edit.key !== undefined && !this.away(edit)) {
            const at = this.positionOfKey(edit.key, edit.cell.row);
            if (at !== undefined) {
                edit.cell = cellPosition(at, edit.cell.column);
                const focus = this.#grid.kept.selection.focus;
                if (focus === undefined || !sameCell(focus, edit.cell)) this.#grid.kept.apply(Selection.empty.click(edit.cell, this.#grid.extent));
            }
        }
        // An editor whose text is still the committed value it opened on holds a copy of committed data, not typing:
        // once the Window no longer holds its row it closes as Escape closes it, its field saying it still holds that
        // text and is not composing (ST-2, ADR-0007's note of 2026-10-11). One with typed text stays (ADR-0142).
        if (!answering && !this.#isInWindow(edit) && this.#untouched(edit)) {
            this.#grid.editor.end(undefined);
            return;
        }
        if (edit.rebaseOwed) this.#rebase(edit);
    }

    // Whether the Window holds the row the editor opened on: with a Row Key, the row under its key, wherever it stands
    // now; without one, the row at the editor's position while the order it opened under holds (ADR-0011, ADR-0142).
    #isInWindow(edit: OpenEdit<Row>): boolean {
        // Away, the rows shown are another set's: the edit's row is set aside, not gone (ADR-0331 §5).
        if (this.away(edit)) return true;
        if (edit.key !== undefined) return this.positionOfKey(edit.key, edit.cell.row) !== undefined;
        // Opened on a row the Window did not hold, it has none to lose: it stands while the source names the row.
        return this.#grid.sequence() === edit.sequence && (edit.openedBeyond ? this.#grid.inHand.heldAt(edit.cell.row) : this.#grid.inHand.of(edit.cell)) !== undefined;
    }

    // Whether the field the edit is typed in still holds the committed text it opened on and is not composing.
    #untouched(edit: OpenEdit<Row>): boolean {
        if (edit.untypedText === undefined) return false;
        const field = this.#grid.editText.surface(edit);
        return field !== undefined && !this.#grid.colouredText.composesIn(field) && fieldText(field, edit.untypedText) === edit.untypedText;
    }

    /** The key an open edit follows, told to the source it was opened over, and taken back as the edit ends: a source
     * that hands over a slice of its Window then names that row wherever its Window holds it (ADR-0440 section 5). */
    holdKey(): void {
        const edit = this.#grid.editor.open;
        const held = this.#heldKey;
        if (held !== undefined && (edit === undefined || held.source !== edit.source || held.key !== edit.key)) {
            this.#heldKey = undefined;
            held.source.holdKey?.(undefined);
        }
        if (edit?.key === undefined || this.#heldKey !== undefined) return;
        this.#heldKey = { source: edit.source, key: edit.key };
        edit.source.holdKey?.(edit.key);
    }
}
