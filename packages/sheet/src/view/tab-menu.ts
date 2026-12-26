// A Sheet Tab's menu (ADR-0331 section 4, ADR-0735 section 3): what it offers for its Sheet, why a command cannot be
// chosen, and what choosing one does.

import { SheetEdit, type Sheet } from '@ex-grid/sheet-engine';
import { elementAt } from '../must';
import type { SheetTabCommand } from '../sheet-words';
import { choiceOf, type SheetToolbarChoice } from '../sheet-choices';
import { formatCellsOffer } from '../format-cells-offer';
import type { SheetHost } from './sheet-host';

/** What a tab's menu asks of the Sheet. */
export type TabMenuHost = Pick<SheetHost,
    'goTo' | 'notice' | 'options' | 'panels' | 'refusals' | 'renaming' | 'source' | 'states' | 'tabGestures' | 'tabs' | 'words'
    | 'workbook'>;

/** The commands of a Sheet Tab's menu, in its order (ADR-0331 §4). */
const tabCommandOrder: readonly SheetTabCommand[] = ['rename', 'delete', 'moveLeft', 'moveRight', 'copy'];

// After Protect Sheet, as Excel's menu has them (ADR-0735 section 3).
const tabShowingCommands: readonly SheetTabCommand[] = ['tabColour', 'hide', 'unhide'];

/** The menu of a Sheet Tab. */
export class TabMenu {
    readonly #sheet: TabMenuHost;
    /** The tab's menu: the Sheet it acts on, the command the keyboard is on, whether the keyboard came from that
     * Sheet's tab, and the menu's session. */
    sheet: Sheet | undefined;
    #active: SheetTabCommand = 'rename';
    #fromTab = false;
    #session = 0;

    constructor(sheet: TabMenuHost) {
        this.#sheet = sheet;
    }

    /** Opens `sheet`'s menu, showing the Sheet, with the keyboard on its first command that can be done. A menu already
     * open for the Sheet stays as it is. */
    open(sheet: Sheet, fromTab: boolean): void {
        if (this.sheet === sheet || this.#sheet.tabGestures.refused() || !this.#sheet.workbook.sheets.includes(sheet)) return;
        this.#sheet.tabGestures.leave('nowhere');
        if (sheet !== this.#sheet.source.sheet) {
            this.#sheet.tabGestures.sayLeftOrClear();
            this.#sheet.goTo(sheet);
        }
        this.sheet = sheet;
        this.#fromTab = fromTab;
        const [first] = this.#doable(sheet);
        if (first === undefined) throw new Error('Internal: Rename can always be done on a Sheet of the Workbook.');
        this.#active = first;
        this.#session = this.#paint(sheet);
    }

    // The menu's commands as they stand: which can be done on its Sheet, and which the keyboard is on.
    #paint(sheet: Sheet): number {
        return this.#sheet.tabs.showMenu({
            name: this.#sheet.words.sheetMenuName(sheet.name),
            active: this.#active,
            items: this.#commandsOf(sheet).map(command => ({
                command, label: this.#sheet.words.tabCommand(command), disabledReason: this.#refusalOf(command, sheet),
            })),
        });
    }

    // The menu's commands for `sheet`: the five every tab has; where the application offers its user protection, Protect
    // Sheet or Unprotect Sheet, whichever the Sheet's state leaves to do (ADR-0650 section 8); then Tab Color, Hide and
    // Unhide… (ADR-0735 section 3).
    #commandsOf(sheet: Sheet): readonly SheetTabCommand[] {
        if (this.#sheet.options.allowSheetProtection !== true) return [...tabCommandOrder, ...tabShowingCommands];
        return [...tabCommandOrder, sheet.isProtected ? 'unprotect' : 'protect', ...tabShowingCommands];
    }

    // Why `command` cannot be done on `sheet` in the Workbook as it stands now, or `undefined` where it can.
    #refusalOf(command: SheetTabCommand, sheet: Sheet): string | undefined {
        const sheets = this.#sheet.workbook.sheets;
        const at = sheets.indexOf(sheet);
        if (at < 0) return this.#sheet.words.sheetGone;
        if (command === 'delete' && sheets.length === 1) return this.#sheet.words.onlySheet;
        // Moves pass over the hidden Sheets, whose tabs are not drawn; Hide and Delete leave one Sheet shown (ADR-0735).
        const shown = this.#sheet.states.shownSheets;
        const onlyShown = shown.length === 1 && shown[0] === sheet;
        if ((command === 'delete' || command === 'hide') && onlyShown) return this.#sheet.words.onlyShownSheet;
        if (command === 'moveLeft' && shown.indexOf(sheet) <= 0) return this.#sheet.words.firstSheet;
        if (command === 'moveRight' && shown.indexOf(sheet) === shown.length - 1) return this.#sheet.words.lastSheet;
        if (command === 'unhide' && shown.length === sheets.length) return this.#sheet.words.noHiddenSheet;
        return undefined;
    }

    // The commands that can be done on `sheet` now, which are those the keyboard goes among.
    #doable(sheet: Sheet): readonly SheetTabCommand[] {
        return this.#commandsOf(sheet).filter(command => this.#refusalOf(command, sheet) === undefined);
    }

    /** The menu's keys: ↑ and ↓ move among the commands that can be done, round from the last to the first, Home and
     * End to the first and the last, Enter or Space does the command, and Escape, Tab, the menu key or Shift+F10 closes
     * the menu, the keyboard going back to the tab it came from, or to the grid. */
    readonly onKey = (event: KeyboardEvent): boolean => {
        const sheet = this.sheet;
        if (sheet === undefined) return false;
        const enabled = this.#doable(sheet);
        const back = this.#fromTab ? 'tab' : 'grid';
        switch (event.key) {
            case 'ArrowDown':
            case 'ArrowUp': {
                const at = enabled.indexOf(this.#active);
                const step = event.key === 'ArrowDown' ? 1 : -1;
                this.#active = elementAt(enabled, ((((at < 0 ? 0 : at + step) % enabled.length) + enabled.length) % enabled.length));
                this.#paint(sheet);
                return true;
            }
            case 'Home':
            case 'End':
                this.#active = elementAt(enabled, event.key === 'Home' ? 0 : enabled.length - 1);
                this.#paint(sheet);
                return true;
            case 'Enter':
            case ' ':
                this.choose(this.#active);
                return true;
            case 'Escape':
            case 'Tab':
            case 'ContextMenu':
                this.close(back);
                return true;
            case 'F10':
                if (!event.shiftKey) return false;
                this.close(back);
                return true;
            default:
                return false;
        }
    };

    /** The keyboard left the menu of `session`. */
    left(session: number): void {
        if (session !== this.#session || this.sheet === undefined) return;
        this.sheet = undefined;
        this.#sheet.tabs.closeMenu();
    }

    /** Closes the menu, handing the keyboard on first, while the menu still holds it. */
    close(keyboard: 'nowhere' | 'grid' | 'tab'): void {
        const sheet = this.sheet;
        if (sheet === undefined) return;
        this.sheet = undefined;
        this.#session = -1;
        if (keyboard !== 'nowhere') this.#sheet.tabGestures.keyboardTo(keyboard, sheet);
        this.#sheet.tabs.closeMenu();
    }

    /** The command on the menu's Sheet: each one step, said in the notice, the keyboard going back to the grid — but
     * for Rename, which hands it to the name's field. A command that cannot be done does nothing, and the menu
     * stays. */
    choose(command: SheetTabCommand): void {
        const sheet = this.sheet;
        if (sheet === undefined || this.#refusalOf(command, sheet) !== undefined) return;
        if (command === 'rename') {
            this.#sheet.renaming.begin(sheet, this.#fromTab);
            return;
        }
        this.close('grid');
        if (this.#sheet.tabGestures.refused()) return;
        const name = sheet.name;
        switch (command) {
            case 'delete':
                if (this.#sheet.tabGestures.operate(sheet, SheetEdit.deleteSheet()) === undefined) return;
                this.#sheet.notice.tell(this.#sheet.words.sheetDeleted(name));
                return;
            case 'moveLeft':
            case 'moveRight': {
                // Beside the tab drawn before or after it: hidden Sheets between keep their places (ADR-0735 section 4).
                const shown = this.#sheet.states.shownSheets;
                const beside = elementAt(shown, shown.indexOf(sheet) + (command === 'moveLeft' ? -1 : 1));
                const to = this.#sheet.workbook.sheets.indexOf(beside);
                if (this.#sheet.tabGestures.operate(sheet, SheetEdit.moveSheet(to)) === undefined) return;
                this.#sheet.notice.tell(this.#sheet.words.sheetMoved(name, to + 1, this.#sheet.workbook.sheets.length));
                return;
            }
            case 'copy': {
                const copied = this.#sheet.tabGestures.operate(sheet, SheetEdit.copySheet(), step => step.sheet);
                if (copied === undefined) return;
                this.#sheet.notice.tell(this.#sheet.words.sheetCopied(name, copied.sheet.name));
                return;
            }
            case 'tabColour':
                this.#sheet.panels.openChoices(this.#sheet.words.tabCommand('tabColour'), this.#colourChoices(sheet), undefined);
                return;
            case 'hide':
                if (!this.#sheet.workbook.sheets.includes(sheet) || !this.#hideSheetByUser(sheet)) return;
                this.#sheet.notice.tell(this.#sheet.words.sheetHidden(name), { outlivesMove: true });
                return;
            case 'unhide':
                this.#sheet.panels.openChoices(this.#sheet.words.unhideSheetTitle, this.#sheet.workbook.sheets.filter(s => s.isHidden).map(hidden =>
                    choiceOf(hidden.name, () => { this.#unhideSheetByUser(hidden); })), undefined);
                return;
            case 'protect':
            case 'unprotect': {
                const on = command === 'protect';
                // The menu was drawn for the state the Sheet was in: a command that no longer changes it says nothing.
                if (!this.#sheet.workbook.sheets.includes(sheet) || !this.#sheet.states.setProtection(sheet, on)) return;
                this.#sheet.notice.tell(on ? this.#sheet.words.sheetNowProtected(name) : this.#sheet.words.sheetNowUnprotected(name));
                return;
            }
        }
    }

    // Tab Color's list (ADR-0735 section 3): No Color, then the Office theme's colours and the ten standard ones, as the
    // Font Colour and Fill lists offer them, the tab's own marked. Each sets the colour on `sheet`.
    #colourChoices(sheet: Sheet): SheetToolbarChoice[] {
        const set = (colour: string | undefined) => (): void => {
            if (this.#sheet.workbook.sheets.includes(sheet)) this.#sheet.states.colourTab(sheet, colour);
        };
        const swatches = [...formatCellsOffer.themeColours.flat(), ...formatCellsOffer.standardColours];
        return [
            choiceOf(this.#sheet.words.tabColourNone, set(undefined), { selected: sheet.tabColour === undefined }),
            ...swatches.map(swatch => {
                const colour = `#${swatch.colour.rgb.toString(16).toUpperCase().padStart(6, '0')}`;
                return choiceOf(this.#sheet.words.swatchName(swatch), set(colour), { swatch: swatch.colour, selected: sheet.tabColour === colour });
            }),
        ];
    }

    // Hide on a tab's menu: refused, and said, where the engine refuses it.
    #hideSheetByUser(sheet: Sheet): boolean {
        return this.#sheet.refusals.orTold(() => this.#sheet.states.hideSheet(sheet)) === true;
    }

    // A Sheet chosen from Unhide's list: shown again, and shown, as Excel shows the Sheet it unhides.
    #unhideSheetByUser(sheet: Sheet): void {
        if (!this.#sheet.workbook.sheets.includes(sheet) || !sheet.isHidden) return;
        this.#sheet.states.unhideSheet(sheet);
        this.#sheet.goTo(sheet);
        this.#sheet.notice.tell(this.#sheet.words.sheetUnhidden(sheet.name), { outlivesMove: true });
    }

    /** The menu standing on a Sheet that is gone closes; one still standing is drawn again, so what it offers follows
     * the Sheets as they stand. */
    follow(keyboard: 'nowhere' | 'grid'): void {
        const menuSheet = this.sheet;
        if (menuSheet === undefined) return;
        if (!this.#sheet.workbook.sheets.includes(menuSheet)) {
            this.close(keyboard);
            return;
        }
        if (this.#refusalOf(this.#active, menuSheet) !== undefined) {
            const [first] = this.#doable(menuSheet);
            if (first !== undefined) this.#active = first;
        }
        this.#paint(menuSheet);
    }
}
