// Sort (ADR-0732): the range a sort of the Selection reaches, asked about where data stands beside it, and the Sort
// dialog.

import { CellAddress, SheetEdit, type CellRange, type Sheet, type SortLevel, type SortOptions } from '@ex-grid/sheet-engine';
import type { SheetSortChoice } from '../sheet-words';
import { guessesHeader, sortTargetOf } from '../sheet-sort';
import { SheetSortPanel, type SheetSortColumn } from '../sheet-sort-panel';
import { choiceOf } from '../sheet-choices';
import type { SheetHost } from './sheet-host';

/** What the sort asks of the Sheet. */
export type SheetSortingHost = Pick<SheetHost,
    'element' | 'grid' | 'isEditing' | 'notice' | 'operations' | 'panels' | 'rangeOf' | 'refusals' | 'selectionNow' | 'source'
    | 'words' | 'workbook'>;

/** Sorts the rows of a range, by the Focus's column or by the levels of the Sort dialog. */
export class SheetSorting {
    readonly #sheet: SheetSortingHost;

    constructor(sheet: SheetSortingHost) {
        this.#sheet = sheet;
    }

    /** A sort the user asks for from the toolbar or the Context Menu (ADR-0732 sections 3 and 4): over one range of the
     * Selection, from one cell its current region, the first row a header where it looks like one; the Sort Warning
     * first where data stands beside a range of more than one cell; Custom Sort… opens the Sort dialog on what it
     * found. */
    sortByUser(kind: SheetSortChoice): void {
        const grid = this.#sheet.grid;
        const selection = this.#sheet.selectionNow;
        if (grid === undefined || selection === undefined || selection.isEmpty) return;
        if (this.#sheet.refusals.refusedByOpenEdit(this.#sheet.words.sortWhileEditing)) return;
        if (selection.ranges.length > 1) {
            this.#sheet.notice.tell(this.#sheet.words.sortMultipleSelections);
            return;
        }
        const sheet = this.#sheet.source.sheet;
        const places = this.#sheet.source.places;
        const only = selection.ranges[0];
        const focus = selection.focus === undefined ? undefined : places.address(selection.focus);
        if (only === undefined || focus === undefined) return;
        const target = sortTargetOf(sheet, this.#sheet.rangeOf(only), this.#sheet.workbook.size.lastCell);
        if (target === undefined) {
            this.#sheet.notice.tell(this.#sheet.words.sortNothing);
            return;
        }
        const sortOver = (range: CellRange): void => {
            const header = guessesHeader(sheet, range);
            if (kind === 'custom') {
                this.#openDialog(sheet, range, header, focus.column);
                return;
            }
            const refused = this.sort(sheet, range, [{ column: focus.column, descending: kind === 'descending' }], { header });
            if (refused !== undefined) this.#sheet.notice.tell(refused);
        };
        const wider = target.wider;
        if (wider === undefined) {
            sortOver(target.range);
            return;
        }
        // Excel's Sort Warning: expanding is the choice the keys start on.
        this.#sheet.panels.openChoices(this.#sheet.words.sortWarning('title'), [
            choiceOf(this.#sheet.words.sortWarning('expand'), () => { sortOver(wider); }, { selected: true, opensPopover: kind === 'custom' }),
            choiceOf(this.#sheet.words.sortWarning('continue'), () => { sortOver(target.range); }, { opensPopover: kind === 'custom' }),
        ], undefined);
        this.#sheet.notice.tell(this.#sheet.words.sortWarning('said'));
    }

    /** Sorts `range` of `sheet` as one step, the Selection left where it stood; the words of a refusal, or
     * `undefined`. */
    sort(sheet: Sheet, range: CellRange, levels: readonly SortLevel[], options: SortOptions): string | undefined {
        const edit = SheetEdit.sort(range, levels, options);
        const refusal = this.#sheet.workbook.check(sheet.name, edit);
        if (refusal?.reason === 'sheetProtected') return this.#sheet.words.sortProtected(sheet.name);
        if (refusal !== undefined) return this.#sheet.refusals.words(refusal, sheet);
        this.#sheet.operations.perform(edit, undefined, undefined, sheet);
        return undefined;
    }

    // The Sort dialog (ADR-0732 section 5) over `range`, in the grid's popover frame, opened on one level, the Focus's
    // column A to Z, and the header guessed. OK sorts and closes it, or shows why not and stays; a Selection moved or
    // another Sheet shown ends it, as each ends Format Cells.
    #openDialog(sheet: Sheet, range: CellRange, header: boolean, focusColumn: number): void {
        const grid = this.#sheet.grid;
        const selection = this.#sheet.selectionNow;
        if (grid === undefined || selection === undefined) return;
        const columns: SheetSortColumn[] = [];
        for (let column = range.first.column; column <= range.last.column; column++) {
            const top = sheet.getValue(new CellAddress(range.first.row, column));
            let numeric = false;
            for (let row = range.first.row + 1; row <= range.last.row; row++) {
                const value = sheet.getValue(new CellAddress(row, column));
                if (value === undefined) continue;
                numeric = value.kind === 'number';
                break;
            }
            columns.push({ column, letters: CellAddress.columnName(column), header: top?.kind === 'text' ? top.text : undefined, numeric });
        }
        const panel: SheetSortPanel = new SheetSortPanel(this.#sheet.element.ownerDocument, this.#sheet.words, columns,
            { levels: [{ column: focusColumn, descending: false }], header, caseSensitive: false }, {
                ok: choices => this.#sheet.panels.sortDialog.settle(panel, () => (this.#sheet.isEditing ? this.#sheet.words.sortWhileEditing
                    : this.sort(sheet, range, choices.levels, { header: choices.header, caseSensitive: choices.caseSensitive }))),
                cancel: () => { this.#sheet.panels.sortDialog.cancel(panel); },
            });
        this.#sheet.panels.open(this.#sheet.panels.sortDialog, { panel, selection }, () => grid.openPopover(() => panel.element, this.#sheet.words.sortDialog('title')));
    }
}
