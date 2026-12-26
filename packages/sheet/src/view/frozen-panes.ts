// Frozen Panes (ADR-0730): the rows and columns that stay as the rest scrolls, the Sheet's own or the Consumer's
// counts.

import type { Sheet } from '@ex-grid/sheet-engine';
import { choiceOf, type SheetToolbarChoice } from '../sheet-choices';
import type { SheetHost } from './sheet-host';

/** What the Frozen Panes ask of the Sheet. */
export type FrozenPanesHost = Pick<SheetHost,
    'documents' | 'focusCell' | 'frame' | 'namedForCode' | 'notice' | 'options' | 'panels' | 'refusals' | 'source' | 'updateGrid'
    | 'words' | 'workbook'>;

/** Freezes the panes of the Sheet shown, and gives the grid their counts. */
export class FrozenPanes {
    readonly #sheet: FrozenPanesHost;
    // The panes the grid was given last (ADR-0730).
    #given: { readonly rows: number; readonly columns: number } = { rows: 0, columns: 0 };

    constructor(sheet: FrozenPanesHost) {
        this.#sheet = sheet;
    }

    /** `freezePanes` of the handle. */
    freezePanes(rows: number, columns: number, sheet?: string): boolean {
        return this.#freeze(this.#sheet.namedForCode(sheet), rows, columns);
    }

    // Frozen Panes set on `sheet` (ADR-0730 sections 1 and 3): no step, and the undo stack stays as it is. On the Sheet
    // shown the grid takes them at once, unless the Consumer's counts fix them; the toolbar's menu says Unfreeze Panes
    // or Freeze Panes, and the document is raised. Answers whether anything changed.
    #freeze(sheet: Sheet, rows: number, columns: number): boolean {
        if (!this.#sheet.workbook.freezePanes(sheet.name, rows, columns)) return false;
        if (sheet === this.#sheet.source.sheet) {
            // Frozen at another row, the rows pinned are others: a list or a resize under way ends with them.
            this.#sheet.panels.endLists();
            this.#sheet.updateGrid();
        }
        this.#sheet.frame.paint();
        this.#sheet.documents.raise();
        return true;
    }

    // The panes the grid is given (ADR-0730 section 3): the Consumer's, where it gives either count, an axis not given at
    // 0; else the Sheet shown's Frozen Panes.
    #panes(): { readonly rows: number; readonly columns: number } {
        const { pinnedRowCount, pinnedColumnCount } = this.#sheet.options;
        if (this.fixed) return { rows: pinnedRowCount ?? 0, columns: pinnedColumnCount ?? 0 }; // oxlint-disable-line ex-grid/no-stand-in-default -- an axis the Consumer leaves out of its panes pins nothing (ADR-0730 section 3)
        // Frozen Panes are counted in the Sheet's rows and columns; the grid pins those of them it shows (ADR-0731 section 6).
        const { sheet, places } = this.#sheet.source;
        return { rows: places.shownRowsOf(sheet.frozenRows), columns: places.shownColumnsOf(sheet.frozenColumns) };
    }

    /** Whether the panes are others than those the grid was given. */
    get moved(): boolean {
        const panes = this.#panes();
        return panes.rows !== this.#given.rows || panes.columns !== this.#given.columns;
    }

    /** Whether the Consumer's counts fix the panes (ADR-0730 section 3). */
    get fixed(): boolean {
        return this.#sheet.options.pinnedRowCount !== undefined || this.#sheet.options.pinnedColumnCount !== undefined;
    }

    /** The panes as the grid's counts, noted as given, so a change that moves them is told to the grid (ADR-0730). */
    pinnedCounts(): { readonly pinnedRowCount: number; readonly pinnedColumnCount: number } {
        const panes = this.#panes();
        this.#given = panes;
        return { pinnedRowCount: panes.rows, pinnedColumnCount: panes.columns };
    }

    /** The Freeze Panes menu, Excel's three choices in its order (ADR-0730 section 4): the first unfreezes where the
     * Sheet shown has a pane frozen, and with the Focus at A1 freezes nothing and says so. */
    choices(): SheetToolbarChoice[] {
        const sheet = this.#sheet.source.sheet;
        const words = this.#sheet.words;
        const frozen = sheet.frozenRows > 0 || sheet.frozenColumns > 0;
        const first = frozen
            ? choiceOf(words.freezeChoice('unfreezePanes'), () => { this.#freezeByUser(0, 0); })
            : choiceOf(words.freezeChoice('freezePanes'), () => {
                // The Sheet's rows above the Focus and columns left of it, hidden ones among them (ADR-0731 section 6).
                const at = this.#sheet.focusCell;
                if (at === undefined || (at.row === 0 && at.column === 0)) {
                    this.#sheet.notice.tell(words.nothingToFreeze);
                    return;
                }
                this.#freezeByUser(at.row, at.column);
            });
        return [
            first,
            choiceOf(words.freezeChoice('freezeTopRow'), () => { this.#freezeByUser(1, 0); }),
            choiceOf(words.freezeChoice('freezeFirstColumn'), () => { this.#freezeByUser(0, 1); }),
        ];
    }

    // Panes a user's choice sets on the Sheet shown: refused while an edit is open, as every Toolbar Item is.
    #freezeByUser(rows: number, columns: number): void {
        if (this.#sheet.refusals.refusedByOpenEdit(this.#sheet.words.toolbarWhileEditing)) return;
        this.#freeze(this.#sheet.source.sheet, rows, columns);
    }
}
