// The marks and the messages of cells, which the grid is handed as one function each: invalid data circled and Input
// Messages (ADR-0773), Annotations (ADR-0776), a Board's marks (ADR-0890), and what a file held that the engine does
// not read (ADR-0835).

import type { GridColumn, GridOptions } from '@ex-grid/core';
import type { DataValidation, Sheet, AnnotatedCell, CellComment } from '@ex-grid/sheet-engine';
import { addressOf, indexOf, unreadMessage, unreadState } from '../sheet-columns';
import type { SheetRow } from '../sheet-row';
import type { SheetWords } from '../sheet-words';
import { alertSentence, inputMessageOf } from '../sheet-validation';
import { annotationMessage, momentText } from '../sheet-annotations';
import type { SheetHost } from './sheet-host';
import type { SheetCellMark } from '../sheet-options';

/** What the marks of cells ask of the Sheet. */
export type SheetCellMarksHost = Pick<SheetHost,
    'alive' | 'clock' | 'focusCell' | 'options' | 'source' | 'updateGrid' | 'words' | 'workbook'>;

// What the grid is told of a Sheet's Data Validations and Annotations.
type ValidationOptions = Pick<GridOptions<SheetRow>, 'cellState' | 'cellMessage'>;

/** What the grid is given for the cells that wear a mark: a Board's (ADR-0890), or an Unread Cell's (ADR-0835). */
interface CellMarks extends Required<ValidationOptions> {
    readonly cellMessage: (row: SheetRow, column: GridColumn<SheetRow>) => string | undefined;
}

// The messages said of one cell, one under the other; none where there is none.
function joined(messages: readonly (string | undefined)[]): string | undefined {
    const said = messages.filter(each => each !== undefined);
    return said.length === 0 ? undefined : said.join('\n\n');
}

/** What the cells are marked with, and what is said over them. */
export class SheetCellMarks {
    readonly #sheet: SheetCellMarksHost;
    #unreadMessage: ReturnType<typeof unreadMessage>;
    #marksUnread = false;
    #marksHanded: { readonly board: CellMarks | undefined; readonly why: CellMarks['cellMessage']; readonly marks: CellMarks } | undefined;
    // The cells a Board marks (ADR-0890), and none, which asks no cell.
    #marks: CellMarks | undefined;
    // The Sheets whose invalid data is circled (ADR-0773 section 5): the component's own state, recorded nowhere.
    readonly #circled = new WeakSet<Sheet>();
    // The marks and messages the grid was last handed, by what they are read from: new functions as any of it changes.
    #validationMarks: {
        readonly validations: readonly DataValidation[]; readonly annotations: readonly AnnotatedCell[]; readonly reading: number | undefined; readonly words: SheetWords;
        readonly zone: string | undefined; readonly marks: CellMarks | undefined; readonly options: ValidationOptions;
    } | undefined;
    // Counts the changes under circled data: each may move what a cell breaks.
    #circleReading = 0;

    constructor(sheet: SheetCellMarksHost) {
        this.#sheet = sheet;
        this.#unreadMessage = unreadMessage(sheet.words);
    }

    /** `markCells` of the handle: the cells a Board marks, in place of those it marked before (ADR-0890). */
    markCells(marks: readonly SheetCellMark[]): void {
        this.#sheet.alive();
        // The key is the Sheet as a Workbook tells it apart, and the cell; read by the row the grid paints.
        const messages = new Map(marks.map(({ sheet, at, message }) => [`${at}!${sheet.toUpperCase()}`, message]));
        const of = (row: SheetRow, column: GridColumn<SheetRow>): string | undefined => messages.get(`${row.placeAt(indexOf(column)).toString()}!${this.#sheet.source.sheet.name.toUpperCase()}`);
        this.#marks = messages.size === 0 ? undefined : { cellState: (row, column) => (of(row, column) === undefined ? 'normal' : 'modified'), cellMessage: of };
        this.#sheet.updateGrid();
    }

    /** Whether the Workbook has come to hold what the engine does not read, or holds none of it, since the marks were
     * handed over. */
    get unreadMoved(): boolean {
        return this.#marksUnread !== this.#sheet.workbook.hasHeldUnread;
    }

    /** Why an Unread Cell is one, said in the Sheet's words, which are others. */
    wordAgain(): void {
        this.#unreadMessage = unreadMessage(this.#sheet.words);
    }

    // The marks of cells the grid is handed beside its validations' and Annotations': a Board's (ADR-0890), and those over what a
    // file held that the engine does not read, with why (ADR-0835). On a cell with both, a Value that does not follow its
    // Formula is what the mark says, and the message says both. The second are not given while the
    // Workbook has held nothing of the kind: with a message to ask for, the grid settles only once the Focus has stood on
    // its cell for a while, and every other Sheet would wait for nothing.
    #cellMarks(): CellMarks | undefined {
        const board = this.#marks;
        this.#marksUnread = this.#sheet.workbook.hasHeldUnread;
        if (!this.#marksUnread) return board;
        const why = this.#unreadMessage;
        const handed = this.#marksHanded;
        if (handed !== undefined && handed.board === board && handed.why === why) return handed.marks;
        const marks: CellMarks = board === undefined ? { cellState: unreadState, cellMessage: why } : {
            cellState: (row, column) => {
                const state = unreadState(row, column);
                return state === 'normal' ? board.cellState(row, column) : state;
            },
            cellMessage: (row, column) => joined([why(row, column), board.cellMessage(row, column)]),
        };
        this.#marksHanded = { board, why, marks };
        return marks;
    }

    /** Whether the invalid data of `sheet` is circled (ADR-0773 section 5). */
    isCircled(sheet: Sheet): boolean {
        return this.#circled.has(sheet);
    }

    /** Circles the invalid data of `sheet`, or takes the circles away (ADR-0773 section 5). */
    circle(sheet: Sheet, on: boolean): void {
        if (on) this.#circled.add(sheet);
        else this.#circled.delete(sheet);
        this.#sheet.updateGrid();
    }

    /** Values of `sheet` moved, and what its circled cells break may have: read again. Whether its invalid data is
     * circled. */
    circlesMoved(sheet: Sheet): boolean {
        if (!this.#circled.has(sheet)) return false;
        this.#circleReading += 1;
        return true;
    }

    /** What the grid is told of the validations and the Annotations of the Sheet shown: nothing where it has none, so
     * that the grid hears no pointer for messages there are none of. */
    gridOptions(): ValidationOptions {
        const { sheet } = this.#sheet.source;
        const { dataValidations: validations, annotations } = sheet;
        const marks = this.#cellMarks();
        if (validations.length === 0 && annotations.length === 0) return marks === undefined ? {} : marks;
        const words = this.#sheet.words;
        const zone = this.#sheet.clock.zoneOf(this.#sheet.options);
        const reading = this.#circled.has(sheet) ? this.#circleReading : undefined;
        const held = this.#validationMarks;
        if (held?.validations === validations && held.annotations === annotations && held.reading === reading && held.words === words && held.zone === zone
            && held.marks === marks) return held.options;
        const breaks = (row: SheetRow, column: GridColumn<SheetRow>): boolean => reading !== undefined && row.sheet === sheet && sheet.breaksValidation(addressOf(row, column));
        const ofValidation = (row: SheetRow, column: GridColumn<SheetRow>): string | undefined => {
            const validation = sheet.dataValidationAt(addressOf(row, column));
            if (validation === undefined) return undefined;
            if (breaks(row, column)) return alertSentence(validation, words);
            // An Input Message is the selected cell's: a pointer resting on another shows none, as Excel shows none.
            return this.#sheet.focusCell?.equals(addressOf(row, column)) === true ? inputMessageOf(validation) : undefined;
        };
        const momentOf = (comment: CellComment): string => momentText(comment.posted, zone, sheet.culture);
        const options: ValidationOptions = {
            // Data that breaks its rule shows as that on a cell a Board marks too, and the message says both.
            ...(reading === undefined ? marks : { cellState: (row, column) => (breaks(row, column) ? 'error' : marks === undefined ? 'normal' : marks.cellState(row, column)) }),
            cellMessage: (row, column) => {
                if (row.sheet !== sheet) return undefined;
                const annotation = sheet.annotationAt(addressOf(row, column));
                return joined([ofValidation(row, column), annotation === undefined ? undefined : annotationMessage(annotation, words, momentOf), marks?.cellMessage(row, column)]);
            },
        };
        this.#validationMarks = { validations, annotations, reading, words, zone, marks, options };
        return options;
    }
}
