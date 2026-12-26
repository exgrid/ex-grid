// What a Board's sheet view comes to in ExSheet's engine (ADR-0800): the Workbook Document it writes, the rows its
// Linked Tables take, and what tells one Workbook from another. C#'s SheetViewWorkbook.

import { decimalToNumber, jsonDoubleText, type BoardInput, type Snapshot, type SnapshotColumn } from '@ex-grid/data';
import { Culture, SheetEdit, Value, Workbook, type CellAddress, type Sheet, type WorkbookDocument } from '@ex-grid/sheet-engine';
import type { BoardReading, BoardSheetView } from './board-spec';
import { BoardSheetChange } from './board-diff';
import { defined, elementAt, unreachable } from './must';
import { highlightRules } from './sheet-highlight';
import { mergeWorkbooks, type SheetConflict } from './sheet-merge';
import { readsAsText, type SheetViewSpecReading } from './sheet-view-spec';

/** The rows of one Board Input as a sheet's Linked Table takes them (ADR-0049): each a Value for each column the input
 * declares and then computes (ADR-0802), in its order, a Blank undefined. */
export type SheetTableRows = readonly (readonly (Value | undefined)[])[];

/** A cell the user has changed since the Board wrote its sheet. */
export interface SheetCellChange {
    /** Its Sheet's name. */
    readonly sheet: string;
    /** Where it is. */
    readonly address: CellAddress;
    /** What it now holds, in the JSON a Board writes a cell in: `1300000`, `"=B4-C4"`, `"2026-12-24"`, or `null` for a cell
     * emptied. */
    readonly json: string;
}

/** The largest whole number a sheet's numbers hold, fifteen digits (ADR-0800). */
const largestWhole = 999_999_999_999_999n;
const ticksPerDay = 864_000_000_000n;
// Two days in ticks, as a Snapshot holds a date: 1900's first, which is Excel's serial 1, and its first of March.
const march1900 = 599_317_056_000_000_000n;
const january1900 = 599_266_080_000_000_000n;

/** What a sheet view writes, as the Workbook Document it is opened from: the constants, then the Formulas as typing them
 * enters them, so one over dates is shown as a date, then the formats in the order written and what is highlighted
 * by value. */
export function writtenBy(spec: SheetViewSpecReading, inputs: ReadonlyMap<string, BoardInput>, culture: Culture): WorkbookDocument {
    const { sheets, data } = spec;
    const workbook = new Workbook(culture, sheets.map(sheet => sheet.name));
    for (const name of data) workbook.declareLinkedTable(name, defined(inputs.get(name), `input '${name}'`).shape.columns.map(column => column.name));
    for (const { name, cells } of sheets) {
        const constants = cells.filter(cell => !cell.entry.isFormula);
        if (constants.length > 0) workbook.do(name, SheetEdit.setEntries(constants.map(cell => [cell.address, cell.entry] as const)));
        for (const format of new Set(constants.flatMap(cell => (cell.dateFormat === undefined ? [] : [cell.dateFormat])))) {
            workbook.do(name, SheetEdit.setNumberFormatOf(constants.filter(cell => cell.dateFormat === format).map(cell => cell.address), format));
        }
    }
    // Every Sheet's constants stand before any Formula is entered, since a Formula may read another Sheet's.
    for (const { name, cells, formats, highlight, widths, frozenRows, frozenColumns } of sheets) {
        const formulas = cells.flatMap(cell => (cell.entry.formula === undefined ? [] : [[cell.address, cell.entry.formula] as const]));
        if (formulas.length > 0) workbook.do(name, SheetEdit.enterMany(formulas));
        for (const { range, change } of formats) workbook.do(name, SheetEdit.setCellFormat([range], change));
        if (highlight.length > 0) workbook.do(name, SheetEdit.setConditionalFormats(highlightRules(highlight)));
        for (const { columns, width } of widths) workbook.do(name, SheetEdit.setColumnWidth(columns, width));
        if (frozenRows > 0 || frozenColumns > 0) workbook.freezePanes(name, frozenRows, frozenColumns);
    }
    return workbook.toDocument();
}

/** The rows of `snapshot` at `positions`, or every row given undefined, as a Linked Table of `input`'s name takes them. */
export function tableRowsOf(input: BoardInput, snapshot: Snapshot, positions: readonly number[] | undefined): SheetTableRows {
    const columns = input.shape.columns.map(column => snapshot.column(column.name));
    const count = positions === undefined ? snapshot.rowCount : positions.length;
    return Array.from({ length: count }, (_, i) => {
        const row = positions === undefined ? i : elementAt(positions, i);
        return columns.map(column => sheetValueAt(column, row));
    });
}

/** The value of `column` at `row` as a sheet holds it: a decimal as its double, a date as its serial, and one no
 * sheet number is as `#NUM!`, never another number (ADR-0800). */
export function sheetValueAt(column: SnapshotColumn, row: number): Value | undefined {
    switch (column.kind) {
        case 'text': {
            const value = column.valueAt(row);
            return value === null ? undefined : Value.fromText(value);
        }
        case 'boolean': {
            const value = column.valueAt(row);
            return value === null ? undefined : Value.fromBoolean(value);
        }
        case 'decimal': {
            const value = column.valueAt(row);
            return value === null ? undefined : Value.fromNumber(decimalToNumber(value));
        }
        case 'double': {
            const value = column.valueAt(row);
            if (value === null) return undefined;
            return Number.isFinite(value) ? Value.fromNumber(value) : Value.fromError('#NUM!');
        }
        case 'integer': {
            const value = column.valueAt(row);
            if (value === null) return undefined;
            return value > largestWhole || value < -largestWhole ? Value.fromError('#NUM!') : Value.fromNumber(Number(value));
        }
        case 'date': {
            const ticks = column.valueAt(row);
            return ticks === null ? undefined : serialOf(ticks);
        }
        default: return unreachable(column);
    }
}

// Ticks from 0001-01-01 as Excel's serial: the days, and the time of day as a fraction of one.
function serialOf(ticks: bigint): Value {
    if (ticks < january1900) return Value.fromError('#NUM!');
    // Excel's serials count 29 February 1900, a day that never was: 28 February is 59 and 1 March 61.
    const days = Number((ticks - january1900) / ticksPerDay) + (ticks < march1900 ? 1 : 2);
    return Value.fromNumber(days + Number(ticks % ticksPerDay) / Number(ticksPerDay));
}

function two(part: number): string {
    return String(part).padStart(2, '0');
}

// A serial as a Board writes a date, or undefined for one no such text says: a time finer than a second, or a day outside
// 1900 to 9999.
function isoOf(serial: number): string | undefined {
    let day = Math.floor(serial);
    let seconds = Math.round((serial - day) * 86_400);
    if (seconds === 86_400) [day, seconds] = [day + 1, 0];
    if (day < 1 || day > 2_958_465 || Math.abs(day + seconds / 86_400 - serial) > 1e-9) return undefined;
    const time = seconds === 0 && Number.isInteger(serial) ? '' : `T${two(Math.floor(seconds / 3600))}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
    // Excel's serial 60 is 29 February 1900, a day that never was.
    if (day === 60) return `1900-02-29${time}`;
    const at = new Date(Date.UTC(1899, 11, day > 60 ? 30 : 31) + day * 86_400_000);
    return `${at.getUTCFullYear()}-${two(at.getUTCMonth() + 1)}-${two(at.getUTCDate())}${time}`;
}

/**
 * Whether two Workbook Documents say the same: their Sheets, what stands on them, and their Linked Tables. The culture
 * they were written under, the Sheet shown and a width ExSheet gave a column by itself are not what anyone wrote.
 */
export function sameWorkbook(a: WorkbookDocument, b: WorkbookDocument): boolean {
    return a === b || comparable(a) === comparable(b);
}

/** The user's changes to a sheet laid over what `view` of `board` writes now, whatever culture either was written under
 * (ADR-0804), with what of them it does not hold; undefined where the user moved cells, and the Board writes the sheet
 * otherwise, so that no cell can be told. */
export function sheetOver(board: BoardReading, view: BoardSheetView, change: BoardSheetChange): { readonly change: BoardSheetChange; readonly conflicts: readonly SheetConflict[] } | undefined {
    const sent = writtenBy(view.sheet, new Map(board.inputs.map(input => [input.name, input])), Culture.invariant);
    if (sameWorkbook(change.written, sent)) return { change, conflicts: [] };
    if (change.moved) return undefined;
    const { document, conflicts } = mergeWorkbooks(change.written, change.workbook, sent);
    return { change: new BoardSheetChange(sent, document), conflicts };
}

function comparable(document: WorkbookDocument): string {
    // The document's own JSON, without what is not compared.
    const parsed: unknown = JSON.parse(document.toJson(), (key: string, value: unknown): unknown => {
        if (key === 'culture' || key === 'shown') return undefined;
        if (key === 'columnWidths' && Array.isArray(value)) {
            const set = value.filter((width: unknown) => !isAutomatic(width));
            return set.length === 0 ? undefined : set;
        }
        return value;
    });
    return JSON.stringify(parsed);
}

function isAutomatic(width: unknown): boolean {
    return typeof width === 'object' && width !== null && 'kind' in width && width.kind === 'widenedByEntry';
}

/** The cells whose Entry differs between the Workbook the Board wrote and the one the user left, in the order of the
 * Sheets and of their rows. A Sheet the user added or renamed is every cell it holds. */
export function changedCells(written: WorkbookDocument, workbook: WorkbookDocument): readonly SheetCellChange[] {
    const now = Workbook.open(workbook);
    const was = Workbook.open(written);
    return now.sheets.flatMap(sheet => {
        const before = was.find(sheet.name);
        const addresses = new Map([...sheet.entryAddresses, ...(before === undefined ? [] : before.entryAddresses)].map(address => [address.toString(), address]));
        return [...addresses.values()].toSorted((a, b) => a.compareTo(b))
            .filter(address => !sameEntry(sheet, before, address))
            .map(address => Object.freeze({ sheet: sheet.name, address, json: cellJson(sheet, address) }));
    });
}

function sameEntry(sheet: Sheet, before: Sheet | undefined, address: CellAddress): boolean {
    const [now, was] = [sheet.getEntry(address), before?.getEntry(address)];
    return now === undefined ? was === undefined : now.equals(was);
}

/** What the cell holds, in the JSON a Board writes a cell in, so that an AI told of it writes it back as it stands. */
export function cellJson(sheet: Sheet, address: CellAddress): string {
    const entry = sheet.getEntry(address);
    if (entry === undefined) return 'null';
    if (entry.formula !== undefined) return JSON.stringify(entry.formula);
    const constant = defined(entry.constant, 'a constant Entry\'s Value');
    switch (constant.kind) {
        case 'number': {
            const date = sheet.getNumberFormat(address).isDate ? isoOf(constant.number) : undefined;
            return date === undefined ? jsonDoubleText(constant.number) : JSON.stringify(date);
        }
        case 'boolean': return constant.boolean ? 'true' : 'false';
        case 'text': return readsAsText(constant.text) ? JSON.stringify(constant.text) : `{"text":${JSON.stringify(constant.text)}}`;
        // An error typed as one is a constant, which a Board has no other way to write than as a Formula of it.
        case 'error': return JSON.stringify(`=${constant.error}`);
        default: return unreachable(constant.kind);
    }
}
