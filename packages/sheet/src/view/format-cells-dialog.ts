// Format Cells (ADR-0071): the dialog over the Selection it was opened on, the built-in one or a Chrome's, and what its
// OK sets.

import { SheetEdit } from '@ex-grid/sheet-engine';
import { widensAsFormatCellsOkDoes } from '../sheet-widening';
import { FormatCellsDraft } from '../format-cells-draft';
import type { FormatCellsTab } from '../format-cells-offer';
import { FormatCellsPanel } from '../format-cells-panel';
import type { SheetHost } from './sheet-host';
import { SlottedFormatCells } from './slotted-format-cells';

/** What Format Cells asks of the Sheet. */
export type FormatCellsDialogHost = Pick<SheetHost,
    'alive' | 'element' | 'grid' | 'merging' | 'notice' | 'operations' | 'options' | 'panels' | 'rangeOf' | 'refusals'
    | 'selectionNow' | 'source' | 'words'>;

/** Opens Format Cells over the Selection, and sets what its OK says. */
export class FormatCellsDialog {
    readonly #sheet: FormatCellsDialogHost;
    // The tab Format Cells last showed, which the next opening shows again (ADR-0071).
    #tab: FormatCellsTab = 'number';

    constructor(sheet: FormatCellsDialogHost) {
        this.#sheet = sheet;
    }

    /** `openFormatCells` of the handle: whether the dialog opened. */
    openByCode(): boolean {
        this.#sheet.alive();
        this.#sheet.refusals.refuseWhileEditing();
        this.open();
        return this.#sheet.panels.formatCells.kept !== undefined;
    }

    /** Format Cells over the Selection the grid holds, in the grid's popover frame (ADR-0071, ADR-0050 item 16),
     * opening on the Focus cell's Cell Format and on the tab it last showed. Opened while it stands, it opens
     * afresh. */
    open(): void {
        const grid = this.#sheet.grid;
        const selection = this.#sheet.selectionNow;
        const focus = selection?.focus;
        if (grid === undefined || selection === undefined || focus === undefined) return;
        // On a Protected Sheet Format Cells does not open: it could set nothing (ADR-0650 section 9).
        if (this.#sheet.refusals.refusedByProtection()) return;
        const ranges = selection.ranges.map(this.#sheet.rangeOf);
        const draft = FormatCellsDraft.open(this.#sheet.source.sheet, this.#sheet.source.places.address(focus), ranges, this.#sheet.options.fontNames);
        const callbacks = {
            ok: () => this.#ok(panel),
            cancel: () => { this.#sheet.panels.formatCells.cancel(panel); },
            tabShown: (tab: FormatCellsTab) => { this.#tab = tab; },
        };
        const mount = this.#sheet.options.chrome?.formatCells;
        const panel: FormatCellsPanel | SlottedFormatCells = mount === undefined
            ? new FormatCellsPanel(this.#sheet.element.ownerDocument, draft, this.#sheet.words, this.#tab, callbacks)
            : new SlottedFormatCells(this.#sheet.element.ownerDocument, mount);
        this.#sheet.panels.formatCells.end();
        this.#sheet.notice.clear();
        const sheet = this.#sheet.source.sheet;
        const tab = this.#tab;
        const words = this.#sheet.words;
        const opened = grid.openPopover(context => {
            if (panel instanceof SlottedFormatCells) {
                panel.mount(Object.freeze({
                    draft, tab, tabShown: callbacks.tabShown, ok: callbacks.ok, cancel: callbacks.cancel, words,
                    takeKeyboard: (control: HTMLElement) => { if (panel.live) this.#sheet.grid?.handKeyboardTo(control, { preventScroll: true }); },
                    innerPopupChanged: (open: boolean) => { if (panel.live) context.innerPopupChanged(open); },
                }));
            }
            return panel.element;
        }, words.formatCellsTitle, panel instanceof SlottedFormatCells ? () => { panel.dispose(); } : undefined);
        if (opened) this.#sheet.panels.formatCells.stand({ panel, draft, sheet, selection, ranges });
    }

    // Format Cells' OK (ADR-0071, SH-45): the parts the user touched, set on the ranges it was opened over as one undo
    // step, widening the columns whose numbers no longer fit where a Number Format or any part of the Font is among
    // them; with nothing touched nothing is set and no step recorded. A draft holding a refusal sets nothing and
    // stays open, for the panel to show why. It is taken against the Sheet it was opened over: shown another, which
    // ends it, an OK that still arrives sets nothing (the spine's sixth rule).
    #ok(panel: FormatCellsPanel | SlottedFormatCells): boolean {
        const standing = this.#sheet.panels.formatCells.kept;
        if (standing?.panel !== panel) return true;
        if (standing.draft.refusal !== undefined) return false;
        const { change, mergeChange } = standing.draft;
        this.#sheet.panels.formatCells.end();
        if ((change.isEmpty && mergeChange === undefined) || standing.sheet !== this.#sheet.source.sheet) return true;
        if (this.#sheet.refusals.refusedByOpenEdit(this.#sheet.words.formatKeyWhileEditing)) return true;
        const widenOver = widensAsFormatCellsOkDoes(change) ? standing.ranges : undefined;
        // Merge cells is set with the formats, as one step (ADR-0877 section 2).
        if (mergeChange === undefined) this.#sheet.operations.perform(SheetEdit.setCellFormat(standing.ranges, change), undefined, widenOver);
        else this.#sheet.merging.merge(mergeChange ? 'mergeCells' : 'unmergeCells', standing.ranges, change.isEmpty ? undefined : { change, widenOver });
        return true;
    }

    /** Format Cells chosen by the user, from the menu: refused while an edit is open, and said (ADR-0071). */
    openByUser(): void {
        if (this.#sheet.refusals.refusedByOpenEdit(this.#sheet.words.editIsOpen)) return;
        this.open();
    }
}
