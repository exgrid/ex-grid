// The keyboard's way into a Row Panel and back (ADR-0876 section 6). F6 brings the row into view, and the pass that paints its panel
// puts the keyboard there, the inputs made meanwhile waiting for it (ADR-0240); Shift+F6 or Escape brings it back.

import { cell as cellPosition } from '../selection/cell';
import { Selection } from '../selection/selection';
import type { GridHost } from './grid-host';
import { enterPanel } from './keyboard-target';

/** What the keyboard's way into a Row Panel asks of the grid. */
export type RowPanelKeyboardHost<Row> = Pick<GridHost<Row>,
    'apply' | 'buttons' | 'extent' | 'keyboardHere' | 'options' | 'reconcileSelection' | 'reveals' | 'rowAt'
    | 'rowPanelHeightsNow' | 'rowPanels' | 'selection' | 'takeKeyboard' | 'works'>;

// F6 taken and its panel not entered yet (ADR-0876 section 6): the row, and what lets go of the inputs made since.
interface RowPanelEntry {
    readonly row: number;
    readonly entered: () => void;
}

/** Takes the keyboard into the panel under the Focus's row once it is painted, and back to that row. */
export class RowPanelKeyboard<Row> {
    readonly #grid: RowPanelKeyboardHost<Row>;
    // The row whose panel F6 asked the keyboard into, until the pass that paints it.
    #owed: RowPanelEntry | undefined;

    constructor(grid: RowPanelKeyboardHost<Row>) {
        this.#grid = grid;
    }

    // The row whose panel the keyboard is to go into once it is painted, or none.
    get awaited(): number | undefined {
        return this.#owed?.row;
    }

    // F6 with the Focus on a row whose panel is open (ADR-0876 section 6): the row is brought into view, and the pass that
    // paints its panel puts the keyboard there, the inputs made meanwhile waiting for it (ADR-0240). A row not yet in hand is
    // brought into view and no more: what a key typed after this one does would otherwise hang on when the row comes. Answers
    // whether the key was the grid's.
    enter(): boolean {
        this.#grid.reconcileSelection();
        const focus = this.#grid.selection.focus;
        if (focus === undefined || this.#grid.rowPanelHeightsNow()?.heightOf(focus.row) === undefined) return false;
        this.#owed?.entered();
        this.#owed = undefined;
        if (this.#grid.rowAt(focus.row) !== undefined) {
            void this.#grid.works.inOrder(() => new Promise<void>(resolve => { this.#owed = { row: focus.row, entered: resolve }; }));
        }
        this.#grid.reveals.show(focus);
        return true;
    }

    // The pass that F6 asked for has painted the panel: its first control takes the keyboard, or the panel itself where it has
    // none, and the arrows then scroll it. The browser brings what takes it into view, below the row, which was. Content a
    // framework still renders is waited for, the panel holding the keyboard. Rows that moved before the pass take the request
    // with them. Whatever came of it, the inputs held since F6 are taken then.
    enterOwed(): void {
        const owed = this.#owed;
        if (owed === undefined) return;
        this.#owed = undefined;
        const panel = this.#grid.selection.focus?.row === owed.row ? this.#grid.rowPanels.at(owed.row) : undefined;
        if (panel === undefined || !this.#grid.keyboardHere()) {
            owed.entered();
            return;
        }
        const { slot, rendered } = panel;
        if (rendered === undefined) {
            enterPanel(slot);
            owed.entered();
            return;
        }
        slot.focus();
        const enter = async (): Promise<void> => {
            try {
                await rendered;
                if (slot.ownerDocument.activeElement === slot) enterPanel(slot);
            } finally {
                owed.entered();
            }
        };
        void enter();
    }

    // The keyboard comes back from the panel under a row: to the Focus on that row, in the column it was in (ADR-0876).
    leave(row: number): void {
        this.#grid.reconcileSelection();
        const focus = this.#grid.selection.focus;
        if (focus?.row !== row && this.#grid.options.columns.length > 0) {
            this.#grid.apply(Selection.empty.click(cellPosition(row, focus === undefined ? 0 : focus.column), this.#grid.extent));
        }
        this.#grid.buttons.leaveCell();
        const target = this.#grid.selection.focus;
        if (target !== undefined) this.#grid.reveals.show(target);
        this.#grid.takeKeyboard();
    }
}
