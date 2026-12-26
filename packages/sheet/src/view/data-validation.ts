// Data Validation as the user sets and uses it (ADR-0773): the item's menu, the dialog, and a cell's list of allowed
// values.

import type { GridCellButtonPress } from '@ex-grid/core';
import { CellRange, Entry, SheetEdit, type CellAddress, type Sheet, type ValidationChoice } from '@ex-grid/sheet-engine';
import { elementAt } from '../must';
import type { SheetRow } from '../sheet-row';
import { SheetListPanel } from '../sheet-list-panel';
import { hasDropDown, SheetValidationDraft, validationsOver } from '../sheet-validation';
import { SheetValidationPanel } from '../sheet-validation-panel';
import { choiceOf, type SheetToolbarChoice } from '../sheet-choices';
import type { SheetHost } from './sheet-host';

/** What Data Validation asks of the Sheet. */
export type ValidationGesturesHost = Pick<SheetHost,
    'cellMarks' | 'element' | 'looks' | 'notice' | 'operations' | 'panels' | 'refusals' | 'rules' | 'selectionNow' | 'source'
    | 'words' | 'workbook'>;

/** The Data Validation dialog, and the list a validated cell drops down. */
export class ValidationGestures {
    readonly #sheet: ValidationGesturesHost;

    constructor(sheet: ValidationGesturesHost) {
        this.#sheet = sheet;
    }

    /** The Data Validation item's list, Excel's (ADR-0773 section 7). */
    menu(): SheetToolbarChoice[] {
        const words = this.#sheet.words;
        const { sheet } = this.#sheet.source;
        const circle = (on: boolean): void => {
            if (this.#sheet.cellMarks.isCircled(sheet) === on) return;
            this.#sheet.cellMarks.circle(sheet, on);
            if (on) this.#sheet.notice.tell(words.validation('circled'), { outlivesMove: true });
        };
        return [
            choiceOf(words.validation('menu.open'), () => { this.#openDialog(); }, { opensPopover: true }),
            choiceOf(words.validation('menu.circle'), () => { circle(true); }, { selected: this.#sheet.cellMarks.isCircled(sheet) }),
            choiceOf(words.validation('menu.clearCircles'), () => { circle(false); }),
        ];
    }

    // The Data Validation dialog over the Selection, on the validation of the Focus's cell. OK sets it on every cell selected,
    // and on every other cell with the settings it opened on where that is asked, as one step where anything changed.
    #openDialog(): void {
        this.#sheet.rules.over('selection', ({ grid, sheet, selection, ranges }) => {
            const words = this.#sheet.words;
            const focus = selection.focus === undefined ? undefined : this.#sheet.source.places.address(selection.focus);
            const opened = focus === undefined ? undefined : sheet.dataValidationAt(focus);
            const { found, gaps } = validationsOver(sheet, ranges);
            const mixed = opened === undefined ? found.length > 0 : gaps || found.length > 1;
            const hasAlike = opened !== undefined && !opened.ranges.every(range => ranges.some(each => each.contains(range.first) && each.contains(range.last)));
            const draft = new SheetValidationDraft(ranges, sheet.culture, opened);
            const panel: SheetValidationPanel = new SheetValidationPanel(this.#sheet.element.ownerDocument, words, draft, mixed, hasAlike, {
                ok: validation => this.#sheet.panels.rulesDialog.settle(panel, () => {
                    // The cells already say so: no step is recorded.
                    const same = !mixed && (opened === undefined ? validation.isEmpty : opened.saysAs(validation));
                    const reached = draft.alike && opened !== undefined ? [validation.over(opened.ranges)] : [];
                    return same ? undefined : this.#sheet.rules.set(sheet, ...reached.map(each => SheetEdit.setDataValidation(each)), SheetEdit.setDataValidation(validation));
                }),
                cancel: () => { this.#sheet.panels.rulesDialog.cancel(panel); },
            });
            this.#sheet.panels.openDialog(grid, selection, panel, words.validation('title'), () => panel.element);
        });
    }

    /** A cell's list of allowed values under it (ADR-0773 section 4), the value it holds chosen. Choosing one enters it
     * as one step. */
    openList(press: GridCellButtonPress<SheetRow>, sheet: Sheet, address: CellAddress): void {
        const selection = this.#sheet.selectionNow;
        if (selection === undefined || !hasDropDown(sheet.dataValidationAt(address))) return;
        const words = this.#sheet.words;
        const choices = sheet.validationChoices(address);
        if (choices === undefined || choices.length === 0) {
            this.#sheet.notice.tell(words.validation(choices === undefined ? 'listWaits' : 'listEmpty'));
            return;
        }
        const now = sheet.getValue(address);
        const widthPx = this.#sheet.looks.columns.widthPxOf(address.column);
        const panel: SheetListPanel = new SheetListPanel(this.#sheet.element.ownerDocument, words.validation('list'), choices.map(({ text }) => text),
            now === undefined ? -1 : choices.findIndex(({ value }) => value.equals(now)), widthPx, at => {
                if (!this.#sheet.panels.validationList.is(panel)) return;
                this.#sheet.panels.validationList.end();
                this.#enterChoice(sheet, address, elementAt(choices, at));
            });
        this.#sheet.panels.open(this.#sheet.panels.validationList, { panel, selection }, () => press.openPopover(() => panel.element, words.validation('list'), () => {
            if (this.#sheet.panels.validationList.is(panel)) this.#sheet.panels.validationList.forget();
        }));
    }

    // Enters a value chosen from a cell's list, as one step with the Number Format it comes with where the cell has none of its
    // own. It is not judged, being one of the values allowed; one the list no longer holds, its source having moved on
    // while it stood open, is not entered.
    #enterChoice(sheet: Sheet, address: CellAddress, choice: ValidationChoice): void {
        if (sheet.validationChoices(address)?.some(({ value }) => value.equals(choice.value)) !== true) {
            this.#sheet.notice.tell(this.#sheet.words.validation('listMoved'), { outlivesMove: true });
            return;
        }
        const formats = !choice.format.isGeneral && sheet.getNumberFormat(address).isGeneral;
        const edits = [
            ...(formats ? [SheetEdit.setNumberFormat(new CellRange(address), choice.format)] : []),
            SheetEdit.setEntries([[address, Entry.fromValue(choice.value)]]),
        ];
        const refusal = edits.map(edit => this.#sheet.workbook.check(sheet.name, edit)).find(each => each !== undefined);
        if (refusal !== undefined) {
            this.#sheet.notice.tell(this.#sheet.refusals.words(refusal, sheet), { outlivesMove: true });
            return;
        }
        this.#sheet.operations.performAll(edits, [new CellRange(address)], sheet);
    }
}
