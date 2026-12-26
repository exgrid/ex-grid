// How the cells' text fits (ADR-0016, ADR-0872). A text is judged by estimated widths, never by a measurement (ADR-0021); a column that wraps gives the
// source what it needs to count its rows' heights, which are kept to what a grid can scroll; and a text painted cut can be read whole (ADR-0859).

import { textFor } from '../cells/display-text';
import { defined, itemAt } from '../must';
import type { CellPosition } from '../selection/cell';
import type { GridSource } from '../source/grid-source';
import { rowOffsetsOf, type RowHeights } from '../viewport/row-heights';
import { ViewportGeometry } from '../viewport/viewport-geometry';
import { mergedRowOf } from './merged-paint';
import { CellWidths } from './cell-widths';
import { LineMetrics, RowFitting } from './row-fitting';
import { depthOf } from './row-toggles';
import type { TakenOptions } from './taken-options';
import type { GridHost } from './grid-host';

/** What the fit of the cells' text asks of the grid. */
export type TextFitHost<Row> = Pick<GridHost<Row>,
    'bandHeightPx' | 'bands' | 'cells' | 'columnWidths' | 'fonts' | 'inHand' | 'options' | 'rowPainter' | 'rowPanels'
    | 'scroll' | 'state' | 'totalRows'>;

/** Holds the widths a cell's text is judged by and the heights its lines ask of the rows, and says what a cell painted cut would have read. */
export class TextFit<Row> {
    readonly #grid: TextFitHost<Row>;
    // The wrapped columns' lines (ADR-0872), the source last told of them, and the heights in force where the rows it
    // fitted stand past what a grid can scroll.
    #fitting: RowFitting<Row> | undefined;
    #toldTo: GridSource<Row> | undefined;
    // The widths each cell's text is judged and broken over lines by, an editor's included (ADR-0872, ADR-0879, ADR-0875),
    // and the fonts the cells have named that were read, which the grid hears load.
    #widths: CellWidths | undefined;
    #cappedHeights: { readonly named: RowHeights; readonly fitting: RowFitting<Row>; readonly total: number; readonly bandPx: number; readonly panels: RowHeights | undefined; readonly heights: RowHeights } | undefined;

    constructor(grid: TextFitHost<Row>) {
        this.#grid = grid;
    }

    /** What counts the lines of the columns that wrap, or none where none does. */
    get fitting(): RowFitting<Row> | undefined {
        return this.#fitting;
    }

    /** The widths a cell's text is judged by, made as the grid took its options. */
    get widths(): CellWidths {
        return defined(this.#widths, 'the widths a cell is judged by');
    }

    /** The wrapped columns laid out by what was just taken, and the source told how tall their rows stand (ADR-0872). Only
     * where something it answers by moved: a source asks every row again for a new fit. */
    fit(source: GridSource<Row>, taken: TakenOptions<Row>): void {
        const toggles = this.#grid.options.rowToggle;
        const { rowHeightPx, cellMetrics } = taken.metrics;
        this.#widths = CellWidths.of({
            font: taken.paintedFont, rowHeightPx, cellMetrics,
            line: taken.lineFont?.metrics ?? LineMetrics.known(cellMetrics, taken.measuredFont), read: this.#grid.fonts.measuredCell,
        }, this.#widths);
        const fitting = RowFitting.of({
            rowHeightPx, cellMetrics, widths: this.#widths,
            columns: this.#grid.options.columns,
            toggle: toggles === undefined ? undefined
                : { column: toggles.column, levelPx: this.#grid.options.metrics.headerGroupToggleWidthPx, depthOf: row => depthOf(toggles, row), from: toggles.depth },
            cellPaint: this.#grid.options.cellPaint, buttonPx: this.#grid.options.metrics.menuButtonBandPx, iconPx: this.#grid.options.metrics.cellIconRoomPx,
        }, this.#fitting);
        if (fitting === this.#fitting && (fitting === undefined || this.#toldTo === source)) return;
        this.#fitting = fitting;
        this.#toldTo = source;
        source.setRowFit?.(fitting);
    }

    /** A source let go fits its rows to nothing: it may outlive the grid, or be shown by one whose columns do not wrap. */
    letGo(): void {
        const told = this.#toldTo;
        this.#toldTo = undefined;
        if (this.#fitting !== undefined) told?.setRowFit?.(undefined);
    }

    /** The heights the source names, kept to what a grid can scroll where they were counted from its text (ADR-0872): a
     * column dragged narrow over a very long result asks for more, and its rows then all stop at the lines there is room
     * for, each saying it is cut, rather than the grid refusing to be drawn. Heights nobody counted are refused as they
     * are (ADR-0870). */
    rowHeights(): RowHeights | undefined {
        const named = this.#grid.state.rowHeights;
        const fitting = this.#fitting;
        const total = this.#grid.totalRows;
        if (named === undefined || fitting === undefined || total === 0 || this.#grid.options.pageSize !== undefined) return named;
        const bandPx = this.#grid.bandHeightPx;
        const held = this.#cappedHeights;
        const panels = this.panelHeights();
        if (held?.named === named && held.fitting === fitting && held.total === total && held.bandPx === bandPx && held.panels === panels) return held.heights;
        const { rowHeightPx } = this.#grid.options.metrics;
        const panelsPx = panels === undefined ? 0 : panels.runs().reduce((sum, { count = 1, heightPx }) => sum + (count * heightPx), 0);
        const roomPx = Math.max(total, ViewportGeometry.maxVariedHeightPx - bandPx - panelsPx);
        const offsets = rowOffsetsOf(named, 0, total, rowHeightPx);
        const heights = offsets === undefined || offsets.contentHeightPx <= roomPx ? named : named.atMost(fitting.heightPxWithin(roomPx / total));
        this.#cappedHeights = { named, fitting, total, bandPx, panels, heights };
        return heights;
    }

    /** The heights of the Row Panels open now (ADR-0876). Their room is painted only where something fills it: a grid given
     * no `rowPanel` would show the reader a gap that says nothing. */
    panelHeights(): RowHeights | undefined {
        const heights = this.#grid.state.rowPanelHeights;
        const [first] = heights === undefined || this.#grid.rowPanels.panel !== undefined ? [] : heights.runs();
        if (first !== undefined) throw new Error(`The source has a Row Panel open under row ${first.row}, and this grid was given no rowPanel to fill it (ADR-0876).`);
        return heights;
    }

    /** The whole text of a cell painted cut or as `####`, or of a header whose label is cut, by the widths the grid decides
     * both from, never by a measurement (ADR-0016, ADR-0021): an estimate errs wide, so a text that is cut is never missed. */
    cutText(target: CellPosition | { readonly header: number }): string | undefined {
        if ('header' in target) {
            const column = this.#grid.options.columns[target.header];
            return column !== undefined && this.#grid.columnWidths.headerNeedPx(target.header) > this.#grid.columnWidths.styles.geometry.declaredWidthPxOf(target.header) ? column.header : undefined;
        }
        const row = this.#grid.scroll.placeholderMode && this.#grid.bands.bandOf(target.row) === undefined ? undefined : this.#grid.inHand.at(target.row)?.row;
        const column = this.#grid.options.columns[target.column];
        const geometry = this.#grid.scroll.geometry;
        if (row === undefined || column === undefined || geometry === undefined || !column.paintsValue || column.editor?.kind === 'checkbox') return undefined;
        // A wrapped cell is cut where its text has more lines than its row has room for (ADR-0872).
        const merged = mergedRowOf(this.#grid.state.mergedCells, target.row, { start: target.column, count: 1 }, this.#grid.columnWidths.styles.geometry, this.#grid.scroll.placement).pieces.get(target.column);
        const lines = this.#fitting?.linesOf(row, column.column.name, merged?.heightPx ?? geometry.heightPxOf(target.row), merged?.declaredWidthPx);
        if (lines !== undefined) return lines.cut ? textFor(column.column, column.column.value(row)) : undefined;
        // A text that runs over the cells beside it is cut where they end too, and is read over any of them (ADR-0874).
        const piece = this.#grid.rowPainter.overhangs(row, target.row, { start: target.column, count: 1 }).get(target.column);
        if (piece !== undefined) {
            const { column: of } = itemAt(this.#grid.options.columns, piece.of);
            return piece.isCut ? textFor(of, of.value(row)) : undefined;
        }
        const { text, painted, decision, widths, columnPx, besidePx } = this.#grid.cells.fitOf(row, target.column, this.#grid.rowPainter.at(target.row)?.look.appearance, merged);
        return text !== '' && (decision.isHashed || widths.metrics.estimatePx(painted) + besidePx > columnPx) ? text : undefined;
    }
}
