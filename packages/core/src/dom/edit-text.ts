// The text of an open edit (ADR-0010, ADR-0051). It is typed in the Cell Editor over the cell or in the Formula Bar, and both
// show the same text: the field's own value, which nothing the grid holds writes back while the user types (SRV-7). Its undo and
// redo are the edit's own history, never the field's (ADR-0380 section 3's note of 2026-11-07).

import { isA } from './any-window';
import { showCaret } from './caret-shown';
import type { EditState } from './edit-history';
import { writeField, builtInEditor, type EditorField } from './editor-lines';
import type { GridHost } from './grid-host';
import type { OpenEdit } from './open-edit';

/** What the text of an open edit asks of the grid. */
export type EditTextHost<Row> = Pick<GridHost<Row>,
    'bar' | 'editor' | 'options'>;

/** Reads and writes the text of the edit that is open, whichever surface it is typed in, and walks its history. */
export class EditText<Row> {
    readonly #grid: EditTextHost<Row>;

    constructor(grid: EditTextHost<Row>) {
        this.#grid = grid;
    }

    /** The edit's uncommitted text (ADR-0010). */
    of(edit: OpenEdit<Row>): string {
        return edit.slot === undefined ? builtInEditor(edit.element).value : edit.slot.text;
    }

    /** Writes the edit's uncommitted text over the cell alone, as typing in the Formula Bar does (ADR-0051). */
    put(edit: OpenEdit<Row>, text: string): void {
        if (edit.slot === undefined) writeField(builtInEditor(edit.element), text);
        else edit.slot.text = text;
    }

    /** The text a commit writes: the field's, which a Chrome must have drawn (ADR-0390). */
    committed(edit: OpenEdit<Row>): string {
        return edit.slot === undefined ? builtInEditor(edit.element).value : edit.slot.committed();
    }

    /** The field an edit's text is typed in: the core's own, or the one a Chrome drew, once it has. */
    field(edit: OpenEdit<Row>): EditorField | undefined {
        return edit.slot === undefined ? builtInEditor(edit.element) : edit.slot.field();
    }

    /** Whether `target` is the editor's: its own field, or anything in the box a Chrome draws it in. */
    holds(edit: OpenEdit<Row>, target: EventTarget | null): boolean {
        return isA(target, 'Node') && edit.element.contains(target);
    }

    /** The field the edit is typed in: the cell's editor, or the Formula Bar's text. None while a Chrome's cellEditor
     * slot has drawn no field yet (ADR-0390). */
    surface(edit: OpenEdit<Row>): EditorField | undefined {
        return edit.surface === 'bar' ? this.#grid.bar.text : this.field(edit);
    }

    /** The caret in the surface the edit is typed in, or -1 where the field holds none, or none stands yet. */
    caret(edit: OpenEdit<Row>): number {
        return this.surface(edit)?.selectionStart ?? -1; // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0051: a caret not known is never guessed at, and -1 points nowhere
    }

    /** The edit as its history keeps it now: its text, and the selection in the surface it is typed in, `from` where
     * the input came from a field of its own. A Chrome's field not yet drawn takes the caret at the text's end once it
     * is. */
    state(edit: OpenEdit<Row>, from?: EventTarget | null): EditState {
        const field = isA(from, 'HTMLInputElement') || isA(from, 'HTMLTextAreaElement') ? from : this.surface(edit);
        const text = this.of(edit);
        if (field === undefined || field.selectionStart === null || field.selectionEnd === null) return { text, start: text.length, end: text.length };
        return { text, start: field.selectionStart, end: field.selectionEnd };
    }

    /** Writes the edit's text into both surfaces and places the selection in the one typed in (ADR-0051): no input
     * event is fired, so it is not typing. */
    write(edit: OpenEdit<Row>, text: string, start: number, end: number, join?: object | 'history'): void {
        this.#show(edit, text);
        const surface = this.surface(edit);
        if (surface !== undefined) {
            surface.setSelectionRange(start, end);
            showCaret(surface, end);
        }
        // Written by the grid, a step of the edit's own, or of the gesture it joins; one its history asked for is that
        // history's.
        if (join !== 'history') edit.history.written({ text, start, end }, join);
    }

    /** Writes the edit's text into both surfaces for a gesture still going on, all of it one step of the history. The
     * selection goes to `start` and `end` where the caret is known there; `start` below 0 says that it is not, and leaves it. */
    rewrite(edit: OpenEdit<Row>, text: string, start: number, end: number, gesture: object): void {
        this.#show(edit, text);
        const surface = this.surface(edit);
        if (surface !== undefined && start >= 0) surface.setSelectionRange(start, Math.max(start, end));
        edit.history.written(this.state(edit), gesture);
    }

    #show(edit: OpenEdit<Row>, text: string): void {
        this.put(edit, text);
        if (this.#grid.options.formulaBar.shown) this.#grid.bar.showText(text);
    }

    /** Undo or redo in an open edit, Ctrl+Z or Ctrl+Y, typed or asked by the browser's menu: the edit's own history is
     * walked, never the field's, whose runs any change elsewhere in the page splits (ADR-0380 section 3's note of
     * 2026-11-07). The field and the bar show what it gives back, as typing would. */
    walk(edit: OpenEdit<Row>, redo: boolean): void {
        const state = redo ? edit.history.redo() : edit.history.undo();
        if (state === undefined) return;
        this.write(edit, state.text, state.start, state.end, 'history');
        const surface = this.surface(edit);
        // Told as typing is, so whatever hears the field, a Chrome's contents among them, hears the text it shows.
        if (surface === undefined) this.#grid.editor.afterTyping(edit);
        else surface.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: redo ? 'historyRedo' : 'historyUndo' }));
    }

    /** The open edit's history walk, where `field` is one of the edit's surfaces, the cell's field or the bar's text. */
    historyOf(field: HTMLInputElement | HTMLTextAreaElement): ((redo: boolean) => void) | undefined {
        const edit = this.#grid.editor.open;
        if (edit === undefined || (field !== this.field(edit) && field !== this.#grid.bar.text)) return undefined;
        return redo => { this.walk(edit, redo); };
    }

    /** A composition ended in one of the edit's surfaces: the next is a step of its own (ADR-0380 section 3's note of
     * 2026-11-07). */
    readonly onComposed = (event: Event): void => {
        const edit = this.#grid.editor.open;
        if (edit !== undefined && (this.holds(edit, event.target) || event.target === this.#grid.bar.text)) edit.history.compositionEnded();
    };
}
