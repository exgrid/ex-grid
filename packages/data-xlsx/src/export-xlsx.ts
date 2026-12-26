// An Export Table as an .xlsx workbook of one sheet (ADR-1004), as ExGrid.Data.Xlsx's ExportXlsx writes it, cell for cell.
// It is planned whole (its styles, its widths, and whether every cell is one a sheet holds) and then written.

import { ExportError, type ExportColumn, type ExportProgress, type ExportTable } from '@ex-grid/data';
import { checkHeaderTiers } from '../../shared/src/export-headers';
import { exportDateText, exportValue, wholeText, type ExportDate } from '../../shared/src/export-value';
import { roundTrip } from '../../shared/src/invariant';
import { Slices } from '../../shared/src/slices';
import { textWidth } from '../../shared/src/text-width';
import { maxColumns, maxRows } from './cell-reference';
import type { XlsxCellInput } from './model';
import { elementAt } from './must';
import { defaultStyles, firstCustomNumberFormat, type XlsxCellFormat, type XlsxStyles } from './styles';
import { createXlsxWriter, type XlsxSheetWriter } from './writer';

/** How a workbook is written. A key left out takes the default its comment names. */
export interface ExportXlsxOptions {
    /** The worksheet's name, as Excel names a sheet: 1 to 31 characters, none of `[ ] : * ? / \`. `Sheet1` when left out. */
    readonly sheetName?: string;
    /**
     * Excel's format code for the numbers and the dates of a column, by the column's `name`: `#,##0.00`, `dd/mm/yyyy`. A
     * column without one shows a number as Excel shows any, and a date as `yyyy-mm-dd`, with `hh:mm:ss` where it has a time
     * and its offset where it has one. A name no column has is ignored, so a column the user hides needs no second list.
     */
    readonly numberFormats?: ReadonlyMap<string, string>;
    /**
     * Makes the rows an Excel Table of this name, which gives them filter buttons and banded rows. The headers must then
     * differ, in any case, and none be empty. A table of no rows is written as its headers alone, because Excel has no Table
     * without a row. No Table when left out.
     */
    readonly tableName?: string;
    /** Told how far the write has come after every slice of its work, and once at the end. */
    readonly onProgress?: (progress: ExportProgress) => void;
    /** Cancels the write: it rejects with the signal's reason and yields nothing. */
    readonly signal?: AbortSignal;
}

/** The rows between two looks at the clock. */
const batch = 256;

/** The characters a cell of Excel holds. */
const maxTextLength = 32_767;

/** The characters a number without a format code takes at most, as Excel shows it. */
const generalWidth = 11;

/** The widest a text makes its column: a longer one is read in the cell. */
const maxTextWidth = 60;

/**
 * Writes `table` as an `.xlsx` workbook of one sheet: a number is a number Excel sums, a date a date it sorts, a boolean a
 * boolean, and text is text, which Excel never evaluates whatever it begins with. The headers are bold and stay in sight, and
 * each column is as wide as what it holds. A date before 1900, which Excel has none of, is written as its text, and a number
 * that is not finite as `#NUM!`.
 *
 * The write works in slices, so a page goes on painting while a large table is written. It is refused whole by name
 * (`ExportError`) at a cell no worksheet holds, and at more rows or columns than one has.
 */
export async function exportXlsx<Row>(table: ExportTable<Row>, options: ExportXlsxOptions = {}): Promise<Blob> {
    const { sheetName = 'Sheet1', numberFormats = new Map<string, string>(), tableName, onProgress, signal } = options;
    const { columns, rows, headerTiers = [], emphasised } = table;
    if (columns.length === 0) throw new TypeError('A table without a column has nothing to write.');
    checkHeaderTiers(headerTiers, columns.length);
    const firstRow = headerTiers.length + 1;
    if (firstRow + rows.length > maxRows) {
        throw new ExportError('tooManyRows', `The table has ${String(rows.length)} rows, which with its headers is more than a worksheet's ${String(maxRows)}.`);
    }
    if (columns.length > maxColumns) {
        throw new ExportError('tooManyColumns', `The table has ${String(columns.length)} columns, which is more than a worksheet's ${String(maxColumns)}.`);
    }

    let written = 0;
    const told = (): void => { onProgress?.({ rows: written, totalRows: rows.length }); };
    const slices = new Slices(signal, told);
    const plan = new StylePlan();
    const isBold = (row: Row): boolean => emphasised !== undefined && emphasised(row);
    const planned = columns.map(column => new PlannedColumn(column, numberFormats.get(column.name)));

    // ---- The plan: every cell checked, its style met and its width known --------------------------------
    for (const tier of headerTiers) {
        for (const { label, firstColumn, columnCount } of tier) {
            const share = Math.ceil(textWidth(cellText(label, undefined, undefined)) / columnCount);
            for (const column of planned.slice(firstColumn, firstColumn + columnCount)) column.widen(share);
        }
    }
    const headers = planned.map(({ column, widen }) => {
        const header = cellText(column.header === undefined ? column.name : column.header, undefined, column.name);
        widen(textWidth(header));
        return header;
    });
    for (const [index, row] of rows.entries()) {
        const bold = isBold(row);
        for (const column of planned) {
            const cell = column.cell(row, index + 1);
            if (cell === undefined) continue;
            plan.style(cell.format, bold);
            column.widen(cell.width);
        }
        if (index % batch === batch - 1) await slices.turn();
    }
    const headerStyle = plan.style(undefined, true);

    // ---- The write --------------------------------------------------------------------------------------
    const writer = createXlsxWriter({ styles: plan.styles() });
    try {
        const sheet = writer.addSheet(sheetName, planned.map((column, at) => ({ first: at, last: at, width: column.width + 2, bestFit: true })),
            'visible', { rows: firstRow, columns: 0 });
        if (tableName !== undefined && rows.length > 0) {
            sheet.addTable({ name: tableName, headerRow: firstRow - 1, firstColumn: 0, columns: headers, dataRows: rows.length });
        }
        for (const [at, tier] of headerTiers.entries()) {
            for (const { label, firstColumn } of tier) writeCell(sheet, at, firstColumn, { type: 'sharedString', text: label }, headerStyle);
        }
        for (const [at, header] of headers.entries()) writeCell(sheet, firstRow - 1, at, { type: 'sharedString', text: header }, headerStyle);
        for (const [index, row] of rows.entries()) {
            const bold = isBold(row);
            for (const [at, column] of planned.entries()) {
                const cell = column.cell(row, index + 1);
                if (cell !== undefined) writeCell(sheet, firstRow + index, at, cell, plan.style(cell.format, bold));
            }
            written = index + 1;
            if (written % batch === 0) {
                await sheet.flush();
                await slices.turn();
            }
        }
        const file = await writer.complete();
        told();
        return file;
    } catch (error) {
        await writer.abandon();
        throw error;
    }
}

/** What one cell of a row is in the sheet. */
interface PlannedCell {
    readonly type: 'sharedString' | 'number' | 'boolean' | 'error';
    readonly text?: string;
    readonly value?: string;
    /** Its format code; none for Excel's General. */
    readonly format?: string;
    /** The characters it takes. */
    readonly width: number;
}

function writeCell(sheet: XlsxSheetWriter, row: number, column: number, cell: Pick<PlannedCell, 'type' | 'text' | 'value'>, styleIndex: number): void {
    if (cell.text === '') return;
    const input: XlsxCellInput = {
        row, column, type: cell.type,
        ...(cell.text === undefined ? {} : { text: cell.text }), ...(cell.value === undefined ? {} : { value: cell.value }),
        ...(styleIndex === 0 ? {} : { styleIndex }),
    };
    sheet.write(input);
}

class PlannedColumn<Row> {
    readonly column: ExportColumn<Row>;
    width = 0;
    readonly #format: string | undefined;
    readonly #measure: ((digits: string) => number) | undefined;

    constructor(column: ExportColumn<Row>, format: string | undefined) {
        this.column = column;
        this.#format = format;
        this.#measure = format === undefined ? undefined : widthUnder(format);
    }

    readonly widen = (width: number): void => {
        if (width > this.width) this.width = width;
    };

    /** The row's cell; `undefined` for a Blank, which is no cell. */
    cell(row: Row, number: number): PlannedCell | undefined {
        const read = exportValue(this.column.value(row));
        const format = this.#format;
        switch (read.kind) {
            case 'blank': return undefined;
            case 'refused': throw new ExportError('value', read.reason, { row: number, column: this.column.name });
            case 'text': return this.#text(read.text, number);
            case 'boolean': return { type: 'boolean', value: read.value ? '1' : '0', width: 5 };
            case 'number':
                if (!read.finite) return { type: 'error', value: '#NUM!', width: 5 };
                return format === undefined || this.#measure === undefined
                    ? { type: 'number', value: read.text, width: Math.min(generalWidth, read.text.length) }
                    : { type: 'number', value: read.text, format, width: this.#measure(read.text) };
            case 'date': {
                const serial = serialOf(read.date);
                if (serial === undefined) return this.#text(exportDateText(read.date), number);
                const code = format === undefined ? dateCode(read.date) : format;
                return { type: 'number', value: roundTrip(serial), format: code, width: code.length };
            }
            default: return read satisfies never;
        }
    }

    #text(text: string, row: number): PlannedCell {
        return { type: 'sharedString', text: cellText(text, row, this.column.name), width: Math.min(maxTextWidth, textWidth(text)) };
    }
}

// A text a cell holds, or the refusal that names it.
function cellText(text: string, row: number | undefined, column: string | undefined): string {
    const place = { ...(row === undefined ? {} : { row }), ...(column === undefined ? {} : { column }) };
    if (text.length > maxTextLength) {
        throw new ExportError('text', `the text is ${String(text.length)} characters long, and a cell of Excel holds at most ${String(maxTextLength)}.`, place);
    }
    if (!wholeText(text)) throw new ExportError('text', 'the text holds half of a surrogate pair, which a file cannot carry.', place);
    return text;
}

/** The format code a date is shown under: as the grid shows one, its offset said after it, because Excel's dates have none. */
function dateCode({ nanoseconds, offset }: ExportDate): string {
    return `yyyy-mm-dd${nanoseconds === undefined ? '' : ' hh:mm:ss'}${offset === undefined ? '' : ` "${offset}"`}`;
}

/** The serial Excel counts a date by, or `undefined` for one outside its calendar, 1900-01-01 to 9999-12-31. */
function serialOf({ year, month, day, nanoseconds = 0 }: ExportDate): number | undefined {
    if (year < 1900 || year > 9999) return undefined;
    const days = Date.UTC(year, month - 1, day) / 86_400_000 + 25_569;
    // Excel counts a 29 February 1900 that never was, so the days before it are one less.
    return (days < 61 ? days - 1 : days) + nanoseconds / 86_400_000_000_000;
}

/**
 * How wide a number is under a format code, from its digits: an estimate made of whole numbers, so that both writers make
 * the same one. The digits before the point, grouped where the code groups them, the places it shows, a sign, and
 * everything the code writes as it stands.
 */
function widthUnder(code: string): (digits: string) => number {
    // A colour or a condition is not shown, a character after `_` is a space of its width, and one after `*` fills the cell.
    const plain = code.replaceAll(/\[[^\]]*\]|\*./g, '').replaceAll(/"([^"]*)"|[\\_](.)/g, (_, quoted: string | undefined, one: string | undefined) =>
        'x'.repeat((quoted === undefined ? 0 : quoted.length) + (one === undefined ? 0 : one.length)));
    const section = elementAt(plain.split(';'), 0);
    const point = section.indexOf('.');
    const places = point < 0 ? 0 : (/^[0#?]*/.exec(section.slice(point + 1))?.[0].length ?? 0) + 1; // oxlint-disable-line ex-grid/no-stand-in-default -- the pattern matches every text, an empty run among them
    const groups = /[0#?],[0#?]/.test(section);
    const percent = section.includes('%');
    const written = section.replaceAll(/[0#?.,]/g, '').length;
    return digits => {
        let left = Math.abs(Number(digits)) * (percent ? 100 : 1);
        let count = 1;
        while (left >= 10) {
            left /= 10;
            count += 1;
        }
        return (digits.startsWith('-') ? 1 : 0) + count + (groups ? Math.floor((count - 1) / 3) : 0) + places + written;
    };
}

// The cell formats the sheet's cells point at, made as the plan meets them: a format code, and bold or not.
class StylePlan {
    readonly #formats: XlsxCellFormat[] = [...defaultStyles.cellFormats];
    readonly #byKey = new Map<string, number>([['0|', 0]]);
    readonly #codes = new Map<string, number>();

    /** The index of the cell format with this format code, `undefined` for General, and weight. */
    style(code: string | undefined, bold: boolean): number {
        const key = `${bold ? '1' : '0'}|${code === undefined ? '' : code}`;
        const met = this.#byKey.get(key);
        if (met !== undefined) return met;
        const index = this.#formats.length;
        this.#formats.push(Object.freeze({
            numberFormatId: code === undefined ? 0 : this.#numberFormat(code), fontId: bold ? 1 : 0, fillId: 0, borderId: 0, alignment: null, protection: null,
        }));
        this.#byKey.set(key, index);
        return index;
    }

    #numberFormat(code: string): number {
        let id = this.#codes.get(code);
        if (id === undefined) {
            id = firstCustomNumberFormat + this.#codes.size;
            this.#codes.set(code, id);
        }
        return id;
    }

    styles(): XlsxStyles {
        const font = elementAt(defaultStyles.fonts, 0);
        return {
            ...defaultStyles,
            numberFormats: new Map([...this.#codes].map(([code, id]) => [id, code])),
            fonts: [font, Object.freeze({ ...font, bold: true })],
            cellFormats: this.#formats,
        };
    }
}
