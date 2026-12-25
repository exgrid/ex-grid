// A Pivot Report written to .xlsx as the cells it shows (ADR-0640), as ExPivot.Xlsx's PivotReportXlsxWriter writes it,
// cell for cell: the report filters said above the report, one row per header tier, each row's labels and values, the
// header rows and the label columns frozen. The report is asked of a report source as one Window of the whole report,
// so the file is one Report Version; it is planned whole (its styles and widths) and then written, or refused by name
// with nothing written.

import { decimalText } from '@ex-grid/data';
import {
    createXlsxWriter, defaultAlignment, defaultStyles, firstCustomNumberFormat, maxColumns, maxRows,
    type XlsxCellFormat, type XlsxCellInput, type XlsxColumnInput, type XlsxStyles,
} from '@ex-grid/data-xlsx';
import {
    excelFormatCode, isPivotPercentage, pivotReportNumbers, pivotWord, type PivotDisplayRow, type PivotFieldPlacement, type PivotLayout, type PivotReportAnswer,
    type PivotReportMetadata, type PivotReportSource, type PivotValue,
} from '@ex-grid/pivot-engine';
import { elementAt } from './must';
import { roundTrip } from './round-trip';
import { PivotXlsxError, type PivotXlsxNotCarried, type PivotXlsxOptions, type PivotXlsxResult } from './write-contract';

/** The characters a cell of Excel holds. */
const maxTextLength = 32_767;

/** The widest column Excel has, in characters. */
const maxColumnWidth = 255;

/** The characters a number in General takes at most, as a PivotTable shows it (ADR-0060). */
const generalWidth = 11;

/** The rows between two looks at the signal. */
const rowBatch = 256;

// How wide a text is, in characters of the default font: a UTF-16 unit counts one, a wide East Asian character and a
// character outside the Basic Multilingual Plane two. It is an estimate (Excel measures in its own font), made of
// whole numbers so that both writers make the same one.
function textWidth(text: string): number {
    let width = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        if (c >= 0xD800 && c <= 0xDBFF) {
            width += 2;
            i++;
        } else if ((c >= 0x1100 && c <= 0x115F) || (c >= 0x2E80 && c <= 0xA4CF) || (c >= 0xAC00 && c <= 0xD7A3) || (c >= 0xF900 && c <= 0xFAFF)
            || (c >= 0xFE30 && c <= 0xFE4F) || (c >= 0xFF00 && c <= 0xFF60) || (c >= 0xFFE0 && c <= 0xFFE6)) {
            width += 2;
        } else {
            width++;
        }
    }
    return width;
}

// Whether a file carries `text` in a cell: no half of a surrogate pair without the other.
function carried(text: string): boolean {
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        if (c >= 0xD800 && c <= 0xDBFF) {
            const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
            if (next < 0xDC00 || next > 0xDFFF) return false;
            i++;
        } else if (c >= 0xDC00 && c <= 0xDFFF) {
            return false;
        }
    }
    return true;
}

// The cell formats the sheet's cells point at, made as the plan meets them: a number format, bold or not, and a label's
// indent.
class StylePlan {
    readonly #formats: XlsxCellFormat[] = [...defaultStyles.cellFormats];
    readonly #byKey = new Map<string, number>([['0|0|0', 0]]);
    readonly #codes = new Map<string, number>();

    /** The id of a format code, the styles' own from 164. */
    numberFormat(code: string): number {
        let id = this.#codes.get(code);
        if (id === undefined) {
            id = firstCustomNumberFormat + this.#codes.size;
            this.#codes.set(code, id);
        }
        return id;
    }

    /** The index of the cell format with this number format, weight and indent. */
    style(numberFormatId: number, bold: boolean, indent: number): number {
        const key = `${String(numberFormatId)}|${bold ? '1' : '0'}|${String(indent)}`;
        let index = this.#byKey.get(key);
        if (index === undefined) {
            index = this.#formats.length;
            this.#formats.push(Object.freeze({
                numberFormatId, fontId: bold ? 1 : 0, fillId: 0, borderId: 0, protection: null,
                alignment: indent > 0 ? Object.freeze({ ...defaultAlignment, horizontal: 'left', indent }) : null,
            }));
            this.#byKey.set(key, index);
        }
        return index;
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

// What a report filter shows, as Excel shows a page field above a PivotTable: (All) while it hides nothing, the one
// Item shown, or (Multiple Items). Asking for two Items more than are hidden shows two that are not, where there are two.
async function filterShows(source: PivotReportSource, metadata: PivotReportMetadata, placement: PivotFieldPlacement,
    word: (id: string) => string, signal: AbortSignal | undefined): Promise<string> {
    if (placement.hiddenItems.length === 0) return word('all');
    const listed = await source.items({ version: metadata.version, field: placement.field, max: placement.hiddenItems.length + 2 }, signal);
    if (listed.refusal !== undefined) throw new PivotXlsxError('source', listed.refusal.message, listed.refusal);
    const shown = listed.items.filter(item => !item.isHidden);
    const [only] = shown;
    // None shown, over data that no longer holds the one Item shown, is said as the report's own band says it.
    return shown.length === 1 && only !== undefined ? only.label : word('multiple-items');
}

// A text a cell holds, or the refusal that names it.
function cellText(value: string, what: () => string): string {
    if (value.length > maxTextLength) {
        throw new PivotXlsxError('text', `${what()} is ${String(value.length)} characters long, and a cell of Excel holds at most ${String(maxTextLength)}.`);
    }
    if (!carried(value)) throw new PivotXlsxError('text', `${what()} holds half of a surrogate pair, which a file cannot carry.`);
    return value;
}

function shared(row: number, column: number, value: string, styleIndex: number): XlsxCellInput {
    return { row, column, type: 'sharedString', text: value, ...(styleIndex === 0 ? {} : { styleIndex }) };
}

// A value's number as a file holds it: an exact one from its own digits, any other as the shortest text that reads
// back as the same double.
function numberText(value: PivotValue): string {
    if (value.exact !== undefined) return decimalText(value.exact);
    if (!Number.isFinite(value.number)) throw new Error(`Internal: the report holds ${String(value.number)} as a value, which no cell holds.`);
    return roundTrip(value.number);
}

/**
 * Writes the report a layout makes of a report source's data to an `.xlsx` file, as the cells it shows (ADR-0640).
 *
 * The source is asked for one Window of the whole report, so the file is one Report Version: the source's data as it
 * stands when written. The report filters come first, one row each, then the header's tiers, then the report's rows:
 * labels as the text the report shows, values as numbers, Error Values as errors. The header rows and the label columns
 * are frozen. A Value Field's number format is written as the Excel format code that shows the same, and one Excel has
 * no code for is listed in the answer's `notCarried`, its cells written in General.
 *
 * Refuses with a {@link PivotXlsxError}, and writes nothing, when the source refuses, when the report has more rows or
 * columns than a worksheet, or when a label is text a cell cannot hold. Rejects with the signal's reason once it is
 * aborted, and with a `TypeError` for a sheet name Excel would not take.
 */
export async function writePivotReportXlsx(source: PivotReportSource, layout: PivotLayout, options: PivotXlsxOptions = {}): Promise<PivotXlsxResult> {
    const { settings = {}, sheetName = 'Pivot Report', signal, maxLeaves } = options;
    signal?.throwIfAborted();
    const update = await source.window({
        requestId: 'xlsx', layout, settings, window: { start: 0, count: maxRows }, markChanges: false,
        ...(maxLeaves === undefined ? {} : { maxLeaves }),
    }, signal);
    if (update.refusal !== undefined) throw new PivotXlsxError('source', update.refusal.message, update.refusal);
    const report: PivotReportAnswer = update;
    const { metadata, rows } = report;
    const label = metadata.settings.words;
    const word = (id: string): string => pivotWord(id, label === undefined ? undefined : wordId => label[wordId]);

    // ---- The sheet's shape -----------------------------------------------------------------------------
    const filters = metadata.layout.filters;
    const filterRows = filters.length === 0 ? 0 : filters.length + 1;
    const headerRows = metadata.headerTierCount + 1;
    const labelCount = metadata.labelColumns.length;
    const columnCount = Math.max(labelCount + metadata.valueColumns.length, filters.length === 0 ? 0 : 2);
    const firstRow = filterRows + headerRows;
    if (metadata.rowCount > rows.length || firstRow + metadata.rowCount > maxRows) {
        throw new PivotXlsxError('tooManyRows',
            `The report has ${String(metadata.rowCount)} rows, which with its ${String(firstRow)} rows of filters and headers is more than a worksheet's ${String(maxRows)}.`);
    }
    if (columnCount > maxColumns) {
        throw new PivotXlsxError('tooManyColumns',
            `The report has ${String(columnCount)} columns, its label columns counted, which is more than a worksheet's ${String(maxColumns)}.`);
    }

    // ---- The plan: each Value Field's format, every cell's style and each column's width ---------------
    const plan = new StylePlan();
    const widths = Array.from({ length: columnCount }, () => 0);
    const widen = (column: number, width: number): void => {
        if (width > elementAt(widths, column)) widths[column] = width;
    };
    const numbers = pivotReportNumbers(metadata.settings);
    const notCarried: PivotXlsxNotCarried[] = [];
    // Per Value Field: the number format's id, and whether Excel shows it as the report does.
    const valueFormats = metadata.layout.values.map((value, index): { readonly id: number; readonly carried: boolean } => {
        const format = value.numberFormat;
        if (format === undefined) {
            return isPivotPercentage(value.showValuesAs) ? { id: plan.numberFormat('0.00%'), carried: true } : { id: 0, carried: true };
        }
        const code = excelFormatCode(format, numbers);
        if (code !== undefined) return { id: plan.numberFormat(code), carried: true };
        notCarried.push(Object.freeze({ valueField: index, caption: elementAt(metadata.valueCaptions, index), format }));
        return { id: 0, carried: false };
    });
    const general = Object.freeze({ id: 0, carried: true });

    const filterCells: { readonly caption: string; readonly shows: string }[] = [];
    for (const placement of filters) {
        const field = source.fields.find(candidate => candidate.name === placement.field);
        const caption = cellText(field === undefined ? placement.field : field.caption, () => `The caption of the report filter '${placement.field}'`);
        const shows = cellText(await filterShows(source, metadata, placement, word, signal), () => `What the report filter '${placement.field}' shows`);
        filterCells.push({ caption, shows });
        widen(0, textWidth(caption));
        widen(1, textWidth(shows));
        signal?.throwIfAborted();
    }

    const headerStyle = plan.style(0, true, 0);
    for (const [index, column] of metadata.labelColumns.entries()) {
        widen(index, textWidth(cellText(column.header, () => `The header of the label column '${column.name}'`)));
    }
    for (const [index, column] of metadata.valueColumns.entries()) {
        widen(labelCount + index, textWidth(cellText(column.header, () => `The header of the value column '${column.name}'`)));
    }
    for (const span of metadata.headerSpans) {
        const share = Math.ceil(textWidth(cellText(span.label, () => `The header '${span.label.slice(0, 40)}'`)) / span.columnCount);
        for (let i = 0; i < span.columnCount; i++) widen(labelCount + span.firstColumn + i, share);
    }

    // Each row's styles are found again when it is written; the plan only has to have met them, and the widths.
    const styleOfLabel = (row: PivotDisplayRow, indent: number): number => plan.style(0, isBold(row), indent);
    const formatOf = (row: PivotDisplayRow, column: number): { readonly id: number; readonly carried: boolean } => {
        // The Value Field a cell shows: its row's, its column's, or the one Value Field.
        const own = elementAt(metadata.valueColumns, column).valueField;
        const field = row.valueField >= 0 ? row.valueField : own >= 0 ? own : valueFormats.length === 1 ? 0 : -1;
        return field >= 0 ? elementAt(valueFormats, field) : general;
    };
    const empty = metadata.layout.emptyCells === undefined ? undefined : cellText(metadata.layout.emptyCells, () => 'What an empty cell shows');
    for (const [index, row] of rows.entries()) {
        if (row.role === 'pending') {
            throw new PivotXlsxError('source', `Row ${String(index + 1)} of the report was not answered by the source, and a file holds no row it cannot show.`);
        }
        if (row.labels.length !== labelCount || row.values.length !== metadata.valueColumns.length) {
            throw new Error("Internal: a row of the Window is not a row of the report's columns.");
        }
        for (const [column, cell] of row.labels.entries()) {
            if (cell.text === undefined) continue;
            cellText(cell.text, () => `The label of row ${String(index + 1)}`);
            styleOfLabel(row, cell.indent);
            widen(column, textWidth(cell.text) + 2 * cell.indent);
        }
        for (const [column, value] of row.values.entries()) {
            if (value === undefined) {
                // What the report shows in an empty cell, as text (ADR-0885).
                if (!row.carriesValues || empty === undefined) continue;
                plan.style(0, isBold(row), 0);
                widen(labelCount + column, textWidth(empty));
                continue;
            }
            const format = formatOf(row, column);
            plan.style(format.id, isBold(row), 0);
            widen(labelCount + column, value.error !== undefined || format.carried ? textWidth(value.text) : generalWidth);
        }
        if (index % rowBatch === rowBatch - 1) signal?.throwIfAborted();
    }

    // ---- The file ------------------------------------------------------------------------------------
    const columns: XlsxColumnInput[] = widths.map((width, index) => ({ first: index, last: index, width: Math.min(maxColumnWidth, width + 2), bestFit: true }));
    const writer = createXlsxWriter({ styles: plan.styles() });
    try {
        const sheet = writer.addSheet(sheetName, columns, 'visible', { rows: firstRow, columns: labelCount });
        for (const [index, filter] of filterCells.entries()) {
            sheet.write(shared(index, 0, filter.caption, 0));
            sheet.write(shared(index, 1, filter.shows, 0));
        }
        // A span's tier is its top one, counted up from the leaf row (1 sits directly above it, ADR-0032): the highest
        // tier is the sheet's first header row.
        for (let tier = metadata.headerTierCount; tier >= 1; tier--) {
            const spans = metadata.headerSpans.filter(span => span.tier === tier).toSorted((a, b) => a.firstColumn - b.firstColumn);
            for (const span of spans) {
                if (span.label !== '') sheet.write(shared(filterRows + metadata.headerTierCount - tier, labelCount + span.firstColumn, span.label, headerStyle));
            }
        }
        const leaf = firstRow - 1;
        for (const [index, column] of metadata.labelColumns.entries()) {
            if (column.header !== '') sheet.write(shared(leaf, index, column.header, headerStyle));
        }
        for (const [index, column] of metadata.valueColumns.entries()) {
            if (column.header !== '') sheet.write(shared(leaf, labelCount + index, column.header, headerStyle));
        }
        for (const [index, row] of rows.entries()) {
            const at = firstRow + index;
            for (const [column, cell] of row.labels.entries()) {
                if (cell.text !== undefined && cell.text !== '') sheet.write(shared(at, column, cell.text, styleOfLabel(row, cell.indent)));
            }
            for (const [column, value] of row.values.entries()) {
                if (value === undefined) {
                    if (row.carriesValues && empty !== undefined) sheet.write(shared(at, labelCount + column, empty, plan.style(0, isBold(row), 0)));
                    continue;
                }
                const styleIndex = plan.style(formatOf(row, column).id, isBold(row), 0);
                sheet.write({
                    row: at, column: labelCount + column,
                    ...(value.error === undefined ? { type: 'number', value: numberText(value) } : { type: 'error', value: value.error }),
                    ...(styleIndex === 0 ? {} : { styleIndex }),
                });
            }
            if (index % rowBatch === rowBatch - 1) {
                signal?.throwIfAborted();
                await sheet.flush();
            }
        }
        const file = await writer.complete();
        return Object.freeze({
            file, sourceVersion: metadata.sourceVersion, rowCount: metadata.rowCount, columnCount,
            notCarried: Object.freeze(notCarried),
        });
    } catch (error) {
        await writer.abandon();
        throw error;
    }
}

// The rows the grid paints in a heavier weight (Row Kind Group and Total, ADR-0024): a group row, a subtotal and a grand
// total.
function isBold(row: PivotDisplayRow): boolean {
    return row.role !== 'item';
}
