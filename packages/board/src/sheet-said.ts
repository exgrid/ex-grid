// What draw_board's answer says of a sheet (ADR-0800): what stands on it, what its Formulas come to, and what the user
// has changed. C#'s SheetSaid, held to the same words by the shared cases.

import { CellAddress, CellRange, Culture, referenceText, type Sheet, type Value, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';
import type { BoardSheetChange } from './board-diff';
import type { BoundSheetView } from './bound-sheet';
import { defined, unreachable } from './must';
import type { SheetConflict } from './sheet-merge';
import { cellJson, changedCells } from './sheet-workbook';
import { and, count, label } from './words';

/** How many cells of a sheet an answer names, whatever it says of them. */
const cellsTold = 40;

/** A sheet said in words: its Sheets, each with the cells in use and its Formulas, then the Formulas that answer an
 * error, and the values of its inputs no sheet number holds. */
export function saySheet(view: BoundSheetView): string {
    const workbook = view.computed();
    const { data } = view.view;
    const sheets = workbook.sheets.map(sheet => {
        const formulas = formulasOf(sheet);
        const used = usedRange(sheet);
        return used === undefined ? `${sheet.name}, empty`
            : `${sheet.name}, ${used.toString()} with ${formulas.length === 0 ? 'no Formula' : count(formulas.length, 'Formula')}`;
    });
    let text = `a sheet${data.length === 0 ? '' : ` over ${and(data)}`}: ${sheets.join('; ')}.`;
    const answers = workbook.sheets.flatMap(sheet => formulasOf(sheet).map(address => ({ name: nameOf(workbook, sheet, address), value: sheet.getValue(address) })));
    const errors = answers.filter(({ value }) => value?.isError === true && value.error !== '#GETTING_DATA');
    const refused = errors.filter(({ value }) => value?.isRefused === true);
    const answered = errors.filter(({ value }) => value?.isRefused !== true);
    if (answered.length > 0) text += ` Formulas that answer an error: ${told(answered.map(({ name, value }) => `${name} ${errorOf(value)}`))}.`;
    if (refused.length > 0) {
        text += ` Formulas ExSheet does not calculate as they are written, since its answer could differ from Excel's: ${told(refused.map(({ name }) => name))}.`;
    }
    const { unheld } = view;
    if (unheld.length > 0) {
        text += ` Shown as #NUM!, since no number of a sheet holds them: ${unheld.map(({ column, count: many }) => `${count(many, 'value')} of ${column}`).join(', ')}.`;
    }
    return text;
}

/** What a sheet's Formulas come to, in the order of their cells: each as its cell shows it, a Formula that spills with
 * the cells it fills. */
export function sheetFigures(view: BoundSheetView): string {
    const workbook = view.computed();
    const figures = workbook.sheets.flatMap(sheet => {
        const spills = spillsOf(sheet);
        return formulasOf(sheet).map(address => {
            const over = spills.get(address.toString());
            return `${nameOf(workbook, sheet, address)} ${shown(sheet, address)}${over === undefined ? '' : ` (spills over ${over.toString()})`}`;
        });
    });
    return figures.length === 0 ? ': no Formula.' : `: ${told(figures)}.`;
}

/** What the user has changed on a sheet, as the AI that drew it is told: each cell that now holds something else, or that
 * nothing but its looks have changed. */
export function saySheetChange(change: BoardSheetChange): string {
    const cells = changedCells(change.written, change.workbook);
    const deleted = change.written.sheets.map(sheet => sheet.name).filter(name => !change.workbook.sheets.some(sheet => sheet.name.toUpperCase() === name.toUpperCase()));
    if (cells.length === 0 && deleted.length === 0) return 'no cell, but its formats, widths or rows and columns';
    const several = change.workbook.sheets.length > 1;
    return told([...deleted.map(name => `the Sheet '${name}' is deleted`), ...cells.map(({ sheet, address, json }) => {
        const name = several ? referenceText(new CellRange(address), sheet) : address.toString();
        return json === 'null' ? `${name} is now empty` : `${name} is now ${json}`;
    })]);
}

/** Why cells the user changed do not stand in the sheet a Board writes now (ADR-0804): `change` holds both. */
export function sayConflicts(change: BoardSheetChange, user: WorkbookDocument, conflicts: readonly SheetConflict[]): string {
    const [mine, sent] = [Workbook.open(user), Workbook.open(change.written)];
    const several = mine.sheets.length > 1 || sent.sheets.length > 1;
    return told(conflicts.map(conflict => {
        const { sheet } = conflict;
        switch (conflict.kind) {
            case 'removed': return `the Sheet '${sheet}', which the user changed and the Board leaves out`;
            case 'deleted': return `the Sheet '${sheet}', which the user deleted and the Board changes`;
            case 'both': case 'label': {
                const { at } = conflict;
                const cell = `${several ? referenceText(new CellRange(CellAddress.parse(at)), sheet) : at}, which the user set to ${held(mine, sheet, at)}`;
                return conflict.kind === 'both' ? `${cell} and the Board to ${held(sent, sheet, at)}`
                    : `${cell} ${conflict.place} ${conflict.was} and the Board puts ${conflict.place} ${conflict.now}`;
            }
            default: return unreachable(conflict);
        }
    }));
}

function held(workbook: Workbook, sheet: string, at: string): string {
    const found = workbook.find(sheet);
    const json = found === undefined ? 'null' : cellJson(found, CellAddress.parse(at));
    return json === 'null' ? 'empty' : json;
}

function told(items: readonly string[]): string {
    const more = items.length - cellsTold;
    return `${items.slice(0, cellsTold).join('; ')}${more > 0 ? `; and ${count(more, 'more')}`.replace(/s$/u, '') : ''}`;
}

function formulasOf(sheet: Sheet): readonly CellAddress[] {
    return sheet.entryAddresses.filter(address => sheet.getEntry(address)?.isFormula === true).toSorted((a, b) => a.compareTo(b));
}

// The cells from the first to the last that hold or show anything.
function usedRange(sheet: Sheet): CellRange | undefined {
    const cells = [...sheet.entryAddresses, ...sheet.valueAddresses];
    const [first] = cells;
    if (first === undefined) return undefined;
    let [top, left, bottom, right] = [first.row, first.column, first.row, first.column];
    for (const { row, column } of cells) {
        [top, left] = [Math.min(top, row), Math.min(left, column)];
        [bottom, right] = [Math.max(bottom, row), Math.max(right, column)];
    }
    return new CellRange(new CellAddress(top, left), new CellAddress(bottom, right));
}

// The cells each Formula's array fills, by its own cell.
function spillsOf(sheet: Sheet): ReadonlyMap<string, CellRange> {
    const spills = new Map<string, CellRange>();
    for (const address of sheet.valueAddresses) {
        const anchor = sheet.spilledFrom(address);
        if (anchor === undefined) continue;
        const before = spills.get(anchor.toString());
        const last = before === undefined ? anchor : before.last;
        spills.set(anchor.toString(), new CellRange(anchor, new CellAddress(Math.max(last.row, address.row), Math.max(last.column, address.column))));
    }
    return spills;
}

function nameOf(workbook: Workbook, sheet: Sheet, address: CellAddress): string {
    return workbook.sheets.length === 1 ? address.toString() : referenceText(new CellRange(address), sheet.name);
}

// A cell's Value as it is shown, in the invariant culture, as every figure of an answer is written (ADR-0761).
function shown(sheet: Sheet, address: CellAddress): string {
    const value = sheet.getValue(address);
    if (value === undefined) return 'empty';
    // TODAY and NOW wait for the day the screen is shown on, which the answer does not know.
    if (value.isError && value.error === '#GETTING_DATA') return 'is computed on the screen';
    const { text, cannotShow } = sheet.getDisplayIn(address, Culture.invariant);
    // What a cell shows as #### is said as the number it holds.
    if (cannotShow) return value.toString();
    return text === '' ? 'empty' : label(text);
}

function errorOf(value: Value | undefined): string {
    return defined(value, 'an answer').error;
}
