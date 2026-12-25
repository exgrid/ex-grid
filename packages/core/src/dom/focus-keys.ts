// What a key does from the Focus. The moving keys go by the rows and columns the grid shows (ADR-0012), and Space engages with the Focus cell: its
// action, its checkbox, its template's content, or an edit (ADR-0020, ADR-0037).

import { defined, itemAt } from '../must';
import type { GridKeyAction } from '../keys/grid-keys';
import { moveByKey } from './key-moves';
import type { GridHost } from './grid-host';
import type { PressedRow } from './pressed-row';

/** What a key on the Focus asks of the grid. */
export type FocusKeysHost<Row> = Pick<GridHost<Row>,
    'aims' | 'apply' | 'buttons' | 'editor' | 'entries' | 'extent' | 'firstVisibleCell' | 'geometry' | 'markPresses'
    | 'options' | 'pager' | 'reconcileSelection' | 'reveals' | 'rowAt' | 'selection' | 'sequence' | 'source'
    | 'templateCells'>;

/** What a key does from the Focus: moves it or the Extent, or engages with what its cell holds. */
export class FocusKeys<Row> {
    readonly #grid: FocusKeysHost<Row>;

    constructor(grid: FocusKeysHost<Row>) {
        this.#grid = grid;
    }

    // The Focus or the Extent moved by a key's action, `key` as it was pressed.
    move(action: GridKeyAction, key: string): void {
        this.#grid.reconcileSelection();
        const geometry = this.#grid.geometry;
        // A key with nothing selected starts at the first cell on screen, and with nothing painted it has nothing to
        // start at; a key with a Focus moves from it whatever the box shows meanwhile, a box too small for a row
        // included. A key typed as the box grows back moves, whether or not the browser has reported the new size
        // yet (ADR-0040; spine rule 6), as the C# core's does.
        const start = this.#grid.firstVisibleCell();
        // PageUp and PageDown move by the rows fully visible, at least one (ADR-0012): one in a box that holds none.
        const selection = this.#grid.selection;
        const from = action.kind === 'extendByViewport' ? selection.extent : selection.focus;
        const viewportRows = geometry === undefined || from === undefined ? 1
            : geometry.pageRowsFrom(from.row, action.direction === 'up' ? 'up' : 'down');
        // The Consumer's edge is asked on the arrows only: Home and End resolve to the same moves and keep ADR-0012's
        // meaning (ADR-0050, item 2).
        const edge = this.#grid.options.dataEdge !== undefined && key.startsWith('Arrow') ? this.#grid.options.dataEdge : undefined;
        const extent = this.#grid.extent;
        const move = moveByKey(action, this.#grid.selection, extent, start, viewportRows, edge, this.#grid.pager.selectAllContext(extent));
        if (move === undefined) return;
        this.#grid.apply(move.selection);
        this.#grid.reveals.byKey(move.reveal, move.selection.focus);
    }

    // Space on the Focus cell (ADR-0020, completed by ADR-0037): fires a single action; enters a cell with
    // several, the first one chosen; asks a Template cell's content to take the keyboard; and opens Overwrite
    // on a cell that edits, the space already in it. Inside an Interactive cell it fires the chosen action, and
    // leaves: an action changes the row under it, and staying would leave the chosen action over whatever row
    // slid into its place, one Space from firing on that. A Focus over a row not in hand engages nothing.
    engage(): void {
        const focus = defined(this.#grid.selection.focus, 'the Focus Space engages');
        const resolved = itemAt(this.#grid.options.columns, focus.column);
        const choice = this.#grid.buttons.choice();
        this.#grid.buttons.leaveCell();
        // The Mark Column acts on the Selection's rows, not on the one under the Focus, and needs none of them in
        // hand: they are named by position (ADR-0043).
        if (resolved.mark) {
            this.#grid.markPresses.markSelected(focus.column);
            return;
        }
        const held = this.#grid.rowAt(focus.row);
        const { actions, template } = resolved;
        // Where Space writes, it waits for the row as a character does; an action, or a control in a cell, is not
        // reached for on a row nobody can see.
        if (actions.length === 0 && template === undefined && this.#grid.aims.waitsFor(focus)) {
            if (!this.#grid.aims.refused) this.#grid.aims.takeOnceRowHere(focus, () => { this.engage(); });
            return;
        }
        if (held === undefined) return;
        const pressed: PressedRow<Row> = { row: held.row, index: focus.row, sequence: this.#grid.sequence(), source: this.#grid.source };
        const open = this.#grid.options.rowToggle?.column === resolved.column.name ? this.#grid.options.rowToggle.isOpen(held.row) : undefined;
        if (open !== undefined) {
            this.#grid.buttons.pressToggle(pressed, resolved, !open);
        } else if (choice !== undefined) {
            this.#grid.buttons.pressAction(pressed, resolved, itemAt(actions, choice.action));
        } else if (actions.length === 1) {
            // An action the row withholds has no button, and Space engages nothing (ADR-0020's note of 2026-12-10).
            if (resolved.offers(held.row, itemAt(actions, 0))) this.#grid.buttons.pressAction(pressed, resolved, itemAt(actions, 0));
        } else if (actions.length > 1) {
            // Entered by the count declared, whatever the row withholds, so Space means one thing on every row of a
            // column: the first action the row carries is chosen, and a cell that carries none is not entered.
            // The keyboard stays on the root: what changes is which action the row paints as chosen, and what
            // aria-activedescendant names. A chosen button nobody can see is no choice, so the Focus is revealed.
            if (this.#grid.buttons.enterCell(focus, resolved, held.row)) this.#grid.reveals.show(focus);
        } else if (template !== undefined) {
            // Asked, never reached into: the pass that paints the cell hands the request to its content, which
            // focuses its own control (ADR-0037), so the cell has to be painted for it.
            this.#grid.templateCells.askFocus(focus);
            this.#grid.reveals.show(focus);
        } else if (resolved.editor?.kind === 'checkbox') {
            if (this.#grid.entries.isEditableCell(focus)) this.#grid.buttons.pressCheck(pressed, resolved, resolved.column.value(held.row) !== true);
            else this.#grid.entries.tellEditNotOpened(focus);
        } else if (this.#grid.entries.canEdit) {
            this.#grid.editor.tryOpen('overwrite', ' ');
        }
    }
}
