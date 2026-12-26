// A Formula while it is typed (ADR-0051, ADR-0057): the References in its text as the grid outlines them, what
// completes it, and the Sheet it is typed on while another is shown to point at its cells (ADR-0331 section 5).

import type { SelectionRange, GridEditorReference, ReferenceKeyColour, EditorCompletion } from '@ex-grid/core';
import type { CellAddress, Sheet } from '@ex-grid/sheet-engine';
import {
    linkedColumnsOf, sameLinkedColumns, sheetCompletion, sheetMoveReference, sheetReferences, sheetReferenceTextOn,
} from '../sheet-formula-aids';
import type { LinkedColumnColour } from '../pointing-scope';
import type { SheetHost } from './sheet-host';

/** What the edit of a Formula asks of the Sheet. */
export type FormulaEditingHost = Pick<SheetHost,
    'focusCell' | 'goTo' | 'grid' | 'isEditing' | 'notice' | 'options' | 'pointing' | 'rangeOf' | 'source' | 'updateGrid' | 'words'
    | 'workbook'>;

/** The Formula being edited: its References, its completion, and the Sheet it is typed on. */
export class FormulaEditing {
    readonly #sheet: FormulaEditingHost;
    /** The Linked Table columns the Formula being edited names, each with the colour of its key (ADR-0057). */
    linkedColumns: readonly LinkedColumnColour[] = [];
    /** Made again when the declared tables change, a Reference to a column being coloured only once its table is
     * declared, and with each Sheet shown: the grid asks again of a new function (ADR-0057, ADR-0331 §5). */
    referencesIn = this.#referencesOnSheetShown();
    // The Sheet the open edit was opened on, once another Sheet has been shown while it is typed (ADR-0331 §5): its
    // Formula is committed there, and the edit's end shows it again.
    #home: Sheet | undefined;
    // The cell of that Sheet the edit was opened on.
    #homeAt: CellAddress | undefined;

    constructor(sheet: FormulaEditingHost) {
        this.#sheet = sheet;
    }

    /** The declared tables are others, or the Sheet shown is: the grid asks for the References again. */
    readReferencesAgain(): void {
        this.referencesIn = this.#referencesOnSheetShown();
    }

    #referencesOnSheetShown(): (text: string) => readonly GridEditorReference[] {
        return text => sheetReferences(this.#sheet.source.sheet, text, this.#home, this.#sheet.source.places, this.#editAt());
    }

    /** The Reference Point writes: bare on the Sheet the Formula is typed on, named with its Sheet on another (ADR-0331
     * §5). */
    readonly referenceText = (range: SelectionRange): string => sheetReferenceTextOn(this.#sheet.rangeOf(range), this.#sheet.source.sheet, this.#home);

    /** A dragged Reference rewritten to name other cells of the Sheet shown, written as it was (ADR-0480). */
    readonly moveReference = (reference: string, range: SelectionRange): string => sheetMoveReference(this.#sheet.source.sheet, reference, this.#sheet.rangeOf(range), this.#home);

    // The cell the open edit is typed in, on the Sheet it is typed on: the Focus, which stays there while the edit
    // points.
    #editAt(): CellAddress | undefined {
        if (this.#home !== undefined) return this.#homeAt;
        return this.#sheet.focusCell;
    }

    /** The Linked Tables offered are the Workbook's, whichever of its Sheets is shown while the Formula is typed. */
    readonly completeEditorText = (text: string, caret: number): EditorCompletion | undefined => sheetCompletion(this.#home ?? this.#sheet.source.sheet, text, caret, this.#editAt());

    /** The colours the grid gave the keys of the Formula being edited, as the Linked Table columns they name
     * (ADR-0057): told to the Consumer when they differ from what it was last told. */
    readonly onKeyColoursChanged = (keys: readonly ReferenceKeyColour[]): void => {
        const columns = linkedColumnsOf(this.#sheet.source.sheet, keys);
        if (sameLinkedColumns(columns, this.linkedColumns)) return;
        this.linkedColumns = columns;
        this.#sheet.pointing.outline(columns);
        this.#sheet.options.onLinkedColumnColoursChanged?.(columns);
    };

    /** While an edit is open another Sheet is shown only to point at its cells: with `pointing`, while the edit's text
     * is a Formula, as Excel shows one (ADR-0331 §5), noting the Sheet the edit is typed on. Otherwise it is not, and
     * the notice says why. The text is read from the grid, as the key or press being answered left it. Whether it
     * refused. */
    refusedSwitch(pointing = false): boolean {
        const text = this.#sheet.grid?.readEditText();
        if (text === undefined && !this.#sheet.isEditing) return false;
        if (pointing && text?.startsWith('=') === true) {
            if (this.#home === undefined) {
                this.#homeAt = this.#editAt();
                this.#home = this.#sheet.source.sheet;
            }
            return false;
        }
        this.#sheet.notice.tell(this.#sheet.words.sheetSwitchWhileEditing);
        return true;
    }

    /** The edit has ended: where another Sheet than the one it was typed on is shown, that one is shown again, where
     * its cell is (ADR-0331 §5). */
    returnHome(): void {
        const home = this.#home;
        if (home === undefined) return;
        this.#home = undefined;
        if (home !== this.#sheet.source.sheet && this.#sheet.workbook.sheets.includes(home)) {
            this.#sheet.goTo(home);
        } else {
            // The References on the Sheet shown are all its own again.
            this.readReferencesAgain();
            this.#sheet.updateGrid();
        }
    }
}
