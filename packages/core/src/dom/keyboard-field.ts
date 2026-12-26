// The Keyboard Field (ADR-0080): a text field of the grid's own over the Focus, unseen, that holds the keyboard while no edit is
// open, so an IME has somewhere to start. A composition is drawn there as the editor would look; when it ends, its text opens an
// edit as typed text does.

import { isA } from './any-window';
import { itemAt } from '../must';
import { bottomRow } from '../selection/range';
import { keyFieldBox } from './cell-editing';
import type { GridHost } from './grid-host';
import type { TypingAim } from './dropped-aim';
import type { RowBand } from './row-bands';

/** What the Keyboard Field asks of the grid. */
export type KeyboardFieldHost<Row> = Pick<GridHost<Row>,
    'aims' | 'attributes' | 'bands' | 'columnWidths' | 'destroyed' | 'editor' | 'editorPlace' | 'editText' | 'entries'
    | 'inHand' | 'invalidate' | 'kept' | 'keyField' | 'keyFieldLayer' | 'options' | 'places' | 'reveals' | 'root'
    | 'scroll'>;

/** Stands the Keyboard Field over the Focus, and carries what an IME composes in it into the edit it opens. */
export class KeyboardField<Row> {
    readonly #grid: KeyboardFieldHost<Row>;
    // The Keyboard Field's composition (ADR-0080): whether an IME composes there now; how much of the field's
    // value has been handed on, so a second composition finished before the keyboard left carries only its
    // own text; and whether a key the IME took there is still being told, from its keydown to the next keyup
    // the root hears. The editor's request for the keyboard waits while either holds: moving DOM focus would
    // end a composition half-typed, or carry a key that starts the next one into the editor without its
    // romaji (the sixteenth Windows run's k6).
    #composing = false;
    #carried = 0;
    #keyTold = false;
    // What a composition in the Keyboard Field was aimed at as it began: the drops counted by then, and the
    // Selection dropped before it that no paint had shown yet.
    #aim: TypingAim | undefined;
    // The band the field stands in this pass, or none among the scrolling rows (ADR-0600).
    #band: RowBand | undefined;

    constructor(grid: KeyboardFieldHost<Row>) {
        this.#grid = grid;
    }

    get band(): RowBand | undefined {
        return this.#band;
    }

    /** The Keyboard Field's caret goes with the keyboard (ADR-0080, note of 2026-12-25). WebKit types at the document's
     * caret, wherever the keyboard is, and can leave it in the field it was in: a digit typed at Format Cells, chosen
     * with the mouse from MudBlazor's menu, went into the cell behind it and took the keyboard back. */
    letCaretGo(): void {
        if (this.#composing) return;
        const selection = this.#grid.root.ownerDocument.getSelection();
        if (selection !== null && this.#grid.keyFieldLayer.contains(selection.anchorNode)) selection.removeAllRanges();
    }

    /** Text put into the Keyboard Field outside a composition (ADR-0080). What an IME inserts without composing
     * it — a full-width space, a character some IMEs commit at once — is carried as a composition's text is;
     * anything else — the browser's own undo, a drop — is not typing the grid takes, and goes. */
    readonly onInput = (event: Event): void => {
        if (this.#composing || (isA(event, 'InputEvent') && event.isComposing)) return;
        if (isA(event, 'InputEvent') && (event.inputType === 'insertText' || event.inputType === 'insertReplacementText')) {
            this.#grid.keyField.classList.add('ex-key-field-composing');
            this.#carry();
        } else {
            this.#grid.keyField.value = this.#grid.keyField.value.slice(0, this.#carried);
        }
    };

    /** Whether a composition is under way in the field. */
    get isComposing(): boolean {
        return this.#composing;
    }

    /** Whether the IME has the field: it composes, or a key it took there is still being told. */
    get busy(): boolean {
        return this.#composing || this.#keyTold;
    }

    /** The IME took a key in the field, which is told until its keyup. */
    tellKey(): void {
        this.#keyTold = true;
    }

    /** The key the IME took has been told whole. Whether there was one. */
    endKey(): boolean {
        const told = this.#keyTold;
        this.#keyTold = false;
        return told;
    }

    /** The field has left the grid, and a composition with it, whether or not the browser says so. */
    gone(): void {
        this.#composing = false;
        this.#keyTold = false;
        this.settle();
    }

    /** A composition starts in the Keyboard Field, which the stylesheet then draws over the Focus as the
     * editor looks (ADR-0080). The Focus is revealed, as Excel scrolls to the active cell when typing begins;
     * nothing else changes until it ends. DOM focus never moves while it lasts. */
    readonly onComposing = (): void => {
        this.#composing = true;
        this.#grid.keyField.classList.add('ex-key-field-composing');
        if (this.#grid.editor.open !== undefined) return;
        this.#grid.kept.reconcile();
        this.#aim = this.#grid.aims.now();
        // Whole, clear of the header band and the Pinned Columns, where a scroll left it partly under them too
        // (ADR-0204's section of 2026-12-12). A Focus wholly in view moves nothing.
        const focus = this.#grid.kept.selection.focus;
        if (focus !== undefined) this.#grid.reveals.show(focus);
        // A Selection the reconcile just dropped is painted gone while the composition lasts.
        this.#grid.invalidate();
    };

    /** A composition ends in the Keyboard Field, with its text, or with none when it was cancelled. */
    readonly onComposed = (): void => {
        this.#composing = false;
        this.#carry();
    };

    // The field's text past what has already gone (ADR-0080). With no edit open it opens Overwrite holding it,
    // judged as a typed character is, and aimed at what was painted when the composition began: a Selection
    // dropped since throws it away (ADR-0142). An empty text opens an empty edit, as Excel's does when Escape
    // ends a composition. With an edit open — a second composition, finished before the editor took the
    // keyboard — it is typed at the editor's caret. The field keeps showing it until the keyboard leaves.
    #carry(): void {
        const field = this.#grid.keyField;
        const text = field.value.slice(this.#carried);
        this.#carried = field.value.length;
        const edit = this.#grid.editor.open;
        if (edit !== undefined) {
            const editor = this.#grid.editText.field(edit);
            if (editor === undefined) {
                // Typed before a Chrome drew the field: the field is handed it once drawn.
                this.#grid.editText.put(edit, this.#grid.editText.of(edit) + text);
            } else {
                const start = editor.selectionStart ?? editor.value.length;
                // oxlint-disable-next-line ex-grid/no-script-edit -- the Keyboard Field holds the keyboard here, not the editor, so the browser's editing cannot reach it
                if (text !== '') editor.setRangeText(text, start, editor.selectionEnd ?? start, 'end');
                // Typed by the core, with no input event: a field drawn anew is handed it too.
                if (edit.slot !== undefined) edit.slot.text = editor.value;
            }
            // Typed as the field types, so the bar shows it and its References are asked again (ADR-0051, ADR-0057).
            if (text !== '') this.#grid.editor.onTyped();
        } else if (!this.#grid.destroyed && this.#grid.entries.canEdit) {
            this.#grid.editor.openTyped(text, this.#aim);
        }
        this.#aim = undefined;
        if (this.#grid.editor.open === undefined || this.#grid.root.ownerDocument.activeElement !== field) this.settle();
        this.#grid.editor.focus();
    }

    /** The Keyboard Field unseen and empty again: once the keyboard has left it, or when its text opened
     * nothing. Never while it composes, which would end the composition. */
    settle(): void {
        if (this.#composing) return;
        this.#grid.keyField.value = '';
        this.#carried = 0;
        this.#grid.keyField.classList.remove('ex-key-field-composing');
    }

    /** The Keyboard Field's box and state (ADR-0080): over the Focus, or the first painted cell with none, and
     * read-only over a cell that typing would not open, so an IME stays off there. */
    paint(): HTMLElement {
        const focus = this.#grid.kept.selection.focus;
        const over = focus ?? this.#grid.places.firstCell();
        const span = over === undefined ? undefined : this.#grid.editorPlace.spanUnder(over);
        // Over a Pinned Row the field stands in its band, laid out against the rows the band holds (ADR-0600).
        const band = over === undefined ? undefined : this.#grid.bands.bandOf(over.row);
        this.#band = band;
        const box = keyFieldBox(span, this.#grid.columnWidths.styles.geometry, this.#grid.scroll.placement, band === undefined ? this.#grid.scroll.visible : this.#grid.bands.rowsOf(band));
        this.#grid.attributes.write(this.#grid.keyFieldLayer, 'keyFieldLayer', 'class', box.pinned ? 'ex-key-field-layer ex-key-field-held' : 'ex-key-field-layer');
        // Its scroll margin is what covers the scroller's box (scrollClearance): the browser, scrolling the field
        // into view as it takes the keyboard, brings the Focus in clear of the band and the Pinned Columns. Not
        // while an edit is open, when the scroller's padding says it: the two together would clear them twice.
        // It is in the grid's font whatever its cell's is: what an IME composes in it is the editor's at once.
        const row = over === undefined ? undefined : this.#grid.inHand.at(over.row)?.row;
        const style = over === undefined || row === undefined || span === undefined ? box.style : box.style
            + this.#grid.editorPlace.textStyle(row, itemAt(this.#grid.options.columns, over.column).column, this.#grid.scroll.placement.throughPx(span.topRow, bottomRow(span)), this.#grid.options.metrics.rowHeightPx, this.#grid.editorPlace.widthPxUnder(over));
        this.#grid.attributes.write(this.#grid.keyField, 'keyField', 'style', this.#grid.editor.open === undefined ? `${style}; scroll-margin: ${this.#grid.places.clearance(over, box.pinned)}` : style);
        this.#grid.attributes.write(this.#grid.keyField, 'keyField', 'readonly', this.takesText() ? undefined : '');
        return this.#grid.keyFieldLayer;
    }

    /** Whether the Keyboard Field takes text: with a Focus, only where typing opens an edit, so an IME stays off elsewhere. One
     * composing keeps what it takes until it ends, when its text is judged as typed text is (ADR-0080). */
    takesText(): boolean {
        const focus = this.#grid.kept.selection.focus;
        return this.#composing || focus === undefined || this.#grid.entries.takesTyping(focus);
    }
}
