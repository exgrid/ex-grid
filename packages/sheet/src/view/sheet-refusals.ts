// What the Sheet refuses, and the words it says it in. A gesture refused changes nothing and the notice says why
// (ADR-0048); a command of the Consumer's throws as well. What the grid refuses by itself is said here too, in the
// Sheet's words where it has some.

import type {
    CellPosition, EditDiscardReason, GridFillIntent, GridOverwriteNotice, GridPasteIntent, GridRefusal, PasteRefusalReason,
} from '@ex-grid/core';
import { FormulaSyntaxError, SheetEdit, SheetRefusedError, SheetRefusal, type Sheet, type SheetRefusalReason } from '@ex-grid/sheet-engine';
import { unreachable } from '../must';
import type { SheetHost } from './sheet-host';

/** What the refusals ask of the Sheet. */
export type SheetRefusalsHost = Pick<SheetHost,
    'isEditing' | 'notice' | 'rangeOf' | 'selectionNow' | 'source' | 'words' | 'workbook'>;

/** What stands in the way of an operation, asked before it, and what is said of one refused. */
export class SheetRefusals {
    readonly #sheet: SheetRefusalsHost;
    #copyRefusal: string | undefined;

    constructor(sheet: SheetRefusalsHost) {
        this.#sheet = sheet;
    }

    /** An engine's refusal as the Sheet says it: a Locked cell and a Protected Sheet in the Sheet's own words, which
     * have a Japanese, and every other in the engine's (ADR-0650 sections 3 and 4). */
    words(refusal: SheetRefusal, sheet: Sheet = this.#sheet.source.sheet): string {
        if (refusal.reason === 'cellLocked' && refusal.cell !== undefined) return this.#sheet.words.cellLocked(refusal.cell, sheet.name);
        if (refusal.reason === 'sheetProtected') return this.#sheet.words.sheetProtected(sheet.name);
        if (refusal.reason === 'sortRangeEmpty') return this.#sheet.words.sortNothing;
        if (refusal.reason === 'sortCutsArray') return this.#sheet.words.sortCutsArray;
        if (refusal.reason === 'tableKeepsRows') return this.#sheet.words.tableKeepsRows;
        if (refusal.reason === 'tooManyCells') return this.#sheet.words.tooManyCells(SheetEdit.mostCells, sheet.culture);
        if (refusal.reason === 'sortMovesUnread' && refusal.cell !== undefined) return this.#sheet.words.sortMovesUnread(refusal.cell);
        return this.#sheet.words.refused(refusal);
    }

    /** What the user asked for while an edit is open: nothing changes, and the notice says `sentence`. Whether it was
     * refused. */
    refusedByOpenEdit(sentence: string): boolean {
        if (!this.#sheet.isEditing) return false;
        this.#sheet.notice.tell(sentence);
        return true;
    }

    /** What is said of `error` where it is an answer to the user: the engine's refusal, or a Formula it cannot read.
     * Anything else is thrown again. */
    sentenceOf(error: unknown): string {
        if (error instanceof FormulaSyntaxError) return this.#sheet.words.formulaUnreadable(error);
        if (error instanceof SheetRefusedError) return this.words(error.refusal);
        throw error;
    }

    /** What `act` answers, or `undefined` where the engine refused it, which the notice says. */
    orTold<T>(act: () => T): T | undefined {
        try {
            return act();
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the engine's refusal is an answer told to the user; anything else is rethrown
            if (!(error instanceof SheetRefusedError)) throw error;
            this.#sheet.notice.tell(this.words(error.refusal));
            return undefined;
        }
    }

    /** Refuses the grid's `intent`, which leaves the Selection where it was, and says why (ADR-0050 item 5). */
    refuseIntent(intent: GridPasteIntent | GridFillIntent, sentence: string): void {
        intent.refuse();
        this.#sheet.notice.tell(sentence);
    }

    /** A change to formats asked for by the user on a Protected Sheet: nothing opens and nothing is set, and the notice
     * says why (ADR-0650 section 9). Whether it was refused. */
    refusedByProtection(): boolean {
        const sheet = this.#sheet.source.sheet;
        if (!sheet.isProtected) return false;
        this.#sheet.notice.tell(this.#sheet.words.sheetProtected(sheet.name));
        return true;
    }

    /** A refusal of a change made away from the Sheet, said in the notice too: the user moved what it was made from,
     * and sees it come to nothing. */
    refuseAndTell(reason: SheetRefusalReason, sentence: string): never {
        // The move it names may be heard after it, and that Selection notice must not take the sentence away.
        this.#sheet.notice.tell(sentence, { outlivesMove: true });
        throw new SheetRefusedError(new SheetRefusal(reason, sentence));
    }

    /** A step taken under an open editor would change the cells, or the Sheet, it commits to: refused, as the C#
     * Sheet's is (ADR-0048). */
    refuseWhileEditing(): void {
        if (this.#sheet.isEditing) throw new SheetRefusedError(new SheetRefusal('editIsOpen', this.#sheet.words.editIsOpen));
    }

    /** A file opened or saved while an edit is open is refused by name, and said (ADR-0330 §10, ADR-0048). */
    refuseFileWhileEditing(sentence: string): void {
        if (!this.#sheet.isEditing) return;
        this.#sheet.notice.tell(sentence);
        throw new SheetRefusedError(new SheetRefusal('editIsOpen', sentence));
    }

    /** A copy of the Sheet's own refused with `sentence`, which is said as the grid tells of the refusal. */
    copyRefusedAs(sentence: string): void {
        this.#copyRefusal = sentence;
    }

    /** What the grid refused by itself, said in the Sheet's words. */
    readonly onRefused = (refusal: GridRefusal): void => {
        switch (refusal.kind) {
            case 'paste': this.#sheet.notice.tell(this.#lockedWriteWords(refusal.reason) ?? this.#sheet.words.pasteRefused(refusal.reason, this.#sheet.workbook.size.lastCell), { saidByGrid: true }); return;
            // A refusal of the Sheet's own is in the engine's words, which the grid relayed from the copy answer.
            case 'copy': {
                const own = this.#copyRefusal;
                this.#copyRefusal = undefined;
                this.#sheet.notice.tell(refusal.reason === 'refusedByConsumer' && own !== undefined ? own : this.#sheet.words.copyRefused(refusal.reason), { saidByGrid: true });
                return;
            }
            case 'commit':
                this.#sheet.notice.tell(this.#sheet.words.commitRefused(this.#sheet.source.places.address(refusal.cell).toString(), refusal.reason), { saidByGrid: true });
                return;
            case 'placement': this.#sheet.notice.tell(this.#sheet.words.placementRefused(refusal.reason), { saidByGrid: true }); return;
            // The find panel says its own outcomes (ADR-0332 §5); a Sheet has no Action Column (ADR-0037), no Mark
            // Column (ADR-0043) and no row's toggle (ADR-0710) to refuse.
            case 'find':
            case 'action':
            case 'mark':
            case 'rowToggle': return;
            // The Sheet inserts and deletes its rows itself, and gives the grid no handler for either (ADR-0858).
            case 'rows': return;
            // An AutoFilter's button refused (ADR-0734): the grid has said why through its live region.
            case 'cellButton': return;
            // A Sheet's undo is its engine's (ADR-0048): the grid under it is given no history.
            case 'history': return;
            default: unreachable(refusal);
        }
    };

    // A write the grid refused before the Sheet was asked, on a Protected Sheet whose columns ask the row (ADR-0650
    // section 6): a cell that is not Editable there is a Locked one, so the words are the engine's for the first
    // Locked cell the Selection covers, or say that the target covers one where the Selection itself does not. A
    // target with more cells to ask than the grid asks at once is said the same way where the Selection covers a
    // Locked cell, since that alone refuses it. `undefined` for every other refusal.
    #lockedWriteWords(reason: PasteRefusalReason): string | undefined {
        const sheet = this.#sheet.source.sheet;
        if (!sheet.isProtected || (reason !== 'targetCellNotEditable' && reason !== 'tooLarge' && reason !== 'targetRowsUnavailable')) return undefined;
        const selection = this.#sheet.selectionNow;
        const locked = selection === undefined ? undefined : sheet.lockedRefusal(selection.ranges.map(this.#sheet.rangeOf));
        if (locked !== undefined) return this.words(locked);
        return reason === 'targetCellNotEditable' ? this.#sheet.words.writeCoversLocked(sheet.name) : undefined;
    }

    /** An edit asked for on a Locked cell of the Protected Sheet shown (ADR-0650 section 6): the grid opened nothing,
     * and the Sheet says why, as Excel does at the first key. */
    readonly onEditNotOpened = (cell: CellPosition): void => {
        const sheet = this.#sheet.source.sheet;
        if (sheet.isProtected) this.#sheet.notice.tell(this.#sheet.words.cellLocked(this.#sheet.source.places.address(cell), sheet.name), { outlivesMove: false });
    };

    /** An edit the grid threw away, and why. */
    readonly onEditDiscarded = (reason: EditDiscardReason): void => {
        // A discard at the commit is the commit gesture's, and stands through the move that completes it.
        this.#sheet.notice.tell(this.#sheet.words.editDiscarded(reason), { outlivesMove: reason === 'rowLeftTheWindow' || reason === 'columnNoLongerEditable' });
    };

    /** An edit that overwrote what had changed under it (CONTEXT.md, Overwrite). */
    readonly onOverwriteNotice = (notice: GridOverwriteNotice): void => {
        const address = this.#sheet.source.places.address(notice.cell).toString();
        this.#sheet.notice.tell(this.#sheet.words.overwritten(address, notice.seenText, notice.replacedText), { outlivesMove: true });
    };
}
