// A whole report painted to a PNG on a canvas (ADR-0886 section 4). It is asked for by a call, never on the path to a
// paint, and measures its own text on its own canvas: no cell of a grid is measured and no layout is read.

import type { PivotReportTable, PivotTableHeader } from '@ex-grid/pivot-engine';
import { elementAt } from './must';

/** How a report's picture is painted. A key left out takes the default its comment names. */
export interface PivotPictureOptions {
    /** A title above the report; none when left out. */
    readonly title?: string;
    /** The pivot on the page whose colours and font the picture takes, as they are painted there: its root, or an element
     * around it. Black on white in the system's font when left out. */
    readonly look?: Element;
    /** The picture's pixels to a CSS pixel; the screen's when left out. */
    readonly scale?: number;
}

/** A picture not painted: the report is larger than a browser's canvas holds. A smaller scale may fit it; a longer report is
 * for paper or a file. */
export class PivotPictureError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'PivotPictureError';
    }
}

// The most a canvas holds in the browsers the family is tested in: pixels a side, and in all.
const mostSide = 32_767;
const mostPixels = 268_435_456;

interface Look {
    /** What stands behind the report, the furthest first. */
    readonly grounds: readonly string[];
    readonly color: string;
    readonly headerGround: string | undefined;
    readonly headerColor: string;
    readonly family: string;
    readonly size: number;
}

function lookOf(around: Element | undefined): Look {
    if (around === undefined) return { grounds: ['#fff'], color: '#000', headerGround: undefined, headerColor: '#000', family: 'system-ui, sans-serif', size: 14 };
    const drawn = around.querySelector('.ex-grid');
    const grid = drawn === null ? around : drawn;
    const style = getComputedStyle(grid);
    const grounds: string[] = [];
    for (let at: Element | null = grid; at !== null; at = at.parentElement) grounds.unshift(getComputedStyle(at).backgroundColor);
    const header = grid.querySelector('.ex-header');
    const headerStyle = header === null ? undefined : getComputedStyle(header);
    return {
        // Under a page with no ground of its own, the browser's is white.
        grounds: ['#fff', ...grounds],
        color: style.color,
        headerGround: headerStyle?.backgroundColor,
        headerColor: headerStyle === undefined ? style.color : headerStyle.color,
        family: style.fontFamily,
        size: Number.parseFloat(style.fontSize),
    };
}

/**
 * Paints a report read whole (`pivotReportTable`) to a PNG: its title, its report filters, its header and every row. Refuses
 * with a {@link PivotPictureError} when the picture is larger than a browser's canvas holds, rather than hand over one blank or
 * cut short.
 */
export async function pivotReportPicture(table: PivotReportTable, options: PivotPictureOptions = {}): Promise<Blob> {
    const { title, scale = window.devicePixelRatio } = options;
    if (!Number.isFinite(scale) || scale <= 0) throw new RangeError(`A picture's scale is above 0, and ${String(scale)} is not.`);
    const look = lookOf(options.look);
    const { size } = look;
    const pad = 8;
    const indent = 16;
    const margin = 12;
    const rowHeight = Math.round(size * 1.9);
    const titleHeight = title === undefined ? 0 : Math.round(size * 2.4);
    const filterHeight = table.filters.length === 0 ? 0 : table.filters.length * rowHeight + Math.round(rowHeight / 2);
    const headerRows = table.headerTiers.length + 1;
    const height = 2 * margin + titleHeight + filterHeight + (headerRows + table.rows.length) * rowHeight;
    const refuse = (width: number | undefined): never => {
        const at = width === undefined ? `${String(Math.round(height * scale))} pixels tall` : `${String(Math.round(width * scale))} by ${String(Math.round(height * scale))} pixels`;
        throw new PivotPictureError(`The report's picture would be ${at}, which is more than a browser paints. Print the report or write it to a file, or ask for a smaller scale.`);
    };
    if (height * scale > mostSide) return refuse(undefined);
    // A font the page loads is there before it is measured with.
    await document.fonts.ready;

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (context === null) throw new Error('The browser gave no canvas to paint the report on.');
    const font = (bold: boolean, px = size): string => `${bold ? '600 ' : ''}${String(px)}px ${look.family}`;
    const titleFont = font(true, Math.round(size * 1.3));

    // ---- Each column as wide as its longest text ----------------------------------------------------------
    const labelCount = table.labelHeaders.length;
    const widths = [...table.labelHeaders, ...table.valueHeaders].map(() => 0);
    const widen = (column: number, width: number): void => { widths[column] = Math.max(elementAt(widths, column), Math.ceil(width) + 2 * pad); };
    const measured = (text: string): number => (text === '' ? 0 : context.measureText(text).width);
    context.font = font(true);
    table.labelHeaders.forEach((header, column) => { widen(column, measured(header)); });
    table.valueHeaders.forEach((header, column) => { widen(labelCount + column, measured(header)); });
    for (const bold of [false, true]) {
        context.font = font(bold);
        for (const row of table.rows) {
            if ((row.role !== 'item') !== bold) continue;
            row.labels.forEach((cell, column) => { widen(column, measured(cell.text) + cell.indent * indent); });
            row.values.forEach((cell, column) => { widen(labelCount + column, measured(cell.text)); });
        }
    }
    const spanned = (header: PivotTableHeader): number =>
        widths.slice(labelCount + header.firstColumn, labelCount + header.firstColumn + header.columnCount).reduce((sum, width) => sum + width, 0);
    context.font = font(true);
    // The innermost first, so that a header over others finds them as wide as they will be.
    for (const tier of table.headerTiers.toReversed()) {
        for (const header of tier) {
            const short = Math.ceil(measured(header.label)) + 2 * pad - spanned(header);
            if (short <= 0) continue;
            const share = Math.ceil(short / header.columnCount);
            for (let i = 0; i < header.columnCount; i++) widths[labelCount + header.firstColumn + i] = elementAt(widths, labelCount + header.firstColumn + i) + share;
        }
    }
    const lefts: number[] = [];
    let right = margin;
    for (const width of widths) {
        lefts.push(right);
        right += width;
    }
    const captions = table.filters.reduce((most, filter) => Math.max(most, measured(filter.caption)), 0);
    const filtersRight = table.filters.reduce((most, filter) => Math.max(most, measured(filter.shows)), 0) + captions + 2 * margin + 4 * pad;
    context.font = titleFont;
    const width = Math.ceil(Math.max(right + margin, table.filters.length === 0 ? 0 : filtersRight, title === undefined ? 0 : measured(title) + 2 * (margin + pad)));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    if (canvas.width > mostSide || canvas.width * canvas.height > mostPixels) return refuse(width);

    // ---- The picture --------------------------------------------------------------------------------------
    context.scale(canvas.width / width, canvas.height / height);
    context.textBaseline = 'middle';
    for (const ground of look.grounds) {
        context.fillStyle = ground;
        context.fillRect(0, 0, width, height);
    }
    // A rule of one of the picture's own pixels, in the text's colour let through.
    const rule = (left: number, top: number, length: number, alpha: number): void => {
        context.globalAlpha = alpha;
        context.fillRect(left, Math.round(top * scale) / scale - 1 / scale, length, 1 / scale);
        context.globalAlpha = 1;
    };
    const write = (text: string, left: number, across: number, top: number, end: boolean): void => {
        context.textAlign = end ? 'right' : 'left';
        context.fillText(text, end ? left + across - pad : left + pad, top + rowHeight / 2);
    };
    let y = margin;
    context.fillStyle = look.color;
    if (title !== undefined) {
        context.font = titleFont;
        context.fillText(title, margin + pad, y + titleHeight / 2 - pad / 2);
        y += titleHeight;
    }
    for (const filter of table.filters) {
        context.font = font(false);
        context.globalAlpha = 0.7;
        write(filter.caption, margin, 0, y, false);
        context.globalAlpha = 1;
        write(filter.shows, margin + captions + 2 * pad, 0, y, false);
        y += rowHeight;
    }
    if (table.filters.length > 0) y += Math.round(rowHeight / 2);

    const tableWidth = right - margin;
    if (look.headerGround !== undefined) {
        context.fillStyle = look.headerGround;
        context.fillRect(margin, y, tableWidth, headerRows * rowHeight);
    }
    context.fillStyle = look.headerColor;
    context.font = font(true);
    for (const tier of table.headerTiers) {
        for (const header of tier) {
            const left = elementAt(lefts, labelCount + header.firstColumn);
            write(header.label, left, 0, y, false);
            rule(left + pad, y + header.rowCount * rowHeight, spanned(header) - 2 * pad, 0.3);
        }
        y += rowHeight;
    }
    table.labelHeaders.forEach((header, column) => { write(header, elementAt(lefts, column), elementAt(widths, column), y, false); });
    table.valueHeaders.forEach((header, column) => { write(header, elementAt(lefts, labelCount + column), elementAt(widths, labelCount + column), y, true); });
    y += rowHeight;
    rule(margin, y, tableWidth, 0.8);
    context.fillStyle = look.color;
    for (const row of table.rows) {
        if (row.role === 'group') {
            context.globalAlpha = 0.06;
            context.fillRect(margin, y, tableWidth, rowHeight);
            context.globalAlpha = 1;
        } else if (row.role !== 'item') {
            rule(margin, y, tableWidth, 0.45);
        }
        context.font = font(row.role !== 'item');
        for (const [column, cell] of row.labels.entries()) write(cell.text, elementAt(lefts, column) + cell.indent * indent, 0, y, false);
        for (const [column, cell] of row.values.entries()) write(cell.text, elementAt(lefts, labelCount + column), elementAt(widths, labelCount + column), y, true);
        y += rowHeight;
        rule(margin, y, tableWidth, 0.12);
    }
    return await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(blob => {
            if (blob !== null) resolve(blob);
            // A browser that holds less than the limits above gives nothing back.
            else reject(new PivotPictureError(`The browser could not paint the report's picture of ${String(canvas.width)} by ${String(canvas.height)} pixels. Print the report or write it to a file, or ask for a smaller scale.`));
        }, 'image/png');
    });
}
