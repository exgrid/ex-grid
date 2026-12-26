// The Sheet's operations and its undo stack (ADR-0048): each operation is one step, whichever gesture or command made
// it, and an undo or a redo shows the Sheet it changed and selects what it changed.

import type { GridFillIntent, GridPasteIntent } from '@ex-grid/core';
import { CellFormatChange, SheetEdit, type CellRange, type Sheet, type WorkbookStep } from '@ex-grid/sheet-engine';
import { elementAt } from '../must';
import { SheetHistory, type SheetOperationStepped } from '../sheet-history';
import { brokenTextsIn } from '../sheet-heights';
import type { SheetHost } from './sheet-host';
import type { SheetHistoryState } from '../sheet-options';

/** What the operations ask of the Sheet. */
export type SheetOperationsHost = Pick<SheetHost,
    'alive' | 'changed' | 'goTo' | 'notice' | 'options' | 'refusals' | 'select' | 'sizes' | 'source' | 'words' | 'workbook'>;

/** Performs the operations, each one step on the undo stack, and steps back and forth through them. */
export class SheetOperations {
    readonly #sheet: SheetOperationsHost;
    /** The undo stack. */
    readonly history = new SheetHistory();
    // The undo stack as `onHistoryChanged` was last raised with: empty, as the Sheet is made.
    #historyRaised: SheetHistoryState = Object.freeze({ canUndo: false, canRedo: false });

    constructor(sheet: SheetOperationsHost) {
        this.#sheet = sheet;
    }

    /** `canUndo` of the handle. */
    get canUndo(): boolean { return this.history.canUndo; }

    /** `canRedo` of the handle. */
    get canRedo(): boolean { return this.history.canRedo; }

    /** The last step undone, or the notice that there is none; whether one was. */
    undo(): boolean {
        this.#sheet.alive();
        this.#sheet.refusals.refuseWhileEditing();
        const stepped = this.history.undo();
        if (stepped === undefined) {
            this.#sheet.notice.tell(this.#sheet.words.nothingToUndo);
            return false;
        }
        this.#stepped(stepped);
        return true;
    }

    /** The step last undone done again, or the notice that there is none; whether one was. */
    redo(): boolean {
        this.#sheet.alive();
        this.#sheet.refusals.refuseWhileEditing();
        const stepped = this.history.redo();
        if (stepped === undefined) {
            this.#sheet.notice.tell(this.#sheet.words.nothingToRedo);
            return false;
        }
        this.#stepped(stepped);
        return true;
    }

    /** Whether the undo stack holds a step to undo and one to redo, raised when either moved since it was last
     * raised. */
    raiseHistory(): void {
        const { canUndo, canRedo } = this.history;
        if (canUndo === this.#historyRaised.canUndo && canRedo === this.#historyRaised.canRedo) return;
        this.#historyRaised = Object.freeze({ canUndo, canRedo });
        this.#sheet.options.onHistoryChanged?.(this.#historyRaised);
    }

    /** The grid's undo, by its key. */
    readonly onUndo = (): void => { this.undo(); };

    /** The grid's redo, by its key. */
    readonly onRedo = (): void => { this.redo(); };

    /** `edit` on `sheet`, the Sheet shown unless named, as one operation on the undo stack; its undo selects `selects`
     * where given. The columns a number entered over `widenOver` no longer fits are widened in the same operation, so
     * one undo puts back both (ADR-0048; ADR-0071, case 17); and so are the cells of `typedInto` that a text with a line
     * break was typed into wrapped, as Excel wraps them (ADR-0873 section 3). */
    perform(edit: SheetEdit, selects?: readonly CellRange[], widenOver?: readonly CellRange[], sheet: Sheet = this.#sheet.source.sheet, typedInto?: readonly CellRange[]): void {
        this.#performStep(() => this.#sheet.workbook.do(sheet.name, edit), selects, widenOver, sheet, typedInto);
    }

    /** `edits` on `sheet` in their order, as one operation, as perform's one is; none of them an operation on
     * Sheets. */
    performAll(edits: readonly SheetEdit[], widenOver: readonly CellRange[] | undefined, sheet: Sheet): void {
        this.#performStep(() => this.#sheet.workbook.doAll(edits.map(edit => [sheet.name, edit])), undefined, widenOver, sheet);
    }

    #performStep(done: () => WorkbookStep, selects: readonly CellRange[] | undefined, widenOver: readonly CellRange[] | undefined, sheet: Sheet, typedInto?: readonly CellRange[]): void {
        this.#sheet.sizes.endResize();
        const steps: WorkbookStep[] = [done()];
        // An entry does not widen its column on a Protected Sheet: a width is refused there (ADR-0650 section 4).
        if (widenOver !== undefined && !sheet.isProtected) {
            steps.push(...this.#sheet.sizes.widen(elementAt(steps, 0), sheet, widenOver));
        }
        // Nor does it wrap its cell there: a format is refused too.
        const broken = typedInto === undefined || sheet.isProtected ? [] : brokenTextsIn(sheet, typedInto);
        if (broken.length > 0) steps.push(this.#sheet.workbook.do(sheet.name, SheetEdit.setCellFormat(broken, new CellFormatChange({ wrap: true }))));
        this.history.record(steps, sheet, selects);
        this.#sheet.changed(steps.map(step => step.change));
    }

    /** `edit` checked before anything is written: a refusal is told to the grid, which leaves the Selection where
     * it was, and to the user (ADR-0050 item 5). */
    performChecked(intent: GridPasteIntent | GridFillIntent, edit: SheetEdit): void {
        const refusal = this.#sheet.workbook.check(this.#sheet.source.sheet.name, edit);
        if (refusal === undefined) this.perform(edit);
        else this.#sheet.refusals.refuseIntent(intent, this.#sheet.refusals.words(refusal));
    }

    /** The edit `make` builds, done; one the engine refuses, or a Formula it cannot read, is told to the grid
     * and to the user, and nothing is written. */
    performRefusing(intent: GridPasteIntent, make: () => SheetEdit, selects?: readonly CellRange[], typedInto?: readonly CellRange[]): void {
        try {
            this.perform(make(), selects, undefined, undefined, typedInto);
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the engine's refusal and an unreadable Formula are answers told to the user; anything else is rethrown
            this.#sheet.refusals.refuseIntent(intent, this.#sheet.refusals.sentenceOf(error));
        }
    }

    /** An undo or a redo: the Sheet it names is shown, and what it changed is painted (ADR-0331 §3). */
    #stepped(stepped: SheetOperationStepped): void {
        const named = stepped.operation.shownAfter(this.#sheet.workbook);
        // A step on a hidden Sheet is undone or redone where it stands, the Sheet shown staying (ADR-0735 section 4).
        const target = named.isHidden ? this.#sheet.source.sheet : named;
        if (target === this.#sheet.source.sheet) this.#sheet.changed(stepped.changes);
        else this.#sheet.goTo(target);
        // Excel selects what the step changed (ADR-0048), on the Sheet it changed it on.
        const selects = target === stepped.operation.from ? stepped.operation.selects() : undefined;
        if (selects !== undefined) this.#sheet.select(selects);
        // A width from before a face loaded may be back: one undone meanwhile is done again as wide as the fallback asked
        // for, and the undo of a later one gives a column the width it had then.
        this.#sheet.sizes.widenLate();
    }
}
