import { openCsvRecords, SnapshotError, type CsvEncoding, type CsvRecordOptions, type CsvSeparator } from '@ex-grid/data';
import { defaultMaxCells } from '@ex-grid/data-xlsx';
import {
    CellAddress, columnCount, Culture, Entry, readConstant, rowCount, Sheet, SheetDocument, SheetDocumentCell, SheetDocumentColumnWidth, Value, WorkbookDocument,
    type KeptAsText,
} from '@ex-grid/sheet-engine';
import { grouped } from '../../shared/src/invariant';
import { textWidth } from '../../shared/src/text-width';

// Opens a CSV as a Workbook of one Sheet (ADR-1003), as ExSheet.Xlsx's CsvWorkbookReader opens one: every field in the cell its
// record and its place in it give, a constant or text and never a Formula. What Excel changes without a word as it opens a CSV
// (a code's leading zeros, a card number's last digits, `3-4` made a day in March) stays the text the file holds, and is counted
// for the user to be told.

/** The widest a column opens, in characters: a longer text runs on over the empty cells beside it, or is cut as Excel cuts it. */
const widestColumn = 60;

/** How a CSV is opened as a Workbook. */
export interface CsvOpenOptions extends CsvRecordOptions {
    /** The locale the file's numbers and dates are written in (`de-DE` for `1.234,56`), whose list separator is taken where
     * the file's first records are parted alike by more than one; the Workbook's own culture when left out. */
    readonly culture?: string;
    /** The name of the Sheet; `Sheet1` when left out. Excel gives it the file's name. */
    readonly sheetName?: string;
    /** Whether every field is text, as written; false when left out. */
    readonly allText?: boolean;
    /** The columns whose every field is text as written, counted from 0: those a user names as codes. */
    readonly textColumns?: readonly number[];
    /** The fields that hold something the file may have; the most cells an `.xlsx` is read with, 10,000,000, when left out. */
    readonly maxCells?: number;
}

/** The fields of one column that stayed text for one reason, though typing would have read them as values. */
export interface CsvKeptAsText {
    /** The column, counted from 0. */
    readonly column: number;
    /** Why they are text. */
    readonly reason: KeptAsText;
    /** How many there are. */
    readonly count: number;
    /** The first of them, as `B7`. */
    readonly firstCell: string;
    /** What it holds. */
    readonly firstText: string;
}

/** A CSV opened as a Workbook. */
export interface CsvOpenResult {
    /** The Workbook Document: one Sheet, its first record in row 1. */
    readonly document: WorkbookDocument;
    /** The fields kept as text that typing would have read as values, or that look like a number of another culture; by
     * column, then in the order the file has them. An application tells its user. */
    readonly keptAsText: readonly CsvKeptAsText[];
    /** The character the fields were parted at. */
    readonly separator: CsvSeparator;
    /** The encoding the file was read in. */
    readonly encoding: CsvEncoding;
}

/**
 * Opens a CSV as a Workbook Document of one Sheet (ADR-1003). A field is read as typing reads it only where nothing written is
 * lost, and stays text otherwise, with the reason (`readConstant`); one that begins with `=` is text. A record may have fewer or
 * more fields than another, and an empty field is an empty cell. Columns are as wide as their longest field, to 60 characters.
 *
 * @param file - The file's bytes; packed with gzip or not.
 * @param culture - The Workbook's culture: how its Values are shown, and typing is read, from here on.
 * @param options - How the file is cut and read, and how the read paces itself; the defaults when left out.
 * @throws SnapshotError - The file is refused whole, naming the line: a quote left open or out of place, text not valid in the
 *   encoding, or more rows, columns or fields than a Sheet or `maxCells` holds.
 * @throws RangeError - The Sheet's name is not one a Sheet can have, or a culture is not one the engine holds.
 */
export async function openCsvWorkbook(file: Uint8Array | ArrayBuffer | Blob, culture: Culture | string, options: CsvOpenOptions = {}): Promise<CsvOpenResult> {
    const own = typeof culture === 'string' ? Culture.of(culture) : culture;
    const written = options.culture === undefined ? own : Culture.of(options.culture);
    const { sheetName = Sheet.defaultName, allText = false, textColumns = [], maxCells = defaultMaxCells } = options;
    if (typeof maxCells !== 'number' || Number.isNaN(maxCells)) throw new RangeError(`maxCells is a number of fields, not ${String(maxCells)}.`);
    const asText = new Set(textColumns);
    for (const column of asText) {
        if (!Number.isInteger(column) || column < 0) throw new RangeError(`A text column is counted from 0, not ${String(column)}.`);
    }
    // Refused before the file is read.
    SheetDocument.of(own, sheetName, []);

    const { culture: _, ...cut } = options;
    const reader = await openCsvRecords(file, written.name === '' ? cut : { ...cut, culture: written.name });
    const cells: SheetDocumentCell[] = [];
    const widths: number[] = [];
    const kept = new Map<number, Map<KeptAsText, KeptFields>>();
    let row = 0;
    for (let records = await reader.read(); records !== undefined; records = await reader.read()) {
        for (const record of records) {
            if (row === rowCount) throw new SnapshotError(`The file holds more than the ${grouped(rowCount)} rows of a Sheet.`);
            if (record.length > columnCount) {
                throw new SnapshotError(`Row ${grouped(row + 1)} has ${grouped(record.length)} fields, more than the ${grouped(columnCount)} columns of a Sheet.`);
            }
            for (const [column, field] of record.entries()) {
                if (field === '') continue;
                if (cells.length >= maxCells) throw new SnapshotError(`The file holds more than the ${grouped(maxCells)} fields it is opened with.`);
                const address = new CellAddress(row, column);
                const width = textWidth(field);
                const widest = widths[column];
                if (widest === undefined || width > widest) widths[column] = width;
                if (allText || asText.has(column)) {
                    cells.push(new SheetDocumentCell(address, Entry.fromValue(Value.fromText(field))));
                    continue;
                }
                const { value, numberFormat, keptAsText } = readConstant(field, written);
                cells.push(new SheetDocumentCell(address, Entry.fromValue(value), numberFormat));
                if (keptAsText === undefined) continue;
                let reasons = kept.get(column);
                if (reasons === undefined) kept.set(column, reasons = new Map<KeptAsText, KeptFields>());
                const before = reasons.get(keptAsText);
                if (before === undefined) reasons.set(keptAsText, { count: 1, firstCell: address.toString(), firstText: field });
                else before.count++;
            }
            row++;
        }
    }

    const sheet = SheetDocument.of(own, sheetName, cells, { columnWidths: columnWidths(widths) });
    return {
        document: WorkbookDocument.of(own, sheetName, [sheet]),
        keptAsText: [...kept].toSorted(([a], [b]) => a - b).flatMap(([column, reasons]) => [...reasons].map(([reason, found]) => ({ column, reason, ...found }))),
        separator: reader.separator,
        encoding: reader.encoding,
    };
}

/** The fields of one column kept as text for one reason, counted as the file is read. */
interface KeptFields {
    count: number;
    readonly firstCell: string;
    readonly firstText: string;
}

/** The widths of the columns whose longest field is wider than a column is: that field's, and room for a format's own characters. */
function columnWidths(widths: readonly (number | undefined)[]): SheetDocumentColumnWidth[] {
    const runs: SheetDocumentColumnWidth[] = [];
    // A column no record reached is a hole, which a loop by index reads as undefined.
    for (let column = 0; column < widths.length; column++) {
        const longest = widths[column];
        if (longest === undefined || longest + 1 <= Sheet.defaultColumnWidth) continue;
        const width = Math.min(longest + 1, widestColumn);
        const last = runs[runs.length - 1];
        if (last !== undefined && last.last === column - 1 && last.width === width) runs[runs.length - 1] = new SheetDocumentColumnWidth(last.first, column, width, 'widenedByEntry');
        else runs.push(new SheetDocumentColumnWidth(column, column, width, 'widenedByEntry'));
    }
    return runs;
}
