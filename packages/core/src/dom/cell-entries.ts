// A cell's text and its edit. Whether a cell takes an edit is its column's to say, and its row's where the column asks the row (ADR-0035,
// ADR-0520); the text an edit opens on is the Consumer's where it declares one, and the value's own otherwise (ADR-0051); and what is
// typed is read by the column's editor where it declares one (ADR-0850).

import { entryFor, textFor } from '../cells/display-text';
import { itemAt } from '../must';
import type { CellPosition } from '../selection/cell';
import type { ResolvedColumn } from './grid-column';
import { openingEntry, readEntry, type EntryContext, type EntryReading } from './column-editor';
import type { GridHost } from './grid-host';
import type { OpenEdit } from './open-edit';

/** What the text of a cell and whether it takes an edit asks of the grid. */
export type CellEntriesHost<Row> = Pick<GridHost<Row>,
    'aims' | 'inHand' | 'labelOf' | 'options'>;

/** What a cell holds as text, painted or opened for an edit, and whether it takes one. */
export class CellEntries<Row> {
    readonly #grid: CellEntriesHost<Row>;

    constructor(grid: CellEntriesHost<Row>) {
        this.#grid = grid;
    }

    /** Whether typing can open an edit here: some column edits and somebody hears the intent (ADR-0080). A grid
     * where neither holds is display-only, and keeps the keyboard on its root. */
    get canEdit(): boolean {
        return this.#grid.options.onEdit !== undefined && this.#grid.options.columns.some(({ editable }) => editable);
    }

    /** A cell an edit may open on: its column Editable and its row in hand, never mid-fling (ADR-0035), and, where
     * the column asks the row, the row answering yes (ADR-0520). */
    isEditableCell(at: CellPosition): boolean {
        const held = this.#grid.inHand.forEdit(at);
        return held !== undefined && this.editsIn(at.column, held.row);
    }

    /** Whether a column takes an edit in a row: what the Formula Bar asks of the Focus's row, in the Window or named beyond it. */
    editsIn(at: number, row: Row): boolean {
        if (this.#grid.options.onEdit === undefined || at < 0 || at >= this.#grid.options.columns.length) return false;
        const { editable, editableOf } = itemAt(this.#grid.options.columns, at);
        return editable && (editableOf === undefined || editableOf(row));
    }

    /** Whether typing on a cell opens an edit, now or once its row is there: what the Keyboard Field takes text by. */
    takesTyping(at: CellPosition): boolean {
        return (this.isEditableCell(at) || this.#grid.aims.waitsFor(at)) && this.typesInto(at);
    }

    /** Tells the Consumer that an edit was asked for on a cell whose column is Editable and whose row answers no
     * (ADR-0650 section 7). A cell that does not edit for any other reason, its column not Editable or its row not
     * in hand, is not told: it looks display-only, and is. */
    tellEditNotOpened(at: CellPosition): void {
        const heard = this.#grid.options.onEditNotOpened;
        if (heard === undefined || this.#grid.options.onEdit === undefined || at.column < 0 || at.column >= this.#grid.options.columns.length) return;
        const column = itemAt(this.#grid.options.columns, at.column);
        if (!column.editable || column.editableOf === undefined) return;
        const held = this.#grid.inHand.forEdit(at);
        if (held === undefined || column.editableOf(held.row)) return;
        heard(at);
    }

    /** The text an edit opens on: the Consumer's where it declares one, as a Sheet's Entry (ADR-0051), and the
     * value's own otherwise. */
    openingTextAt(at: CellPosition): string {
        const declared = this.#grid.options.cellPaint.editorText;
        const held = declared === undefined ? undefined : this.#grid.inHand.heldAt(at.row);
        const text = declared === undefined || held === undefined ? undefined : declared(held.row, itemAt(this.#grid.options.columns, at.column).column);
        if (text !== undefined) return text;
        const { editor, column } = itemAt(this.#grid.options.columns, at.column);
        const row = editor === undefined ? undefined : this.#grid.inHand.heldAt(at.row);
        const entry = editor === undefined || row === undefined ? undefined : openingEntry(editor, column.value(row.row), this.#grid.options.culture);
        return entry ?? this.#entryAt(at);
    }

    /** Whether an edit of the cell is typed: a cell painted as a checkbox opens no editor, and is written by a press on it
     * or Space (ADR-0850). */
    typesInto(at: CellPosition): boolean {
        return itemAt(this.#grid.options.columns, at.column).editor?.kind !== 'checkbox';
    }

    /** What reading an entry needs of the grid (ADR-0850). */
    entryContext(choices: readonly string[] | undefined): EntryContext {
        return { culture: this.#grid.options.culture, temporal: this.#grid.options.temporal, words: id => this.#grid.labelOf(id), choices };
    }

    /** What the edit's text reads as, where its column declares its editor (ADR-0850). The text it opened on is never
     * refused: a cell that held it before is not made wrong by an edit that changed nothing. */
    entryReading(edit: OpenEdit<Row>, column: ResolvedColumn<Row>, text: string): EntryReading | undefined {
        if (column.editor === undefined) return undefined;
        const reading = readEntry(column.editor, column.column, text, this.entryContext(edit.choices?.listed));
        return reading.kind === 'refused' && text === edit.untypedText ? { kind: 'read', value: undefined } : reading;
    }

    // The entry a cell holds where the Consumer declares none: the painted text, or an unformatted number whole
    // (ADR-0006, note of 2026-10-26).
    #entryAt(at: CellPosition): string {
        const held = this.#grid.inHand.heldAt(at.row);
        if (held === undefined) return '';
        const { column } = itemAt(this.#grid.options.columns, at.column);
        return entryFor(column, column.value(held.row));
    }

    /** The text a cell paints: what an edit opens on in Caret, and what a commit is told it saw and replaced. */
    paintedTextAt(at: CellPosition): string {
        const held = this.#grid.inHand.heldAt(at.row);
        if (held === undefined) return '';
        const { column } = itemAt(this.#grid.options.columns, at.column);
        return textFor(column, column.value(held.row));
    }
}
