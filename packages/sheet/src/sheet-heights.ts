// How tall the rows of the Sheet shown stand in the grid (ADR-0873): a height set by hand is the Sheet's, in points; every
// other row is as tall as the wrapped text in it and the largest font on it (ADR-0875), counted here each time what it is counted from changes, and recorded
// nowhere.

import { RowHeights, type GridRowFit, type RowHeightRun, type RowRange } from '@ex-grid/core';
import { CellAddress, CellRange, maxRowHeight, type Sheet } from '@ex-grid/sheet-engine';
import { defined, elementAt } from './must';
import type { SheetPlaces } from './sheet-places';
import type { SheetFonts } from './sheet-fonts';
import { SheetRow } from './sheet-row';

/** A point in CSS pixels, whatever the Density: 72 to the inch of 96, as Excel's is at 100% (ADR-0873). */
const pxPerPoint = 96 / 72;

/** A height set by hand as the grid draws it: at least the one pixel a row the grid shows takes (ADR-0870). */
function drawnPxOf(points: number): number {
    return Math.max(1, points * pxPerPoint);
}

/** The height in points of a row the user made `heightPx` tall, at most Excel's tallest. */
export function pointsOf(heightPx: number): number {
    return Math.min(maxRowHeight, Math.round((heightPx / pxPerPoint) * 1e4) / 1e4);
}

/** The heights of one Sheet's rows as the grid is told them. */
export class SheetHeights {
    // The rows whose text is taller than the Sheet's row height, by the Sheet's row, and those rows in order.
    readonly #automatic = new Map<number, number>();
    #rows: number[] = [];

    /** Counts every row that holds a wrapped text or a font of its own again; none is counted without a `fit`. */
    fitAll(sheet: Sheet, fit: GridRowFit<SheetRow> | undefined, fonts: SheetFonts): void {
        this.#automatic.clear();
        if (fit !== undefined) for (const [row, heightPx] of heightsAsked(sheet, fit, fonts, undefined)) this.#automatic.set(row, heightPx);
        this.#rows = [...this.#automatic.keys()].toSorted((a, b) => a - b);
    }

    /** Counts the rows `rows` again, and no other. Answers whether any stands at another height. */
    fitRows(sheet: Sheet, fit: GridRowFit<SheetRow> | undefined, fonts: SheetFonts, rows: ReadonlySet<number>): boolean {
        if (fit === undefined || rows.size === 0) return false;
        const asked = heightsAsked(sheet, fit, fonts, rows);
        let moved = false;
        let named = false;
        for (const row of rows) {
            const before = this.#automatic.get(row);
            const now = asked.get(row);
            this.#take(row, now);
            moved ||= before !== now;
            named ||= (before === undefined) !== (now === undefined);
        }
        if (named) this.#rows = [...this.#automatic.keys()].toSorted((a, b) => a - b);
        return moved;
    }

    /** The heights of the rows the grid shows, by the grid's rows: `before` again where none of them moved. */
    shownIn(sheet: Sheet, places: SheetPlaces, before: RowHeights): RowHeights {
        const heights = RowHeights.of(this.#runs(sheet, places));
        return before.equals(heights) ? before : heights;
    }

    #take(row: number, heightPx: number | undefined): void {
        if (heightPx === undefined) this.#automatic.delete(row);
        else this.#automatic.set(row, heightPx);
    }

    // The runs set by hand and, between them, the rows as tall as their text: a height set by hand is the row's, whatever
    // its text asks for. Both rise, so one walk of the hidden rows beside them places every one.
    #runs(sheet: Sheet, places: SheetPlaces): RowHeightRun[] {
        const runs: RowHeightRun[] = [];
        const { rows: end } = sheet.workbook.size;
        const placed = risingGridRows(places);
        let at = 0;
        const automaticBefore = (before: number): void => {
            for (; at < this.#rows.length && elementAt(this.#rows, at) < before; at++) {
                const sheetRow = elementAt(this.#rows, at);
                const { row, hidden } = placed(sheetRow);
                if (!hidden) runs.push({ row, heightPx: defined(this.#automatic.get(sheetRow), 'an automatic height') });
            }
        };
        for (const { first, last, height } of sheet.rowHeights.runs) {
            if (first >= end) break;
            automaticBefore(first);
            while (at < this.#rows.length && elementAt(this.#rows, at) <= last) at++;
            const { row } = placed(first);
            const count = placed(Math.min(last + 1, end)).row - row;
            if (count > 0) runs.push({ row, count, heightPx: drawnPxOf(height) });
        }
        automaticBefore(end);
        return runs;
    }
}

/** Whether a grid's `total` rows, each as `heights` says or else `rowHeightPx` tall, are more than it can scroll
 * (ADR-0870) with `rows` of them `heightPx` tall. */
export function pastWhatScrolls(heights: RowHeights, rows: readonly RowRange[], heightPx: number, total: number, rowHeightPx: number): boolean {
    let px = total * rowHeightPx;
    for (const run of heights.runs()) {
        const { row, count = 1 } = run;
        const set = rows.reduce((sum, { start, count: many }) => sum + Math.max(0, Math.min(row + count, start + many) - Math.max(row, start)), 0);
        px += (count - set) * (run.heightPx - rowHeightPx);
    }
    for (const { count } of rows) px += count * (heightPx - rowHeightPx);
    return px > RowHeights.maxResultHeightPx;
}

/** The Sheet's rows the grid's `rows` show, in runs: those the Sheet hides among them are in none. */
export function sheetRowsOf(places: SheetPlaces, rows: readonly RowRange[]): readonly CellRange[] {
    return rows.flatMap(({ start, count }) => {
        const last = places.sheetRow(start + count - 1);
        const runs: CellRange[] = [];
        let from = places.sheetRow(start);
        for (const hidden of places.hiddenRows.runs) {
            if (hidden.last < from) continue;
            if (hidden.first > last) break;
            runs.push(CellRange.wholeRows(from, hidden.first - 1));
            from = hidden.last + 1;
        }
        runs.push(CellRange.wholeRows(from, last));
        return runs;
    });
}

/** The cells of `ranges` that hold a text with a line break typed into them and do not wrap: what typing it wraps, as Excel
 * does (ADR-0873 section 3). What a Formula gives is not typed. */
export function brokenTextsIn(sheet: Sheet, ranges: readonly CellRange[]): readonly CellRange[] {
    return ranges.flatMap(range => sheet.entryAddressesIn(range)).filter(address => {
        const constant = sheet.getEntry(address)?.constant;
        return constant?.kind === 'text' && /[\n\r]/u.test(constant.text) && !sheet.getTextPlacement(address).wrap;
    }).map(address => new CellRange(address));
}

// How tall each row asks to be, of `rows` or of every row, for those that ask for more than the Sheet's row height: for the
// lines of its wrapped texts, each in its cell's own font, and for a line of the largest font on it.
function heightsAsked(sheet: Sheet, fit: GridRowFit<SheetRow>, fonts: SheetFonts, rows: ReadonlySet<number> | undefined): Map<number, number> {
    const asked = new Map<number, number>();
    const take = (row: number, heightPx: number | undefined): void => {
        const before = asked.get(row);
        if (heightPx !== undefined && (before === undefined || heightPx > before)) asked.set(row, heightPx);
    };
    for (const [row, columns] of wrappedColumns(sheet, rows)) take(row, fit.heightOf(new SheetRow(sheet, row), columns));
    const { normalFont } = sheet.workbook;
    for (const [row, size] of sheet.largestFontSizes(rows)) take(row, fit.heightPxForFont(fonts.pxOf(size, normalFont)));
    return asked;
}

// The columns of each row that hold wrapped text, by the Sheet's row: of `rows`, or of every row.
function wrappedColumns(sheet: Sheet, rows: ReadonlySet<number> | undefined): Map<number, string[]> {
    const columns = new Map<number, string[]>();
    for (const { address } of sheet.wrappedTexts(rows)) {
        // A Merged Cell's text stands in more than its first cell, and asks for no height, as in Excel (ADR-0877 section 6).
        if (sheet.mergedCells.at(address) !== undefined) continue;
        const name = CellAddress.columnName(address.column);
        const known = columns.get(address.row);
        if (known === undefined) columns.set(address.row, [name]);
        else known.push(name);
    }
    return columns;
}

// The grid row of each of the Sheet's rows asked for in turn, which only rise, and whether the row is hidden: the first
// shown after it then. The hidden runs are walked once, however many rows are asked for.
function risingGridRows(places: SheetPlaces): (sheetRow: number) => { readonly row: number; readonly hidden: boolean } {
    const { runs } = places.hiddenRows;
    let at = 0;
    let before = 0;
    return sheetRow => {
        for (; at < runs.length; at++) {
            const { first, last } = elementAt(runs, at);
            if (last >= sheetRow) break;
            before += last - first + 1;
        }
        const run = runs[at];
        const hidden = run !== undefined && run.first <= sheetRow;
        return { row: (hidden ? run.first : sheetRow) - before, hidden };
    };
}
