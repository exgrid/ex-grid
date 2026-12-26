// A whole report as an HTML document of its own (ADR-0886 section 3): what a browser prints and saves as a PDF, and what a
// server hands to a renderer. With a paper, the value columns are dealt into tables no wider than the page, since a
// browser cuts off a wider one and says nothing. Every width is a whole number, so the C# engine's
// PivotReportTable.ToHtml writes the same document character for character.

import { elementAt } from '../must';
import type { PivotReportTable, PivotTableHeader, PivotTableRow } from './report-table';

/** The paper a report is cut to. */
export type PivotPaper = 'a4' | 'a3' | 'letter' | 'legal';

/** Which way the paper lies. */
export type PivotPaperOrientation = 'portrait' | 'landscape';

/** How a report's document is written. A key left out takes the default its comment names. */
export interface PivotHtmlOptions {
    /** The document's title, which stands above the report too; none when left out. */
    readonly title?: string;
    /** The paper the report is cut to: its value columns in as many tables as the paper's width needs, each on a page of
     * its own with the label columns repeated. One table of every column when left out. */
    readonly paper?: PivotPaper;
    /** Which way the paper lies; `landscape` when left out. Read only with a `paper`. */
    readonly orientation?: PivotPaperOrientation;
    /** CSS added after the document's own. */
    readonly css?: string;
}

// The paper's sides in points, the shorter first, and its name in CSS.
const papers: Readonly<Record<PivotPaper, { readonly name: string; readonly short: number; readonly long: number }>> = {
    a4: { name: 'A4', short: 595, long: 842 },
    a3: { name: 'A3', short: 842, long: 1191 },
    letter: { name: 'letter', short: 612, long: 792 },
    legal: { name: 'legal', short: 612, long: 1008 },
};

// Tenths of a point: the page's margin, a character at 9pt, a cell's padding, an indent. The character is wider than a bold
// digit of the system fonts, 0.73 of the size. In a wider font still, the browser widens the column to its figure, so two
// figures never touch.
const margin = 280;
const character = 66;
const padding = 100;
const indentStep = 100;

const baseCss = 'body{margin:0;font:9pt system-ui,sans-serif;color:#000;background:#fff}'
    + 'h1{font-size:13pt;margin:0 0 8pt}'
    + 'table{border-collapse:collapse;font-variant-numeric:tabular-nums}'
    + 'th,td{padding:2pt 4pt;text-align:left;vertical-align:top;overflow-wrap:anywhere}'
    + '.ex-filters{margin-bottom:8pt}'
    + '.ex-filters th{font-weight:normal;color:#555}'
    + '.ex-report thead{display:table-header-group}'
    + '.ex-report thead tr:last-child>*{border-bottom:1pt solid #000}'
    + '.ex-report thead th[colspan]{border-bottom:.5pt solid #888}'
    + '.ex-report tr{break-inside:avoid}'
    + '.ex-report tbody th{font-weight:normal}'
    + '.ex-report tbody td{border-bottom:.5pt solid #ddd}'
    + '.ex-report tbody th{border-bottom:.5pt solid #ddd}'
    + '.ex-report .ex-value{text-align:right;white-space:nowrap}'
    + '.ex-report tbody .ex-group>*,.ex-report tbody .ex-total>*{font-weight:bold}'
    + '.ex-report tbody .ex-total>*{border-top:.5pt solid #888}'
    + '.ex-report+.ex-report{break-before:page;margin-top:12pt}';

/** A report read whole as an HTML document: UTF-8, no script, and nothing asked of the network. */
export function pivotReportHtml(table: PivotReportTable, options: PivotHtmlOptions = {}): string {
    const { title, paper, orientation = 'landscape', css = '' } = options;
    if (/<\/style/i.test(css)) throw new TypeError("The CSS holds '</style', which would end the document's stylesheet.");
    const deepest = table.rows.reduce((most, row) => row.labels.reduce((deep, cell) => Math.max(deep, cell.indent), most), 0);
    let style = baseCss;
    for (let level = 1; level <= deepest; level++) style += `.ex-indent-${String(level)}{padding-left:${String(4 + level * 10)}pt}`;
    let tables: string;
    if (paper === undefined) {
        tables = reportMarkup(table, 0, table.valueHeaders.length, undefined);
    } else {
        // A name from outside the union, a Consumer's JavaScript, names no paper.
        const sheet = Object.hasOwn(papers, paper) ? papers[paper] : undefined;
        if (sheet === undefined) throw new RangeError(`'${paper}' is not a paper a report is cut to.`);
        const side = orientation === 'portrait' ? sheet.short : sheet.long;
        style += `@page{size:${sheet.name} ${orientation === 'portrait' ? 'portrait' : 'landscape'};margin:28pt;`
            + '@bottom-right{content:counter(page) " / " counter(pages);font:8pt system-ui,sans-serif}}';
        tables = pagesOf(table, side * 10 - 2 * margin).map(page => reportMarkup(table, page.from, page.to, page.widths)).join('');
    }
    const lang = table.locale === undefined || table.locale === 'invariant' ? '' : ` lang="${escaped(table.locale)}"`;
    return `<!DOCTYPE html>\n<html${lang}><head><meta charset="utf-8"><title>${title === undefined ? '' : escaped(title)}</title><style>${style}${css}</style></head><body>`
        + (title === undefined ? '' : `<h1>${escaped(title)}</h1>`)
        + (table.filters.length === 0 ? '' : `<table class="ex-filters">${table.filters.map(filter =>
            `<tr><th scope="row">${escaped(filter.caption)}</th><td>${escaped(filter.shows)}</td></tr>`).join('')}</table>`)
        + `${tables}</body></html>\n`;
}

// The value columns of one table, and every column's width, the label columns' first.
interface Page {
    readonly from: number;
    readonly to: number;
    readonly widths: readonly number[];
}

const natural = (width: number): number => width * character + padding;

// The value columns dealt into tables of at most `usable` tenths of a point: at least one each, however wide.
function pagesOf(table: PivotReportTable, usable: number): readonly Page[] {
    const labels = table.labelHeaders.map((header, column) => natural(table.rows.reduce((most, row) => {
        const cell = elementAt(row.labels, column);
        return Math.max(most, textWidth(cell.text) + Math.ceil(cell.indent * indentStep / character));
    }, textWidth(header))));
    // The labels take half the page at most, and wrap in it.
    const half = Math.floor(usable / 2);
    const taken = labels.reduce((sum, width) => sum + width, 0);
    const labelWidths = taken <= half ? labels : labels.map(width => Math.min(width, Math.floor(half / labels.length)));
    const room = usable - labelWidths.reduce((sum, width) => sum + width, 0);
    const widths = table.valueHeaders.map((header, column) =>
        table.rows.reduce((most, row) => Math.max(most, textWidth(elementAt(row.values, column).text)), textWidth(header)));
    for (const tier of table.headerTiers) {
        for (const header of tier) {
            const share = Math.ceil(textWidth(header.label) / header.columnCount);
            for (let i = header.firstColumn; i < header.firstColumn + header.columnCount; i++) widths[i] = Math.max(elementAt(widths, i), share);
        }
    }
    const values = widths.map(width => Math.min(natural(width), room));
    const pages: Page[] = [];
    let from = 0;
    do {
        let to = from;
        let used = 0;
        while (to < values.length && (to === from || used + elementAt(values, to) <= room)) used += elementAt(values, to++);
        pages.push({ from, to, widths: [...labelWidths, ...values.slice(from, to)] });
        from = to;
    } while (from < values.length);
    return pages;
}

// The report's table with the value columns from `from` up to `to`.
function reportMarkup(table: PivotReportTable, from: number, to: number, widths: readonly number[] | undefined): string {
    const labelCount = table.labelHeaders.length;
    let html = '<table class="ex-report"';
    if (widths !== undefined) {
        const px = widths.map(pixels);
        html += ` width="${String(px.reduce((sum, width) => sum + width, 0))}"><colgroup>${px.map(width => `<col width="${String(width)}">`).join('')}</colgroup>`;
    } else {
        html += '>';
    }
    html += '<thead>';
    // The value columns a header of a tier above still covers, by how many more rows.
    const covered = Array.from({ length: to }, () => 0);
    for (const tier of table.headerTiers) {
        html += `<tr>${blank(labelCount)}`;
        let column = from;
        while (column < to) {
            if (elementAt(covered, column) > 0) {
                column++;
                continue;
            }
            const header = headerAt(tier, column);
            // A header cut by the page's edge stands again over its columns on the next.
            const end = header === undefined ? nextHeader(tier, covered, column, to) : Math.min(to, header.firstColumn + header.columnCount);
            if (header === undefined) {
                html += blank(end - column);
            } else {
                html += `<th scope="colgroup" colspan="${String(end - column)}"${header.rowCount > 1 ? ` rowspan="${String(header.rowCount)}"` : ''}>${escaped(header.label)}</th>`;
                for (let i = column; i < end; i++) covered[i] = header.rowCount;
            }
            column = end;
        }
        html += '</tr>';
        for (let i = from; i < to; i++) covered[i] = Math.max(0, elementAt(covered, i) - 1);
    }
    html += `<tr>${table.labelHeaders.map(header => `<th scope="col">${escaped(header)}</th>`).join('')}`
        + `${table.valueHeaders.slice(from, to).map(header => `<th scope="col" class="ex-value">${escaped(header)}</th>`).join('')}</tr></thead><tbody>`;
    const parts = [html];
    for (const row of table.rows) parts.push(rowMarkup(row, from, to));
    parts.push('</tbody></table>');
    return parts.join('');
}

function rowMarkup(row: PivotTableRow, from: number, to: number): string {
    const kind = row.role === 'item' ? '' : row.role === 'group' ? ' class="ex-group"' : ' class="ex-total"';
    return `<tr${kind}>${row.labels.map(cell => (cell.text === '' ? '<td></td>'
        : `<th scope="row"${cell.indent > 0 ? ` class="ex-indent-${String(cell.indent)}"` : ''}>${escaped(cell.text)}</th>`)).join('')}`
        + `${row.values.slice(from, to).map(cell => `<td class="ex-value">${escaped(cell.text)}</td>`).join('')}</tr>`;
}

function headerAt(tier: readonly PivotTableHeader[], column: number): PivotTableHeader | undefined {
    return tier.find(header => header.firstColumn <= column && column < header.firstColumn + header.columnCount);
}

// Where the run of columns under no header of this row ends.
function nextHeader(tier: readonly PivotTableHeader[], covered: readonly number[], from: number, to: number): number {
    let column = from;
    while (column < to && elementAt(covered, column) === 0 && headerAt(tier, column) === undefined) column++;
    return column;
}

const blank = (columns: number): string => (columns === 0 ? '' : columns === 1 ? '<td></td>' : `<td colspan="${String(columns)}"></td>`);

// Tenths of a point as whole CSS pixels, rounded down, so that a page's columns together stay within it.
const pixels = (width: number): number => Math.floor(width * 2 / 15);

const escaped = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

// How wide a text is in characters: a UTF-16 unit counts one, a wide East Asian character and a character outside the Basic
// Multilingual Plane two, as the .xlsx writers count it (ADR-0640 section 4).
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
