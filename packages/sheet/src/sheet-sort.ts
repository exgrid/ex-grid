// What a sort by the user takes as its range (ADR-0732 section 3): the current region round a cell, as Ctrl+A finds it;
// whether a Selection leaves data beside it unsorted, which Excel's Sort Warning asks about; and the guess of a header
// row. The Sheet sorts; these only say what the user's command is over.

import { CellAddress, CellRange, type Sheet } from '@ex-grid/sheet-engine';

/** Whether a cell holds something a sort moves or reads: an Entry, or a Value a Spill Range gives it. */
function holds(sheet: Sheet, row: number, column: number): boolean {
    const address = new CellAddress(row, column);
    return sheet.getEntry(address) !== undefined || sheet.getValue(address) !== undefined;
}

/** Whether any cell of a row, from `first` to `last` columns, holds something. */
function rowHolds(sheet: Sheet, row: number, first: number, last: number): boolean {
    for (let column = first; column <= last; column++) if (holds(sheet, row, column)) return true;
    return false;
}

/** Whether any cell of a column, from `first` to `last` rows, holds something. */
function columnHolds(sheet: Sheet, column: number, first: number, last: number): boolean {
    for (let row = first; row <= last; row++) if (holds(sheet, row, column)) return true;
    return false;
}

/**
 * The current region round `range`, as Excel's Ctrl+A finds it: the range grown, a row or a column at a time, while a
 * cell beside it, its corners included, holds something. `undefined` where nothing in or round it holds anything.
 */
export function currentRegion(sheet: Sheet, range: CellRange, edge: CellAddress): CellRange | undefined {
    let top = range.first.row;
    let left = range.first.column;
    let bottom = range.last.row;
    let right = range.last.column;
    const lastRow = edge.row;
    const lastColumn = edge.column;
    for (;;) {
        const from = Math.max(left - 1, 0);
        const to = Math.min(right + 1, lastColumn);
        let grown = false;
        while (top > 0 && rowHolds(sheet, top - 1, from, to)) {
            top--;
            grown = true;
        }
        while (bottom < lastRow && rowHolds(sheet, bottom + 1, from, to)) {
            bottom++;
            grown = true;
        }
        const above = Math.max(top - 1, 0);
        const below = Math.min(bottom + 1, lastRow);
        while (left > 0 && columnHolds(sheet, left - 1, above, below)) {
            left--;
            grown = true;
        }
        while (right < lastColumn && columnHolds(sheet, right + 1, above, below)) {
            right++;
            grown = true;
        }
        if (!grown) break;
    }
    const region = new CellRange(new CellAddress(top, left), new CellAddress(bottom, right));
    for (let row = top; row <= bottom; row++) if (rowHolds(sheet, row, left, right)) return region;
    return undefined;
}

/**
 * The guess of whether `range`'s first row is a header (ADR-0732 section 3): each of its cells holds text, and some
 * column of the rows below holds a value that is not text. Excel's guess is not documented; this is ExSheet's own,
 * and the Sort dialog shows it and changes it.
 */
export function guessesHeader(sheet: Sheet, range: CellRange): boolean {
    if (range.rowCount < 2) return false;
    const top = range.first.row;
    for (let column = range.first.column; column <= range.last.column; column++) {
        if (sheet.getValue(new CellAddress(top, column))?.kind !== 'text') return false;
    }
    for (let column = range.first.column; column <= range.last.column; column++) {
        for (let row = top + 1; row <= range.last.row; row++) {
            const value = sheet.getValue(new CellAddress(row, column));
            if (value !== undefined && value.kind !== 'text') return true;
        }
    }
    return false;
}

/**
 * The range a sort by the user takes from one range of the Selection (ADR-0732 section 3): from one cell, its current
 * region; from more, the range itself, with the region beside it where that is wider, which the Sort Warning offers.
 * `undefined` where there is nothing to sort.
 */
export function sortTargetOf(sheet: Sheet, range: CellRange, edge: CellAddress): { readonly range: CellRange; readonly wider: CellRange | undefined } | undefined {
    if (range.rowCount === 1 && range.columnCount === 1) {
        const region = currentRegion(sheet, range, edge);
        return region === undefined ? undefined : { range: region, wider: undefined };
    }
    // The rows of the range that hold an Entry, so whole columns are read as far as their data goes, never a million rows.
    const held = sheet.entryAddresses.filter(address => range.contains(address));
    const first = held[0];
    const last = held.at(-1);
    if (first === undefined || last === undefined) return undefined;
    const used = new CellRange(new CellAddress(first.row, range.first.column), new CellAddress(last.row, range.last.column));
    const region = currentRegion(sheet, used, edge);
    const wider = region !== undefined && region.columnCount > range.columnCount
        ? new CellRange(new CellAddress(Math.min(region.first.row, used.first.row), region.first.column),
            new CellAddress(Math.max(region.last.row, used.last.row), region.last.column))
        : undefined;
    return { range: used.rowCount === range.rowCount ? range : new CellRange(new CellAddress(range.first.row, range.first.column), new CellAddress(last.row, range.last.column)), wider };
}
