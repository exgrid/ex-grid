// The gestures on the Sheet Tabs (ADR-0331 section 4): a press, a drag, the keys of the list, and the operations on
// whole Sheets they and the tab's menu come to. Each operation is one step on the one undo stack (ADR-0331 section 3),
// said in the notice; while an edit is open none is done, and the notice says why. Each gesture is answered within the
// input that made it, so a key typed straight after it acts where it left the Sheet and the keyboard.

import { SheetEdit, type Sheet, type WorkbookStep } from '@ex-grid/sheet-engine';
import type { SheetHost } from './sheet-host';

/** What the gestures on the tabs ask of the Sheet. */
export type TabGesturesHost = Pick<SheetHost,
    'changed' | 'formula' | 'frame' | 'goTo' | 'grid' | 'notice' | 'operations' | 'refusals' | 'renaming' | 'sizes' | 'source'
    | 'states' | 'tabMenu' | 'tabs' | 'words' | 'workbook'>;

/** Answers the gestures on the Sheet Tabs, and says where the keyboard goes after each. */
export class TabGestures {
    readonly #sheet: TabGesturesHost;
    // What ending a gesture on the tabs said — a name committed, or refused and kept — when the operation that ended
    // it says something of its own: both are said, the first not lost under the second.
    #saidOnLeaving: string | undefined;

    constructor(sheet: TabGesturesHost) {
        this.#sheet = sheet;
    }

    /** A press on a tab shows its Sheet; the keyboard stays in the grid, where the next key acts on it. A name being
     * edited on another tab is committed first, and a menu closes. */
    readonly onPressed = (sheet: Sheet): void => {
        if (!this.#sheet.workbook.sheets.includes(sheet) || this.#sheet.formula.refusedSwitch(true)) return;
        if (this.#sheet.tabs.renaming === sheet) return;
        this.leave('grid');
        this.sayLeftOrClear();
        this.#sheet.goTo(sheet);
        // Pressed while the keyboard is on the tab list, it moves with the selection, as the list's keys move it.
        if (this.#sheet.tabs.holdsKeyboard) this.#sheet.tabs.focus(sheet);
    };

    /** + adds a Sheet after the one shown, as Excel's button does. */
    readonly onAdded = (): void => { this.add(false); };

    /** The keys on the tab list, where Tab put the keyboard: ← and → select the tab before or after, Home and End the
     * first and the last, the keyboard staying on the tab selected; Escape or Enter gives it back to the grid. */
    readonly onListKey = (event: KeyboardEvent): boolean => {
        // Shift+F10 and the menu key open the tab's menu, the keyboard coming back to the tab when it closes; taken
        // on the key, so the browser raises no context menu of its own after it.
        if ((event.key === 'F10' && event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) || (event.key === 'ContextMenu' && !event.shiftKey)) {
            this.#sheet.tabMenu.open(this.#sheet.source.sheet, true);
            return true;
        }
        if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return false;
        const sheets = this.#sheet.states.shownSheets;
        const at = sheets.indexOf(this.#sheet.source.sheet);
        switch (event.key) {
            case 'ArrowLeft':
            case 'ArrowRight':
            case 'Home':
            case 'End': {
                if (this.#sheet.formula.refusedSwitch()) return true;
                const to = event.key === 'Home' ? 0 : event.key === 'End' ? sheets.length - 1 : at + (event.key === 'ArrowLeft' ? -1 : 1);
                const sheet = sheets[to];
                if (sheet === undefined) return true;
                this.#sheet.notice.clear();
                this.#sheet.goTo(sheet);
                this.#sheet.tabs.focus(sheet);
                return true;
            }
            case 'Escape':
            case 'Enter':
                this.#sheet.grid?.focus();
                return true;
            default:
                return false;
        }
    };

    /** A new, empty Sheet beside the one shown, named as Excel names it, and shown, as Excel shows the Sheet it adds:
     * one step on the undo stack, whose undo shows the Sheet it was added from (ADR-0331 §3). */
    add(before: boolean): void {
        if (this.refused()) return;
        // A name being edited is committed first, the keyboard going back to the grid as the field goes; the keyboard
        // on a tab itself stays on the tab list.
        const onTabs = this.#sheet.tabs.holdsKeyboard && this.#sheet.tabs.renaming === undefined && !this.#sheet.tabs.menuOpen;
        this.leave('grid');
        const from = this.#sheet.source.sheet;
        this.#sheet.sizes.endResize();
        const step = this.#sheet.workbook.do(from.name, SheetEdit.insertSheet(undefined, before));
        this.#sheet.operations.history.record([step], from);
        this.#sheet.goTo(step.sheet);
        // The tabs moved to make room lose the keyboard: one on the list goes to the new Sheet's tab, selected now.
        if (onTabs) this.#sheet.tabs.focus(step.sheet);
        this.#say(this.#sheet.words.sheetAdded(step.sheet.name), { outlivesMove: true });
    }

    /** Any open edit refuses a Sheet operation, and the notice says why. */
    refused(): boolean {
        return this.#sheet.refusals.refusedByOpenEdit(this.#sheet.words.sheetOperationWhileEditing);
    }

    /** Where the keyboard goes as a gesture on the tabs ends: nowhere, where the input that ends it hands it on itself;
     * the grid; or the tab it came from. */
    keyboardTo(to: 'nowhere' | 'grid' | 'tab', sheet: Sheet): void {
        if (to === 'grid') this.#sheet.grid?.focus();
        else if (to === 'tab' && this.#sheet.workbook.sheets.includes(sheet)) this.#sheet.tabs.focus(sheet);
        else if (to === 'tab') this.#sheet.grid?.focus();
    }

    /** A name being edited is committed — or, refused, kept as it was — and a menu closes, before another gesture on
     * the tabs. What the edit's end said is kept, and said with what the operation says next. */
    leave(keyboard: 'nowhere' | 'grid'): void {
        this.#saidOnLeaving = this.#sheet.renaming.leave(keyboard);
        if (this.#sheet.tabMenu.sheet !== undefined) this.#sheet.tabMenu.close(keyboard);
    }

    // Says `sentence` after what ending a gesture on the tabs said, if it said anything.
    #say(sentence: string, options?: { readonly outlivesMove?: boolean }): void {
        const said = this.#saidOnLeaving;
        this.#saidOnLeaving = undefined;
        this.#sheet.notice.tell(said === undefined ? sentence : `${said} ${sentence}`, options);
    }

    /** For an operation that says nothing of its own: what ending a gesture on the tabs said stands, else the notice is
     * cleared. */
    sayLeftOrClear(): void {
        const said = this.#saidOnLeaving;
        this.#saidOnLeaving = undefined;
        if (said === undefined) this.#sheet.notice.clear();
        else this.#sheet.notice.tell(said);
    }

    /** `edit` done on `sheet` as one step on the undo stack, showing `show`'s Sheet when asked, else the Sheet shown
     * where it stands — the next, where the shown one was deleted. A refusal is said. Answers the step, or none. */
    operate(sheet: Sheet, edit: SheetEdit, show?: (step: WorkbookStep) => Sheet): WorkbookStep | undefined {
        if (!this.#sheet.workbook.sheets.includes(sheet)) return undefined;
        this.#sheet.sizes.endResize();
        const step = this.#sheet.refusals.orTold(() => this.#sheet.workbook.do(sheet.name, edit));
        if (step === undefined) return undefined;
        this.#sheet.operations.history.record([step], sheet);
        const shown = show?.(step);
        const target = shown !== undefined && this.#sheet.workbook.sheets.includes(shown) ? shown : this.#sheet.workbook.shown;
        if (target === this.#sheet.source.sheet) {
            // A change to the Sheets: changed draws the tabs again and raises the document, once.
            this.#sheet.changed([step.change]);
            return step;
        }
        this.#sheet.goTo(target);
        this.#sheet.frame.paint();
        return step;
    }

    /** A tab dragged onto another, or past the last: it moves to that place, and its Sheet is shown. */
    onDropped(sheet: Sheet, target: Sheet | undefined): void {
        const sheets = this.#sheet.workbook.sheets;
        if (this.refused() || !sheets.includes(sheet) || (target !== undefined && !sheets.includes(target))) return;
        this.leave('grid');
        const to = target === undefined ? sheets.length - 1 : sheets.indexOf(target);
        if (to === sheets.indexOf(sheet)) {
            this.sayLeftOrClear();
            this.#sheet.goTo(sheet);
            return;
        }
        const name = sheet.name;
        // A move refused says why, after what ending a name's edit said, if it said anything.
        if (this.operate(sheet, SheetEdit.moveSheet(to), () => sheet) === undefined) {
            this.#say(this.#sheet.notice.text);
            return;
        }
        this.#say(this.#sheet.words.sheetMoved(name, to + 1, this.#sheet.workbook.sheets.length));
    }

    /** The Sheets have changed — by a gesture, a Consumer's command, an undo or a redo: a name being edited on a tab
     * whose Sheet is gone ends, and so does its menu, the keyboard they held going back to the grid; a menu still
     * standing is drawn again, so what it offers follows the Sheets as they stand. */
    forgetGone(): void {
        const sheets = this.#sheet.workbook.sheets;
        const renaming = this.#sheet.tabs.renaming;
        // The keyboard goes to the grid only from the field or the menu that held it: one elsewhere on the page stays.
        const keyboard = this.#sheet.tabs.gestureHoldsKeyboard ? 'grid' : 'nowhere';
        if (renaming !== undefined && !sheets.includes(renaming)) this.#sheet.renaming.end(keyboard);
        this.#sheet.tabMenu.follow(keyboard);
    }
}
