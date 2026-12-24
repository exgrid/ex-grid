// The cells of a sheet view's Workbook as an answer to an AI names and says them (ADR-0800, ADR-0805), and what a Formula
// reads. C#'s SheetCells, held to the same words by the shared cases.

import { CellAddress, CellRange, Culture, formulaReferences, referenceText, type Sheet, type Workbook } from '@ex-grid/sheet-engine';
import { defined } from './must';
import { label } from './words';

/** A cell on one Sheet of a Workbook. */
export interface CellPlace {
    readonly sheet: Sheet;
    readonly address: CellAddress;
}

/** What a Formula reads at one place in its text: cells of a Sheet, a column of an input, or a span of Sheets, by its text alone. */
export type FormulaRead =
    | { readonly kind: 'cells'; readonly text: string; readonly sheet: Sheet; readonly range: CellRange }
    | { readonly kind: 'column'; readonly text: string; readonly table: string }
    | { readonly kind: 'span'; readonly text: string };

/** The cell's address, with its Sheet's name where the Workbook has several. */
export function nameOf(workbook: Workbook, { sheet, address }: CellPlace): string {
    return rangeName(workbook, sheet, new CellRange(address));
}

/** The range's address, with its Sheet's name where the Workbook has several. */
export function rangeName(workbook: Workbook, sheet: Sheet, range: CellRange): string {
    return workbook.sheets.length === 1 ? range.toString() : referenceText(range, sheet.name);
}

/** The cells of the Sheet that hold a Formula, in the order they are read. */
export function formulasOf(sheet: Sheet): readonly CellAddress[] {
    return sheet.entryAddresses.filter(address => sheet.getEntry(address)?.isFormula === true).toSorted((a, b) => a.compareTo(b));
}

/** Whether the cell waits for the day the screen is shown on, which an answer does not know: TODAY's, NOW's. */
export function waits({ sheet, address }: CellPlace): boolean {
    const value = sheet.getValue(address);
    return value?.isError === true && value.error === '#GETTING_DATA';
}

/** A cell's Value as it is shown, in the invariant culture, as every figure of an answer is written (ADR-0761). */
export function shown(place: CellPlace): string {
    const { sheet, address } = place;
    const value = sheet.getValue(address);
    if (value === undefined) return 'empty';
    if (waits(place)) return 'is computed on the screen';
    const { text, cannotShow } = sheet.getDisplayIn(address, Culture.invariant);
    // What a cell shows as #### is said as the number it holds.
    if (cannotShow) return value.toString();
    return text === '' ? 'empty' : label(text);
}

/** What the cell's Formula reads, in the order written, each once; nothing for a cell without one. */
export function readsOf(workbook: Workbook, { sheet, address }: CellPlace): readonly FormulaRead[] {
    const formula = sheet.getEntry(address)?.formula;
    if (formula === undefined) return [];
    const found = new Map<number, FormulaRead>();
    // The Formula's own Sheet first: a Reference that names no Sheet is told for any, and is this one's.
    for (const one of [sheet, ...workbook.sheets.filter(other => other !== sheet)]) {
        for (const { start, length, cells, linkedColumn } of formulaReferences(formula, one.name)) {
            if (found.has(start)) continue;
            const text = formula.slice(start, start + length);
            // Jan:Mar!B2 reads a cell of each Sheet between the two, which no one range says.
            if (text.slice(0, text.lastIndexOf('!') + 1).includes(':')) found.set(start, { kind: 'span', text });
            else if (cells === undefined) found.set(start, { kind: 'column', text, table: defined(linkedColumn, 'a structured reference\'s column').table });
            else found.set(start, { kind: 'cells', text, sheet: one, range: cells });
        }
    }
    const texts = new Set<string>();
    return [...found].toSorted(([a], [b]) => a - b).map(([, read]) => read).filter(({ text }) => {
        const plain = text.replaceAll('$', '');
        const isNew = !texts.has(plain);
        texts.add(plain);
        return isNew;
    });
}

/** The cells of `range`, or of the whole Sheet, that hold or show anything, in the order they are read. */
export function usedIn(sheet: Sheet, range?: CellRange): readonly CellAddress[] {
    const used = new Map([...sheet.entryAddresses, ...sheet.valueAddresses].filter(address => range === undefined || range.contains(address)).map(address => [address.toString(), address]));
    return [...used.values()].toSorted((a, b) => a.compareTo(b));
}

/** The cell where the error `place` shows began: the first, in the order each Formula reads them, that reads no error. */
export function errorSource(workbook: Workbook, place: CellPlace): CellPlace {
    const seen = new Set<string>();
    let at = place;
    for (;;) {
        seen.add(nameOf(workbook, at));
        const next = readsOf(workbook, at).flatMap(read => (read.kind === 'cells' ? usedIn(read.sheet, read.range).map(address => ({ sheet: read.sheet, address })) : []))
            .find(({ sheet, address }) => sheet.getValue(address)?.isError === true);
        if (next === undefined || seen.has(nameOf(workbook, next))) return at;
        at = next;
    }
}
