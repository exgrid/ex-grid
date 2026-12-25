// ExSheet's answer to a Find step (ADR-0055) and its Replace plan (ADR-0332 §2), the counterpart of C#'s SheetFind.
// A step searches the Sheet's cells, every row of them, by the text each is shown with, a Formula's Value as shown,
// never its Entry. It follows the core's reference step clause for clause: by rows, across a row in the order of the
// request's columns, from the cell after the Focus (before it, backward), wrapping, inside the scope when there is
// one. It walks only the cells that hold an Entry, since a blank shows no text a search could match, so a Sheet of a
// million rows is searched in the time its occupied cells take. `sheetCellMatches` is the one rule a step and the
// Match Mark judge a cell by (ADR-0332 §4), so the mark never shows a match a step does not reach.

import {
    findAllPage, findMatches, replacedEntry, type GridFindAllPage, type GridFindAllRequest, type GridFindPattern, type GridFindRequest, type GridFindResult,
    type SelectionRange,
} from '@ex-grid/core';
import { CellAddress, Sheet } from '@ex-grid/sheet-engine';
import { SheetPlaces } from './sheet-places';
import { shownTextOf } from './sheet-row';

/** One step over `sheet`, or not found; its rows are the grid's, so a row the Sheet hides is not searched (ADR-0731). */
export function sheetFindStep(sheet: Sheet, request: GridFindRequest, places: SheetPlaces = SheetPlaces.of(sheet)): GridFindResult {
    if (request.text === '' || request.columns.length === 0) return { found: false };
    const positions = positionsOf(request.columns);
    const columnCount = request.columns.length;
    const total = Sheet.rowCount * columnCount;
    const from = request.from;
    // The ordinal of the cell `from` names, in row-major order of the request's columns: the walk starts one step
    // past it and ends on it, as the reference's does.
    const start = from !== undefined && from.row >= 0 && from.row < Sheet.rowCount && from.column >= 0 && from.column < columnCount
        ? (from.row * columnCount) + from.column
        : request.backward ? 0 : total - 1;
    let best = Number.POSITIVE_INFINITY;
    let found: GridFindResult = { found: false };
    for (const address of sheet.entryAddresses) {
        const position = positions.get(address.column);
        const row = places.gridRow(address.row);
        if (position === undefined || row === undefined) continue;
        if (request.scope !== undefined && !inScope(request.scope, row, position)) continue;
        const ordinal = (row * columnCount) + position;
        // How many steps the walk takes to reach this cell: 1 for the cell after `from`, and the most, the whole
        // Sheet, for `from`'s own cell, which is considered last.
        const walked = (((request.backward ? start - ordinal : ordinal - start) % total) + total) % total;
        const distance = walked === 0 ? total : walked;
        if (distance >= best || !sheetCellMatches(sheet, address, request)) continue;
        best = distance;
        found = { found: true, row, column: columnName(request.columns, position) };
    }
    return found;
}

/**
 * One page of a Find All over `sheet` (ADR-0470 §2, §7), answered under `rowSequenceVersion`: every cell a step over
 * it would stop on, in the order a forward walk from A1 meets them, by rows and across a row in the request's column
 * order, inside the scope when there is one. Like a step it walks only the cells that hold an Entry, and the page
 * reads each one's text as it is shown now.
 */
export function sheetFindAll(sheet: Sheet, request: GridFindAllRequest, rowSequenceVersion: number, places: SheetPlaces = SheetPlaces.of(sheet)): GridFindAllPage {
    const { start, count } = request;
    if (!Number.isInteger(start) || start < 0) throw new RangeError(`A Find All page starts at an entry at or after 0, not ${String(start)}.`);
    if (!Number.isInteger(count) || count < 1) throw new RangeError(`A Find All page asks for 1 entry or more, not ${String(count)}.`);
    const positions = positionsOf(request.columns);
    const columnCount = request.columns.length;
    const ordinals: number[] = [];
    if (request.text !== '') {
        for (const address of sheet.entryAddresses) {
            const position = positions.get(address.column);
            const row = places.gridRow(address.row);
            if (position === undefined || row === undefined) continue;
            if (request.scope !== undefined && !inScope(request.scope, row, position)) continue;
            if (sheetCellMatches(sheet, address, request)) ordinals.push((row * columnCount) + position);
        }
    }
    // By rows and across a row in the request's order, which need not be the Sheet's own order of its columns.
    ordinals.sort((a, b) => a - b);
    const matches = ordinals.slice(start, start + count).map(ordinal => {
        const row = Math.floor(ordinal / columnCount);
        const position = ordinal % columnCount;
        const column = columnName(request.columns, position);
        const sheetColumn = CellAddress.tryParseColumn(column);
        if (sheetColumn === undefined) throw new Error(`Internal: '${column}' names no Sheet column.`);
        return { row, column, text: shownTextOf(sheet, new CellAddress(places.sheetRow(row), sheetColumn)) };
    });
    return findAllPage(ordinals.length, matches, rowSequenceVersion);
}

/**
 * Every cell of every Sheet of `sheets` that matches `pattern` (ADR-0470 §7), Excel's Find All Within: Workbook: in tab
 * order from the first Sheet, each Sheet by rows and across a row from column A. Held as each match's Sheet and the
 * cell's ordinal in row-major order, so millions of matches hold no object each; the Selection is no scope here, as it
 * is none for a step over the Workbook.
 */
export class SheetWorkbookMatches {
    readonly #sheets: readonly Sheet[];
    readonly #sheetOf: readonly number[];
    readonly #ordinals: readonly number[];

    constructor(sheets: readonly Sheet[], pattern: GridFindPattern) {
        const sheetOf: number[] = [];
        const ordinals: number[] = [];
        if (pattern.text !== '') {
            sheets.forEach((sheet, index) => {
                const found: number[] = [];
                // A cell the Sheet hides is not listed, as a step does not stop on it (ADR-0731; asked of Excel).
                const places = SheetPlaces.of(sheet);
                for (const address of sheet.entryAddresses) {
                    if (places.position(address) === undefined) continue;
                    if (sheetCellMatches(sheet, address, pattern)) found.push((address.row * Sheet.columnCount) + address.column);
                }
                found.sort((a, b) => a - b);
                for (const ordinal of found) {
                    sheetOf.push(index);
                    ordinals.push(ordinal);
                }
            });
        }
        this.#sheets = sheets;
        this.#sheetOf = sheetOf;
        this.#ordinals = ordinals;
    }

    /** How many cells match. */
    get count(): number {
        return this.#ordinals.length;
    }

    /** Match `index`: its Sheet and its cell. */
    at(index: number): { readonly sheet: Sheet; readonly address: CellAddress } {
        const sheetIndex = this.#sheetOf[index];
        const ordinal = this.#ordinals[index];
        const sheet = sheetIndex === undefined ? undefined : this.#sheets[sheetIndex];
        if (sheet === undefined || ordinal === undefined) throw new RangeError(`The Workbook's Find All holds ${String(this.count)} matches, not one at ${String(index)}.`);
        return { sheet, address: new CellAddress(Math.floor(ordinal / Sheet.columnCount), ordinal % Sheet.columnCount) };
    }
}

/** Where a step over the Workbook found its match: the Sheet, the row and the column's place among the request's
 * columns. */
export interface SheetWorkbookMatch {
    readonly sheet: Sheet;
    readonly row: number;
    readonly position: number;
}

/**
 * One step over every Sheet of `sheets` (ADR-0331 §8, ADR-0332 §5), as Excel's Within: Workbook steps, C#'s
 * StepWorkbook: from the cell after the Focus to the end of `shown` (before it to its start, backward), then each
 * other Sheet whole in tab order (the reverse, backward), wrapping past the last, and then `shown` again up to the
 * Focus, which is considered last. Each Sheet is walked by rows across the request's columns, as a step over one is.
 * The Selection is no scope here. Answers `undefined` when nothing matches anywhere.
 */
export function sheetFindStepWorkbook(sheets: readonly Sheet[], shown: Sheet, request: GridFindRequest): SheetWorkbookMatch | undefined {
    if (request.text === '' || request.columns.length === 0) return undefined;
    const positions = positionsOf(request.columns);
    const columnCount = request.columns.length;
    const total = Sheet.rowCount * Sheet.columnCount;
    const { backward, from } = request;
    const start = from !== undefined && from.row >= 0 && from.row < Sheet.rowCount && from.column >= 0 && from.column < columnCount
        ? (from.row * Sheet.columnCount) + from.column
        : backward ? total : -1;
    const nearest = (sheet: Sheet, admit: (ordinal: number) => boolean): SheetWorkbookMatch | undefined => {
        let best = backward ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY;
        let found: SheetWorkbookMatch | undefined;
        // Each Sheet's cells where its own grid shows them, so a row or a column it hides is not searched, and a match
        // on another Sheet is placed among that Sheet's columns (ADR-0731). On the Sheet shown, the request's columns
        // are the grid's, so a position is a grid column there.
        const places = SheetPlaces.of(sheet);
        for (const address of sheet.entryAddresses) {
            const row = places.gridRow(address.row);
            const column = places.gridColumn(address.column);
            if (row === undefined || column === undefined || (sheet === shown && !positions.has(address.column))) continue;
            const ordinal = (row * Sheet.columnCount) + column;
            if ((backward ? ordinal <= best : ordinal >= best) || !admit(ordinal) || !sheetCellMatches(sheet, address, request)) continue;
            best = ordinal;
            found = { sheet, row, position: column };
        }
        return found;
    };
    // The Sheet shown, past the Focus.
    const here = nearest(shown, ordinal => backward ? ordinal < start : ordinal > start);
    if (here !== undefined) return here;
    // Every other Sheet whole, in tab order from the one shown, wrapping.
    const at = sheets.indexOf(shown);
    if (at < 0) throw new Error('Internal: the Sheet shown is not one of the Workbook\'s.');
    for (let k = 1; k < sheets.length; k++) {
        const sheet = sheets[(((at + (backward ? -k : k)) % sheets.length) + sheets.length) % sheets.length];
        if (sheet === undefined) throw new Error('Internal: a Sheet index fell outside the Workbook.');
        const there = nearest(sheet, () => true);
        if (there !== undefined) return there;
    }
    // The Sheet shown again, up to the Focus, which is considered last.
    return nearest(shown, ordinal => backward ? ordinal >= start : ordinal <= start);
}

/** Whether the cell at `address` matches `pattern` as a step finds it: a cell that holds an Entry, whose shown text
 * matches by the core's rule. The Match Mark judges the painted cells by it (ADR-0332 §4), handing the text the row
 * already holds as `shown`. */
export function sheetCellMatches(sheet: Sheet, address: CellAddress, pattern: GridFindPattern, shown?: string): boolean {
    return sheet.getEntry(address) !== undefined && findMatches(shown ?? shownTextOf(sheet, address), pattern);
}

/** One cell a Replace All writes: its address and the text it is entered with. */
export interface SheetReplaceWrite {
    readonly address: CellAddress;
    readonly text: string;
}

/** One cell a Replace All cannot write, and why; `position` is its column's place among the request's columns. */
export interface SheetReplaceRefusal {
    readonly address: CellAddress;
    readonly position: number;
    readonly reason: string;
}

/** What a Replace All writes, or the cells that refuse it all. */
export interface SheetReplacePlan {
    readonly writes: readonly SheetReplaceWrite[];
    readonly refused: readonly SheetReplaceRefusal[];
}

/**
 * What a Replace All writes over `sheet` (ADR-0332 §2): every cell whose Entry, the text the Cell Editor opens with,
 * matches `pattern`, with the match replaced, by rows; inside `scope` and the columns `positions` names. A replaced
 * text that is a Formula the engine cannot read is refused with the reason `judge` gives, as a typed one is: then
 * nothing may be written, and every such cell is named.
 */
export function planSheetReplace(
    sheet: Sheet, pattern: GridFindPattern, replacement: string, positions: ReadonlyMap<number, number>,
    scope: readonly SelectionRange[] | undefined, judge: (address: CellAddress, text: string) => string | undefined, places: SheetPlaces = SheetPlaces.of(sheet),
): SheetReplacePlan {
    const writes: SheetReplaceWrite[] = [];
    const refused: SheetReplaceRefusal[] = [];
    if (pattern.text === '') return { writes, refused };
    // In row-major order, as the engine gives them.
    for (const address of sheet.entryAddresses) {
        const position = positions.get(address.column);
        // A row the Sheet hides is not searched, so not replaced (ADR-0731).
        const row = places.gridRow(address.row);
        if (position === undefined || row === undefined) continue;
        if (scope !== undefined && !inScope(scope, row, position)) continue;
        const text = replacedEntry(sheet.getEntryText(address), pattern, replacement);
        if (text === undefined) continue;
        const reason = judge(address, text);
        if (reason === undefined) writes.push({ address, text });
        else refused.push({ address, position, reason });
    }
    return { writes, refused };
}

/** One cell a Replace All over the Workbook writes, or refuses, on the Sheet it lies on. */
export interface SheetWorkbookReplaceCell {
    readonly sheet: Sheet;
    readonly address: CellAddress;
    readonly text: string;
}

/** What a Replace All over the Workbook writes, or the cells that refuse it all, with the reason each gives. */
export interface SheetWorkbookReplacePlan {
    readonly writes: readonly SheetWorkbookReplaceCell[];
    readonly refused: readonly (SheetWorkbookReplaceCell & { readonly reason: string })[];
}

/**
 * What a Replace All over every Sheet of `sheets` writes (ADR-0332 §5), C#'s PlanReplace over the Workbook: every
 * cell of every column whose Entry matches `pattern`, with the match replaced, in the order of the Sheets and then
 * by rows. A replaced text that is a Formula the engine cannot read is refused with the reason `judge` gives: then
 * nothing may be written, and every such cell is named. A cell its Sheet does not show is not reached, as a step and
 * the list pass over it (ADR-0731 section 4): nothing is changed where nobody can see it.
 */
export function planWorkbookReplace(
    sheets: readonly Sheet[], pattern: GridFindPattern, replacement: string, judge: (sheet: Sheet, address: CellAddress, text: string) => string | undefined,
): SheetWorkbookReplacePlan {
    const writes: SheetWorkbookReplaceCell[] = [];
    const refused: (SheetWorkbookReplaceCell & { readonly reason: string })[] = [];
    if (pattern.text === '') return { writes, refused };
    for (const sheet of sheets) {
        const places = SheetPlaces.of(sheet);
        // In row-major order, as the engine gives them.
        for (const address of sheet.entryAddresses) {
            if (places.position(address) === undefined) continue;
            const text = replacedEntry(sheet.getEntryText(address), pattern, replacement);
            if (text === undefined) continue;
            const reason = judge(sheet, address, text);
            if (reason === undefined) writes.push({ sheet, address, text });
            else refused.push({ sheet, address, text, reason });
        }
    }
    return { writes, refused };
}

/** Where each Sheet column stands among `columns`; a column they do not name is not searched. */
export function positionsOf(columns: readonly string[]): ReadonlyMap<number, number> {
    const positions = new Map<number, number>();
    columns.forEach((name, i) => {
        const column = CellAddress.tryParseColumn(name);
        if (column !== undefined) positions.set(column, i);
    });
    return positions;
}

function columnName(columns: readonly string[], position: number): string {
    const name = columns[position];
    if (name === undefined) throw new Error(`Internal: no column stands at ${String(position)} of the request.`);
    return name;
}

function inScope(scope: readonly SelectionRange[], row: number, column: number): boolean {
    return scope.some(range => row >= range.topRow && row < range.topRow + range.rowCount
        && column >= range.leftColumn && column < range.leftColumn + range.columnCount);
}
