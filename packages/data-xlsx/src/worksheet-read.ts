// A worksheet's cells read into a Snapshot under a declared Schema (ADR-1002), as ExGrid.Data.Xlsx's WorksheetLoad reads them:
// the cells found, the header matched to the declared columns, and each row's cells read into them as the sheet streams by. A
// read either yields a Snapshot or is refused whole, in ExGrid.Data.Xlsx's words, which the shared cases under
// tests/cases/xlsx-snapshot hold both languages to.

import { createSnapshot, SnapshotError, type Snapshot } from '@ex-grid/data';
import { parseDouble } from '../../shared/src/invariant';
import { equalsIgnoreCase, trimWhiteSpace } from '../../shared/src/text-casing';
import { cellColumn, CellReading, numberText, textOf, type CellColumn } from './cell-columns';
import { formatCell, maxColumns, maxRows } from './cell-reference';
import type { XlsxCell, XlsxTableRead } from './model';
import { elementAt } from './must';
import type { XlsxReadOptions } from './pacer';
import { openXlsx, type XlsxReader } from './reader';
import { columnsText, schemaPlan, type CellSpan, type PlannedColumn, type SchemaPlan, type XlsxSchema } from './xlsx-schema';

/**
 * Reads a worksheet of an `.xlsx` into a Snapshot under `schema` (ADR-1002): the records of an ExPivot, an ExBoard or a grid's
 * source, from a file a user has. The file is read as `openXlsx` reads one, under the same `options`: its limits, its password,
 * its progress and its pacing. Or `source` is a workbook `openXlsx` has already opened, whose own options the read keeps to: for
 * an application that lists its `sheets` first and lets the user choose, or takes several Snapshots from one workbook.
 *
 * A Schema that contradicts itself is refused with a `TypeError` before a byte is read, and a file that cannot be read with an
 * {@link XlsxError}. What the worksheet holds is refused whole with a `SnapshotError` naming the record, the column and the
 * cell: a cell of another kind than its column's, an Error Value the Schema does not name as a Blank, a Formula with no saved
 * Value, a declared column missing from the header, an empty row among the records, and a Record Key that is Blank or carried
 * twice. A cancelled read rejects with the signal's reason.
 */
export async function readXlsxSnapshot(schema: XlsxSchema, source: Uint8Array | ArrayBuffer | Blob | XlsxReader, options: XlsxReadOptions = {}): Promise<Snapshot> {
    const plan = schemaPlan(schema);
    const workbook = isWorkbook(source) ? source : await openXlsx(source, options);
    options.signal?.throwIfAborted();

    let sheet: number;
    let table: XlsxTableRead | undefined;
    let totals: readonly XlsxTableRead[] = [];
    if (plan.table === undefined) {
        sheet = findSheet(workbook, plan.sheet);
        // A table's totals row that stands among the records of a sheet read by its cells is refused, not summed twice.
        totals = (await workbook.readTables(sheet)).filter(each => each.hasTotals);
    } else {
        ({ sheet, table } = await findTable(workbook, plan.table));
    }

    const records = new SheetRecords(plan, workbook, elementAt(workbook.sheets, sheet).name, table, totals);
    const reader = await workbook.openSheet(sheet);
    try {
        while (!records.ended && await reader.read()) {
            options.signal?.throwIfAborted();
            for (const cell of reader.cells) {
                if (!records.take(cell)) break;
            }
        }
    } finally {
        await reader.close();
    }
    return records.finish();
}

function isWorkbook(source: Uint8Array | ArrayBuffer | Blob | XlsxReader): source is XlsxReader {
    return 'openSheet' in source;
}

/** The names a refusal lists before it says how many more there are. */
const listed = 10;

/** Names in quotes, as a sentence lists them, a long list cut short. */
function listOf(names: readonly string[]): string {
    const all = names.map(name => `'${name}'`);
    if (all.length === 0) return 'none';
    if (all.length === 1) return elementAt(all, 0);
    if (all.length <= listed) return `${all.slice(0, -1).join(', ')} and ${elementAt(all, all.length - 1)}`;
    return `${all.slice(0, listed).join(', ')} and ${all.length - listed} more`;
}

function findSheet(workbook: XlsxReader, name: string | undefined): number {
    const worksheets = workbook.sheets.map((sheet, index) => ({ ...sheet, index })).filter(sheet => sheet.part !== null);
    if (name !== undefined) {
        const found = worksheets.find(sheet => sheet.name === name);
        if (found === undefined) throw new SnapshotError(`The workbook has no worksheet '${name}'; it has ${listOf(worksheets.map(sheet => sheet.name))}.`);
        return found.index;
    }
    const shown = worksheets.filter(sheet => sheet.visibility === 'visible');
    const [only] = shown;
    if (only === undefined) throw new SnapshotError('The workbook shows no worksheet; declare the Sheet to read.');
    if (shown.length > 1) throw new SnapshotError(`The workbook shows ${shown.length} worksheets, ${listOf(shown.map(sheet => sheet.name))}; declare the Sheet to read.`);
    return only.index;
}

async function findTable(workbook: XlsxReader, name: string): Promise<{ readonly sheet: number; readonly table: XlsxTableRead }> {
    const names: string[] = [];
    for (const sheet of workbook.sheets.keys()) {
        for (const table of await workbook.readTables(sheet)) {
            if (table.name === name) return { sheet, table };
            names.push(table.name);
        }
    }
    throw new SnapshotError(names.length === 0
        ? `The workbook has no table '${name}'; it has none.`
        : `The workbook has no table '${name}'; it has ${listOf(names)}.`);
}

/** Whether the cell shows a value: a Formula that gives an empty text shows none, and one with no saved Value may. */
function showsValue(cell: XlsxCell): boolean {
    const text = textOf(cell);
    return text === undefined ? cell.value !== null || cell.formula !== null : text !== '';
}

/**
 * The rows of one read, taken a cell at a time in the sheet's order: the header row matched, then each row of the records read
 * into the columns once its last cell has come. The records end where the cells declared do, and otherwise at the last row that
 * shows a value; a row that shows none among them is refused, because what stands below one may be another table.
 */
class SheetRecords {
    readonly #plan: SchemaPlan;
    readonly #sheet: string;
    readonly #table: XlsxTableRead | undefined;
    readonly #totals: readonly XlsxTableRead[];
    readonly #span: CellSpan;
    readonly #columns: readonly CellColumn[];
    readonly #fieldOf: number[];

    /** The cells of the row at hand by their places; one of another row was left there by a row before. */
    readonly #cells = new Map<number, XlsxCell>();
    #row = -1;
    #lastInRow = -1;
    #shows = false;

    #headerPending: boolean;
    /** The row that must be the next to show a value; `undefined` before the first where no cells are declared. */
    #nextRow: number | undefined;
    #widest = 0;
    #rows = 0;

    /** Whether the cells declared have all come by. */
    ended = false;

    constructor(plan: SchemaPlan, workbook: XlsxReader, sheet: string, table: XlsxTableRead | undefined, totals: readonly XlsxTableRead[]) {
        this.#plan = plan;
        this.#sheet = sheet;
        this.#table = table;
        this.#totals = totals;
        const reading = new CellReading(workbook);
        this.#columns = plan.columns.map(column => cellColumn(column, reading));
        this.#fieldOf = plan.columns.map((column, c) => (column.position === undefined ? c : column.position));
        if (table !== undefined) {
            this.#span = {
                firstRow: table.firstRow + (table.hasHeaders ? 1 : 0), firstColumn: table.firstColumn,
                lastRow: table.lastRow - (table.hasTotals ? 1 : 0), lastColumn: table.lastColumn,
            };
            this.#nextRow = this.#span.firstRow;
            this.#headerPending = false;
            this.#match(table.columns);
            this.ended = this.#span.lastRow < this.#span.firstRow;
            return;
        }
        this.#span = plan.range === undefined ? { firstRow: 0, firstColumn: 0, lastRow: maxRows - 1, lastColumn: maxColumns - 1 } : plan.range;
        this.#nextRow = plan.range?.firstRow;
        this.#headerPending = plan.hasHeader;
    }

    /** Takes the sheet's next cell, and answers whether the one after it may still be of the cells declared. */
    take(cell: XlsxCell): boolean {
        const { firstRow, firstColumn, lastRow, lastColumn } = this.#span;
        if (cell.row !== this.#row) {
            this.#endRow();
            if (cell.row > lastRow) {
                this.ended = true;
                return false;
            }
            this.#row = cell.row;
        }
        if (cell.row < firstRow || cell.column < firstColumn || cell.column > lastColumn) return true;
        const at = cell.column - firstColumn;
        if (showsValue(cell)) {
            this.#shows = true;
            this.#lastInRow = at;
        }
        this.#cells.set(at, cell);
        return true;
    }

    /** Ends the read once the sheet has, and makes the Snapshot. */
    finish(): Snapshot {
        this.#endRow();
        const { columns, range, recordKey } = this.#plan;
        if (this.#headerPending) throw new SnapshotError(range === undefined ? `The worksheet '${this.#sheet}' is empty.` : `The cells declared of '${this.#sheet}' are empty.`);
        // A position past every value there is reads as a column of Blanks, which no one declared.
        if (this.#table === undefined && this.#widest > 0) {
            for (const [c, at] of this.#fieldOf.entries()) {
                if (at < this.#widest) continue;
                throw new SnapshotError(`it is declared at position ${at}, but the cells read have ${columnsText(this.#widest)}.`, { column: elementAt(columns, c).name });
            }
        }
        const input = { columns: this.#columns.map(column => column.input()) };
        return createSnapshot(recordKey === undefined ? input : { ...input, recordKey });
    }

    /** The cell of the row at hand at a place, or `undefined` where the row has none. */
    #cellAt(at: number): XlsxCell | undefined {
        const cell = this.#cells.get(at);
        return cell === undefined || cell.row !== this.#row ? undefined : cell;
    }

    #endRow(): void {
        if (!this.#shows) return;
        this.#shows = false;
        const row = this.#row;
        const next = this.#nextRow;
        this.#widest = Math.max(this.#widest, this.#lastInRow + 1);
        if (this.#headerPending) {
            if (next !== undefined && row !== next) throw new SnapshotError(`The header row, row ${next + 1} of '${this.#sheet}', is empty.`);
            this.#match(this.#header());
            this.#headerPending = false;
            this.#nextRow = row + 1;
            return;
        }
        if (next !== undefined && row !== next) {
            throw new SnapshotError(`Row ${next + 1} of '${this.#sheet}' is empty and row ${row + 1} below it is not, so where the records end cannot be told; `
                + 'delete the empty rows, or declare a Range that ends above them.');
        }
        this.#nextRow = row + 1;
        const { firstColumn } = this.#span;
        const summed = this.#totals.find(table => table.lastRow === row
            && this.#fieldOf.some(at => at + firstColumn >= table.firstColumn && at + firstColumn <= table.lastColumn));
        if (summed !== undefined) {
            throw new SnapshotError(`Row ${row + 1} of '${this.#sheet}' is the totals row of the table '${summed.name}', which is no record; `
                + 'read the Table by its name, or declare a Range that ends above the row.');
        }

        for (const [c, column] of this.#columns.entries()) {
            const cell = this.#cellAt(elementAt(this.#fieldOf, c));
            if (cell === undefined) {
                column.appendBlank();
                continue;
            }
            const reason = column.append(cell);
            if (reason === undefined) continue;
            throw new SnapshotError(`${reason} (cell ${formatCell(cell.row, cell.column)} of '${this.#sheet}').`, { row: this.#rows + 1, column: elementAt(this.#plan.columns, c).name });
        }
        this.#rows++;
    }

    /** The header row's texts, each at its place: a text as written, a number by its digits, and `undefined` for a cell that holds
     * nothing a header can be matched by. */
    #header(): readonly (string | undefined)[] {
        return Array.from({ length: this.#lastInRow + 1 }, (_, at) => {
            const cell = this.#cellAt(at);
            if (cell === undefined) return undefined;
            const text = textOf(cell);
            if (text !== undefined) return text === '' ? undefined : text;
            if (cell.type !== 'number' || cell.value === null) return undefined;
            const number = parseDouble(cell.value);
            return number === undefined ? undefined : numberText(cell.value, number);
        });
    }

    /** Matches the declared columns to the header: by position where one is declared, and by the exact header otherwise. */
    #match(header: readonly (string | undefined)[]): void {
        const table = this.#table;
        const where = table === undefined ? `(row ${this.#row + 1} of '${this.#sheet}')` : `(the table '${table.name}')`;
        const missing: PlannedColumn[] = [];
        for (const [c, column] of this.#plan.columns.entries()) {
            if (column.position !== undefined) {
                if (table !== undefined && column.position >= header.length) {
                    throw new SnapshotError(`it is declared at position ${column.position}, but the table '${table.name}' has ${columnsText(header.length)}.`, { column: column.name });
                }
                continue;
            }
            const found = header.indexOf(column.header);
            if (found === -1) {
                missing.push(column);
                continue;
            }
            const times = header.filter(each => each === column.header).length;
            if (times > 1) {
                throw new SnapshotError(`the header holds '${column.header}' ${times === 2 ? 'twice' : `${times} times`}, so which column it is cannot be told; declare its Position ${where}.`,
                    { column: column.name });
            }
            this.#fieldOf[c] = found;
        }
        if (missing.length > 0) throw missingRefusal(missing, header, where);
    }
}

function missingRefusal(missing: readonly PlannedColumn[], header: readonly (string | undefined)[], where: string): SnapshotError {
    const column = elementAt(missing, 0);
    const wanted = column.header;
    let reason = wanted === column.name ? 'it is missing from the header' : `its header, '${wanted}', is missing from the header row`;
    const others = missing.slice(1).map(other => `'${other.name}'`);
    if (others.length === 1) reason += `, and so is ${elementAt(others, 0)}`;
    else if (others.length > 1) reason += `, and so are ${others.slice(0, -1).join(', ')} and ${elementAt(others, others.length - 1)}`;
    const near = header.find(each => each !== undefined && equalsIgnoreCase(trimWhiteSpace(each), trimWhiteSpace(wanted)));
    if (near !== undefined) reason += `; the header has '${near}'`;
    return new SnapshotError(`${reason} ${where}.`, { column: column.name });
}
