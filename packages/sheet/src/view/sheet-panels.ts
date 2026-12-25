// The panels that stand in the grid's popover frame (ADR-0050 item 16), one at a time: which stands, and what ends it.
// An operation, another Sheet shown and a Selection moved each end what was read before them, so a panel never sets
// what it read of cells that are others now.

import type { GridHandle, GridSelection } from '@ex-grid/core';
import type { CellRange, Sheet } from '@ex-grid/sheet-engine';
import type { SheetRow } from '../sheet-row';
import { StandingPanel, type Standing } from './standing-panel';
import type { SheetFilterPanel } from '../sheet-filter-panel';
import type { SheetSortPanel } from '../sheet-sort-panel';
import type { SheetRuleForm, SheetRulesManager } from '../sheet-rule-panel';
import type { SheetListPanel } from '../sheet-list-panel';
import type { SheetValidationPanel } from '../sheet-validation-panel';
import type { SheetNotePanel, SheetThreadPanel } from '../sheet-annotation-panel';
import { SheetChoicesPanel, type SheetToolbarChoice } from '../sheet-choices';
import type { FormatCellsDraft } from '../format-cells-draft';
import type { FormatCellsPanel } from '../format-cells-panel';
import type { SheetHost } from './sheet-host';
import type { SlottedFormatCells } from './slotted-format-cells';

/** What the panels ask of the Sheet. */
export type SheetPanelsHost = Pick<SheetHost,
    'element' | 'grid' | 'gridElement' | 'notice' | 'refusals' | 'selectionNow' | 'toolbar' | 'toolbarItems' | 'words'>;

// A dialog of the Sheet's own that stands in the grid's popover frame over the Selection it was opened on.
type SheetDialogPanel = SheetRuleForm | SheetRulesManager | SheetValidationPanel;

/** The panels of the Sheet, of which one stands at a time. */
export class SheetPanels {
    readonly #sheet: SheetPanelsHost;
    // Closes the grid's popover where `element` stands in it, which gives the keyboard back.
    readonly #closeFrame = (element: HTMLElement): void => {
        // Its frame is in the grid's element, attached to the page or not, until the grid closes it.
        if (this.#sheet.gridElement.contains(element)) this.#sheet.grid?.closePopover();
    };
    /** Format Cells, and the Sheet and the ranges it was opened over. */
    readonly formatCells = new StandingPanel<{
        readonly panel: FormatCellsPanel | SlottedFormatCells; readonly draft: FormatCellsDraft; readonly sheet: Sheet; readonly selection: GridSelection;
        readonly ranges: readonly CellRange[];
    }>(this.#closeFrame);
    /** A Toolbar Item's list, and the row whose KeyTips opened it, where one did. */
    readonly choices = new StandingPanel<{ readonly panel: SheetChoicesPanel; readonly selection: GridSelection; readonly keyTipRow: number | undefined }>(this.#closeFrame);
    /** The Sort dialog (ADR-0732). */
    readonly sortDialog = new StandingPanel<{ readonly panel: SheetSortPanel; readonly selection: GridSelection }>(this.#closeFrame);
    /** The rule dialog, the Rules Manager (ADR-0770 section 5) or the Data Validation dialog (ADR-0773 section 7). */
    readonly rulesDialog = new StandingPanel<{ readonly panel: SheetDialogPanel; readonly selection: GridSelection }>(this.#closeFrame);
    /** A cell's list of allowed values (ADR-0773 section 4). */
    readonly validationList = new StandingPanel<{ readonly panel: SheetListPanel; readonly selection: GridSelection }>(this.#closeFrame);
    /** A Note's or a thread's panel (ADR-0776 section 4). An operation under it does not end it, as it ends the
     * dialogs: what is typed there is somebody's words, and it says so where its cell is another by then. */
    readonly annotation = new StandingPanel<{ readonly panel: SheetNotePanel | SheetThreadPanel; readonly selection: GridSelection }>(this.#closeFrame);
    /** A column's AutoFilter popover (ADR-0733 section 4). */
    readonly filter = new StandingPanel<{ readonly panel: SheetFilterPanel }>(this.#closeFrame);

    constructor(sheet: SheetPanelsHost) {
        this.#sheet = sheet;
    }

    /** Opens a dialog of the rules' or the validation's over the Selection it was read from. */
    openDialog(grid: GridHandle<SheetRow>, selection: GridSelection, panel: SheetDialogPanel, title: string,
        mount: Parameters<GridHandle<SheetRow>['openPopover']>[0]): void {
        this.open(this.rulesDialog, { panel, selection }, () => grid.openPopover(mount, title));
    }

    /** A Toolbar Item's list, in the grid's popover frame (ADR-0100, ADR-0050 item 16), the keyboard on the choice the
     * Focus cell has. A choice closes the frame, which gives the keyboard back to the grid, and is then made; one that
     * opens a popover in the list's place is made first, so what it opens takes the frame, and the list is closed
     * after it only where nothing took its place. The list reads the Selection and the Sheet it was opened over: a
     * Selection moved, another Sheet shown or an operation run ends it, as each ends Format Cells. An edit open at the
     * opening shows nothing, and the notice says why. */
    openChoices(title: string, choices: readonly SheetToolbarChoice[], keyTipRow: number | undefined): void {
        const grid = this.#sheet.grid;
        const selection = this.#sheet.selectionNow;
        if (grid === undefined || selection === undefined) return;
        if (this.#sheet.refusals.refusedByOpenEdit(this.#sheet.words.toolbarWhileEditing)) return;
        const panel: SheetChoicesPanel = new SheetChoicesPanel(this.#sheet.element.ownerDocument, title, choices, {
            chosen: choice => {
                if (!this.choices.is(panel)) return;
                if (!choice.opensPopover) this.endLists();
                else this.choices.forget();
                if (!this.#sheet.refusals.refusedByOpenEdit(this.#sheet.words.toolbarWhileEditing)) choice.choose();
                if (this.#sheet.gridElement.contains(panel.element)) grid.closePopover();
                // The face sets what was chosen last, though the choice changed nothing.
                this.#sheet.toolbarItems.paint();
            },
        });
        this.open(this.choices, { panel, selection, keyTipRow }, () => grid.openPopover(() => panel.element, title));
    }

    /** Ends the panels over cells that are about to be others, for an operation or another Sheet shown: Format Cells,
     * so that its OK never sets a draft read from formats or places that no longer stand (the spine's sixth rule), and
     * the lists and dialogs. */
    endForChange(): void {
        this.formatCells.end();
        this.endLists();
    }

    /** Ends the lists and the dialogs: a Toolbar Item's list, the Sort dialog, a rule's, a cell's list, and a list a
     * Chrome draws. */
    endLists(): void {
        this.sortDialog.end();
        this.rulesDialog.end();
        this.validationList.end();
        this.#sheet.toolbar.endLists();
        this.choices.end();
    }

    /** A panel shows the Selection it opened over and sets what it names on it: a Selection moved under it, by the Name
     * Box or a Consumer, ends it. */
    endMovedFrom(selection: GridSelection): void {
        if (this.choices.movedFrom(selection)) this.endLists();
        for (const panel of [this.formatCells, this.sortDialog, this.rulesDialog, this.validationList, this.annotation]) {
            if (panel.movedFrom(selection)) panel.end();
        }
    }

    /** Opens a panel in the grid's popover frame, in place of what stands there, with the keyboard on it. `open` is the
     * grid's own opening, which answers whether it opened. */
    open<Kept extends Standing & { readonly panel: { takeKeyboard(): void } }>(as: StandingPanel<Kept>, kept: Kept, open: () => boolean): void {
        this.endForChange();
        this.#sheet.notice.clear();
        if (!open()) return;
        as.stand(kept);
        kept.panel.takeKeyboard();
    }
}
