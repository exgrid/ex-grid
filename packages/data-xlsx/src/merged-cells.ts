// A worksheet's `<mergeCells>` (ECMA-376 Part 1, §18.3.1.55) read whole and written, as ExGrid.Data.Xlsx's
// MergedCellsPart does (ADR-0877 section 7). Nothing here judges what a merge hides.

import type { WholeElement } from './whole-element';
import { maxColumns, maxRows, parseCell } from './cell-reference';
import { mergedCellReference, type XlsxMergedCell } from './model';
import { elementAt } from './must';
import type { XmlTextWriter } from './xml-writer';

/** What a `<mergeCells>` holds: its Merged Cells, and the references that name no range of the sheet's cells. */
export interface MergedCellsRead {
    readonly cells: readonly XlsxMergedCell[];
    readonly notRead: readonly string[];
}

/** The Merged Cells `<mergeCells>` lists, in the file's order; a reference of one cell merges nothing and is left out. */
export function mergedCellsRead(element: WholeElement): MergedCellsRead {
    const cells: XlsxMergedCell[] = [];
    const notRead: string[] = [];
    for (const child of element.children) {
        if (child.name !== 'mergeCell') continue;
        const reference = child.attributes.get('ref');
        const cell = reference === undefined ? undefined : cellOf(reference);
        if (cell === undefined) notRead.push(reference === undefined ? '' : reference);
        else if (cell.lastRow > cell.firstRow || cell.lastColumn > cell.firstColumn) cells.push(cell);
    }
    return { cells, notRead };
}

/** The range a `ref` names, its first corner at the top left, or `undefined`. */
function cellOf(reference: string): XlsxMergedCell | undefined {
    const [first, last = first, more] = reference.split(':');
    if (first === undefined || last === undefined || more !== undefined) return undefined;
    const from = parseCell(first);
    const to = parseCell(last);
    if (from === undefined || to === undefined || to.row < from.row || to.column < from.column || to.row >= maxRows || to.column >= maxColumns) return undefined;
    return Object.freeze({ firstRow: from.row, firstColumn: from.column, lastRow: to.row, lastColumn: to.column });
}

/** Refuses a Merged Cell that is one cell or reaches outside the sheet, and two that share a cell, which Excel repairs a file for. */
export function checkMergedCells(cells: readonly XlsxMergedCell[]): void {
    for (const cell of cells) {
        if (![cell.firstRow, cell.firstColumn, cell.lastRow, cell.lastColumn].every(Number.isSafeInteger)
            || cell.firstRow < 0 || cell.firstColumn < 0 || cell.lastRow >= maxRows || cell.lastColumn >= maxColumns
            || cell.lastRow < cell.firstRow || cell.lastColumn < cell.firstColumn
            || (cell.lastRow === cell.firstRow && cell.lastColumn === cell.firstColumn)) {
            throw new TypeError(`A Merged Cell of rows ${String(cell.firstRow)} to ${String(cell.lastRow)} and columns ${String(cell.firstColumn)} to ${String(cell.lastColumn)} is not two cells or more inside the sheet.`);
        }
    }
    // From the top row down, the last merge met over each column. Those kept share no column, so they stand in the order of
    // their columns, and one whose rows are over goes when the next comes into its columns.
    const open: XlsxMergedCell[] = [];
    for (const cell of cells.toSorted((a, b) => a.firstRow === b.firstRow ? a.firstColumn - b.firstColumn : a.firstRow - b.firstRow)) {
        let start = 0;
        for (let end = open.length; start < end;) {
            const middle = (start + end) >> 1;
            if (elementAt(open, middle).lastColumn < cell.firstColumn) start = middle + 1;
            else end = middle;
        }
        let after = start;
        for (; after < open.length && elementAt(open, after).firstColumn <= cell.lastColumn; after++) {
            const other = elementAt(open, after);
            if (other.lastRow >= cell.firstRow) {
                throw new TypeError(`The Merged Cells ${mergedCellReference(other)} and ${mergedCellReference(cell)} share a cell.`);
            }
        }
        open.splice(start, after - start, cell);
    }
}

/** `<mergeCells>` as Excel writes it: how many there are, and each one's range. */
export function writeMergedCells(xml: XmlTextWriter, cells: readonly XlsxMergedCell[]): void {
    xml.start('mergeCells');
    xml.attribute('count', String(cells.length));
    for (const cell of cells) {
        xml.start('mergeCell');
        xml.attribute('ref', mergedCellReference(cell));
        xml.end();
    }
    xml.end();
}
