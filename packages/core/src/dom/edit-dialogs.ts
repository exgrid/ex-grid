// The editing dialog (ADR-0045 Q11, ADR-0700 sections 9 and 12): an edit opened by touch is typed in a frame against the visual viewport,
// clear of the software keyboard. Where the grid points, its Select cells has the dialog stand aside while cells are tapped.

import { gridLabelIds } from '../chrome/command-ids';
import { itemAt } from '../must';
import type { CellPosition } from '../selection/cell';
import { editDialogStyle, fillBarStyle } from './menu-popover';
import { writeAttribute } from './own-styles';
import type { GridHost } from './grid-host';
import type { EditDialog } from './open-edit';
import { frameBox, frameButton } from './touch-frame';

/** What the editing dialog asks of the grid. */
export type EditDialogsHost<Row> = Pick<GridHost<Row>,
    'askReferences' | 'commits' | 'editor' | 'editText' | 'help' | 'ids' | 'inputOrder' | 'invalidate' | 'labelOf'
    | 'options' | 'point' | 'presses' | 'root' | 'rowHeadings' | 'touch' | 'visualViewport'>;

// A press on the editing dialog's button keeps the keyboard in the field, and the software keyboard up (ADR-0700).
function keepKeyboard(event: Event): void {
    event.preventDefault();
}

/** The dialog an edit opened by touch is typed in, and the stage of choosing a Reference in it. */
export class EditDialogs<Row> {
    readonly #grid: EditDialogsHost<Row>;

    constructor(grid: EditDialogsHost<Row>) {
        this.#grid = grid;
    }

    /** The editing dialog for an edit opened by touch on `at` (ADR-0045 Q11, ADR-0700 section 9): named as the field is,
     * by its cell; the field goes in its middle, a message about the edit below it, and Cancel and OK after. A press on
     * a button keeps the keyboard where it is, in the field, so the software keyboard stays up; its click then cancels
     * as Escape does, or commits as Enter does without moving the Focus. The buttons' clicks take their turn as every
     * click does (ADR-0240). */
    make(at: CellPosition): EditDialog {
        const doc = this.#grid.root.ownerDocument;
        const frame = frameBox(doc, 'ex-edit-dialog');
        frame.setAttribute('role', 'dialog');
        const name = this.#grid.labelOf(gridLabelIds.cellEditor)
            .replaceAll('{column}', itemAt(this.#grid.options.columns, at.column).header).replaceAll('{row}', this.#grid.rowHeadings.numbered(at.row));
        const title = frameBox(doc, 'ex-edit-dialog-title');
        title.id = `${this.#grid.ids}edit-dialog-title`;
        title.textContent = name;
        frame.setAttribute('aria-labelledby', title.id);
        const field = frameBox(doc, 'ex-edit-dialog-field');
        const said = frameBox(doc, 'ex-edit-dialog-said');
        const actions = frameBox(doc, 'ex-edit-dialog-actions');
        const button = (id: string, run: () => void): HTMLButtonElement => {
            const made = frameButton(doc, id, this.#grid.labelOf(id), () => {
                if (this.#grid.editor.open?.dialog?.frame !== frame || made.disabled) return;
                this.#grid.inputOrder.count();
                run();
                this.#grid.invalidate();
            });
            made.addEventListener('mousedown', keepKeyboard);
            return made;
        };
        // Where the grid points, Select cells opens the stage of choosing a Reference (ADR-0045 Q14, ADR-0700 section 12).
        const { pointAt, referenceText } = this.#grid.options.point;
        const point = pointAt === undefined || referenceText === undefined ? undefined
            : button(gridLabelIds.editDialogPoint, () => { this.enterStage(); });
        const ordinary = [
            ...(point === undefined ? [] : [point]),
            button(gridLabelIds.editDialogCancel, () => { this.#grid.editor.end(undefined); }),
            button(gridLabelIds.editDialogCommit, () => { this.#grid.commits.commit(); }),
        ];
        const staged = [
            button(gridLabelIds.editDialogPointCancel, () => { this.leaveStage(false); }),
            button(gridLabelIds.editDialogPointDone, () => { this.leaveStage(true); }),
        ];
        actions.append(...ordinary);
        frame.append(title, field, said, actions);
        return { frame, field, said, title, name, actions, point, ordinary, staged, stage: undefined, openedFrom: this.#grid.touch.framedFrom };
    }

    /** Select cells: the editing dialog stands aside across the bottom, the software keyboard goes down, and a tap on a
     * cell points at it as a press does, the edit staying open and the Focus on its cell. Only where a Reference can go
     * at the caret. */
    enterStage(): void {
        const edit = this.#grid.editor.open;
        const dialog = edit?.dialog;
        if (edit === undefined || dialog === undefined || dialog.stage !== undefined || this.#grid.point.state() === 'none') return;
        const surface = this.#grid.editText.surface(edit);
        if (surface === undefined) return;
        dialog.stage = { entry: this.#grid.editText.state(edit), mode: edit.mode, surface, inputMode: surface.getAttribute('inputmode') };
        // The field keeps the keyboard, so no composition or caret is lost; it only asks for no software keyboard.
        surface.setAttribute('inputmode', 'none');
        dialog.frame.setAttribute('data-ex-stage', 'point');
        dialog.title.textContent = this.#grid.labelOf(gridLabelIds.editDialogPointing);
        dialog.actions.replaceChildren(...dialog.staged);
        this.#grid.help.close();
        this.place();
        this.#grid.invalidate();
    }

    /** Done keeps what was pointed, Cancel puts back the text and caret the stage began with (Q21): either way the edit
     * goes on in its dialog, the field asking for the software keyboard again. */
    leaveStage(keep: boolean): void {
        const edit = this.#grid.editor.open;
        const dialog = edit?.dialog;
        const stage = dialog?.stage;
        if (edit === undefined || dialog === undefined || stage === undefined) return;
        dialog.stage = undefined;
        if (this.#grid.touch.handleDragged) this.#grid.presses.setDragging(false);
        if (stage.inputMode === null) stage.surface.removeAttribute('inputmode');
        else stage.surface.setAttribute('inputmode', stage.inputMode);
        dialog.frame.removeAttribute('data-ex-stage');
        dialog.title.textContent = dialog.name;
        dialog.actions.replaceChildren(...dialog.ordinary);
        if (!keep) {
            const stood = this.#grid.point.end();
            edit.mode = stage.mode;
            const { text, start, end } = stage.entry;
            if (stood || this.#grid.editText.of(edit) !== text) this.#grid.editText.write(edit, text, start, end);
            else this.#grid.editText.surface(edit)?.setSelectionRange(start, end);
            this.#grid.askReferences();
        }
        if (this.#grid.root.ownerDocument.activeElement !== stage.surface) stage.surface.focus({ preventScroll: true });
        this.place();
        this.#grid.point.tell();
        this.#grid.invalidate();
    }

    /** The editing dialog stands across the top of the visual viewport, where a software keyboard, which rises from the
     * bottom, leaves it in view, and no taller than the room it leaves (ADR-0700 section 9). */
    place(): void {
        const dialog = this.#grid.editor.open?.dialog;
        const rect = this.#grid.visualViewport.rect;
        if (dialog === undefined || rect === undefined) return;
        // While cells are chosen for a Reference, with the software keyboard down, it stands across the bottom, as the
        // Fill bar does, clear of the cells above it, or across the top where the edit was opened in the lower half of
        // what the screen shows: the cells about the edited one stay clear of it either way (ADR-0700 section 12).
        const low = dialog.openedFrom !== undefined && dialog.openedFrom.y > rect.top + (rect.height / 2);
        writeAttribute(dialog.frame, 'style', dialog.stage === undefined || low ? editDialogStyle(rect) : fillBarStyle(rect));
    }
}
