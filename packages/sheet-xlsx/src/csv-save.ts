import { exportCsv, type CsvSeparator, type ExportColumn, type ExportProgress } from '@ex-grid/data';
import { CellAddress, Culture, type NumberFormat, type Value, type Workbook } from '@ex-grid/sheet-engine';
import { codeShowsDate } from '../../shared/src/date-formats';
import { roundTrip } from '../../shared/src/invariant';
import { dayText, timeOfDayText } from './iso-date';

// Writes one Sheet of a Workbook as a CSV (ADR-1003), as ExSheet.Xlsx's CsvWorkbookWriter writes it, through the CSV writer the
// whole family has (ADR-1004): the Values as they stand, from A1 to the last row and the last column that hold one.

/** How a Sheet is written as a CSV. A key left out takes the default its comment names. */
export interface CsvSaveOptions {
    /** The Sheet written; the Sheet shown when left out. A CSV holds one. */
    readonly sheet?: string;
    /**
     * What a field holds: the cell's `value`, or the `text` it shows, whatever its column's width. `value` when left out: a
     * number in full and without its format, a date in ISO's form (`2026-09-30`, `2026-09-30 18:00:00`), so that opening the
     * file gives the same numbers and days back.
     */
    readonly values?: 'value' | 'text';
    /** The locale whose decimal separator a number is written with; the Workbook's own culture when left out, as Excel writes
     * the computer's. */
    readonly culture?: string;
    /** What stands between the fields; a semicolon where the decimal separator is a comma, as in Excel, and otherwise a comma,
     * when left out. */
    readonly separator?: CsvSeparator;
    /** Whether the file begins with a byte order mark, without which Excel reads UTF-8 in the machine's own code page. True
     * when left out. */
    readonly byteOrderMark?: boolean;
    /** Puts a single quote before every text a spreadsheet would read as a formula (ADR-0591), as `ExportCsvOptions` says it.
     * Off unless asked. */
    readonly sanitizeFormulas?: boolean;
    /** Told how far the write has come after every slice of its work, and once at the end. */
    readonly onProgress?: (progress: ExportProgress) => void;
    /** Cancels the write: it rejects with the signal's reason and yields nothing. */
    readonly signal?: AbortSignal;
}

/**
 * Writes one Sheet of `workbook` as a CSV (ADR-1003): UTF-8, RFC 4180, a record for each row from the first to the last that
 * holds a Value, each with a field for every column to the last that does. A Formula's field is its Value, an Error Value's its
 * text; hidden rows and columns are written, as Excel writes them. The other Sheets, the Formulas and the formats are not in a
 * CSV, which `saveXlsxWorkbook` writes. The Values are taken before the write first yields.
 *
 * @throws ExportError - A text holds half of a surrogate pair, which a file cannot carry; nothing was written.
 * @throws RangeError - The Workbook has no such Sheet, or the culture is not one the engine holds.
 */
export async function saveCsvWorkbook(workbook: Workbook, options: CsvSaveOptions = {}): Promise<Blob> {
    const { sheet: name = workbook.shown.name, values, byteOrderMark, sanitizeFormulas, onProgress, signal } = options;
    signal?.throwIfAborted();
    const sheet = workbook.find(name);
    if (sheet === undefined) throw new RangeError(`The Workbook has no Sheet named '${name}'.`);
    const culture = options.culture === undefined ? workbook.culture : Culture.of(options.culture);
    const point = culture.data.numberDecimalSeparator;
    const separator = options.separator ?? (point === ',' ? 'semicolon' : 'comma');
    const shown = showsText(values);

    let columnCount = 0;
    const rows: (Field | undefined)[][] = [];
    for (const address of sheet.valueAddresses) {
        const value = sheet.getValue(address);
        if (value === undefined) continue;
        while (rows.length <= address.row) rows.push([]);
        const text = shown ? shownText(sheet.getDisplayIn(address, culture), value, point) : valueText(value, sheet.getNumberFormat(address), point);
        columnCount = Math.max(columnCount, address.column + 1);
        const row = rows[address.row];
        if (row !== undefined) row[address.column] = { value: held(value), text };
    }
    if (columnCount === 0) return new Blob(byteOrderMark === false ? [] : ['\uFEFF'], { type: 'text/csv;charset=utf-8' });

    const columns = Array.from({ length: columnCount }, (_, at): ExportColumn<(Field | undefined)[]> => ({
        name: new CellAddress(0, at).toString().slice(0, -1),
        value: row => row[at]?.value,
        text: row => textOf(row[at]),
    }));
    return exportCsv({ columns, rows }, {
        values: 'text', separator, headers: false,
        ...(byteOrderMark === undefined ? {} : { byteOrderMark }),
        ...(sanitizeFormulas === undefined ? {} : { sanitizeFormulas }),
        ...(onProgress === undefined ? {} : { onProgress }),
        ...(signal === undefined ? {} : { signal }),
    });
}

// Whether a field holds the shown text, checked as an untyped caller may hand it (CONVENTIONS.md).
function showsText(values: unknown): boolean {
    if (values === undefined || values === 'value') return false;
    if (values === 'text') return true;
    throw new TypeError(`A field holds the 'value' or the 'text' of a cell, not ${JSON.stringify(values)}.`);
}

/** A cell's field: what it holds, which says whether it may be read as a formula, and the text written. */
interface Field {
    readonly value: string | number | boolean;
    readonly text: string;
}

/** The text of a field there is one of: the writer asks for none where the value is blank. */
function textOf(field: Field | undefined): string {
    if (field === undefined) throw new Error('Internal: the text of an empty cell was asked for.');
    return field.text;
}

function held(value: Value): string | number | boolean {
    switch (value.kind) {
        case 'number': return value.number;
        case 'boolean': return value.boolean;
        // An Error Value is no text a user wrote: `#N/A` begins no formula.
        case 'error': return value.toString();
        case 'text': return value.text;
        default: return value.kind satisfies never;
    }
}

/** What the cell shows, and the number itself where its format cannot show it: `####` says nothing in a file. */
function shownText(display: { readonly text: string; readonly cannotShow: boolean }, value: Value, point: string): string {
    return display.cannotShow ? valueText(value, undefined, point) : display.text;
}

/** The Value in full, as opening the file reads it back (ADR-1003). */
function valueText(value: Value, format: NumberFormat | undefined, point: string): string {
    if (value.kind !== 'number') return value.kind === 'boolean' ? (value.boolean ? 'TRUE' : 'FALSE') : value.kind === 'text' ? value.text : value.toString();
    const { number } = value;
    if (format?.isDate === true) {
        const date = codeShowsDate(format.code) ? dayText(number) : timeOfDayText(number);
        if (date !== undefined) return date;
    }
    return numberText(number).replace('.', point);
}

/**
 * The number in the fewest digits that read back as it (`0.1`, `1E+300`). A whole number of sixteen digits or more has its
 * exponent (`1.234E+15`), because one written out opens as text, as a card's number does; adding zero makes a negative zero the
 * zero it reads as.
 */
function numberText(number: number): string {
    const text = roundTrip(number + 0);
    if (Math.abs(number) < 1e15 || text.includes('E')) return text;
    const sign = number < 0 ? '-' : '';
    const digits = text.slice(sign.length);
    const fraction = digits.slice(1).replace(/0+$/, '');
    return `${sign}${digits.slice(0, 1)}${fraction === '' ? '' : `.${fraction}`}E+${String(digits.length - 1)}`;
}
