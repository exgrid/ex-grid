// The Formula Bar over the cells (ADR-0051). The Name Box names the Focus in the Consumer's words, and the text field shows the text
// an edit would open on, or the uncommitted text of the edit that stands. Typing there edits the Focus's cell: one edit, one text,
// two fields.

import { gridLabelIds } from '../chrome/command-ids';
import { isHistoryInput } from './edit-history';
import { itemAt } from '../must';
import { sameCell, type CellPosition } from '../selection/cell';
import { rangeCellCount, sameRange as sameSelectionRange, type SelectionRange } from '../selection/range';
import { fieldText, oneLine } from './editor-lines';
import type { ResolvedColumn } from './grid-column';
import type { CellPaint } from './cell-paint';
import { nameBoxWords, type FormulaBarDeclarations, type FormulaBarHooks } from './formula-bar';
import type { GridHost } from './grid-host';

/** What the Formula Bar asks of the grid. */
export type BarEditingHost<Row> = Pick<GridHost<Row>,
    'afterTyping' | 'answer' | 'bar' | 'caretMoved' | 'discardedAim' | 'dragging' | 'editedOnLines' | 'editsIn'
    | 'editText' | 'fieldFocused' | 'fillHandle' | 'formulaBarPx' | 'headings' | 'heldRowAt' | 'invalidate' | 'labelOf'
    | 'openEdit' | 'openingTextAt' | 'options' | 'placeholderMode' | 'point' | 'popovers' | 'reconcileSelection'
    | 'root' | 'scroller' | 'selection' | 'startEdit' | 'takeKeyboard' | 'typesInto'>;

// What the Formula Bar last read of the Focus, and what it was read through (ADR-0051).
interface BarReading<Row> {
    readonly focus: CellPosition | undefined;
    /** The Selection where it is one range, which the Name Box's words may name (ADR-0832). */
    readonly range: SelectionRange | undefined;
    readonly row: Row | undefined;
    readonly declared: FormulaBarDeclarations<Row>;
    readonly cellPaint: CellPaint<Row>;
    readonly columns: readonly ResolvedColumn<Row>[];
    readonly commandLabel: ((id: string) => string | undefined) | undefined;
    readonly editHeard: unknown;
    readonly placeholder: boolean;
    readonly text: string;
    readonly borrowed: boolean;
    readonly lines: boolean;
    readonly named: string;
    readonly editable: boolean;
    readonly nameBoxLabel: string;
    readonly textLabel: string;
}

/** Shows the Focus in the Formula Bar, its name in the Name Box, and opens an edit where the user types in it. */
export class BarEditing<Row> {
    readonly #grid: BarEditingHost<Row>;
    #read: BarReading<Row> | undefined;
    // What the bar hears, handed to each bar made.
    readonly hooks: FormulaBarHooks = {
        textTyped: (text, inputType) => { this.#onTyped(text, inputType); },
        textInputAsked: inputType => this.#inputAsked(inputType),
        textFocused: () => { this.#onFocused(); },
        nameBoxEntered: typed => { this.#nameEntered(typed); },
        nameBoxLeft: () => { this.#nameLeft(); },
        nameBoxFocused: () => { this.#grid.fieldFocused(); },
    };

    constructor(grid: BarEditingHost<Row>) {
        this.#grid = grid;
    }

    // The field's own keys or a press inside its text may have moved its caret.
    // A caret moved in the bar's text field, heard on its band: the Name Box beside it is no surface of the edit.
    readonly onCaret = (event: Event): void => {
        if (event.target === this.#grid.bar.text) this.#grid.caretMoved(event);
    };

    // A press or a key into the bar's text opens an edit on the Focus there, in Caret, its caret where the press
    // put it; an edit standing in the cell moves to the bar, in Caret (ADR-0051).
    #onFocused(): void {
        const edit = this.#grid.openEdit;
        if (edit !== undefined) {
            // Only a move from the cell is a new surface; the grid giving the bar its keyboard back keeps the mode
            // the user chose there with F2.
            if (edit.surface !== 'bar') {
                edit.surface = 'bar';
                edit.mode = 'caret';
                edit.slot?.review();
                // The outline goes with the move, and its Reference stays written (ADR-0051).
                if (this.#grid.point.end()) this.#grid.invalidate();
                this.#grid.point.tell();
            }
            return;
        }
        // The bar holds the keyboard now: a menu standing closes without taking it back (ADR-0050, item 16).
        this.#grid.popovers.close(false);
        this.#grid.reconcileSelection();
        if (this.#grid.discardedAim()) return;
        const focus = this.#grid.selection.focus;
        const held = focus === undefined ? undefined : this.#grid.heldRowAt(focus.row);
        if (focus === undefined || held === undefined || !this.#grid.editsIn(focus.column, held.row) || !this.#grid.typesInto(focus) || !this.#grid.bar.editable) return;
        this.#grid.startEdit(focus, 'caret', this.#grid.openingTextAt(focus), 'bar', true);
    }

    // Typed in the bar: the one uncommitted text, shown over the cell as well (ADR-0051).
    #onTyped(typed: string, inputType: string): void {
        if (this.#grid.openEdit === undefined) this.#onFocused();
        const edit = this.#grid.openEdit;
        // No edit could open, though the last pass left the field writable (the column, the Selection or the rows
        // moved since): what was typed goes, and the next pass shows the Focus's text again, as the C# core does.
        if (edit === undefined) {
            this.#grid.invalidate();
            return;
        }
        // A paste of lines, which a text area takes, is typed in one line where the cell's own field takes one (ADR-0879).
        // A Chrome's `input` shows its breaks as spaces, and they are kept.
        const field = this.#grid.bar.text;
        const text = !edit.lines ? oneLine(typed) : field === undefined ? typed : fieldText(field, this.#grid.editText.of(edit));
        if (text !== typed && field !== undefined) {
            const { selectionStart, selectionEnd } = field;
            this.#grid.bar.showText(text);
            field.setSelectionRange(selectionStart, selectionEnd);
        }
        this.#grid.editText.put(edit, text);
        // Typed in the bar, a step of the edit's history as typing in the cell is; an undo there is the history's own.
        if (!isHistoryInput(inputType)) edit.history.typed(inputType, this.#grid.editText.state(edit, this.#grid.bar.text));
        this.#grid.afterTyping(edit);
    }

    // An input about to be made in the bar's text: an undo or a redo of the edit open is the edit's history's, and the
    // bar's own is not made.
    #inputAsked(inputType: string): boolean {
        const edit = this.#grid.openEdit;
        if (!isHistoryInput(inputType) || edit === undefined) return false;
        this.#grid.editText.walk(edit, inputType === 'historyRedo');
        return true;
    }

    // Enter in the Name Box: the keyboard is the grid's again, and the Consumer resolves what was typed and places
    // the Selection (ADR-0051; ADR-0050, item 4).
    #nameEntered(typed: string): void {
        this.#grid.takeKeyboard();
        this.#grid.answer();
        this.#grid.options.formulaBar.onNameBoxEntered?.(typed);
    }

    // Escape in the Name Box: what was typed goes, and the keyboard is the grid's again.
    #nameLeft(): void {
        this.#grid.takeKeyboard();
        this.#grid.answer();
    }

    // The bar shows the Focus: the Name Box names it in the Consumer's words, and the text field holds the text an
    // edit would open on, the Entry on a Sheet, or, while an edit stands, its uncommitted text (ADR-0051). A cell
    // whose own text is empty may show the Consumer's borrowed text, dimmed and read only (ADR-0125).
    paint(): void {
        const declared = this.#grid.options.formulaBar;
        const bar = this.#grid.bar;
        if (!declared.shown) {
            // A band taken away while it holds the keyboard hands it back first: to the editor, where an edit was
            // typed in the bar, or to the grid, so the next key is not the page's.
            if (bar.band.contains(this.#grid.root.ownerDocument.activeElement)) {
                const edit = this.#grid.openEdit;
                if (edit !== undefined) {
                    edit.surface = 'cell';
                    (this.#grid.editText.field(edit) ?? edit.element).focus({ preventScroll: true });
                } else {
                    this.#grid.takeKeyboard();
                }
            }
            bar.band.remove();
            // A Chrome's fields go with the band, and are drawn again when it shows.
            bar.hide();
            return;
        }
        // A field the Consumer's Chrome now draws by another mount function is made again, though not while it is in
        // use, holding the keyboard or an edit typed there: its contents stand until a pass where it is not (ADR-0390).
        const doc = this.#grid.root.ownerDocument;
        bar.adopt({ text: this.#grid.options.chrome?.formulaBarText, nameBox: this.#grid.options.chrome?.nameBox },
            box => box.contains(doc.activeElement) || (box.classList.contains('ex-formula-bar-text') && this.#grid.openEdit?.surface === 'bar'));
        if (bar.band.parentNode !== this.#grid.root) this.#grid.scroller.after(bar.band);
        const edit = this.#grid.openEdit;
        const read = this.#reading();
        bar.paint({
            heightPx: this.#grid.formulaBarPx,
            widthPx: this.#grid.options.width === 'stretch' ? undefined : this.#grid.options.width,
            nameBoxWidthPx: this.#grid.options.metrics.nameBoxWidthPx,
            nameBox: this.#nameText(read.named),
            text: edit === undefined ? read.text : this.#grid.editText.of(edit),
            borrowed: edit === undefined && read.borrowed,
            editable: edit !== undefined || read.editable,
            lines: edit === undefined ? read.lines : edit.lines,
            nameBoxLabel: read.nameBoxLabel,
            textLabel: read.textLabel,
        });
    }

    // The Name Box's text, as the C# core's NameBoxText: the Consumer's words for the Focus (`named`). While a pointing
    // outline stands over an open edit it names the outline's Focus instead, as Excel's does in Point (the Focus itself
    // has not moved), and the edited cell again the moment the outline goes; while what Point wrote came from outside
    // the grid, nothing, since the cell pressed there has no name here and naming the edited cell would read as
    // pointing at it (ADR-0058). While a selecting drag holds the button over more than one cell, the Consumer's words
    // for the range's size, as Excel's shows `4R x 3C` (ADR-0052). Asked on each pass: these change between passes
    // that leave the Focus where it was.
    #nameText(named: string): string {
        const declared = this.#grid.options.formulaBar;
        if (this.#grid.openEdit !== undefined) {
            if (this.#grid.point.fromOutside) return '';
            const pointed = this.#grid.point.outline?.focus;
            if (pointed !== undefined) return nameBoxWords(declared.nameBoxLabel?.(pointed), 'nameBoxLabel');
        }
        // A drag across Headings shows its size in the Size Tip instead, and the Name Box is empty while the tip shows;
        // over one column or row it names the Focus (ADR-0052, 2026-09-29).
        if (this.#grid.headings.along !== undefined) return this.#grid.headings.tipText() === undefined ? named : '';
        const range = this.#grid.selection.focusRange;
        const sizeLabel = declared.nameBoxSizeLabel;
        if (sizeLabel === undefined || range === undefined || !this.#grid.dragging || this.#grid.fillHandle.dragging
            || this.#grid.point.dragging || rangeCellCount(range) <= 1) {
            return named;
        }
        const size: unknown = sizeLabel(range);
        if (size === undefined) return named;
        return nameBoxWords(size, 'nameBoxSizeLabel');
    }

    // The Consumer's words for the Focus, or for the one range selected (ADR-0051, ADR-0832).
    #nameOfFocus(focus: CellPosition | undefined, range: SelectionRange | undefined): string {
        const label = this.#grid.options.formulaBar.nameBoxLabel;
        if (focus === undefined || label === undefined) return '';
        const named: unknown = label(focus, range);
        if (typeof named !== 'string') throw new TypeError(`nameBoxLabel answers the Name Box's text, not ${typeof named} (ADR-0051).`);
        return named;
    }

    // What the bar reads of the Focus, asked of the Consumer again only when the Focus, its row's instance or a
    // declaration it is read through changed: a scroll's passes ask nothing (ADR-0003).
    #reading(): BarReading<Row> {
        const declared = this.#grid.options.formulaBar;
        const focus = this.#grid.selection.focus;
        const held = focus === undefined ? undefined : this.#grid.heldRowAt(focus.row);
        const range = this.#grid.selection.ranges.length === 1 ? this.#grid.selection.ranges[0] : undefined;
        const last = this.#read;
        if (last !== undefined && last.declared === declared && last.cellPaint === this.#grid.options.cellPaint && last.columns === this.#grid.options.columns
            && last.commandLabel === this.#grid.options.commandLabel && last.editHeard === this.#grid.options.onEdit
            && last.placeholder === this.#grid.placeholderMode && last.row === held?.row
            && (focus === undefined ? last.focus === undefined : last.focus !== undefined && sameCell(last.focus, focus))) {
            if (last.range === undefined ? range === undefined : range !== undefined && sameSelectionRange(last.range, range)) return last;
            // Only what the Selection covers changed: the Focus's text stands, and its words are asked again.
            this.#read = { ...last, range, named: this.#nameOfFocus(focus, range) };
            return this.#read;
        }
        let text = '';
        let borrowed = false;
        if (focus !== undefined && held !== undefined) {
            // Borrowed text, where the Consumer lends any, wins over the cell's own, as the C# core's does: a spilled
            // cell paints its Value, and the bar shows the Anchor's Formula in its place (ADR-0125).
            const borrow = declared.borrowedText;
            const lent: unknown = borrow?.(held.row, itemAt(this.#grid.options.columns, focus.column).column);
            if (lent !== undefined && typeof lent !== 'string') throw new TypeError(`formulaBarBorrowedText answers text or undefined, not ${typeof lent}.`);
            if (lent === undefined) {
                text = this.#grid.openingTextAt(focus);
            } else {
                text = lent;
                borrowed = true;
            }
        }
        const read: BarReading<Row> = {
            focus, range, row: held?.row, declared, cellPaint: this.#grid.options.cellPaint, columns: this.#grid.options.columns, commandLabel: this.#grid.options.commandLabel,
            editHeard: this.#grid.options.onEdit, placeholder: this.#grid.placeholderMode, text, borrowed, named: this.#nameOfFocus(focus, range),
            editable: focus !== undefined && held !== undefined && !borrowed && this.#grid.editsIn(focus.column, held.row) && this.#grid.typesInto(focus),
            lines: focus !== undefined && held !== undefined && this.#grid.editedOnLines(held.row, itemAt(this.#grid.options.columns, focus.column), text),
            nameBoxLabel: this.#grid.labelOf(gridLabelIds.nameBox),
            textLabel: this.#grid.labelOf(gridLabelIds.formulaBar),
        };
        this.#read = read;
        return read;
    }
}
