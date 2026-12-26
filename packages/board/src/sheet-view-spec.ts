// A Board's sheet view read (ADR-0800): C#'s SheetViewSpec. What an AI writes, cells by address, formats, widths and
// Frozen Panes, read against the declarations of the Board Inputs its Formulas read by name, every refusal naming its
// path in the words C# uses, so the shared cases of tests/cases/board/ hold both readers to one text.

import { foldCase } from '@ex-grid/core';
import { BoardRefusedError, isJsonArray, isJsonObject, jsonMember, jsonMemberNames, JsonNumber, type DataShape, type JsonObject, type JsonValue } from '@ex-grid/data';
import {
    BorderChange, BorderLine, CellAddress, CellColour, CellFill, CellFormatChange, CellRange, Culture, Entry, FormulaSyntaxError, formulaReferences,
    NumberFormat, serialFromDate, Sheet, Value, Workbook, type BorderChangeParts, type BorderLineStyle, type CellFormatChangeParts, type HorizontalAlignment,
} from '@ex-grid/sheet-engine';
import { members } from './json-members';
import { elementAt } from './must';
import { readSheetHighlight, type SheetSpecHighlight } from './sheet-highlight';

/** A sheet view's spec read (ADR-0800): the inputs its Formulas read by name, and its Sheets. */
export interface SheetViewSpecReading {
    /** The Board Inputs the sheet reads, each a Linked Table of the input's name. */
    readonly data: readonly string[];
    /** The Sheets, in the order their tabs stand; the first is the one shown. */
    readonly sheets: readonly SheetSpec[];
}

/** One Sheet a sheet view writes (ADR-0800). */
export interface SheetSpec {
    /** Its name, on its tab and in a Reference to it. */
    readonly name: string;
    /** Its Entries, in the order written, each cell once. */
    readonly cells: readonly SheetSpecCell[];
    /** Its formats, in the order they are applied. */
    readonly formats: readonly SheetSpecFormat[];
    /** What it highlights by value, in the order written, each a Conditional Format of the Sheet (ADR-0896). */
    readonly highlight: readonly SheetSpecHighlight[];
    /** The widths written, in Excel's characters, each on the whole columns of its range. */
    readonly widths: readonly SheetSpecWidth[];
    /** How many leading rows are frozen. */
    readonly frozenRows: number;
    /** How many leading columns are frozen. */
    readonly frozenColumns: number;
}

/** One cell a sheet view writes. */
export interface SheetSpecCell {
    /** Where it is. */
    readonly address: CellAddress;
    /** What it holds. */
    readonly entry: Entry;
    /** The Number Format a date is shown under, unless `formats` sets another; undefined for anything else. */
    readonly dateFormat: NumberFormat | undefined;
}

/** A format a sheet view sets on a range. */
export interface SheetSpecFormat {
    /** The cells, whole columns or whole rows. */
    readonly range: CellRange;
    /** What it sets; every other part is left as it is. */
    readonly change: CellFormatChange;
}

/** A width a sheet view sets on whole columns. */
export interface SheetSpecWidth {
    /** The whole columns. */
    readonly columns: CellRange;
    /** The width, in Excel's characters. */
    readonly width: number;
}

/** The most cells a sheet view writes on one Sheet. */
export const sheetSpecMostCells = 100_000;

const specKeys = ['data', 'sheets'];
const sheetKeys = ['name', 'cells', 'formats', 'highlight', 'widths', 'frozen'];
const textKeys = ['text'];
const frozenKeys = ['rows', 'columns'];
const formatKeys = ['range', 'number', 'align', 'bold', 'italic', 'underline', 'strikethrough', 'colour', 'fill', 'borders'];
const alignments: readonly HorizontalAlignment[] = ['general', 'left', 'center', 'right'];
const emphases = ['bold', 'italic', 'underline', 'strikethrough'] as const;
const edges = ['top', 'bottom', 'left', 'right', 'insideHorizontal', 'insideVertical'] as const;
const lineStyles: readonly BorderLineStyle[] = ['thin', 'medium', 'thick', 'double', 'dotted', 'dashed'];

// Parsed where one is read, not as the module loads: Blazor's script has the engine only once a Board holds a sheet (ADR-0803).
const isoDate = 'yyyy-mm-dd';
const isoDateTime = 'yyyy-mm-dd hh:mm';
const isoDateTimeSeconds = 'yyyy-mm-dd hh:mm:ss';

type Shapes = (name: string) => DataShape | undefined;

/** What a Formula of one Sheet may name: the Sheets the view writes, and the inputs its `data` lists. */
interface Scope {
    readonly sheet: string;
    readonly sheets: readonly string[];
    readonly data: readonly string[];
    readonly inputs: Shapes;
}

/**
 * Reads `spec`, standing at `path` in a Board (`views[0].sheet`), taking each input's shape from `inputs`, which answers
 * undefined for an input the Board does not declare. What it refuses, with a {@link @ex-grid/data#BoardRefusedError}
 * naming the path, is ADR-0800's list.
 */
export function readSheetViewSpec(spec: JsonValue, inputs: Shapes, path: string): SheetViewSpecReading {
    if (!isJsonObject(spec)) throw new BoardRefusedError(path, "A sheet's spec is an object.");
    members(spec, specKeys, path, "A sheet's spec");
    const data = readData(jsonMember(spec, 'data'), inputs, `${path}.data`);
    const list = jsonMember(spec, 'sheets');
    if (!isJsonArray(list) || list.length === 0) throw new BoardRefusedError(`${path}.sheets`, "A sheet view lists its Sheets in 'sheets', one at least.");
    // Every Sheet's name before any cell, since a Formula of one may read a Sheet written after it.
    const names: string[] = [];
    const written = list.map((sheet, i) => {
        const at = `${path}.sheets[${i}]`;
        if (!isJsonObject(sheet)) throw new BoardRefusedError(at, 'A Sheet is an object.');
        members(sheet, sheetKeys, at, 'A Sheet');
        const name = jsonMember(sheet, 'name');
        if (typeof name !== 'string') throw new BoardRefusedError(`${at}.name`, "A Sheet has a name, in 'name'.");
        if (!Sheet.isValidName(name)) {
            throw new BoardRefusedError(`${at}.name`, `'${name}' is not a name a Sheet can have: 1 to 31 characters, none of : \\ / ? * [ ] among them, no ' at either end, and not History.`);
        }
        if (names.some(other => sameName(other, name))) throw new BoardRefusedError(`${at}.name`, `Two Sheets are named '${name}'.`);
        names.push(name);
        return { sheet, name, at };
    });
    const sheets = written.map(({ sheet, name, at }): SheetSpec => {
        const [frozenRows, frozenColumns] = readFrozen(jsonMember(sheet, 'frozen'), `${at}.frozen`);
        const scope: Scope = { sheet: name, sheets: names, data, inputs };
        return Object.freeze({
            name,
            cells: readCells(jsonMember(sheet, 'cells'), scope, `${at}.cells`),
            formats: readFormats(jsonMember(sheet, 'formats'), `${at}.formats`),
            highlight: readSheetHighlight(jsonMember(sheet, 'highlight'), name, `${at}.highlight`, {
                rangeOf,
                formulaOf: (text, where) => {
                    const entry = formulaOf(text, where);
                    checkFormula(entry, scope, where);
                    return entry;
                },
            }),
            widths: readWidths(jsonMember(sheet, 'widths'), `${at}.widths`),
            frozenRows, frozenColumns,
        });
    });
    return Object.freeze({ data, sheets: Object.freeze(sheets) });
}

// ---- The inputs read ----

function readData(list: JsonValue | undefined, inputs: Shapes, path: string): readonly string[] {
    if (list === undefined) return Object.freeze([]);
    if (!isJsonArray(list)) throw new BoardRefusedError(path, "A sheet lists the inputs its Formulas read in 'data'.");
    const data: string[] = [];
    list.forEach((name, i) => {
        const at = `${path}[${i}]`;
        if (typeof name !== 'string' || name === '') throw new BoardRefusedError(at, 'An input is named by text.');
        const shape = inputs(name);
        if (shape === undefined) throw new BoardRefusedError(at, `The sheet reads input '${name}', which the Board does not declare.`);
        if (data.includes(name)) throw new BoardRefusedError(at, `Input '${name}' is named twice.`);
        // A Formula reads a table and its columns without regard to case, as Excel does.
        const alike = data.find(other => sameName(other, name));
        if (alike !== undefined) throw new BoardRefusedError(at, `Inputs '${alike}' and '${name}' differ only in case, and a Formula reads a table without regard to it.`);
        if (!isTableName(name)) {
            throw new BoardRefusedError(at, `Input '${name}' is not named as a table a Formula can read: a letter or _ first, then letters, digits, _ and ., and not a cell's address.`);
        }
        const columns = shape.columns.map(column => column.name);
        columns.forEach((column, c) => {
            const twin = columns.slice(0, c).find(other => sameName(other, column));
            if (twin !== undefined) {
                throw new BoardRefusedError(at, `Input '${name}' declares columns '${twin}' and '${column}', which differ only in case, and a Formula reads a column without regard to it.`);
            }
        });
        data.push(name);
    });
    return Object.freeze(data);
}

// Whether `name` is one a Linked Table can have: the engine's own check, asked of a Workbook of no Entry.
function isTableName(name: string): boolean {
    try {
        new Workbook(Culture.invariant).declareLinkedTable(name, ['x']);
        return true;
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a name the engine refuses is the answer asked for; anything else is rethrown
        if (error instanceof RangeError) return false;
        throw error;
    }
}

function sameName(a: string, b: string): boolean {
    return foldCase(a) === foldCase(b);
}

// ---- The cells ----

function readCells(cells: JsonValue | undefined, scope: Scope, path: string): readonly SheetSpecCell[] {
    if (!isJsonObject(cells)) throw new BoardRefusedError(path, "A Sheet writes its cells by address in 'cells', an object.");
    const written = new Map<string, { readonly by: string; readonly cell: SheetSpecCell }>();
    const check = (entry: Entry, at: string): void => { checkFormula(entry, scope, at); };
    for (const key of jsonMemberNames(cells)) {
        const at = `${path}.${key}`;
        const range = rangeOf(key, at);
        const value = member(cells, key);
        const write = (address: CellAddress, held: SheetSpecCell | undefined): void => {
            if (held === undefined) return;
            const name = address.toString();
            const before = written.get(name);
            if (before !== undefined) throw new BoardRefusedError(at, `'${key}' writes cell ${name}, which '${before.by}' writes too; each cell is written once.`);
            if (written.size === sheetSpecMostCells) throw new BoardRefusedError(at, `A Board writes at most ${String(sheetSpecMostCells)} cells on one Sheet.`);
            written.set(name, { by: key, cell: held });
        };
        if (isJsonArray(value)) {
            readBlock(value, range, at, (address, held, where) => { write(address, cellOf(address, held, where, check)); });
            continue;
        }
        if (range.isWholeColumns || range.isWholeRows) throw new BoardRefusedError(at, `'${key}' is whole columns or rows; cells are written by a range that ends, such as A1:A20.`);
        if (range.cellCount > sheetSpecMostCells) throw new BoardRefusedError(at, `A Board writes at most ${String(sheetSpecMostCells)} cells on one Sheet.`);
        const first = cellOf(range.first, value, at, check);
        if (first === undefined) throw new BoardRefusedError(at, `'${key}' is given null; a cell left empty is not written.`);
        // As Ctrl+Enter writes a selection: the Entry as it stands in the first cell, its relative References moved in the
        // others.
        for (const address of range.cells()) {
            const entry = first.entry.movedBy(address.row - range.first.row, address.column - range.first.column);
            write(address, Object.freeze({ address, entry, dateFormat: first.dateFormat }));
        }
    }
    return Object.freeze([...written.values()].map(one => one.cell));
}

function readBlock(rows: readonly JsonValue[], range: CellRange, path: string, write: (address: CellAddress, value: JsonValue, path: string) => void): void {
    if (rows.length === 0) throw new BoardRefusedError(path, 'A block is an array of rows, each an array of cells.');
    const { first } = range;
    const shaped = range.cellCount > 1;
    if (shaped && rows.length !== range.rowCount) {
        throw new BoardRefusedError(path, `The block has ${String(rows.length)} rows, and ${range.toString()} has ${String(range.rowCount)}; name its first cell alone, ${first.toString()}, to let it take what it needs.`);
    }
    rows.forEach((row, r) => {
        const at = `${path}[${r}]`;
        if (!isJsonArray(row)) throw new BoardRefusedError(at, 'A row of a block is an array of cells.');
        if (shaped && row.length !== range.columnCount) {
            throw new BoardRefusedError(at, `The row has ${String(row.length)} cells, and ${range.toString()} has ${String(range.columnCount)} columns; name the block's first cell alone, ${first.toString()}, to let it take what it needs.`);
        }
        row.forEach((value, c) => {
            const [line, column] = [first.row + r, first.column + c];
            if (line >= Sheet.rowCount || column >= Sheet.columnCount) throw new BoardRefusedError(`${at}[${c}]`, 'The block runs past the edge of the Sheet.');
            write(new CellAddress(line, column), value, `${at}[${c}]`);
        });
    });
}

// Text that a reader of the sheet would take for a number and a total would pass over (ADR-0800).
const numberLike = /^[\p{Zs}\t\r\n]*(?:\(\p{Zs}*)?[-+]?\p{Zs}*[$€£¥]?\p{Zs}*[-+]?(?:[0-9][0-9,]*(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][-+]?[0-9]+)?\p{Zs}*%?\p{Zs}*\)?[\p{Zs}\t\r\n]*$/u;
const isoText = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/u;

/** Whether a Board's cell holding `text` holds it as text: no Formula, no date and nothing that reads as a number. */
export function readsAsText(text: string): boolean {
    return !text.startsWith('=') && !isoText.test(text) && !numberLike.test(text);
}

// What one cell holds, by JSON's type; undefined for null, a cell left empty.
function cellOf(address: CellAddress, value: JsonValue, path: string, check: (entry: Entry, path: string) => void): SheetSpecCell | undefined {
    const constant = (held: Value, dateFormat?: NumberFormat): SheetSpecCell => Object.freeze({ address, entry: Entry.fromValue(held), dateFormat });
    if (value === null) return undefined;
    if (typeof value === 'boolean') return constant(Value.fromBoolean(value));
    if (value instanceof JsonNumber) return constant(Value.fromNumber(numberOf(value, path)));
    if (isJsonObject(value)) {
        members(value, textKeys, path, "A cell's object");
        const text = jsonMember(value, 'text');
        if (typeof text !== 'string') throw new BoardRefusedError(path, 'A cell\'s object is {"text": "…"}, text whatever it looks like.');
        return constant(Value.fromText(text));
    }
    if (typeof value !== 'string') throw new BoardRefusedError(path, 'A cell is a number, text, a boolean, or null; an array of rows is a block, written at its first cell\'s address.');
    if (value.startsWith('=')) {
        const entry = formulaOf(value, path);
        check(entry, path);
        return Object.freeze({ address, entry, dateFormat: undefined });
    }
    const date = isoText.exec(value);
    if (date !== null) {
        const [year, month, day, hour, minute, second] = date.slice(1).map((part: string | undefined) => (part === undefined ? undefined : Number(part)));
        const serial = serialFromDate(partOf(year), partOf(month), partOf(day));
        const timed = hour !== undefined;
        const seconds = timed ? hour * 3600 + partOf(minute) * 60 + (second === undefined ? 0 : second) : 0;
        if (serial === undefined || (timed && (hour > 23 || partOf(minute) > 59 || (second !== undefined && second > 59)))) {
            throw new BoardRefusedError(path, `'${value}' is not a date a sheet holds, 1900-01-01 to 9999-12-31; write {"text": "${value}"} for the text itself.`);
        }
        return constant(Value.fromNumber(serial + seconds / 86400), NumberFormat.parse(!timed ? isoDate : second === undefined ? isoDateTime : isoDateTimeSeconds));
    }
    if (numberLike.test(value)) {
        throw new BoardRefusedError(path, `'${value}' is text that reads as a number, which a total would pass over: write the number itself, or {"text": "${value}"} for text.`);
    }
    return constant(Value.fromText(value));
}

function partOf(part: number | undefined): number {
    if (part === undefined) throw new Error('Internal: a date read holds every part its pattern asks.');
    return part;
}

// A number as a sheet holds it, or refused where it holds more digits than a sheet's numbers do (ADR-0800).
function numberOf(value: JsonNumber, path: string): number {
    const mantissa = value.raw.replace(/[eE].*$/u, '').replace(/[-.]/gu, '').replace(/^0+/u, '').replace(/0+$/u, '');
    if (mantissa.length > 15) throw new BoardRefusedError(path, `${value.raw} has more than fifteen digits, which a sheet's numbers do not hold; write {"text": "${value.raw}"} for an id.`);
    const number = value.double;
    if (!Number.isFinite(number)) throw new BoardRefusedError(path, `${value.raw} is past the largest number a sheet holds.`);
    return number;
}

function formulaOf(text: string, path: string): Entry {
    let entry: Entry | undefined;
    try {
        entry = Entry.parse(text, Culture.invariant);
    } catch (error) {
        if (!(error instanceof FormulaSyntaxError)) throw error;
        throw new BoardRefusedError(path, `The Formula ${text} cannot be read: ${error.message}`, { cause: error });
    }
    if (entry === undefined) throw new Error('Internal: a Formula was read as no Entry.');
    return entry;
}

// Whatever the data, a Formula naming what is not there answers #NAME? or #REF!: refused now, by what it names.
function checkFormula(entry: Entry, { sheet, sheets, data, inputs }: Scope, path: string): void {
    const formula = entry.formula;
    if (formula === undefined) return;
    const [unknown] = entry.undeclaredFunctions;
    if (unknown !== undefined) throw new BoardRefusedError(path, `The Formula ${formula} calls ${unknown}, which ExSheet does not have.`);
    const [unbound] = entry.unboundNames;
    if (unbound !== undefined) {
        const table = data.find(name => sameName(name, unbound));
        if (table === undefined) throw new BoardRefusedError(path, `The Formula ${formula} reads '${unbound}', which names nothing; text is written in double quotes.`);
        throw new BoardRefusedError(path, `The Formula ${formula} reads '${unbound}' whole; a Formula reads one column of an input, such as ${table}[${firstColumn(table, inputs)}].`);
    }
    const missing = entry.sheetNames.find(name => !sheets.some(other => sameName(other, name)));
    if (missing !== undefined) throw new BoardRefusedError(path, `The Formula ${formula} reads Sheet '${missing}', which the view does not write.`);
    for (const reference of formulaReferences(formula, sheet)) {
        const read = reference.linkedColumn;
        if (read === undefined) continue;
        const table = data.find(name => sameName(name, read.table));
        if (table === undefined) {
            throw new BoardRefusedError(path, `The Formula ${formula} reads '${read.table}', which the sheet's 'data' does not name.`);
        }
        const shape = shapeOf(table, inputs);
        if (!shape.columns.some(column => sameName(column.name, read.column))) {
            throw new BoardRefusedError(path, `The Formula ${formula} reads column '${read.column}', which input '${table}' does not declare.`);
        }
    }
}

function shapeOf(name: string, inputs: Shapes): DataShape {
    const shape = inputs(name);
    if (shape === undefined) throw new Error(`Internal: input '${name}' was checked and is missing.`);
    return shape;
}

function firstColumn(name: string, inputs: Shapes): string {
    return elementAt(shapeOf(name, inputs).columns, 0).name;
}

// ---- The formats, the widths and the Frozen Panes ----

function readFormats(list: JsonValue | undefined, path: string): readonly SheetSpecFormat[] {
    if (list === undefined) return Object.freeze([]);
    if (!isJsonArray(list)) throw new BoardRefusedError(path, "A Sheet lists its formats, in the order they are applied, in 'formats'.");
    return Object.freeze(list.map((format, i): SheetSpecFormat => {
        const at = `${path}[${i}]`;
        if (!isJsonObject(format)) throw new BoardRefusedError(at, 'A format is an object.');
        members(format, formatKeys, at, 'A format');
        const written = jsonMember(format, 'range');
        if (typeof written !== 'string') throw new BoardRefusedError(`${at}.range`, "A format names the cells it is set on in 'range', such as A3:D3, or B:D for whole columns.");
        const range = rangeOf(written, `${at}.range`);
        const parts: Partial<Record<keyof CellFormatChangeParts, unknown>> & CellFormatChangeParts = {
            ...numberFormatOf(format, at), ...alignmentOf(format, at),
            ...Object.fromEntries(emphases.flatMap(name => {
                const value = jsonMember(format, name);
                if (value === undefined) return [];
                if (typeof value !== 'boolean') throw new BoardRefusedError(`${at}.${name}`, `'${name}' is true or false.`);
                return [[name, value]];
            })),
            ...colourOf(format, 'colour', at, colour => ({ fontColour: colour })),
            ...colourOf(format, 'fill', at, colour => ({ fill: CellFill.solid(colour) })),
            ...bordersOf(format, at),
        };
        if (Object.keys(parts).length === 0) throw new BoardRefusedError(at, 'The format sets nothing on its cells.');
        return Object.freeze({ range, change: new CellFormatChange(parts) });
    }));
}

function numberFormatOf(format: JsonObject, path: string): CellFormatChangeParts {
    const code = jsonMember(format, 'number');
    if (code === undefined) return {};
    if (typeof code !== 'string') throw new BoardRefusedError(`${path}.number`, "A number format is an Excel format code, such as '#,##0.00'.");
    const reading = NumberFormat.tryParse(code);
    if (reading.format === undefined) throw new BoardRefusedError(`${path}.number`, `The number format '${code}' is not supported: ${reading.reason}`);
    return { numberFormat: reading.format };
}

function alignmentOf(format: JsonObject, path: string): CellFormatChangeParts {
    const align = jsonMember(format, 'align');
    if (align === undefined) return {};
    const alignment = alignments.find(one => one === align);
    if (alignment === undefined) throw new BoardRefusedError(`${path}.align`, `'align' is one of ${alignments.join(', ')}.`);
    return { alignment };
}

function colourOf(format: JsonObject, name: string, path: string, part: (colour: CellColour) => CellFormatChangeParts): CellFormatChangeParts {
    const text = jsonMember(format, name);
    if (text === undefined) return {};
    if (typeof text !== 'string' || !/^#[0-9A-Fa-f]{6}$/u.test(text)) throw new BoardRefusedError(`${path}.${name}`, `'${name}' is a colour written #RRGGBB.`);
    return part(CellColour.fromRgb(Number.parseInt(text.slice(1), 16)));
}

function bordersOf(format: JsonObject, path: string): CellFormatChangeParts {
    const borders = jsonMember(format, 'borders');
    if (borders === undefined) return {};
    const at = `${path}.borders`;
    if (!isJsonObject(borders)) throw new BoardRefusedError(at, `'borders' is an object of the edges to draw, of ${edges.join(', ')}.`);
    members(borders, edges, at, "'borders'");
    const lines = edges.flatMap((edge): [keyof BorderChangeParts, BorderLine][] => {
        const style = jsonMember(borders, edge);
        if (style === undefined) return [];
        const known = lineStyles.find(one => one === style);
        if (known === undefined) throw new BoardRefusedError(`${at}.${edge}`, `A border's line is one of ${lineStyles.join(', ')}.`);
        return [[edge, new BorderLine(known)]];
    });
    if (lines.length === 0) throw new BoardRefusedError(at, `'borders' is an object of the edges to draw, of ${edges.join(', ')}.`);
    return { borders: new BorderChange(Object.fromEntries(lines)) };
}

function readWidths(widths: JsonValue | undefined, path: string): readonly SheetSpecWidth[] {
    if (widths === undefined) return Object.freeze([]);
    if (!isJsonObject(widths)) throw new BoardRefusedError(path, "A Sheet's widths are an object, a width in characters by column, such as {\"A\": 18, \"B:D\": 12}.");
    const taken: SheetSpecWidth[] = [];
    for (const key of jsonMemberNames(widths)) {
        const at = `${path}.${key}`;
        const columns = CellRange.tryParse(key.includes(':') ? key : `${key}:${key}`);
        if (columns?.isWholeColumns !== true) throw new BoardRefusedError(at, `'${key}' is not a column or columns, such as A or B:D.`);
        const value = member(widths, key);
        const width = value instanceof JsonNumber ? value.double : Number.NaN;
        if (!(width > 0 && width <= Sheet.maxColumnWidth)) throw new BoardRefusedError(at, `A width is a number of characters, more than 0 and at most ${String(Sheet.maxColumnWidth)}.`);
        const twice = taken.find(one => one.columns.first.column <= columns.last.column && columns.first.column <= one.columns.last.column);
        if (twice !== undefined) throw new BoardRefusedError(at, `'${key}' sets a width that ${named(twice.columns)} sets too; each column has one.`);
        taken.push(Object.freeze({ columns, width }));
    }
    return Object.freeze(taken);
}

function named(columns: CellRange): string {
    const [first, last] = [CellAddress.columnName(columns.first.column), CellAddress.columnName(columns.last.column)];
    return first === last ? `'${first}'` : `'${first}:${last}'`;
}

function readFrozen(frozen: JsonValue | undefined, path: string): readonly [number, number] {
    if (frozen === undefined) return [0, 0];
    if (!isJsonObject(frozen)) throw new BoardRefusedError(path, "'frozen' holds how many leading 'rows' and 'columns' stay in sight.");
    members(frozen, frozenKeys, path, "'frozen'");
    const count = (name: string, most: number): number => {
        const value = jsonMember(frozen, name);
        if (value === undefined) return 0;
        const read = value instanceof JsonNumber ? value.int32 : undefined;
        if (read === undefined || read < 0 || read > most) throw new BoardRefusedError(`${path}.${name}`, `'${name}' is a whole number from 0 to ${String(most)}.`);
        return read;
    };
    return [count('rows', mostFrozen.rows), count('columns', mostFrozen.columns)];
}

// More panes than this leave no room for the rest of the sheet in any view a Board lays out.
const mostFrozen = Object.freeze({ rows: 20, columns: 10 });

function rangeOf(text: string, path: string): CellRange {
    const range = CellRange.tryParse(text);
    if (range === undefined) throw new BoardRefusedError(path, `'${text}' is not a cell or a range, such as A1 or B2:D9.`);
    return range;
}

function member(object: JsonObject, name: string): JsonValue {
    const value = jsonMember(object, name);
    if (value === undefined) throw new Error(`Internal: member '${name}' is named and missing.`);
    return value;
}
