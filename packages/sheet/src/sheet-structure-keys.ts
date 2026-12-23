// Excel's insert and delete keys, as ExSheet declares them to its grid (ADR-0050 item 14's note of 2026-10-02;
// ADR-0071, Part C's case 12), the counterpart of C#'s SheetStructureKeys: Ctrl with `+`, typed with Shift
// (Ctrl+Shift+= on a US or UK layout) or without it (the numeric keypad's `+`, or a layout with a key of its
// own), and Ctrl with `-`. They are the browser's zoom keys, so declaring them is what keeps a Sheet from zooming
// the page. Like the formatting keys they are read by the character typed.

import type { GridExtent, GridSelection, SelectionRange } from '@ex-grid/core';
import { CellAddress, CellRange, SheetEdit } from '@ex-grid/sheet-engine';

/** What an insert or delete key does. */
export type SheetStructureKey = 'insert' | 'delete';

const byKey: ReadonlyMap<string, SheetStructureKey> = new Map([
    ['Control++', 'insert'],
    ['Control+Shift++', 'insert'],
    ['Control+-', 'delete'],
]);

/** The keys ExSheet declares to its grid for inserting and deleting, in the grid's canonical form. */
export function sheetStructureKeysDeclared(): readonly string[] {
    return Object.freeze([...byKey.keys()]);
}

/** What a declared key does; `undefined` for a key that is not one of these. */
export function sheetStructureKeyOf(key: string): SheetStructureKey | undefined {
    return byKey.get(key);
}

/**
 * What the key does to the Selection on a Sheet of the extent: the rows a Selection of whole rows spans, or the
 * columns a Selection of whole columns spans, inserted above or to the left, or deleted, as the Context Menu's
 * commands do. `undefined` for every other Selection — several ranges, every cell at once, or a range that is
 * not whole rows or whole columns — which the key refuses: Excel opens a dialog there that shifts cells, and
 * ExSheet shifts no cells (ADR-0050 item 14). `rangeOf` turns the grid's range into the Sheet's, over the hidden rows and
 * columns between its corners (ADR-0731 section 3); left out, the grid's positions are the Sheet's own.
 */
export function sheetStructureEditFor(kind: SheetStructureKey, selection: GridSelection, extent: GridExtent,
    rangeOf: (range: SelectionRange) => CellRange = sameRange): SheetEdit | undefined {
    if (selection.ranges.length !== 1) return undefined;
    const [range] = selection.ranges;
    if (range === undefined) return undefined;
    const wholeRows = range.leftColumn === 0 && range.columnCount === extent.columnCount;
    const wholeColumns = range.topRow === 0 && range.rowCount === extent.rowCount;
    if (wholeRows === wholeColumns) return undefined;
    // The Sheet's rows or columns the grid's span covers, the hidden ones between included, as Excel's rows 4 to 7 over
    // hidden 5 and 6 are four rows (ADR-0731 section 3).
    const sheet = rangeOf(range);
    if (wholeRows) return kind === 'insert' ? SheetEdit.insertRows(sheet.first.row, sheet.rowCount) : SheetEdit.deleteRows(sheet.first.row, sheet.rowCount);
    return kind === 'insert'
        ? SheetEdit.insertColumns(sheet.first.column, sheet.columnCount)
        : SheetEdit.deleteColumns(sheet.first.column, sheet.columnCount);
}

// The Sheet's range at a grid range's own positions: a Sheet that hides nothing.
function sameRange(range: SelectionRange): CellRange {
    return new CellRange(new CellAddress(range.topRow, range.leftColumn),
        new CellAddress(range.topRow + range.rowCount - 1, range.leftColumn + range.columnCount - 1));
}
