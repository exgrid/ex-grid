// How wide the columns stand (ADR-0016). An Auto column grows with what it has painted and never narrows by itself; what its header needs is charged apart,
// since that is a fact of how the header is drawn (ADR-0500). Everything is estimated in the grid's Cell Metrics, and nothing is measured.

import { AutoWidth } from '../columns/auto-width';
import { ColumnGeometry } from '../columns/column-geometry';
import { drawnRoomPx } from '../cells/cell-drawing';
import { textFor } from '../cells/display-text';
import type { GridMetrics, GridHeaderDisplay } from '../grid-metrics';
import { itemAt } from '../must';
import { cell as cellPosition } from '../selection/cell';
import type { RowRange } from '../viewport/row-range';
import { ColumnStyles } from './column-styles';
import type { GridColumn, ResolvedColumn } from './grid-column';
import type { GridHeaderButton, GridHeaderPlace } from './header-button';
import { depthOf } from './row-toggles';
import { hasColumnMenu, type TakenOptions } from './taken-options';
import type { GridHost } from './grid-host';
import { besideTextPx } from './cell-painter';

/** What the columns' widths ask of the grid. */
export type ColumnWidthsHost<Row> = Pick<GridHost<Row>,
    'buttons' | 'headerControls' | 'options' | 'rowHeadings' | 'rowPainter' | 'scroll' | 'state' | 'textFit'>;

/** Learns an Auto column's width from the cells painted and its header, and lays the columns out at their widths. */
export class ColumnWidths<Row> {
    readonly #grid: ColumnWidthsHost<Row>;
    // The columns laid out at the widths resolved last, with the style string each cell takes its place by.
    #styles = new ColumnStyles(new ColumnGeometry({ widthsPx: [], pinnedCount: 0, viewportWidthPx: 1 }));
    // What each column has needed so far, a fixed one's too, by its place.
    #autoWidths: readonly AutoWidth[] = [];
    // What the Auto widths' headers were last charged under (#chargeHeaders). `filtered` is the names the Filter
    // held, as one string to compare, as the painted header keeps them.
    #chargedHeaders: {
        readonly columns: readonly ResolvedColumn<Row>[]; readonly metrics: GridMetrics; readonly hideColumnMenu: boolean;
        readonly headerButton: ((place: GridHeaderPlace) => GridHeaderButton | undefined) | undefined;
        readonly display: GridHeaderDisplay; readonly filtered: string;
    } | undefined;
    #measuredWindow: readonly Row[] | undefined;
    #measuredWindowStart = -1;
    #measuredVisible: RowRange | undefined;
    // The Row Headings' width the columns were last laid out beside (ADR-0050, item 1).
    #leadPx = 0;

    constructor(grid: ColumnWidthsHost<Row>) {
        this.#grid = grid;
    }

    get autoWidths(): readonly AutoWidth[] {
        return this.#autoWidths;
    }

    get styles(): ColumnStyles {
        return this.#styles;
    }

    /** What the options just taken leave of the widths learnt: other columns start from their own. */
    optionsTaken(taken: TakenOptions<Row>, was: TakenOptions<Row> | undefined): void {
        if (taken.columns !== was?.columns) {
            this.#autoWidths = taken.autoWidths;
            this.#measuredWindow = undefined;
        }
        // A toggle's place is part of what its column's cells need (ADR-0710): a column that takes it or gives it up is
        // measured afresh.
        if (taken.rowToggle?.column !== was?.rowToggle?.column || (taken.rowToggle?.depth === undefined) !== (was?.rowToggle?.depth === undefined)) {
            const moved = [taken.rowToggle?.column, was?.rowToggle?.column];
            this.#autoWidths = taken.columns.map(({ column, spec }, c) => (moved.includes(column.name) ? AutoWidth.of(spec) : itemAt(this.#autoWidths, c)));
            this.#chargedHeaders = undefined;
            this.#measuredWindow = undefined;
        }
    }

    /** Auto widths grow from what has been painted, every column observed so the horizontal axis stays
     * still, and only the rows newly on screen read (ADR-0016). Nothing is painted mid-fling, so nothing is
     * measured then. */
    observe(): void {
        const { window, windowStart, mergedCells } = this.#grid.state;
        const sameWindow = this.#measuredWindow === window && this.#measuredWindowStart === windowStart;
        if (this.#grid.scroll.placeholderMode && this.#measuredWindow !== undefined) return;
        const visible = this.#grid.scroll.visible;
        const seen = sameWindow ? this.#measuredVisible : undefined;
        if (sameWindow && seen?.start === visible?.start && seen?.count === visible?.count) return;
        this.#measuredWindow = window;
        this.#measuredWindowStart = windowStart;
        this.#measuredVisible = visible;
        if (visible === undefined) return;
        const widths = [...this.#autoWidths];
        for (let index = visible.start; index < visible.start + visible.count; index++) {
            if (seen !== undefined && index >= seen.start && index < seen.start + seen.count) continue;
            const slice = index - windowStart;
            if (slice < 0 || slice >= window.length) continue;
            const row = itemAt(window, slice);
            this.#grid.options.columns.forEach(({ column, spec, paintsValue }, c) => {
                // A Template or Action cell has no text to measure: observed, the empty string would hold the
                // column at MinWidth, below the estimate it already carries (ADR-0016, ADR-0020).
                if (!spec.width.isAuto || !paintsValue || mergedCells?.at(cellPosition(index, c)) !== undefined) return;
                const text = textFor(column, column.value(row));
                widths[c] = itemAt(widths, c).observe(this.#grid.textFit.widths.of(this.#grid.options.cellPaint.appearanceOf(row, column)).metrics.for(column.type).estimatePx(text) + this.#besideTextPx(row, itemAt(this.#grid.options.columns, c)));
            });
        }
        this.#autoWidths = widths;
    }

    /** The room a row's toggle takes in its column's cells (ADR-0710): kept in every one of them, as wide as a Header
     * Group's, and as much again for each level its row stands in (ADR-0860). */
    toggleRoomPx(column: string, row: Row): number {
        return this.#grid.options.rowToggle?.column === column ? this.#grid.options.metrics.headerGroupToggleWidthPx * (1 + depthOf(this.#grid.options.rowToggle, row)) : 0;
    }

    // The room a cell keeps beside its text: a toggle's, a Cell Button's, a Cell Icon's, a Cell Sparkline's and its indent's (ADR-0710,
    // ADR-0734, ADR-0771, ADR-0956, ADR-0873).
    #besideTextPx(row: Row, resolved: ResolvedColumn<Row>): number {
        const { column } = resolved;
        return besideTextPx({
            togglePx: this.toggleRoomPx(column.name, row), buttonPx: this.#grid.buttons.roomPx(row, resolved), drawnPx: this.cellDrawnRoomPx(row, column),
            indentPx: this.#grid.options.cellPaint.indentPxOf(row, column, this.#grid.options.cellPaint.layoutOf(row, column)),
        });
    }

    /** What the header of the column at `index` needs now (ADR-0016): its label and what stands beside it under the
     * grid's Header Display, and a box for the funnel while the Filter names the column, charged only to a header
     * that has no box already (ADR-0500, ADR-0502). Read from what the grid is told, never from a layout. */
    headerNeedPx(index: number): number {
        const resolved = itemAt(this.#grid.options.columns, index);
        const { column, header } = resolved;
        return this.#grid.options.metrics.headerRequiredPx({
            label: header, menuButton: hasColumnMenu(this.#grid.options, resolved) || this.#grid.headerControls.buttonAt({ column: column.name }) !== undefined, sortable: column.queryable !== false, display: this.#grid.options.headerDisplay,
            filtered: this.filteredColumns().includes(column.name),
        });
    }

    /** The names of the columns whose header marks a Filter: those the Filter the grid is given holds a spec for
     * (ADR-0501), and none while the grid paints no header. It is what a header with no box for the mark is charged
     * for, so a mark that is not painted is never charged (ADR-0502). */
    filteredColumns(): readonly string[] {
        const filter = this.#grid.state.filter;
        return filter === undefined || this.#grid.options.hideHeader ? [] : Object.keys(filter.columns);
    }

    // The header is content an Auto column paints too: unobserved, a short one would stand with its label chopped
    // (ADR-0016). Its need is a fact of how the header is drawn, held apart from what the values taught the column
    // and replaced when that fact moves (ADR-0500): the columns or the metrics, the ▾, the display, and the names
    // the Filter holds, which widen only a header with no box for the funnel and only while it shows one (ADR-0502).
    // So the widths follow what the grid holds now, whatever order it came in, and nothing is charged twice.
    #chargeHeaders(): void {
        const filtered = JSON.stringify(this.filteredColumns());
        const charged = this.#chargedHeaders;
        if (charged?.columns === this.#grid.options.columns && charged.metrics === this.#grid.options.metrics && charged.hideColumnMenu === this.#grid.options.hideColumnMenu
            && charged.display === this.#grid.options.headerDisplay && charged.filtered === filtered && charged.headerButton === this.#grid.options.headerButton) {
            return;
        }
        this.#chargedHeaders = { columns: this.#grid.options.columns, metrics: this.#grid.options.metrics, hideColumnMenu: this.#grid.options.hideColumnMenu, display: this.#grid.options.headerDisplay, filtered, headerButton: this.#grid.options.headerButton };
        this.#autoWidths = this.#grid.options.columns.map(({ spec }, c) => {
            const width = itemAt(this.#autoWidths, c);
            return spec.width.isAuto ? width.underHeader(this.headerNeedPx(c)) : width;
        });
    }

    /** A new geometry only when something it is made of moved, so an unchanged layout keeps its instance and
     * the rows keep skipping (ADR-0003). The Auto widths it reads take their headers' charge first, here, so
     * no geometry is ever resolved from a width whose header was not counted. */
    resolve(viewportWidthPx: number): void {
        this.#chargeHeaders();
        const widths = this.#grid.options.columns.map(({ spec }, c) => spec.resolveWidthPx(itemAt(this.#autoWidths, c)));
        const geometry = this.#styles.geometry;
        const width = Math.max(1, viewportWidthPx);
        const leadPx = this.#grid.rowHeadings.widthPx();
        if (geometry.count === widths.length && geometry.requestedPinnedCount === this.#grid.options.pinnedCount && geometry.requestedPinnedTrailingCount === this.#grid.options.pinnedTrailingCount
            && geometry.viewportWidthPx === width && geometry.devicePixelRatio === this.#grid.scroll.devicePixelRatio && this.#leadPx === leadPx
            && widths.every((px, c) => geometry.declaredWidthPxOf(c) === px)) {
            return;
        }
        this.#leadPx = leadPx;
        this.#styles = new ColumnStyles(new ColumnGeometry({
            widthsPx: widths,
            pinnedCount: this.#grid.options.pinnedCount,
            pinnedTrailingCount: this.#grid.options.pinnedTrailingCount,
            viewportWidthPx: width,
            leadWidthPx: leadPx,
            ...(this.#grid.scroll.devicePixelRatio === undefined ? {} : { devicePixelRatio: this.#grid.scroll.devicePixelRatio }),
        }));
        if (this.#grid.rowHeadings.restyle(leadPx)) this.#grid.rowPainter.forgetPlaceholders();
    }

    /** The room a Cell Icon and a Cell Sparkline of a width of its own take from their cell's text (ADR-0771 section 3, ADR-0956). */
    cellDrawnRoomPx(row: Row, column: GridColumn<Row>): number {
        return drawnRoomPx(this.#grid.options.cellPaint.cellAppearance?.(row, column), this.#grid.options.metrics.cellIconRoomPx);
    }

    /** The width that fits a column to what the Window holds of it and to its header, as a double press on its edge asks (ADR-0016). */
    fittedPx(index: number): number {
        const { column, spec } = itemAt(this.#grid.options.columns, index);
        // The header as it stands, its funnel's box included where it takes one for a Filter (ADR-0502).
        let required = this.headerNeedPx(index);
        const { window, windowStart, mergedCells } = this.#grid.state;
        for (const [slice, row] of window.entries()) {
            // A Merged Cell stands in more than the column, and is not counted (ADR-0877 section 6).
            if (mergedCells?.at(cellPosition(windowStart + slice, index)) !== undefined) continue;
            required = Math.max(required, (this.#grid.textFit.fitting?.widthPxFor(row, column.name)
                ?? this.#grid.textFit.widths.of(this.#grid.options.cellPaint.appearanceOf(row, column)).metrics.for(column.type).estimatePx(textFor(column, column.value(row))))
                + this.#besideTextPx(row, itemAt(this.#grid.options.columns, index)));
        }
        return spec.sizeToFit(required).fixedPx;
    }
}
