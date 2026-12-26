// The Cell Editor (ADR-0010, ADR-0034, ADR-0142). One edit is open at a time, typed in a field of the core's or of a Chrome's over its cell, or in the
// Formula Bar. The field takes the keyboard in the task that opened it, so a key typed next lands in it whenever the pass paints.

import { isA } from './any-window';
import { showCaret } from './caret-shown';
import type { EditDiscardReason } from '../cells/edit-intent';
import { typeText } from './pending-commit';
import { EditHistory, isHistoryInput } from './edit-history';
import { defined, itemAt } from '../must';
import { sameCell, type CellPosition } from '../selection/cell';
import { keyOf } from '../source/row-key';
import { fieldLines, handOver, hasLines, builtInEditor } from './editor-lines';
import { SlottedEditor, type CellEditorView } from './grid-chrome';
import type { ResolvedColumn } from './grid-column';
import { browserDay } from '../chrome/period-condition';
import type { GridHost } from './grid-host';
import type { OpenEdit } from './open-edit';
import type { TypingAim } from './dropped-aim';

/** What the Cell Editor asks of the grid. */
export type CellEditorHost<Row> = Pick<GridHost<Row>,
    'aims' | 'askReferences' | 'bar' | 'colouredText' | 'colouring' | 'copies' | 'dialogs' | 'editedRow' | 'editorPlace'
    | 'editText' | 'entries' | 'extent' | 'help' | 'inHand' | 'inputOrder' | 'invalidate' | 'kept' | 'keyboard' | 'live'
    | 'message' | 'options' | 'places' | 'point' | 'presses' | 'referenceDrag' | 'reveals' | 'root' | 'rows' | 'scroll'
    | 'scroller' | 'sequence' | 'source' | 'textFit' | 'typing' | 'userWrites' | 'viewport' | 'visualViewport'>;

/** The edit that is open, from the key or the press that opened it until it ends, and the field it is typed in. */
export class CellEditor<Row> {
    readonly #grid: CellEditorHost<Row>;
    // The Cell Editor (ADR-0010) and what stands for the keyboard while none is open (ADR-0080).
    #open: OpenEdit<Row> | undefined;
    // Whether an edit is open as the Consumer last heard it (ADR-0050 section 6).
    #heardOpen = false;
    // The editor asks for the keyboard once it is painted: on opening, and after a gesture it held.
    #focusOwed = false;

    constructor(grid: CellEditorHost<Row>) {
        this.#grid = grid;
    }

    /** The edit that is open, or none. */
    get open(): OpenEdit<Row> | undefined {
        return this.#open;
    }

    /** Opens the Cell Editor on the Focus, placing one by the first key's rule where there is none (ADR-0012),
     * holding `typed`, or the cell's text where none was typed. A cell that does not edit opens nothing.
     * Whether the key is answered: opened, or thrown away with the Selection it was aimed at. */
    tryOpen(mode: OpenEdit<Row>['mode'], typed: string | undefined): boolean {
        this.#grid.kept.reconcile();
        if (this.#grid.aims.discarded()) return true;
        const extent = this.#grid.extent;
        if (extent.rowCount <= 0 || extent.columnCount <= 0) return false;
        let selection = this.#grid.kept.selection;
        if (selection.isEmpty) {
            const start = this.#grid.places.firstCell();
            if (start === undefined) return false;
            selection = selection.click(start, extent);
        }
        const focus = defined(selection.focus, 'the Focus of a Selection that is not empty');
        if (this.#grid.aims.refused) return true;
        if (this.#grid.aims.waitsFor(focus) && this.#grid.entries.typesInto(focus)) {
            this.#grid.kept.apply(selection);
            this.#grid.aims.takeOnceRowHere(focus, () => { this.tryOpen(mode, typed); });
            return true;
        }
        if (!this.#grid.entries.isEditableCell(focus)) {
            this.#grid.entries.tellEditNotOpened(focus);
            return false;
        }
        if (!this.#grid.entries.typesInto(focus)) return false;
        this.#grid.kept.apply(selection);
        if (typed === undefined) this.start(focus, mode, this.#grid.entries.openingTextAt(focus), 'cell', true);
        else this.start(focus, mode, typed);
        return true;
    }

    /** Text typed whole opens Overwrite on the Focus, aimed at what was painted as it began: a Selection dropped since, or
     * dropped before it and not yet painted then, throws the text away (ADR-0142). */
    openTyped(text: string, aim: TypingAim | undefined): void {
        this.#grid.inputOrder.count();
        this.#grid.kept.reconcile();
        if (aim !== undefined) this.#grid.aims.takeUp(aim);
        this.tryOpen('overwrite', text);
        this.#grid.invalidate();
    }

    /** Whether a cell's text, opened as `text`, is edited on lines (ADR-0879): in a wrapped column always, and elsewhere
     * where the text has a line break, which an input would drop. An entry its column reads (a choice, a day, a number of
     * ADR-0850) is one line, wrapped or not. */
    editedOnLines(row: Row, { column, editor }: ResolvedColumn<Row>, text: string): boolean {
        return hasLines(text) || (editor === undefined && this.#grid.textFit.fitting?.wrapsCell(row, column.name) === true);
    }

    start(at: CellPosition, mode: OpenEdit<Row>['mode'], opening: string, surface: OpenEdit<Row>['surface'] = 'cell', onOwnText = false,
        framed = false): void {
        // An edit opening ends the Copied Range, as an edit ends Excel's copy mode (ADR-0170), and a flagged cell's
        // message, which the editor's own outranks from here on (ADR-0034).
        this.#grid.copies.dropOutline();
        this.#grid.live.editOpened();
        this.#grid.message.close();
        // The cell's own editor opens over its cell brought whole into the Viewport, clear of the header band and the
        // Pinned Columns, as Excel scrolls to the active cell when typing begins (ADR-0204's section of 2026-12-12): a
        // wheel or the scrollbar may have left the Focus under them, or away. Then it is followed as reaching its cell
        // is: the page brings it into the window at the nearest edge once it is painted, while the keyboard is still
        // this grid's. A Formula Bar edit is typed where the user already is, and moves nothing.
        const focus = this.#grid.kept.selection.focus;
        if (surface === 'cell' && focus !== undefined && sameCell(focus, at)) this.#grid.reveals.showAndFollow(at, true);
        const doc = this.#grid.root.ownerDocument;
        const resolved = itemAt(this.#grid.options.columns, at.column);
        const { column, editor } = resolved;
        // A checkbox's write is typed by nobody: the core's own field stands in for it (ADR-0850).
        const checks = editor?.kind === 'checkbox';
        const declared = checks ? undefined : this.#grid.options.chrome?.cellEditor;
        const held = defined(this.#grid.inHand.heldAt(at.row), 'the row an edit opens on');
        const lines = this.editedOnLines(held.row, resolved, opening);
        const text = fieldLines(opening);
        // A Chrome's cellEditor draws the field in a box of the core's (ADR-0390); it hands the field over once
        // drawn, and the keyboard owed is given then, as to the core's own.
        const slot: SlottedEditor | undefined = declared === undefined ? undefined : new SlottedEditor(doc, declared,
            { column: column.name, columnType: column.type, initialText: text },
            (): CellEditorView => {
                const edit = this.#open;
                if (edit === undefined || edit.slot !== slot) throw new Error('Internal: the cell editor\'s view is read while its edit is not open.');
                return { mode: edit.mode, error: edit.error, pending: this.#grid.inputOrder.pending?.edit === edit, lines: edit.lines };
            },
            (control, preventScroll, owed) => {
                if (this.#open?.slot !== slot) return;
                if (owed) this.focus();
                else this.#grid.keyboard.giveToChrome(control, preventScroll, false);
            },
            () => { if (this.#open?.slot === slot) this.end(undefined); },
            // A field drawn anew while the commit is pending takes no input either (ADR-0380 section 3); the pass marks
            // it as the editor stands.
            field => {
                const edit = this.#open;
                if (edit?.slot !== slot) return;
                field.readOnly = this.#grid.inputOrder.pending?.edit === edit;
                this.#grid.invalidate();
            });
        const element = slot?.box ?? doc.createElement(lines ? 'textarea' : 'input');
        element.className = 'ex-editor';
        if (slot === undefined) builtInEditor(element).value = text;
        // The software keyboard of digits where the platform has one. iOS's has no minus sign, so a column that takes a
        // negative number keeps the whole keyboard (ADR-0850).
        if (slot === undefined && editor?.kind === 'number' && editor.min !== undefined && editor.min >= 0) element.inputMode = 'decimal';
        this.#listen(element, slot);
        const rowKey = this.#grid.source.rowKey;
        const dialog = framed ? this.#grid.dialogs.make(at) : undefined;
        const opened: OpenEdit<Row> = {
            dialog,
            cell: at, mode, element, slot, lines, source: this.#grid.source, columnNames: this.#grid.kept.columnNames, sequence: this.#grid.sequence(),
            key: rowKey === undefined ? undefined : keyOf(rowKey, held.row, 'The row an edit opens on'),
            seenText: this.#grid.entries.paintedTextAt(at), openedOn: held.row, openedBeyond: this.#grid.inHand.of(at) === undefined, error: undefined,
            awaits: this.#grid.userWrites.over(at), rebaseOwed: false, surface, untypedText: onOwnText ? text : undefined,
            set: this.#grid.editedRow.set, awayRow: undefined, leftInOrder: true,
            // Opened with the caret at the end of its text, where the editor puts it as it takes the keyboard.
            history: new EditHistory({ text, start: text.length, end: text.length }),
            choices: this.#grid.help.choicesAt(at, held.row),
            calendar: itemAt(this.#grid.options.columns, at.column).editor?.kind === 'date' ? { open: true, month: undefined, choosing: undefined, today: browserDay() } : undefined,
        };
        this.#open = opened;
        // The editor takes the keyboard in the task that opened it, with the caret placed by the core at the end
        // of the opening text: a key typed next lands in it whenever the pass paints, never in the Keyboard
        // Field behind it (the spine's sixth rule). The pass then sets it over its cell.
        this.#focusOwed = !checks;
        const nodes = this.#grid.editorPlace.paint();
        // Over a Pinned Row it is put in the row's band, where the pass holds it (ADR-0600).
        // Ahead of the rows' box, as the pass stands it, and never inside it (ADR-0610).
        const band = this.#grid.editorPlace.band;
        const container = band?.element ?? this.#grid.viewport;
        const rowsBox = band?.rows ?? this.#grid.rows;
        for (const node of nodes) {
            if (!node.isConnected) container.insertBefore(node, rowsBox.parentNode === container ? rowsBox : null);
        }
        if (dialog !== undefined) {
            this.#grid.scroller.after(dialog.frame);
            this.#grid.visualViewport.hear();
        }
        slot?.open();
        if (!checks) this.focus();
        this.tell();
        this.#grid.invalidate();
        // Its References are asked of the opening text now, where an answer refused is refused (ADR-0057).
        this.#grid.colouring();
        this.#grid.help.opened(opened, text, mode === 'overwrite');
        this.#grid.point.tell();
    }

    // The editor's own events, heard on the core's field or on the box a Chrome draws its field in.
    #listen(element: HTMLElement, slot: SlottedEditor | undefined): void {
        // One uncommitted text in two places: what is typed in the cell is shown in the bar (ADR-0051), and a
        // press back into the cell types there again. Heard on the box a Chrome draws in, as its field's events rise.
        element.addEventListener('input', this.onTyped);
        // An undo or a redo asked of its field is the edit's own history's (ADR-0380 section 3's note of 2026-11-07).
        element.addEventListener('beforeinput', this.#onInputAsked);
        element.addEventListener('focusin', this.#onFocused);
        // A caret moved by the field's own keys or a press inside its text (ADR-0051), heard as they rise from a
        // Chrome's field too.
        element.addEventListener('keyup', this.onCaret);
        element.addEventListener('mouseup', this.onCaret);
        // A composition ended in either surface is a step of the edit's history of its own.
        element.addEventListener('compositionend', this.#grid.editText.onComposed);
        // The coloured text is laid over the core's own field only, whose text it is measured to match (ADR-0057).
        if (slot === undefined) this.#grid.colouredText.hear(builtInEditor(element));
    }

    /** Alt+Enter in an edit (ADR-0879): a line break where its text stands on lines, and where the Consumer wraps the cell
     * that takes one (ADR-0873), the edit then becoming one of lines. It is asked for by the key alone, so no composition
     * stands in the field that goes. */
    breakLine(edit: OpenEdit<Row>): void {
        if (!edit.lines) {
            edit.lines = true;
            if (edit.slot === undefined) this.#takeLines(edit);
            this.#grid.bar.takeLines();
        }
        const field = this.#grid.editText.surface(edit);
        if (isA(field, 'HTMLTextAreaElement')) {
            typeText(field, '\n', 'insertLineBreak');
            return;
        }
        // A Chrome that has drawn an `input` shows the break as a space until it draws a text area, if it does: the text is
        // the core's, and holds the break whatever is typed meanwhile.
        const { text, start, end } = this.#grid.editText.state(edit);
        this.#grid.editText.write(edit, `${text.slice(0, start)}\n${text.slice(end)}`, start + 1, start + 1);
        edit.slot?.review();
        this.afterTyping(edit);
        this.#grid.invalidate();
    }

    // The core's own field for an edit, an input, replaced by a text area holding the same text, selection and keyboard.
    #takeLines(edit: OpenEdit<Row>): void {
        const was = builtInEditor(edit.element);
        const made = this.#grid.root.ownerDocument.createElement('textarea');
        made.className = was.className;
        made.value = was.value;
        made.readOnly = was.readOnly;
        this.#listen(made, undefined);
        edit.element = made;
        // Beside the old one first, so that the keyboard goes from field to field and never leaves the grid.
        was.after(made);
        this.#grid.editorPlace.paint();
        handOver(was, made);
        was.remove();
    }

    /** Holds the editor (ADR-0034, ADR-0142): the typing stays, the keyboard stays in it, and the Consumer's
     * sentence, where there is one, is shown at it and said in the live region. Escape is the way out. */
    hold(edit: OpenEdit<Row>, message: string | undefined): void {
        edit.error = message;
        this.#focusOwed = true;
        if (message !== undefined) this.#grid.live.sayRefusal(message);
        this.#grid.invalidate();
    }

    /**
     * Ends the edit (ADR-0010). What it ended in — a discard's reason, a fill's intent — reaches the Consumer
     * before the end itself, so a command the Consumer runs on hearing the end comes after the value (ADR-0050
     * section 6). The keyboard comes back to the grid where the editor held it.
     */
    end(discarded: EditDiscardReason | undefined, endedIn?: () => void): void {
        const edit = this.#open;
        if (edit === undefined) return;
        this.#open = undefined;
        this.#grid.live.editEnded();
        if (this.#grid.point.end() || this.#grid.referenceDrag.dragging) this.#grid.presses.setDragging(false);
        this.#grid.help.ended();
        this.#grid.point.tell();
        this.#grid.inputOrder.editTakenAway(edit);
        this.#focusOwed = false;
        const element = edit.element;
        const doc = this.#grid.root.ownerDocument;
        // Handed back before the editor goes, so DOM focus never falls to the page between the two; from the
        // Formula Bar too, whose text then reads the Focus cell's again (ADR-0051).
        if (this.#grid.editText.holds(edit, doc.activeElement) || doc.activeElement === this.#grid.bar.text) this.#grid.keyboard.take();
        element.remove();
        edit.slot?.dispose();
        if (edit.dialog !== undefined) {
            edit.dialog.frame.remove();
            this.#grid.visualViewport.release();
        }
        this.#grid.colouredText.ended();
        this.#grid.invalidate();
        if (endedIn !== undefined) endedIn();
        if (discarded !== undefined) this.#grid.options.onEditDiscarded?.(discarded);
        this.tell();
    }

    // An input about to be made in the cell's editor: an undo or a redo there is the edit's history's. Whatever it
    // types, its cell is brought clear first (#reveal).
    readonly #onInputAsked = (event: Event): void => {
        const edit = this.#open;
        if (edit === undefined || !this.#grid.editText.holds(edit, event.target)) return;
        this.#reveal(edit);
        if (!isA(event, 'InputEvent') || !isHistoryInput(event.inputType)) return;
        event.preventDefault();
        this.#grid.editText.walk(edit, event.inputType === 'historyRedo');
    };

    // A key typed in the Cell Editor after a wheel or the scrollbar left its cell partly under the header band or the
    // Pinned Columns brings the cell whole into the Viewport, clear of both, by the grid's own reveal (ADR-0204's section
    // of 2026-12-12). Asked before the input is made, so the pass writes the offset before the browser reveals the
    // caret, which then finds it in view: left to the browser, the caret alone came out. An editor whose row is not
    // among the rows painted, scrolled out or followed out by an order move, is not chased (ADR-0011): it is typed in
    // unseen, as before.
    #reveal(edit: OpenEdit<Row>): void {
        const visible = this.#grid.scroll.visible;
        if (visible === undefined || this.#grid.editorPlace.isAway(edit.cell, visible)) return;
        this.#grid.reveals.show(edit.cell, true);
        this.#grid.invalidate();
    }

    /** The field's own keys or a press inside its text may have moved its caret. */
    readonly onCaret = (event: Event): void => {
        const edit = this.#open;
        if (edit === undefined) return;
        // A caret moved between two inputs ends the run of the edit's history open before it.
        edit.history.moved(this.#grid.editText.state(edit, event.target));
        this.#grid.point.settleCaret(edit);
        // Completion acts at the caret where it now stands (ADR-0051's second round).
        if (this.#grid.options.completeEditorText !== undefined && this.#grid.help.moved(edit)) this.#grid.help.ask(edit);
        this.#grid.point.tell();
    };

    /** The field an open edit is typed in: the bar's text where it was typed there and the field stands, else the
     * cell's editor. */
    surfaceOf(edit: OpenEdit<Row>): HTMLElement {
        const bar = edit.surface === 'bar' ? this.#grid.bar.text : undefined;
        return bar?.isConnected === true ? bar : this.#grid.editText.field(edit) ?? edit.element;
    }

    /** What follows the edit's text typed or given back by its history: Point ends, the References are asked again,
     * and the completion with them (ADR-0051, ADR-0057). */
    afterTyping(edit: OpenEdit<Row>): void {
        this.#grid.point.typed(edit);
        this.#grid.askReferences();
        this.#grid.colouredText.gate();
        // Last: a Consumer's completion that throws leaves the References asked and the gate told.
        this.#grid.help.ask(edit);
    }

    /** Typed in the cell: shown in the bar as well (ADR-0051).
     * `event` is the field's input, none where the core typed the text itself, as it does what the Keyboard Field carried. */
    readonly onTyped = (event?: Event): void => {
        const edit = this.#open;
        if (edit !== undefined && this.#grid.options.formulaBar.shown) this.#grid.bar.showText(this.#grid.editText.of(edit));
        if (edit === undefined) return;
        // A step of the edit's history; an undo or a redo given back by the history is its own.
        const inputType = isA(event, 'InputEvent') ? event.inputType : 'insertText';
        if (!isHistoryInput(inputType)) edit.history.typed(inputType, this.#grid.editText.state(edit, event?.target));
        this.afterTyping(edit);
    };

    // A press back into the cell's editor: the edit is typed there again.
    readonly #onFocused = (): void => {
        const edit = this.#open;
        if (edit !== undefined) edit.surface = 'cell';
    };

    /** The Consumer hears whether an edit is open when that is not what it last heard (ADR-0050 section 6). */
    tell(): void {
        this.#grid.editedRow.holdKey();
        const open = this.#open !== undefined;
        if (open === this.#heardOpen) return;
        this.#heardOpen = open;
        this.#grid.options.onEditingChanged?.(open);
    }

    /** The grid goes with an edit open: it ends with it, and the Consumer hears the end of every open (ADR-0050 section 6). The
     * typing goes with the grid, which is the Consumer's own doing. */
    giveUp(): void {
        this.#open?.slot?.dispose();
        this.#open = undefined;
        this.tell();
    }

    /** The editor is asked to take the keyboard, and takes it now where it can. */
    takeKeyboard(): void {
        this.#focusOwed = true;
        this.focus();
    }

    /** The editor takes the keyboard once it is painted, while the keyboard is this grid's: on opening, with
     * the caret placed at the end of its text by the core, never left where the browser puts it (ADR-0010).
     * The request waits while the Keyboard Field composes, or a key the IME took there is still being told
     * (ADR-0080); `toward` is where the keyboard is going when the field is being left. */
    focus(toward?: Element): void {
        if (!this.#focusOwed || this.#grid.typing.busy) return;
        const edit = this.#open;
        // A Chrome's field not yet drawn: its contents hand it over once drawn, and the request waits for them.
        if (edit !== undefined && edit.surface === 'cell' && edit.slot !== undefined && edit.slot.field() === undefined) return;
        this.#focusOwed = false;
        if (edit === undefined || !edit.element.isConnected || !this.#grid.keyboard.isHere(toward)) return;
        // An edit typed in the Formula Bar keeps the keyboard there, its caret where the user put it (ADR-0051).
        const bar = edit.surface === 'bar' ? this.#grid.bar.text : undefined;
        if (bar?.isConnected === true) {
            if (this.#grid.root.ownerDocument.activeElement !== bar) bar.focus({ preventScroll: true });
            return;
        }
        const element = this.#grid.editText.field(edit);
        if (element === undefined || this.#grid.root.ownerDocument.activeElement === element) return;
        element.focus({ preventScroll: true });
        element.setSelectionRange(element.value.length, element.value.length);
        showCaret(element, element.value.length);
    }
}
