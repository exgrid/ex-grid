// An Export Table as CSV (ADR-1004), as ExGrid.Data's ExportCsv writes it, held to the same shared cases.

import { checkHeaderTiers } from '../../../shared/src/export-headers';
import { exportDateText, exportValue, wholeText } from '../../../shared/src/export-value';
import { Slices } from '../../../shared/src/slices';
import { separatorCode, type CsvSeparator } from '../csv/schema';
import { ExportError, headerOf, type ExportColumn, type ExportProgress, type ExportTable } from './export-table';

/** How a CSV is written. A key left out takes the default its comment names. */
export interface ExportCsvOptions {
    /**
     * What a cell's field holds: the `value`, or the `text` the column shows. `value` when left out: a number in invariant
     * digits and full precision, a date in ISO's form (`2026-09-30`, `2026-09-30 12:00:00`), a boolean `TRUE` or `FALSE`, so
     * a program and a spreadsheet read the file alike whatever their locale.
     */
    readonly values?: 'value' | 'text';
    /** What stands between the fields; a comma when left out. An Excel under a locale with a decimal comma opens semicolons. */
    readonly separator?: CsvSeparator;
    /** Whether the headers stand above the rows, with the table's header tiers over them. True when left out. */
    readonly headers?: boolean;
    /** Whether the file begins with a byte order mark, without which Excel reads UTF-8 in the machine's own code page. True
     * when left out. */
    readonly byteOrderMark?: boolean;
    /**
     * Puts a single quote (`'`) before every text a spreadsheet would read as a formula: one that begins with `=`, `+`, `-` or
     * `@`, their full-width forms, a tab, a carriage return or a line feed, and is not a number in invariant digits
     * (ADR-0591). A cell whose value is a number, a date or a boolean is never changed, whatever text it shows. Off unless
     * asked: it changes the text the file carries, and a program that reads the file back keeps the quote.
     */
    readonly sanitizeFormulas?: boolean;
    /** Told how far the write has come after every slice of its work, and once at the end. */
    readonly onProgress?: (progress: ExportProgress) => void;
    /** Cancels the write: it rejects with the signal's reason and yields nothing. */
    readonly signal?: AbortSignal;
}

/** The rows between two looks at the clock. */
const batch = 256;

/** The characters gathered before they are handed to a `Blob`, which the browser holds outside the script's memory. */
const pieceLength = 1 << 20;

// What a spreadsheet reads as the start of a formula, and what is a value whatever its sign: ExPivot's CSV and ExChart's have
// the same two (ADR-0591).
const formulaStart = /^[=+\-@\uFF1D\uFF0B\uFF0D\uFF20\t\r\n]/;
const plainNumber = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/**
 * Writes `table` as CSV (RFC 4180): UTF-8, each line ended by CR LF, a field quoted where it holds the separator, a quote or
 * a line break. The write works in slices, so a page goes on painting while a large table is written, and is refused whole
 * by name (`ExportError`) at a cell no file holds.
 */
export async function exportCsv<Row>(table: ExportTable<Row>, options: ExportCsvOptions = {}): Promise<Blob> {
    const { separator, headers = true, byteOrderMark = true, sanitizeFormulas = false, onProgress, signal } = options;
    const shown = showsText(options.values);
    const { columns, rows, headerTiers = [] } = table;
    if (columns.length === 0) throw new TypeError('A table without a column has nothing to write.');
    checkHeaderTiers(headerTiers, columns.length);
    const between = String.fromCharCode(separatorCode(separator));

    const quoted = (text: string): string => (text.includes(between) || /["\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);
    const typed = (text: string): string => quoted(sanitizeFormulas && formulaStart.test(text) && !plainNumber.test(text) ? `'${text}` : text);

    const parts: BlobPart[] = byteOrderMark ? ['\uFEFF'] : [];
    let piece = '';
    if (headers) {
        for (const tier of headerTiers) {
            const cells = columns.map(() => '');
            // A label stands in the first cell of its span.
            for (const header of tier) cells[header.firstColumn] = typed(whole(header.label, undefined, undefined));
            piece += ended(cells.join(between));
        }
        piece += ended(columns.map(column => typed(whole(headerOf(column), undefined, column))).join(between));
    }

    let written = 0;
    const told = (): void => { onProgress?.({ rows: written, totalRows: rows.length }); };
    const slices = new Slices(signal, told);
    for (const row of rows) {
        let line = '';
        for (const [at, column] of columns.entries()) {
            if (at > 0) line += between;
            const read = exportValue(column.value(row));
            const place = { row: written + 1, column: column.name };
            if (read.kind === 'refused') throw new ExportError('value', read.reason, place);
            if (read.kind === 'blank') continue;
            if (shown && column.text !== undefined) {
                const text = whole(column.text(row), written + 1, column);
                line += read.kind === 'text' ? typed(text) : quoted(text);
            } else if (read.kind === 'text') {
                line += typed(whole(read.text, written + 1, column));
            } else if (read.kind === 'number') {
                line += read.text;
            } else if (read.kind === 'boolean') {
                line += read.value ? 'TRUE' : 'FALSE';
            } else {
                line += exportDateText(read.date);
            }
        }
        piece += ended(line);
        written += 1;
        if (written % batch === 0) {
            if (piece.length >= pieceLength) {
                parts.push(new Blob([piece]));
                piece = '';
            }
            await slices.turn();
        }
    }
    told();
    return new Blob([...parts, piece], { type: 'text/csv;charset=utf-8' });
}

// Whether a field holds the shown text, checked as an untyped caller may hand it (CONVENTIONS.md).
function showsText(values: unknown): boolean {
    if (values === undefined || values === 'value') return false;
    if (values === 'text') return true;
    throw new TypeError(`A field holds the 'value' or the 'text' of a cell, not ${JSON.stringify(values)}.`);
}

// A line of one empty field is written as an empty quoted one: a reader takes a line with nothing in it for no row.
function ended(line: string): string {
    return line === '' ? '""\r\n' : `${line}\r\n`;
}

function whole<Row>(text: string, row: number | undefined, column: ExportColumn<Row> | undefined): string {
    if (wholeText(text)) return text;
    throw new ExportError('text', 'the text holds half of a surrogate pair, which a file cannot carry.',
        { ...(row === undefined ? {} : { row }), ...(column === undefined ? {} : { column: column.name }) });
}
