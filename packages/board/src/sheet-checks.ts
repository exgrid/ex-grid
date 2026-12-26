// What looks wrong in a sheet's cells and gives no error (ADR-0805): Excel's Error Checking, for an AI to look at again.
// C#'s SheetChecks, held to the same words by the shared cases.

import { CellAddress, Culture, Entry, Workbook } from '@ex-grid/sheet-engine';
import type { BoundSheetView } from './bound-sheet';
import { defined } from './must';
import { cellJson } from './sheet-workbook';
import { nameOf, readsOf, type CellPlace, type FormulaRead } from './sheet-cells';

/** A cell worth looking at again, and why. */
export interface SheetCheck {
    readonly place: CellPlace;
    readonly text: string;
}

/** A Formula that asks whether a cell is empty reads one on purpose. */
const asksOfEmpty = /\b(?:IFS?|IFERROR|IFNA|ISBLANK|COUNTA|COUNTBLANK|N|T)\(/u;

/** The cells of the sheet worth looking at again, in the order of its Sheets and of their rows. */
export function checksOf(view: BoundSheetView): readonly SheetCheck[] {
    const workbook = view.computed();
    const { change } = view;
    // Where cells were moved, no address says what the Board wrote there.
    const written = change === undefined || change.moved ? undefined : Workbook.open(change.written);
    return workbook.sheets.flatMap(sheet => sheet.entryAddresses.toSorted((a, b) => a.compareTo(b)).flatMap(address => {
        const place = { sheet, address };
        const reads = readsOf(workbook, place);
        return [unlikeNeighbours(workbook, place, reads), ...stopsShort(workbook, place, reads), readsEmpty(workbook, place, reads), textOfNumber(workbook, place, written)]
            .filter(text => text !== undefined).map(text => ({ place, text }));
    }));
}

function at(workbook: Workbook, row: number, column: number): CellAddress | undefined {
    return row < 0 || column < 0 || row >= workbook.size.rows || column >= workbook.size.columns ? undefined : new CellAddress(row, column);
}

// The cells on both sides hold one Formula filled along, and this one another, or a number typed over it.
function unlikeNeighbours(workbook: Workbook, place: CellPlace, reads: readonly FormulaRead[]): string | undefined {
    const { sheet, address } = place;
    const entry = sheet.getEntry(address);
    if (entry === undefined || (!entry.isFormula && entry.constant?.kind !== 'number')) return undefined;
    for (const [rows, columns] of [[1, 0], [0, 1]] as const) {
        const [before, after] = [at(workbook, address.row - rows, address.column - columns), at(workbook, address.row + rows, address.column + columns)];
        const first = before === undefined ? undefined : sheet.getEntry(before);
        const second = after === undefined ? undefined : sheet.getEntry(after);
        if (before === undefined || after === undefined || first?.isFormula !== true || second?.isFormula !== true) continue;
        const filled = first.movedBy(rows, columns);
        if (!second.equals(first.movedBy(2 * rows, 2 * columns)) || entry.equals(filled)) continue;
        // Another number format is another kind of figure, and a Formula over its neighbour a subtotal.
        const format = sheet.getNumberFormat(address);
        if (!format.equals(sheet.getNumberFormat(before)) || !format.equals(sheet.getNumberFormat(after))) continue;
        if (reads.some(read => read.kind === 'cells' && read.sheet === sheet && (read.range.contains(before) || read.range.contains(after)))) continue;
        const sides = `${nameOf(workbook, { sheet, address: before })} and ${nameOf(workbook, { sheet, address: after })} hold one Formula, here ${defined(filled.formula, 'a Formula')}`;
        return `${nameOf(workbook, place)} holds ${entry.formula === undefined ? cellJson(sheet, address) : entry.formula} where ${sides}`;
    }
    return undefined;
}

// Numbers stand between a range of the Formula's own column or row and the Formula, which reads none of them.
function stopsShort(workbook: Workbook, place: CellPlace, reads: readonly FormulaRead[]): readonly string[] {
    const { sheet, address } = place;
    const ranges = reads.flatMap(read => (read.kind === 'cells' && read.sheet === sheet ? [read] : []));
    return ranges.flatMap(({ text, range }) => {
        const { first, last } = range;
        const down = first.column === last.column && first.column === address.column && first.row < last.row;
        const across = first.row === last.row && first.row === address.row && first.column < last.column;
        if (!down && !across) return [];
        const [rows, columns] = down ? [1, 0] : [0, 1];
        const isAfter = down ? last.row < address.row : last.column < address.column;
        const isBefore = down ? first.row > address.row : first.column > address.column;
        if (!isAfter && !isBefore) return [];
        const step = isAfter ? 1 : -1;
        const left: CellAddress[] = [];
        for (let cell = at(workbook, (isAfter ? last : first).row + step * rows, (isAfter ? last : first).column + step * columns); cell !== undefined && !cell.equals(address);
            cell = at(workbook, cell.row + step * rows, cell.column + step * columns)) {
            const next = cell;
            if (sheet.getValue(next)?.kind !== 'number' || ranges.some(read => read.range.contains(next))) break;
            // A total above an average reads the same range, and is no part of it.
            if (readsOf(workbook, { sheet, address: next }).some(read => read.kind === 'cells' && read.sheet === sheet && read.range.contains(first))) break;
            left.push(next);
        }
        const [one, end] = [left[0], left.at(-1)];
        if (one === undefined || end === undefined) return [];
        const [from, to] = isAfter ? [one, end] : [end, one];
        const omitted = left.length === 1 ? nameOf(workbook, { sheet, address: one }) : `${nameOf(workbook, { sheet, address: from })}:${to.toString()}`;
        return [`${nameOf(workbook, place)} reads ${text.replaceAll('$', '')} and leaves out ${omitted}, which ${left.length === 1 ? 'holds a number' : 'hold numbers'} beside it`];
    });
}

function readsEmpty(workbook: Workbook, place: CellPlace, reads: readonly FormulaRead[]): string | undefined {
    const formula = place.sheet.getEntry(place.address)?.formula;
    if (formula === undefined || asksOfEmpty.test(formula)) return undefined;
    const empty = reads.flatMap(read => (read.kind === 'cells' && read.range.first.equals(read.range.last) && read.sheet.getValue(read.range.first) === undefined
        ? [nameOf(workbook, { sheet: read.sheet, address: read.range.first })] : []));
    if (empty.length === 0) return undefined;
    return `${nameOf(workbook, place)} reads ${empty.join(', ')}, which ${empty.length === 1 ? 'is' : 'are'} empty`;
}

// A number the user set as text: one the Board wrote had to be said to be text (ADR-0800), and is meant.
function textOfNumber(workbook: Workbook, place: CellPlace, written: Workbook | undefined): string | undefined {
    const { sheet, address } = place;
    const entry = sheet.getEntry(address);
    if (written === undefined || entry?.constant?.kind !== 'text') return undefined;
    const before = written.find(sheet.name)?.getEntry(address);
    if (before !== undefined && before.equals(entry)) return undefined;
    if (Entry.parse(entry.constant.text, Culture.invariant)?.constant?.kind !== 'number') return undefined;
    return `${nameOf(workbook, place)} holds the text ${JSON.stringify(entry.constant.text)}, which no sum adds`;
}
