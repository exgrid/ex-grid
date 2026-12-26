// A Sheet's name edited on its tab (ADR-0331 section 4): committed by Enter and by leaving it, put back by Escape, and
// held open with what is wrong said where the name cannot be taken.

import { SheetEdit, SheetRefusedError, Sheet, type WorkbookStep } from '@ex-grid/sheet-engine';
import type { SheetHost } from './sheet-host';

/** What the renaming of a tab asks of the Sheet. */
export type TabRenamingHost = Pick<SheetHost,
    'changed' | 'goTo' | 'notice' | 'operations' | 'source' | 'tabGestures' | 'tabs' | 'words' | 'workbook'>;

/** The edit of a Sheet's name on its tab. */
export class TabRenaming {
    readonly #sheet: TabRenamingHost;
    // The name typed on its tab, the edit's session, whether it was begun from the keyboard on the tab list (Enter and
    // Escape give the keyboard back to the tab, where it came from), and whether it is ending.
    #text = '';
    #session = 0;
    #fromTab = false;
    #ending = false;
    // What committing or refusing the name last said, so leaving the edit keeps only what the edit itself said.
    #said: string | undefined;

    constructor(sheet: TabRenamingHost) {
        this.#sheet = sheet;
    }

    /** Edits `sheet`'s name on its tab, its whole name selected and the keyboard on the field, so the keys typed
     * straight after it are the field's. */
    begin(sheet: Sheet, fromTab: boolean): void {
        if (this.#sheet.tabGestures.refused() || !this.#sheet.workbook.sheets.includes(sheet) || this.#sheet.tabs.renaming === sheet) return;
        this.#sheet.tabGestures.leave('nowhere');
        if (sheet !== this.#sheet.source.sheet) {
            this.#sheet.tabGestures.sayLeftOrClear();
            this.#sheet.goTo(sheet);
        }
        this.#text = sheet.name;
        this.#fromTab = fromTab;
        this.#session = this.#sheet.tabs.beginRename(sheet, sheet.name, this.#sheet.words.sheetNameField);
    }

    /** The field holds `text`: a name marked refused is no longer, the user having typed on. */
    typed(text: string): void {
        if (text === this.#text) return;
        this.#text = text;
        this.#sheet.tabs.markRenameRefused(false);
    }

    /** Enter commits the name typed, and Escape leaves the name as it was. */
    onKey(key: 'Enter' | 'Escape'): void {
        if (key === 'Enter') this.#commit(this.#fromTab ? 'tab' : 'grid');
        else this.end(this.#fromTab ? 'tab' : 'grid');
    }

    /** The keyboard left the field of the edit `session`. */
    left(session: number): void {
        if (session !== this.#session || this.#sheet.tabs.renaming === undefined) return;
        if (!this.#commit('nowhere')) this.end('nowhere');
    }

    // Commits the name typed: one step, every Formula naming the Sheet rewritten (ADR-0331 §4). A name Excel's rules
    // refuse is refused by name, and the field stays, holding the keyboard. Answers whether the edit ended.
    #commit(keyboard: 'nowhere' | 'grid' | 'tab'): boolean {
        const sheet = this.#sheet.tabs.renaming;
        if (sheet === undefined || this.#ending) return true;
        const name = this.#text;
        if (!this.#sheet.workbook.sheets.includes(sheet) || name === sheet.name) {
            this.end(keyboard);
            return true;
        }
        const reason = Sheet.whyNotAName(name);
        if (reason !== undefined) {
            this.#refuse(reason);
            return false;
        }
        const from = sheet.name;
        let step: WorkbookStep;
        try {
            step = this.#sheet.workbook.do(from, SheetEdit.rename(name));
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- the engine's refusal is an answer told to the user; anything else is rethrown
            if (!(error instanceof SheetRefusedError)) throw error;
            this.#refuse(error.refusal.message);
            return false;
        }
        this.#sheet.operations.history.record([step], sheet);
        this.end(keyboard);
        // A rename changes the Sheets: changed draws the tabs again and raises the document, once.
        this.#sheet.changed([step.change]);
        this.#said = this.#sheet.words.sheetRenamed(from, sheet.name);
        this.#sheet.notice.tell(this.#said);
        return true;
    }

    /** Commits the name being edited, or, refused, leaves it as it was, and answers what that said. */
    leave(keyboard: 'nowhere' | 'grid'): string | undefined {
        if (this.#sheet.tabs.renaming === undefined) return undefined;
        this.#said = undefined;
        if (!this.#commit(keyboard)) this.end(keyboard);
        return this.#said;
    }

    #refuse(reason: string): void {
        this.#sheet.tabs.markRenameRefused(true);
        this.#said = this.#sheet.words.sheetNotRenamed(reason);
        this.#sheet.notice.tell(this.#said);
    }

    /** Ends the name's edit, the keyboard going `keyboard` while the field still holds it, and the tab drawn again. */
    end(keyboard: 'nowhere' | 'grid' | 'tab'): void {
        const sheet = this.#sheet.tabs.renaming;
        if (sheet === undefined || this.#ending) return;
        this.#ending = true;
        // The edit is over before the keyboard moves, so the field's losing it ends nothing again.
        this.#session = -1;
        // To the grid while the field still holds it; to the tab once it is drawn again in the field's place.
        if (keyboard === 'grid') this.#sheet.tabGestures.keyboardTo('grid', sheet);
        this.#sheet.tabs.endRename();
        this.#ending = false;
        this.#fromTab = false;
        if (keyboard === 'tab') this.#sheet.tabGestures.keyboardTo('tab', sheet);
    }
}
