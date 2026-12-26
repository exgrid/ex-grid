// What a whole Sheet of the Workbook is set to: protected (ADR-0650), hidden, and its tab's colour (ADR-0735).

import type { Sheet } from '@ex-grid/sheet-engine';
import type { SheetHost } from './sheet-host';

/** What the state of a Sheet of the Workbook asks of the Sheet drawn. */
export type SheetStatesHost = Pick<SheetHost,
    'alive' | 'documents' | 'frame' | 'looks' | 'named' | 'namedForCode' | 'operations' | 'panels' | 'refusals' | 'renaming'
    | 'showSheet' | 'sizes' | 'source' | 'tabMenu' | 'tabs' | 'updateGrid' | 'workbook'>;

/** Protects, hides and colours a Sheet of the Workbook. */
export class SheetStates {
    readonly #sheet: SheetStatesHost;

    constructor(sheet: SheetStatesHost) {
        this.#sheet = sheet;
    }

    /** `protectSheet` of the handle. */
    protectSheet(sheet?: string): boolean {
        return this.setProtection(this.#sheet.namedForCode(sheet), true);
    }

    /** `unprotectSheet` of the handle. */
    unprotectSheet(sheet?: string): boolean {
        return this.setProtection(this.#sheet.namedForCode(sheet), false);
    }

    /** Protection switched on `sheet` (ADR-0650 section 2): no step, and the undo stack is emptied. On the Sheet shown,
     * its columns are read again, since those that hold a Locked cell ask the row only while it is protected, and
     * Format Cells and a Toolbar Item's list, which would set a format, end. The tab takes or loses its mark, and
     * the document is raised. Answers whether anything changed. */
    setProtection(sheet: Sheet, on: boolean): boolean {
        const switched = on ? this.#sheet.workbook.protect(sheet.name) : this.#sheet.workbook.unprotect(sheet.name);
        if (!switched) return false;
        this.#sheet.sizes.endResize();
        this.#sheet.operations.history.clear();
        if (sheet === this.#sheet.source.sheet) {
            this.#sheet.panels.endForChange();
            this.#sheet.looks.columns.read(sheet);
            this.#sheet.updateGrid();
        }
        this.#sheet.frame.paint();
        this.#sheet.documents.raise();
        return true;
    }

    /** `setTabColour` of the handle. */
    setTabColour(colour: string | undefined, sheet?: string): boolean {
        const target = this.#sheet.namedForCode(sheet);
        if (colour !== undefined && typeof colour !== 'string') throw new TypeError('A tab colour is #RRGGBB, or undefined for none.');
        return this.colourTab(target, colour);
    }

    /** `hideSheet` and `unhideSheet` of the handle. */
    hideSheetByCode(sheet: string, hide: boolean): boolean {
        this.#sheet.alive();
        if (typeof sheet !== 'string') throw new TypeError('A Sheet is named by its name.');
        const target = this.#sheet.named(sheet);
        this.#sheet.refusals.refuseWhileEditing();
        return hide ? this.hideSheet(target) : this.unhideSheet(target);
    }

    /** A tab's colour set on `sheet` (ADR-0735 sections 1 and 2): no step, and the undo stack stays as it is. The tabs
     * are drawn again and the document is raised. Answers whether anything changed. */
    colourTab(sheet: Sheet, colour: string | undefined): boolean {
        if (!this.#sheet.workbook.setTabColour(sheet.name, colour)) return false;
        this.#sheet.frame.paint();
        this.#sheet.documents.raise();
        return true;
    }

    /** `sheet` hidden (ADR-0735 section 3): no step. Where it was shown, the Workbook shows the Sheet near it, and so
     * does the grid. A tab gesture on it ends. Answers whether anything changed; the only Sheet shown is refused by the
     * engine. */
    hideSheet(sheet: Sheet): boolean {
        if (!this.#sheet.workbook.hideSheet(sheet.name)) return false;
        if (this.#sheet.tabs.renaming === sheet) this.#sheet.renaming.end('nowhere');
        if (this.#sheet.tabMenu.sheet === sheet) this.#sheet.tabMenu.close('grid');
        if (sheet === this.#sheet.source.sheet) this.#sheet.showSheet(this.#sheet.workbook.shown);
        else this.#sheet.frame.paint();
        this.#sheet.documents.raise();
        return true;
    }

    /** `sheet` shown again (ADR-0735 section 3): no step; its tab is drawn in its place. */
    unhideSheet(sheet: Sheet): boolean {
        if (!this.#sheet.workbook.showSheet(sheet.name)) return false;
        this.#sheet.frame.paint();
        this.#sheet.documents.raise();
        return true;
    }

    /** The Sheets whose tabs are drawn, in tab order: every Sheet but those hidden (ADR-0735 section 4). */
    get shownSheets(): readonly Sheet[] {
        return this.#sheet.workbook.sheets.filter(sheet => !sheet.isHidden);
    }
}
