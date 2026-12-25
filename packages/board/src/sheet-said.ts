// What draw_board's answer says of a sheet (ADR-0800): what stands on it, what its Formulas come to, and what the user
// has changed. C#'s SheetSaid, held to the same words by the shared cases.

import { CellAddress, CellRange, referenceText, type Sheet, Workbook, type WorkbookDocument } from '@ex-grid/sheet-engine';
import type { BoardSheetChange } from './board-diff';
import type { BoundSheetView } from './bound-sheet';
import { unreachable } from './must';
import { errorSource, formulasOf, nameOf, shown, type CellPlace } from './sheet-cells';
import { checksOf, type SheetCheck } from './sheet-checks';
import type { SheetConflict } from './sheet-merge';
import { cellJson, changedCells } from './sheet-workbook';
import { and, count, grouped } from './words';

/** How many cells of a sheet an answer names, whatever it says of them. */
const cellsTold = 40;

/** A sheet said in words: its Sheets, each with the cells in use and its Formulas, then the Formulas that answer an
 * error, each with the cell where it began, the values of its inputs no sheet number holds, and what looks wrong in it
 * (ADR-0805). */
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
    const errors = workbook.sheets.flatMap(sheet => formulasOf(sheet).map(address => ({ place: { sheet, address }, value: sheet.getValue(address) })))
        .flatMap(({ place, value }) => (value?.isError === true && value.error !== '#GETTING_DATA' ? [{ place, value }] : []));
    const refused = errors.filter(({ value }) => value.isRefused);
    const answered = errors.filter(({ value }) => !value.isRefused);
    if (answered.length > 0) text += ` Formulas that answer an error: ${told(answered, ({ place, value }) => `${nameOf(workbook, place)} ${value.error}${from(workbook, place)}`)}.`;
    if (refused.length > 0) {
        text += ` Formulas ExSheet does not calculate as they are written, since its answer could differ from Excel's: ${told(refused, ({ place }) => nameOf(workbook, place))}.`;
    }
    const { unheld } = view;
    if (unheld.length > 0) {
        text += ` Shown as #NUM!, since no number of a sheet holds them: ${unheld.map(({ column, count: many }) => `${count(many, 'value')} of ${column}`).join(', ')}.`;
    }
    const checks = checksOf(view);
    if (checks.length > 0) text += ` ${sayChecks(checks)}`;
    return text;
}

/** What is worth looking at again in a sheet (ADR-0805). */
export function sayChecks(checks: readonly SheetCheck[]): string {
    return `Worth checking: ${told(checks, ({ text }) => text)}.`;
}

// Where an error a cell shows began, for one that did not begin in it.
function from(workbook: Workbook, place: CellPlace): string {
    const [name, source] = [nameOf(workbook, place), nameOf(workbook, errorSource(workbook, place))];
    return source === name ? '' : ` from ${source}`;
}

/** What a sheet's Formulas come to, in the order of their cells: each as its cell shows it, a Formula that spills with
 * the cells it fills. */
export function sheetFigures(view: BoundSheetView): string {
    const workbook = view.computed();
    const figures = workbook.sheets.flatMap(sheet => {
        const spills = spillsOf(sheet);
        return formulasOf(sheet).map(address => {
            const over = spills.get(address.toString());
            return `${nameOf(workbook, { sheet, address })} ${shown({ sheet, address })}${over === undefined ? '' : ` (spills over ${over.toString()})`}`;
        });
    });
    return figures.length === 0 ? ': no Formula.' : `: ${told(figures, figure => figure)}.`;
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
    })], text => text);
}

/** Why cells the user changed do not stand in the sheet a Board writes now (ADR-0804): `change` holds both. */
export function sayConflicts(change: BoardSheetChange, user: WorkbookDocument, conflicts: readonly SheetConflict[]): string {
    const [mine, sent] = [Workbook.open(user), Workbook.open(change.written)];
    const several = mine.sheets.length > 1 || sent.sheets.length > 1;
    return told(conflicts, conflict => {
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
    });
}

function held(workbook: Workbook, sheet: string, at: string): string {
    const found = workbook.find(sheet);
    const json = found === undefined ? 'null' : cellJson(found, CellAddress.parse(at));
    return json === 'null' ? 'empty' : json;
}

// The first cells said, and how many more there are: only those are worked out.
function told<T>(items: readonly T[], say: (item: T) => string): string {
    const more = items.length - cellsTold;
    return `${items.slice(0, cellsTold).map(item => say(item)).join('; ')}${more > 0 ? `; and ${grouped(more)} more` : ''}`;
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
