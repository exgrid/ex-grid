import {
    CellAddress, CellRange, SheetAutoFilter, whyNotASheetTableName, whyNotATable, type Entry, type SheetDocumentCell, type SheetTable,
} from '@ex-grid/sheet-engine';
import type { XlsxAutoFilterRead, XlsxDefinedName, XlsxReader, XlsxTableRead } from '@ex-grid/data-xlsx';
import { equalsIgnoreCase, foldCase } from '../../shared/src/text-casing';
import { elementAt } from './must';

// A workbook's Excel Tables (ADR-0330 §4, ADR-0833), as ExSheet.Xlsx's ExcelTables reads them: each carried as a Sheet Table, or
// left out with the reason, which a Formula that reads it is refused with.

/** One of the file's Excel Tables, judged. */
export interface FileTable {
    readonly file: XlsxTableRead;
    /** The index of the sheet it is on. */
    readonly sheet: number;
    readonly table: SheetTable;
    /** Why it is not carried, as a clause that follows its name; `undefined` while it is. */
    whyNot: string | undefined;
}

/** The Excel Tables of a file. */
export class FileTables {
    readonly #all: readonly FileTable[];
    /** The tables a Formula read, with the place of the first that did. */
    readonly #read = new Map<FileTable, FormulaPlace>();

    private constructor(all: readonly FileTable[]) {
        this.#all = all;
    }

    /** Reads and judges the tables of every worksheet at `sheets`. */
    static async of(reader: XlsxReader, sheets: readonly number[]): Promise<FileTables> {
        const all: FileTable[] = [];
        for (const sheet of sheets) {
            for (const file of await reader.readTables(sheet)) {
                const range = new CellRange(new CellAddress(file.firstRow, file.firstColumn), new CellAddress(file.lastRow, file.lastColumn));
                const { style } = file;
                const table: SheetTable = {
                    name: file.name, range, columns: file.columns, hasHeaders: file.hasHeaders, hasTotals: file.hasTotals,
                    style: style === null ? undefined : { ...style, name: style.name === null ? undefined : style.name },
                };
                const judged: FileTable = { file, sheet, table, whyNot: undefined };
                judged.whyNot = whyNotCarried(judged, all.filter(t => t.whyNot === undefined), reader.definedNames);
                all.push(judged);
            }
        }
        return new FileTables(all);
    }

    /** The table named `name`, or for an empty name the one that holds the cell at `at`; one left out only where none carried is. */
    find(name: string, at?: { readonly sheet: number; readonly row: number; readonly column: number }): FileTable | undefined {
        const found = this.#all.filter(t => name === ''
            ? at !== undefined && t.sheet === at.sheet && t.table.range.contains(new CellAddress(at.row, at.column))
            : equalsIgnoreCase(t.table.name, name));
        return found.find(t => t.whyNot === undefined) ?? found[0];
    }

    /** The tables on the sheet at `sheet`, in the file's order. */
    on(sheet: number): readonly FileTable[] {
        return this.#all.filter(t => t.sheet === sheet);
    }

    /** The first table a Formula, or a name, reads that is not carried, or `undefined`; every other it reads is recorded as read at `place`. */
    refusedIn(entry: Entry, place: FormulaPlace): TableLeftOut | undefined {
        const read = entry.tableReferences.map(r => r.table).filter(name => name !== '');
        for (const name of [...read, ...entry.unboundNames]) {
            const table = this.find(name);
            if (table === undefined) {
                if (read.includes(name)) return { name, whyNot: 'the file holds no such Table' };
                continue;
            }
            if (table.whyNot !== undefined) return { name: table.table.name, whyNot: table.whyNot };
            if (!this.#read.has(table)) this.#read.set(table, place);
        }
        return undefined;
    }

    /** Leaves out the tables of the sheet at `sheet` whose header cells do not hold their columns' names, which its cells say. */
    judgeHeaders(sheet: number, cells: readonly SheetDocumentCell[]): void {
        const open = this.on(sheet).filter(t => t.whyNot === undefined && t.table.hasHeaders);
        if (open.length === 0) return;
        const rows = new Set(open.map(t => t.table.range.first.row));
        const texts = new Map<number, string>();
        for (const { address, entry } of cells) {
            if (rows.has(address.row) && entry?.constant?.kind === 'text') texts.set(address.key, entry.constant.text);
        }
        for (const t of open) {
            const { first } = t.table.range;
            const at = t.table.columns.findIndex((column, i) => texts.get(new CellAddress(first.row, first.column + i).key) !== column);
            if (at >= 0) t.whyNot = `its header cell ${new CellAddress(first.row, first.column + at).toString()} does not hold the name of its column '${elementAt(t.table.columns, at)}'`;
        }
    }

    /** The first table left out that a Formula had been read as reading, and where. */
    get readAndLeftOut(): (TableLeftOut & { readonly place: FormulaPlace }) | undefined {
        for (const [{ table, whyNot }, place] of this.#read) if (whyNot !== undefined) return { name: table.name, whyNot, place };
        return undefined;
    }
}

/** An Excel Table a Formula reads that is not carried, and why, as a clause. */
export interface TableLeftOut {
    readonly name: string;
    readonly whyNot: string;
}

/** Where a Formula stands, as a refusal names it. */
export interface FormulaPlace {
    readonly sheet?: string | undefined;
    readonly cell?: string | undefined;
    readonly held?: string | undefined;
}

function whyNotCarried({ table, sheet }: FileTable, carried: readonly FileTable[], names: readonly XlsxDefinedName[]): string | undefined {
    if (whyNotASheetTableName(table.name) !== undefined) return 'its name is not one ExSheet gives a table';
    if (names.some(n => equalsIgnoreCase(n.name, table.name))) return 'a defined name of the workbook has its name';
    if (carried.some(t => foldCase(t.table.name) === foldCase(table.name))) return 'another table has its name';
    if (whyNotATable(table.range, table.columns, table.hasHeaders, table.hasTotals) !== undefined) return 'its columns and rows are not ones a table has';
    const other = carried.find(t => t.sheet === sheet && shareCells(t.table.range, table.range));
    return other === undefined ? undefined : `it shares cells with the table '${other.table.name}'`;
}

function shareCells(a: CellRange, b: CellRange): boolean {
    return a.first.row <= b.last.row && b.first.row <= a.last.row && a.first.column <= b.last.column && b.first.column <= a.last.column;
}

/** The range a table's AutoFilter covers: its header and its rows of data, never its totals row. */
export function filterRange(table: SheetTable): CellRange {
    const { first, last } = table.range;
    return new CellRange(first, new CellAddress(last.row - Number(table.hasTotals), last.column));
}

/**
 * The AutoFilter a Sheet opens with: the worksheet's own, or, as a Sheet has one, that of its first table that filters, or of
 * its first table that shows its buttons. `others` are the tables whose own is not carried.
 */
export function chosenFilter(own: XlsxAutoFilterRead | null, tables: readonly FileTable[]): { readonly filter: XlsxAutoFilterRead | null; readonly others: readonly FileTable[] } {
    const filtering = tables.filter(t => t.file.autoFilter !== null);
    if (own !== null) return { filter: own, others: filtering };
    const filters = (t: FileTable): boolean => {
        const read = t.file.autoFilter;
        return read !== null && ((read.filter !== null && read.filter.columns.length > 0) || read.notRead.length > 0);
    };
    const chosen = filtering.find(filters) ?? filtering[0];
    return { filter: chosen === undefined ? null : chosen.file.autoFilter, others: filtering.filter(t => t !== chosen) };
}

/** Whether a Sheet's AutoFilter is the one over `table`'s header and data, which a file keeps in the table. */
export function isFilterOf(filter: SheetAutoFilter, table: SheetTable): boolean {
    return table.hasHeaders && filter.range.equals(filterRange(table));
}
