// The AutoFilter (ADR-0733): the buttons in its header cells, a column's popover, and what filtering, clearing and
// reapplying it shows.

import type { GridColumn, GridCellButton, GridCellButtonPress } from '@ex-grid/core';
import {
    CellAddress, CellRange, type DataValidation, type Sheet, type WorkbookChange, type AutoFilterCriterion, type SheetAutoFilter,
} from '@ex-grid/sheet-engine';
import { addressOf, indexOf } from '../sheet-columns';
import type { SheetRow } from '../sheet-row';
import type { SheetWords } from '../sheet-words';
import { currentRegion } from '../sheet-sort';
import { SheetFilterPanel } from '../sheet-filter-panel';
import { hasDropDown } from '../sheet-validation';
import { choiceOf, type SheetToolbarChoice } from '../sheet-choices';
import type { SheetHost } from './sheet-host';

/** What the AutoFilter asks of the Sheet. */
export type SheetFilteringHost = Pick<SheetHost,
    'changed' | 'element' | 'find' | 'forgetView' | 'frame' | 'isEditing' | 'namedForCode' | 'notice' | 'panels' | 'rangeOf'
    | 'refusals' | 'selectionNow' | 'showPlacesMoved' | 'sorting' | 'source' | 'updateGrid' | 'validation' | 'words' | 'workbook'>;

// A header cell's text, which names its column in the AutoFilter's button and popover; its letters where it holds none.
function headerName(sheet: Sheet, row: number, column: number): string {
    const value = sheet.getValue(new CellAddress(row, column));
    if (value === undefined) return CellAddress.columnName(column);
    const text = sheet.getDisplay(new CellAddress(row, column)).text;
    return text === '' ? CellAddress.columnName(column) : text;
}

// Whether the cell is a header cell of the AutoFilter.
const isFilterHeader = (filter: SheetAutoFilter, row: number, column: number): boolean =>
    row === filter.headerRow && column >= filter.range.first.column && column <= filter.range.last.column;

/** Filters the rows of the Sheet by its AutoFilter. */
export class SheetFiltering {
    readonly #sheet: SheetFilteringHost;
    // The header cells' buttons the grid was last handed, by the Sheet, its AutoFilter and the words they were made with:
    // a new function only when one of those changes, as ADR-0734 asks of a Cell Button's declaration.
    #buttons: {
        readonly sheet: Sheet; readonly filter: SheetAutoFilter | undefined; readonly validations: readonly DataValidation[]; readonly words: SheetWords;
        readonly of: (row: SheetRow, column: GridColumn<SheetRow>) => GridCellButton | undefined;
    } | undefined;

    constructor(sheet: SheetFilteringHost) {
        this.#sheet = sheet;
    }

    /** `setAutoFilter` and `clearAutoFilter` of the handle. */
    setAutoFilter(range: CellRange | undefined, sheet?: string): boolean {
        const target = this.#sheet.namedForCode(sheet);
        return this.#filterSheet(target, () => this.#sheet.workbook.setAutoFilter(target.name, range));
    }

    /** `filterColumn` of the handle. */
    filterColumn(column: number, criterion: AutoFilterCriterion | undefined, sheet?: string): boolean {
        const target = this.#sheet.namedForCode(sheet);
        return this.#filterSheet(target, () => this.#sheet.workbook.filterColumn(target.name, column, criterion));
    }

    /** `reapplyAutoFilter` of the handle. */
    reapplyAutoFilter(sheet?: string): boolean {
        const target = this.#sheet.namedForCode(sheet);
        return this.#filterSheet(target, () => this.#sheet.workbook.reapplyAutoFilter(target.name));
    }

    /** Filter on the toolbar, or Ctrl+Shift+L (ADR-0733 section 4): off where the Sheet shown has an AutoFilter, every
     * criterion with it; else on over the Selection's range where it is more than one cell, or the current region round
     * the Focus, the first row its header. */
    toggleByUser(): void {
        const sheet = this.#sheet.source.sheet;
        if (sheet.autoFilter !== undefined) {
            this.#filterByUser(sheet, () => this.#sheet.workbook.setAutoFilter(sheet.name, undefined));
            return;
        }
        const selection = this.#sheet.selectionNow;
        if (selection === undefined || selection.isEmpty) return;
        const only = selection.ranges[0];
        if (only === undefined || selection.ranges.length > 1) {
            this.#sheet.notice.tell(this.#sheet.words.filterNothing);
            return;
        }
        const range = this.#sheet.rangeOf(only);
        const focus = selection.focus === undefined ? range.first : this.#sheet.source.places.address(selection.focus);
        const one = range.rowCount === 1 && range.columnCount === 1;
        const target = one || range.isWholeColumns || range.isWholeRows
            ? currentRegion(sheet, new CellRange(focus, focus), this.#sheet.workbook.size.lastCell) : range;
        if (target === undefined || target.rowCount < 2 || target.isWholeColumns || target.isWholeRows) {
            this.#sheet.notice.tell(this.#sheet.words.filterNothing);
            return;
        }
        this.#filterByUser(sheet, () => this.#sheet.workbook.setAutoFilter(sheet.name, target));
    }

    /** The Filter item's list (ADR-0733 sections 3 and 4), as Excel's Sort & Filter menu holds them: Filter turns the
     * AutoFilter on or off; Clear takes every criterion away, the AutoFilter staying; Reapply filters the rows again by
     * the criteria it holds. Clear and Reapply are unavailable where the Sheet shown has no AutoFilter, Clear where it
     * holds no criterion. */
    choices(): SheetToolbarChoice[] {
        const sheet = this.#sheet.source.sheet;
        const filter = sheet.autoFilter;
        const words = this.#sheet.words;
        const none = filter === undefined ? words.filterChoiceUnavailable : undefined;
        const nothingToClear = filter === undefined ? none : filter.filters ? undefined : words.filterChoiceNothingToClear;
        return [
            choiceOf(words.filterChoice('filter'), () => { this.toggleByUser(); }, { selected: filter !== undefined }),
            choiceOf(words.filterChoice('clear'), () => {
                if (filter !== undefined) this.#filterByUser(sheet, () => this.#sheet.workbook.setAutoFilter(sheet.name, filter.range));
            }, nothingToClear === undefined ? {} : { disabledReason: nothingToClear }),
            choiceOf(words.filterChoice('reapply'), () => {
                if (filter !== undefined) this.#filterByUser(sheet, () => this.#sheet.workbook.reapplyAutoFilter(sheet.name));
            }, none === undefined ? {} : { disabledReason: none }),
        ];
    }

    // A filter the user asks for: refused while an edit is open and on a Protected Sheet, the notice saying why; then
    // Excel's status while a criterion filters, "3 of 6 records found".
    #filterByUser(sheet: Sheet, act: () => WorkbookChange): void {
        if (this.#sheet.refusals.refusedByOpenEdit(this.#sheet.words.filterWhileEditing)) return;
        if (sheet.isProtected) {
            this.#sheet.notice.tell(this.#sheet.words.filterProtected(sheet.name));
            return;
        }
        this.#filterSheet(sheet, act);
        const filter = sheet.autoFilter;
        if (filter?.filters !== true) return;
        const first = filter.headerRow + 1;
        const last = filter.range.last.row;
        const all = last - first + 1;
        const left = sheet.filteredRows.hiddenBefore(last + 1) - sheet.filteredRows.hiddenBefore(first);
        // The status stands until the next gesture, past the Selection the grid reports as the rows it shows move.
        this.#sheet.notice.tell(this.#sheet.words.filterRecords(all - left, all), { outlivesMove: true });
    }

    // The AutoFilter of `sheet` set, a criterion set or the rows filtered again (ADR-0733 sections 1 and 3): no step, and
    // the undo stack stays as it is. Where the rows filtered changed on the Sheet shown, the grid is shown the new mapping
    // as hiding shows it; where only the AutoFilter changed, its buttons are drawn again. The document is raised. Answers
    // whether anything changed.
    #filterSheet(sheet: Sheet, act: () => WorkbookChange): boolean {
        const filterBefore = sheet.autoFilter;
        const rowsBefore = sheet.filteredRows;
        const shown = sheet === this.#sheet.source.sheet;
        const change = act();
        const filter = sheet.autoFilter;
        const sameFilter = filter === undefined ? filterBefore === undefined : filter.equals(filterBefore);
        const sameRows = sheet.filteredRows.equals(rowsBefore);
        if (sameFilter && sameRows) return false;
        if (!shown) {
            if (!sameRows) this.#sheet.forgetView(sheet);
            this.#sheet.changed([change]);
            return true;
        }
        this.#sheet.panels.filter.end();
        if (sameRows) {
            this.#sheet.updateGrid();
            this.#sheet.changed([change]);
            return true;
        }
        this.#sheet.find.dropMatches();
        this.#sheet.panels.endForChange();
        this.#sheet.notice.clear();
        this.#sheet.showPlacesMoved();
        this.#sheet.frame.paint();
        this.#sheet.changed([change]);
        return true;
    }

    /** The cells' buttons. Each cell of the AutoFilter's header row on the Sheet shown carries one (ADR-0733 section 4,
     * ADR-0734), named by its column's header, with Excel's funnel where its column filters; any other cell whose Data
     * Validation is a list with its drop-down carries one beside it while it is the Focus (ADR-0773 section 4,
     * ADR-0774). */
    cellButtons(): (row: SheetRow, column: GridColumn<SheetRow>) => GridCellButton | undefined {
        const sheet = this.#sheet.source.sheet;
        const { autoFilter: filter, dataValidations: validations } = sheet;
        const words = this.#sheet.words;
        const held = this.#buttons;
        if (held?.sheet === sheet && held.filter === filter && held.validations === validations && held.words === words) return held.of;
        const list: GridCellButton = Object.freeze({ label: words.validation('list'), atFocus: true });
        const of = (row: SheetRow, column: GridColumn<SheetRow>): GridCellButton | undefined => {
            if (row.sheet !== sheet) return undefined;
            const at = indexOf(column);
            if (filter !== undefined && isFilterHeader(filter, row.index, at)) {
                return { label: words.filterButton(headerName(sheet, filter.headerRow, at)), filtered: filter.criteria.has(at) };
            }
            return validations.length > 0 && hasDropDown(sheet.dataValidationAt(addressOf(row, column))) ? list : undefined;
        };
        this.#buttons = { sheet, filter, validations, words, of };
        return of;
    }

    /** Whether the buttons handed over are of other validations than `sheet` has now. */
    buttonsMoved(sheet: Sheet): boolean {
        const held = this.#buttons;
        return held?.sheet === sheet && held.validations !== sheet.dataValidations;
    }

    /** A cell's button pressed, by the pointer or Alt+Down (ADR-0734): a header cell's column's popover opens under it,
     * or the cell's list of allowed values. */
    readonly onCellButtonPress = (press: GridCellButtonPress<SheetRow>): void => {
        const sheet = this.#sheet.source.sheet;
        const filter = sheet.autoFilter;
        const column = CellAddress.tryParseColumn(press.column);
        if (column === undefined || press.row.sheet !== sheet) return;
        if (filter === undefined || !isFilterHeader(filter, press.row.index, column)) {
            this.#sheet.validation.openList(press, sheet, new CellAddress(press.row.index, column));
            return;
        }
        if (this.#sheet.refusals.refusedByOpenEdit(this.#sheet.words.filterWhileEditing)) return;
        const words = this.#sheet.words;
        const listed = this.#sheet.workbook.autoFilterValues(sheet.name, column);
        let numeric = false;
        for (let row = filter.headerRow + 1; row <= filter.range.last.row; row++) {
            const value = sheet.getValue(new CellAddress(row, column));
            if (value === undefined) continue;
            numeric = value.kind === 'number';
            break;
        }
        const close = (): void => {
            if (!this.#sheet.panels.filter.is(panel)) return;
            this.#sheet.panels.filter.end();
        };
        const panel: SheetFilterPanel = new SheetFilterPanel(this.#sheet.element.ownerDocument, words, {
            name: headerName(sheet, filter.headerRow, column), values: listed.values, blanks: listed.blanks,
            criterion: filter.criteria.get(column), numeric,
        }, {
            sort: descending => {
                close();
                // Sort A to Z over the AutoFilter's range, its header kept, the rows it leaves out in their places (ADR-0732).
                const refused = this.#sheet.sorting.sort(sheet, filter.range, [{ column, descending }], { header: true });
                if (refused !== undefined) this.#sheet.notice.tell(refused);
            },
            clear: () => {
                close();
                this.#filterByUser(sheet, () => this.#sheet.workbook.filterColumn(sheet.name, column, undefined));
            },
            ok: criterion => {
                if (this.#sheet.isEditing) return words.filterWhileEditing;
                if (sheet.isProtected) return words.filterProtected(sheet.name);
                close();
                this.#filterByUser(sheet, () => this.#sheet.workbook.filterColumn(sheet.name, column, criterion));
                return undefined;
            },
            cancel: close,
        });
        this.#sheet.panels.open(this.#sheet.panels.filter, { panel }, () => press.openPopover(() => panel.element, words.filterPanel('title'), () => {
            if (this.#sheet.panels.filter.is(panel)) this.#sheet.panels.filter.forget();
        }));
    };
}
