// What of a Board is cut, or lies out of sight, as it is drawn (ADR-0892): what draw_board's answer tells the AI, which cannot
// look at the screen. C#'s BoardSight, held to the same words by the shared cases. By arithmetic alone, over the widths of letters the
// grid is given: nothing is drawn and nothing is measured.

import { buildScene, ChartRefusedError } from '@ex-grid/chart';
import { gridCellMetrics, type CellTextMetrics, type GridColumn } from '@ex-grid/core';
import { CellAddress, CellRange, Sheet, Workbook } from '@ex-grid/sheet-engine';
import type { BoundBoard, BoundChartView, BoundGridView } from './bound-board';
import type { BoundSheetView } from './bound-sheet';
import { defined } from './must';
import type { ShapedRow } from './shaped-grid';
import { grouped, label, oneLine, told } from './words';

// A Board draws its views at the grid's own Density, compact: a row, a header, a Formula Bar and the Sheet Tabs are each as tall.
const rowPx = 28;
/** What a scrollbar takes (ADR-0029). A Sheet always has both, being as large as Excel's. */
const scrollbarPx = 12;
/** The gap between views and between rows, in CSS pixels. */
export const boardGap = 12;
/** The widest, in characters, a Sheet's column is made to show what its cells hold. */
const widestFitted = 60;
/** The tallest row an AI is told to ask for, so that a long sheet is scrolled and not drawn a page high. */
const tallestTold = 1000;

/** A view's width in pixels at a Board `width` wide: its share of its row. */
export function shareOf(width: number, share: number, shares: number, views: number): number {
    return Math.max(120, Math.floor((width - boardGap * (views - 1)) * share / shares));
}

/** What is cut or out of sight, a line a view, or nothing where all is seen. `width` is the Board's in pixels; without it nothing is
 * said of what depends on it. */
export function saySight(bound: BoundBoard, width: number | undefined): string {
    const lines = bound.board.layout.flatMap(row => {
        const shares = row.cells.reduce((sum, cell) => sum + cell.width, 0);
        return row.cells.flatMap(cell => {
            const view = bound.view(cell.view);
            const px = width === undefined ? undefined : shareOf(width, cell.width, shares, row.cells.length);
            const said = view.kind === 'sheet' ? sheetSight(view, px, row.height)
                : view.kind === 'grid' ? gridSight(view)
                    : view.kind === 'chart' && px !== undefined ? chartSight(view, px, row.height) : [];
            const { id, title } = view.view;
            return said.length === 0 ? [] : [`\n- ${title === '' ? id : `${id} ("${oneLine(title)}")`}: ${said.join(' ')}`];
        });
    });
    return lines.length === 0 ? '' : `\nCut or out of sight, as it is drawn:${lines.join('')}`;
}

// ---- A sheet ----

function sheetSight(view: BoundSheetView, px: number | undefined, height: number): string[] {
    const workbook = view.computed();
    const written = Workbook.open(view.written);
    const several = workbook.sheets.length > 1;
    return workbook.sheets.flatMap(sheet => {
        const cells = [...sheet.valueAddresses].filter(({ row, column }) => !isHiddenRow(sheet, row) && !sheet.hiddenColumns.has(column));
        if (cells.length === 0) return [];
        const named = several ? `On ${sheet.name}, ` : '';
        const said = [...narrowColumns(sheet, written.find(sheet.name), cells), ...outOfSight(sheet, cells, px, height, several)];
        return said.map(text => (named === '' ? `${text.charAt(0).toUpperCase()}${text.slice(1)}` : `${named}${text}`));
    });
}

// A row the user hid, or an AutoFilter leaves out.
function isHiddenRow(sheet: Sheet, row: number): boolean {
    return sheet.hiddenRows.has(row) || sheet.filteredRows.has(row);
}

// The columns whose width the Board gave, narrower than what their cells show.
function narrowColumns(sheet: Sheet, written: Sheet | undefined, cells: readonly CellAddress[]): string[] {
    const metrics = gridCellMetrics({});
    const narrow = new Map<number, { width: number; hashes: CellAddress[]; cut: CellAddress[]; needed: number }>();
    for (const address of cells) {
        const { column } = address;
        const width = sheet.getColumnWidth(column)?.width;
        // One the user made narrow is as they want it.
        if (width === undefined || written?.getColumnWidth(column)?.width !== width) continue;
        const text = sheet.getDisplay(address, widestFitted).text;
        const charged = sheet.getFont(address).bold ? metrics.bold : metrics;
        const room = width * metrics.digitWidthPx;
        if (charged.textWidthPx(text) <= room) continue;
        const isNumber = sheet.getValue(address)?.kind === 'number';
        // General writes a number shorter where its column is narrow, and shows #### only where not even that fits.
        if (isNumber && sheet.getNumberFormat(address).isGeneral && fitsShorter(sheet, address, width, room, charged)) continue;
        const found = narrow.get(column) ?? { width, hashes: [], cut: [], needed: 0 };
        (isNumber ? found.hashes : found.cut).push(address);
        found.needed = Math.max(found.needed, Math.min(widestFitted, Math.ceil(charged.textWidthPx(text) / metrics.digitWidthPx)));
        narrow.set(column, found);
    }
    return [...narrow].toSorted(([a], [b]) => a - b).map(([column, { width, hashes, cut, needed }]) => {
        const what = [
            ...(hashes.length === 0 ? [] : [`shows #### in ${cellsSaid(hashes)}`]),
            ...(cut.length === 0 ? [] : [`cuts the text of ${cellsSaid(cut)}`]),
        ];
        return `column ${CellAddress.columnName(column)}, ${String(width)} wide, ${what.join(' and ')}: ${String(needed)} shows ${hashes.length + cut.length === 1 ? 'it' : 'them'} whole.`;
    });
}

function fitsShorter(sheet: Sheet, address: CellAddress, width: number, room: number, metrics: CellTextMetrics): boolean {
    for (let characters = Math.floor(width + 1e-9) + 1; characters > 0; characters--) {
        const display = sheet.getDisplay(address, characters);
        if (!display.cannotShow && metrics.textWidthPx(display.text) <= room) return true;
    }
    return false;
}

// The rows and columns in use that are reached only by scrolling.
function outOfSight(sheet: Sheet, cells: readonly CellAddress[], px: number | undefined, height: number, tabs: boolean): string[] {
    const said: string[] = [];
    const lastRow = Math.max(...cells.map(({ row }) => row));
    const above = (tabs ? 3 : 2) * rowPx + scrollbarPx;
    const rows = Array.from({ length: lastRow + 1 }, (_, row) => row).filter(row => !isHiddenRow(sheet, row));
    const seen = Math.max(0, Math.floor((height - above) / rowPx));
    if (rows.length > seen) {
        const first = defined(rows[seen], 'the first row out of sight');
        const needed = rows.length * rowPx + above;
        said.push(`${first === lastRow ? `row ${grouped(first + 1)} is` : `rows ${grouped(first + 1)} to ${grouped(lastRow + 1)} are`} reached only by scrolling`
            + `${needed <= tallestTold ? `: a height of ${String(needed)} shows all ${grouped(rows.length)}` : ''}.`);
    }
    if (px === undefined) return said;
    const metrics = gridCellMetrics({});
    const text = metrics.for('text');
    const widths = columnWidths(sheet, cells, metrics);
    const beside = text.estimatePx(String(sheet.workbook.size.rows)) + scrollbarPx;
    const columns = widths.map((width, column) => ({ width, column })).filter(({ column }) => !sheet.hiddenColumns.has(column));
    let right = beside;
    const past = columns.filter(({ width }) => { right += width; return right > px; });
    const [first] = past;
    const last = past.at(-1);
    if (first === undefined || last === undefined) return said;
    const [from, to] = [CellAddress.columnName(first.column), CellAddress.columnName(last.column)];
    said.push(`${from === to ? `column ${from} lies` : `columns ${from} to ${to} lie`} past its right edge, wholly or in part: it is ${grouped(px)} pixels wide and needs ${grouped(Math.ceil(right))}.`);
    return said;
}

// Each column's width in pixels as the Board draws it, from A to the last in use: one given no width is as wide as what it shows.
function columnWidths(sheet: Sheet, cells: readonly CellAddress[], metrics: CellTextMetrics): number[] {
    const pxOf = (characters: number) => characters * metrics.digitWidthPx + 2 * metrics.cellHorizontalPaddingPx;
    const widths = Array.from({ length: Math.max(...cells.map(({ column }) => column)) + 1 }, (_, column) => {
        const given = sheet.getColumnWidth(column)?.width;
        return given === undefined ? Math.ceil(pxOf(Sheet.defaultColumnWidth)) : pxOf(given);
    });
    for (const address of cells) {
        const { column } = address;
        if (sheet.getColumnWidth(column) !== undefined) continue;
        const charged = sheet.getFont(address).bold ? metrics.bold : metrics;
        const needed = Math.ceil(charged.textWidthPx(sheet.getDisplay(address, widestFitted).text) + 2 * metrics.cellHorizontalPaddingPx);
        widths[column] = Math.max(defined(widths[column], 'a column in use'), Math.min(needed, pxOf(widestFitted)));
    }
    return widths;
}

// Cells by address, a run down a column as a range.
function cellsSaid(cells: readonly CellAddress[]): string {
    const runs: CellRange[] = [];
    for (const address of [...cells].toSorted((a, b) => a.row - b.row)) {
        const last = runs.at(-1);
        if (last?.last.row === address.row - 1) runs[runs.length - 1] = new CellRange(last.first, address);
        else runs.push(new CellRange(address));
    }
    return told(runs, run => run.toString());
}

// ---- A grid ----

// The columns whose width the Board gave, too narrow for the numbers and the dates in them. Text that is cut shows an ellipsis and is
// read whole under the pointer, and a column given no width is fitted.
function gridSight(view: BoundGridView): string[] {
    const { snapshot } = view;
    if (snapshot === undefined) return [];
    const metrics = gridCellMetrics({});
    const { window } = view.source.snapshot();
    const { viewState } = view.view.grid;
    return view.columns.flatMap(column => {
        const { width } = column;
        const given = viewState.columns.find(state => state.column === column.name)?.width;
        if (typeof width !== 'object' || !('px' in width) || typeof given !== 'object' || !('px' in given) || given.px !== width.px) return [];
        if (column.type !== 'number' && column.type !== 'date') return [];
        const required = Math.max(0, ...widestTexts(window, column).map(text => Math.ceil(metrics.estimatePx(text))));
        return required <= width.px ? []
            : [`Column ${label(column.name)}, ${String(width.px)} wide, shows #### where a value does not fit: ${String(required)} shows them whole.`];
    });
}

// The texts among which a column's widest is: of its rows the least and the greatest value's, and every figure's.
function widestTexts(rows: readonly ShapedRow[], column: GridColumn<ShapedRow>): string[] {
    const { value, format } = column;
    if (format === undefined) throw new Error(`Internal: column '${column.name}' writes no value.`);
    const texts: string[] = [];
    let [least, greatest]: (ShapedRow | undefined)[] = [undefined, undefined];
    let [low, high] = [Infinity, -Infinity];
    for (const row of rows) {
        const held = value(row);
        if (held === null || held === undefined) continue;
        if (row.kind !== 'detail') {
            texts.push(format(held));
            continue;
        }
        const raw = row.snapshot.column(column.name).valueAt(row.at);
        const number = typeof held === 'number' ? held : Number(raw);
        if (number < low) [low, least] = [number, row];
        if (number > high) [high, greatest] = [number, row];
    }
    for (const row of [least, greatest]) if (row !== undefined) texts.push(format(value(row)));
    return texts;
}

// ---- A chart ----

// The names of a chart's categories that are not written under it, beside it where they run down, around it where they stand around a middle, or on it where they stand on a map, for want of room.
function chartSight(view: BoundChartView, px: number, height: number): string[] {
    // A surface's axes are written as far as they have room for, as its picture is turned (ADR-0965).
    if (view.thinned || view.refusal !== undefined || view.view.isSurface) return [];
    const { definition } = view.reading;
    // Circles, columns read together, parts of a whole and flows stand at no names along an axis, and stages, names that edges join and dials say themselves which have no room.
    // The rows of tasks have their names beside them, whatever runs along the axis (ADR-0962).
    if ((definition.axis.values !== 'labels' && definition.tasks === undefined) || definition.round !== undefined || definition.profiles !== undefined || definition.parts !== undefined || definition.flows !== undefined || definition.stages !== undefined || definition.nodes !== undefined || definition.gauge !== undefined) return [];
    try {
        const { xTicks, polar, map, tasks } = buildScene(definition, { width: px, height }, { view: { hidden: view.hiddenSeries } });
        // A name that is not on the map at all is told with the chart itself.
        const own = map ?? tasks;
        const names = own !== null ? own.names.length : definition.axis.labels.length;
        const written = own !== null ? own.names.filter(n => n.text !== null).length : polar !== null ? names - polar.unnamed : xTicks.filter(([, , name]) => name !== null).length;
        const [wide, high] = [`${grouped(px)} pixels wide`, `${grouped(Math.round(height))} pixels high`];
        const [where, room] = polar !== null || own !== null ? [tasks !== null ? 'beside' : map === null ? 'around' : 'on', `${wide} and ${high}`] : definition.axis.down ? ['beside', high] : ['under', wide];
        return written >= names ? [] : [`${grouped(written)} of its ${grouped(names)} names are written ${where} it: there is no room for the others at ${room}.`];
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- ADR-0761: the answer's figures say that such a chart is not drawn, and why
        if (!(error instanceof ChartRefusedError)) throw error;
        return [];
    }
}
