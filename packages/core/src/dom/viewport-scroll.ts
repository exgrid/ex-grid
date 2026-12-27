// Where the grid stands scrolled (ADR-0012, ADR-0013, ADR-0053). The browser tells the box, the scrollbars' strip, the Layout Ceiling and the Device Pixel;
// the offsets are read on the scroll it reports and nowhere else. Everything in view follows from those by arithmetic, and an offset the grid moves
// itself is written with the rows painted at it. Mid-fling the rows are Placeholders until the scroll stands still (ADR-0004).

import type { ColumnRange } from '../columns/column-geometry';
import { defined } from '../must';
import type { MergedRanges } from '../selection/merged-ranges';
import { bottomRow, rightColumn } from '../selection/range';
import type { GridSourceState } from '../source/grid-source';
import type { RowRange } from '../viewport/row-range';
import { ViewportBox } from '../viewport/viewport-box';
import { PageGeometry } from '../viewport/page-geometry';
import { GroupSpanIndex } from '../viewport/group-spans';
import { EvenRows, type RowHeights, type RowPlacement } from '../viewport/row-heights';
import { ViewportGeometry, type StackedRows } from '../viewport/viewport-geometry';
import { settleDelayMs, type ViewportReport } from './browser-reports';
import type { GridHost } from './grid-host';
import type { ViewportSize } from './grid-options';

// The room a Viewport as tall as its rows keeps where there are none, in rows (ADR-1021): what says so, and the button that
// clears the filter that left none, stand in it (ADR-0859).
const roomOfNoRows = 3;

/** What the Viewport's scroll asks of the grid. */
export type ViewportScrollHost<Row> = Pick<GridHost<Row>,
    'aims' | 'bandHeightPx' | 'bands' | 'barPx' | 'columnWidths' | 'hover' | 'invalidate' | 'message' | 'options'
    | 'pager' | 'popovers' | 'reports' | 'reveals' | 'scroller' | 'settled' | 'state' | 'textFit' | 'totalRows'>;

function sameHeights(before: RowHeights | undefined, now: RowHeights | undefined): boolean {
    return now === before || (now !== undefined && before?.equals(now) === true);
}

/** The row at the top edge of the view, and how far into it the edge is. */
interface TopShown {
    readonly row: number;
    readonly intoPx: number;
}

/** Holds the box the browser told and the offsets the grid stands scrolled at, and resolves the rows and the columns in view there. */
export class ViewportScroll<Row> {
    readonly #grid: ViewportScrollHost<Row>;
    // The heights the geometry was resolved from: other ones keep the row at the top edge where it is (ADR-0870).
    #geometryHeights: RowHeights | undefined;
    #geometryPanels: RowHeights | undefined;
    // The source's spans as the geometry reads them, for the state they came with.
    #groupSpans: { readonly state: GridSourceState<Row>; readonly index: GroupSpanIndex } | undefined;
    // What the browser told (ADR-0013, ADR-0028, ADR-0053, ADR-0090).
    #report: ViewportReport | undefined;
    #ceilingPx: number | undefined;
    #devicePixelRatio: number | undefined;
    // The offsets the grid stands scrolled at: as the browser last reported them, or as the grid moved them since.
    #topPx = 0;
    #leftPx = 0;
    // What a pass resolves: the rows' geometry, the rows and the columns in view, whether they are Placeholders while a fling
    // passes them, and the box they are in view in.
    #geometry: ViewportGeometry | undefined;
    #visible: RowRange | undefined;
    #scrollable: ColumnRange | undefined;
    #placeholderMode = false;
    #cancelSettle: (() => void) | undefined;
    #visibleWidthPx = 0;
    #visibleHeightPx = 0;
    // The Viewport's height as it is laid out, bands above the header included, and whether all the rows stand in it.
    #outerHeightPx = 0;
    #showsEveryRow = false;
    // Whether the Consumer has heard that a stretched height has no parent height (ADR-0028).
    #namedParentWithoutHeight = false;
    // The merges found to lie inside the rows and columns there were (ADR-0877).
    #mergedChecked: { readonly mergedCells: MergedRanges; readonly rows: number; readonly columns: number } | undefined;
    // Whether the grid moved the offsets, which the pass then writes with the rows it paints there.
    #moved = false;
    // Whether the offsets taken from a view are still to be kept inside the rows shown, as the browser keeps them.
    #unclamped = false;
    // The row a new page size brings to the top of the view, once the geometry over it is made (ADR-0015).
    #topRowOwed: number | undefined;
    // The Layout Ceiling as the view meets it (ADR-0053, "The rows in view stay in view"): whether one was heard that
    // no pass has painted, the top of the view kept over it, whether this pass moved the offset to keep it, where the
    // browser put the offset the grid wrote before the first ceiling, and the offset the last scroll left.
    #ceilingUnpainted = false;
    #topKeptOverCeiling: TopShown | undefined;
    #movedOverCeiling = false;
    #landedUntoldPx: number | undefined;
    #scrolledFrom: { readonly topPx: number; readonly geometry: ViewportGeometry } | undefined;

    constructor(grid: ViewportScrollHost<Row>) {
        this.#grid = grid;
    }

    get devicePixelRatio(): number | undefined {
        return this.#devicePixelRatio;
    }

    get topPx(): number {
        return this.#topPx;
    }

    get leftPx(): number {
        return this.#leftPx;
    }

    /** Where the rows stand in the scroll content; none while the box has no room for one. */
    get geometry(): ViewportGeometry | undefined {
        return this.#geometry;
    }

    /** The rows in view, or none. */
    get visible(): RowRange | undefined {
        return this.#visible;
    }

    /** The scrollable columns painted, or none. */
    get scrollable(): ColumnRange | undefined {
        return this.#scrollable;
    }

    /** Whether a fling passes the rows, which are painted as Placeholders until it stands still (ADR-0004). */
    get placeholderMode(): boolean {
        return this.#placeholderMode;
    }

    get visibleWidthPx(): number {
        return this.#visibleWidthPx;
    }

    get visibleHeightPx(): number {
        return this.#visibleHeightPx;
    }

    /** The Viewport's height as it is laid out: the declared one, or as tall as the rows need (ADR-1021). A stretched one
     * is the browser's to say, and this is then 0. */
    get outerHeightPx(): number {
        return this.#outerHeightPx;
    }

    /** Whether the Viewport is as tall as its rows, so that nothing scrolls down in it (ADR-1021). */
    get showsEveryRow(): boolean {
        return this.#showsEveryRow;
    }

    /** The scroll the browser holds taken in, as it reports it or as a press finds it. */
    read(): void {
        // Read when the repaint yields to a scroll the user makes meanwhile (ADR-0012).
        if (this.#grid.reveals.repainting) return;
        // The offsets the browser holds, read on the scroll it reports, and at a press before it is reported
        // (GridPresses.onRootPress): the one read this grid makes.
        const held = this.#grid.scroller.scrollTop;
        const left = this.#grid.scroller.scrollLeft;
        // Where the browser put an offset the grid wrote before it told the Layout Ceiling is not a scroll: the grid
        // still means the offset it wrote. Any other offset is somebody's, and stands (ADR-0053).
        if (held !== this.#landedUntoldPx) this.#landedUntoldPx = undefined;
        const top = this.#landedUntoldPx === undefined ? held : this.#topPx;
        if (top === this.#topPx && left === this.#leftPx) return;
        this.#grid.reveals.scrolledAway();
        this.#grid.aims.follow();
        // A pointer at rest is over another cell now: the rest is waited for again from the next movement (ADR-0034).
        this.#grid.message.dropRest();
        // The rows moved under a still pointer: the band would stand on a row the pointer is no longer over. It
        // goes, and the next movement brings it back. Panning sideways moves no row under it.
        if (top !== this.#topPx) this.#grid.hover.drop();
        const painted = this.#visible;
        const previousLeftPx = this.#leftPx;
        this.#scrolledFrom = this.#geometry === undefined ? undefined : { topPx: this.#topPx, geometry: this.#geometry };
        this.#topPx = top;
        this.#leftPx = left;
        const landed = this.#geometry?.sliceAt(top);
        // Either axis on its own makes a fling, and the horizontal one only while the columns are
        // virtualised: off, panning changes no cell (ADR-0004).
        const flung = (painted !== undefined && landed !== undefined && landed.start !== painted.start
            && defined(this.#geometry, 'the geometry a slice came from').isFling(painted.start, landed.start))
            || (this.#grid.options.virtualiseColumns && this.#grid.columnWidths.styles.geometry.isFling(previousLeftPx, left));
        if (flung) this.#placeholderMode = true;
        if (this.#placeholderMode) {
            // Any scrolling keeps it unsettled: the delay measures stillness.
            this.#cancelSettle?.();
            // oxlint-disable-next-line ex-grid/no-timer-for-rest -- a scroll heard after it brings the Placeholders back
            this.#cancelSettle = this.#grid.reports.clock.setTimer(this.#onSettle, settleDelayMs);
        }
        this.#grid.invalidate();
    }

    readonly #onSettle = (): void => {
        this.#cancelSettle = undefined;
        this.#placeholderMode = false;
        this.#grid.invalidate();
    };

    /** The offsets the slice was painted at, written where a reveal or the grid moved them. */
    write(revealed: boolean): void {
        const moved = this.#moved;
        this.#moved = false;
        if (revealed || moved) {
            // Written in the task that painted the slice, so the offset and the rows reach the screen
            // together (ADR-0012, 2026-09-29); its scroll event then finds nothing moved. An edge band's
            // step is written so too (ADR-0008).
            this.#grid.scroller.scrollTop = this.#topPx;
            this.#grid.scroller.scrollLeft = this.#leftPx;
            this.#scrolledFrom = undefined;
            if (this.#ceilingPx === undefined) this.#landedUntoldPx = this.#grid.scroller.scrollTop;
        }
        if (revealed || this.#movedOverCeiling) this.#grid.reveals.repaintAfter(this.#topPx, this.#leftPx);
        this.#movedOverCeiling = false;
    }

    /** The row the next resolve brings to the top edge, or none, with the offsets kept inside the rows then shown. */
    bringToTop(row: number | undefined): void {
        this.#topRowOwed = row;
        this.#unclamped = true;
    }

    /** The browser told the box's size and the room its scrollbars take (ADR-0013). */
    hearBox(report: ViewportReport): void {
        this.#report = report;
        this.#nameParentWithoutHeight(report.contentHeightPx);
        this.#grid.invalidate();
    }

    /** The browser told how many device pixels a pixel is (ADR-0090). */
    hearDevicePixel(ratio: number): void {
        this.#devicePixelRatio = ratio;
        this.#grid.invalidate();
    }

    /** Whether something is still to come before the offsets and the sizes stand: the browser's first word of either, a pass
     * that takes the ceiling in, or a fling's settling (ADR-0220). */
    get owes(): boolean {
        return this.#cancelSettle !== undefined || this.#report === undefined || this.#ceilingPx === undefined || this.#ceilingUnpainted;
    }

    /** The grid goes: a fling settles no more. */
    giveUp(): void {
        this.#cancelSettle?.();
    }

    // A stretched height whose parent gives it none is as tall as its content, which before any row is painted is
    // the header band alone: the exact signature (ADR-0028, "A parent with no height is named"). Heard once until a
    // real height arrives; a hidden tab reports 0 and is not this.
    #nameParentWithoutHeight(heightPx: number): void {
        if (this.#grid.options.height !== 'stretch') return;
        const band = this.#grid.bandHeightPx;
        if (heightPx > band + 0.5) {
            this.#namedParentWithoutHeight = false;
            return;
        }
        // Without a header the band is 0, which a hidden tab reports too: nothing tells them apart.
        if (this.#namedParentWithoutHeight || band === 0 || heightPx < band - 0.5) return;
        this.#namedParentWithoutHeight = true;
        this.#grid.options.onParentWithoutHeight?.();
    }

    /** Another page is shown from its top (ADR-0015): the offset is written with the rows the pass paints, and the
     * pointer's band and rest go with the rows that moved from under it. */
    showFromTop(): void {
        this.#topPx = 0;
        this.#moved = true;
        this.#grid.hover.forget();
        this.#grid.message.dropRest();
    }

    /** Works out what is in view from what the browser told, the options and the source's state as they stand now. */
    resolve(): void {
        this.#resolveBox();
        if (this.#visibleHeightPx <= this.#grid.bandHeightPx || this.#visibleWidthPx <= 0) this.#resolveNoRoom();
        else this.#resolveSlices(this.#resolveRows());
    }

    // The part of the scroller's box that shows rows and header: a stretched axis as the browser told it, a declared one
    // less the scrollbar's strip (ADR-0013, ADR-0028).
    #resolveBox(): void {
        const report = this.#report;
        const { width, height } = this.#grid.options;
        this.#visibleWidthPx = width === 'stretch'
            ? Math.max(0, report?.contentWidthPx ?? 0) // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0028: a stretched axis is 0 until the browser reports it, and paints nothing
            : ViewportBox.visibleWidthOf(width, report?.gutterWidthPx ?? 0); // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0013: the gutter is 0 until the browser reports otherwise
        const gutterPx = report?.gutterHeightPx ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0013: as the width
        this.#layOutHeight(height, gutterPx);
        const visibleHeightPx = height === 'stretch'
            ? Math.max(0, report?.contentHeightPx ?? 0) // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0028: as the width
            : ViewportBox.visibleHeightOf(this.#outerHeightPx - this.#grid.barPx, gutterPx);
        if (visibleHeightPx < this.#visibleHeightPx) this.#grid.popovers.boxShrunk(visibleHeightPx);
        this.#visibleHeightPx = visibleHeightPx;
    }

    // How tall the Viewport is laid out: as declared, or as tall as the rows need, up to what was declared (ADR-1021): the
    // bands above them, the rows, and the strip a horizontal scrollbar takes. Worked out from what the source says of its rows,
    // and never from the DOM.
    #layOutHeight(declared: ViewportSize, gutterPx: number): void {
        const { bandHeightPx, barPx, options, pager, popovers } = this.#grid;
        this.#showsEveryRow = false;
        if (declared === 'stretch') {
            this.#outerHeightPx = 0;
            return;
        }
        if (!options.heightFollowsRows) {
            this.#outerHeightPx = declared;
            return;
        }
        pager.keepInResult();
        const rows = this.#stackedRows();
        const leastPx = this.#grid.totalRows === 0 ? roomOfNoRows * options.metrics.rowHeightPx : this.#pageBeforePx(rows);
        const neededPx = barPx + bandHeightPx + Math.max(ViewportGeometry.contentHeightOf(rows), leastPx) + gutterPx;
        const heightPx = Math.min(neededPx, declared);
        // A menu or a panel stands in the Viewport's room: while one does, a filter it applies takes none of that away.
        this.#outerHeightPx = popovers.kind === undefined ? heightPx : Math.max(heightPx, Math.min(this.#outerHeightPx, declared));
        this.#showsEveryRow = neededPx <= declared;
    }

    // The least room a short last page takes: that of the page before it, so that the pager stays under the pointer that turns the
    // pages (ADR-1021). Read from the heights the source names, so it is the same however the page was come to; 0 for a full page and for one alone.
    #pageBeforePx(shown: StackedRows): number {
        const { pageSize } = this.#grid.options;
        const { firstRow } = this.#grid.pager;
        if (pageSize === undefined || firstRow === 0 || shown.totalRowCount === pageSize) return 0;
        return ViewportGeometry.contentHeightOf({ ...shown, totalRowCount: pageSize, heightsFrom: firstRow - pageSize });
    }

    // The rows the scrollbar spans, the whole result or one page of it (ADR-0015), and the heights of those that have one of
    // their own.
    #stackedRows(): StackedRows {
        const { metrics, pageSize } = this.#grid.options;
        const { firstRow } = this.#grid.pager;
        const total = this.#grid.totalRows;
        return {
            rowHeightPx: metrics.rowHeightPx,
            totalRowCount: pageSize === undefined ? total : Math.min(Math.max(total - firstRow, 0), pageSize),
            rowHeights: this.#grid.textFit.rowHeights(),
            panelHeights: this.#grid.textFit.panelHeights(),
            heightsFrom: pageSize === undefined ? 0 : firstRow,
        };
    }

    // Nothing is in view. A declared height this small is the Consumer's defect, said by name; a reported zero is a
    // hidden tab, and paints nothing until the next report (ADR-0013, ADR-0028).
    #resolveNoRoom(): void {
        const { bandHeightPx, barPx } = this.#grid;
        const { height } = this.#grid.options;
        if (this.#visibleHeightPx <= bandHeightPx && height !== 'stretch') {
            throw new Error(`A horizontal scrollbar takes ${this.#report?.gutterHeightPx ?? 0}px out of the ${height - barPx}px Viewport${barPx === 0 ? '' : ` left under the ${barPx}px of bands above the header`}, ` // oxlint-disable-line ex-grid/no-stand-in-default -- the message names the gutter, 0 until reported
                + `leaving ${this.#visibleHeightPx}px — not enough for the header band's own ${bandHeightPx}px, let alone a row. `
                + 'Declare a Viewport tall enough to hold its own scrollbar (ADR-0013).');
        }
        this.#visible = undefined;
        this.#grid.bands.hold([]);
        this.#scrollable = undefined;
        this.#geometry = undefined;
        this.#grid.columnWidths.resolve(this.#visibleWidthPx);
    }

    // Where the rows stand in the scroll content, and the offset that keeps in place the row that stays at the top edge. The
    // rows share the scroll content with the header band, so they get what it leaves, under the ceiling less the band
    // (ADR-0013, ADR-0053). Under a pager the arithmetic runs over the page alone: the scrollbar spans the page, and the
    // page's edge is where a drag stops (ADR-0015).
    #resolveRows(): ViewportGeometry {
        const band = this.#grid.bandHeightPx;
        const { pageSize, pinnedRows } = this.#grid.options;
        this.#grid.pager.keepInResult();
        const { firstRow } = this.#grid.pager;
        const { heightsFrom, ...stacked } = this.#stackedRows();
        const rows = {
            ...stacked,
            viewportHeightPx: this.#visibleHeightPx - band,
            scrollRoomPx: Math.max(1, (this.#ceilingPx ?? ViewportGeometry.maxScrollHeightPx) - band),
            headerBandPx: band,
            leadingPinnedCount: pinnedRows.leading,
            trailingPinnedCount: pinnedRows.trailing,
            // Under a pager nothing is held, as no row is pinned there (ADR-0600 section 9, ADR-0711).
            groupSpans: pageSize === undefined ? this.#groupSpansNow() : undefined,
        };
        const geometry = pageSize === undefined ? new ViewportGeometry(rows) : new PageGeometry(heightsFrom, rows);
        const kept = this.#topKeptOverCeiling;
        this.#topKeptOverCeiling = undefined;
        this.#ceilingUnpainted = false;
        const top = this.#topRowOwed === undefined ? kept ?? this.#topKeptUnderHeights(firstRow) : { row: this.#topRowOwed, intoPx: 0 };
        this.#geometry = geometry;
        this.#geometryHeights = rows.rowHeights;
        this.#geometryPanels = rows.panelHeights;
        this.#topRowOwed = undefined;
        if (top !== undefined && top.row >= firstRow && top.row < firstRow + rows.totalRowCount) {
            const offset = Math.min(Math.max(geometry.scrollTopAt(geometry.offsetPxOf(top.row) + Math.min(top.intoPx, geometry.roomPxOf(top.row))), 0), geometry.maxScrollTopPx);
            if (offset !== this.#topPx || top.intoPx === 0) {
                this.#topPx = offset;
                this.#moved = true;
                this.#movedOverCeiling = top === kept;
            }
        }
        return geometry;
    }

    // The rows and the columns in view at the offsets. Offsets from a view of other rows may lie past these rows' end: they
    // are kept inside here, as the browser keeps the ones written, from the arithmetic and never read back (ADR-0331,
    // ADR-0021).
    #resolveSlices(geometry: ViewportGeometry): void {
        const { bands, columnWidths, options } = this.#grid;
        const clampView = this.#unclamped;
        this.#unclamped = false;
        if (clampView) this.#topPx = Math.min(Math.max(this.#topPx, 0), geometry.maxScrollTopPx);
        this.#visible = geometry.sliceAt(this.#topPx);
        bands.hold(geometry.heldGroupRowsAt(this.#topPx));
        columnWidths.observe();
        columnWidths.resolve(this.#visibleWidthPx);
        const { geometry: columns } = columnWidths.styles;
        if (clampView) this.#leftPx = Math.min(Math.max(this.#leftPx, 0), columns.maxScrollLeftPx);
        this.#scrollable = columns.scrollableSliceAt(this.#leftPx, options.virtualiseColumns);
        this.#checkMergedCells();
    }

    // The row at the top edge and how far into it the edge is, where the source has named other heights, or opened or closed
    // a Row Panel, since the last pass (ADR-0870, ADR-0876): rows that grow or shrink above the Viewport move nothing in it,
    // as another row height does not (ADR-0028). None at the top of the result, where nothing is above.
    #topKeptUnderHeights(firstRow: number): TopShown | undefined {
        if (sameHeights(this.#geometryHeights, this.#grid.textFit.rowHeights()) && sameHeights(this.#geometryPanels, this.#grid.textFit.panelHeights())) return undefined;
        // Another page is another set of rows, shown from where the turn put it (ADR-0015).
        if (this.#geometry instanceof PageGeometry && this.#geometry.firstRow !== firstRow) return undefined;
        return this.#topShown(this.#geometry, this.#topPx);
    }

    #topShown(was: ViewportGeometry | undefined, scrollTopPx: number): TopShown | undefined {
        if (was === undefined || scrollTopPx <= 0) return undefined;
        const offset = was.contentOffsetAt(Math.min(scrollTopPx, was.maxScrollTopPx));
        const row = was.rowAt(offset);
        return row === undefined ? undefined : { row, intoPx: offset - was.offsetPxOf(row) };
    }

    /** The browser lays a box out no taller than `ceilingPx` from here on (ADR-0053). The rows in view stay in view: the
     * next pass works the offset out again from the row at the top edge. */
    hearCeiling(ceilingPx: number): void {
        const first = this.#ceilingPx === undefined;
        const placed = this.#landedUntoldPx !== undefined;
        this.#ceilingPx = ceilingPx;
        this.#landedUntoldPx = undefined;
        this.#ceilingUnpainted = true;
        this.#grid.settled.show(false);
        if (this.#topKeptOverCeiling !== undefined) return;
        if (first) {
            // The first one told is the initial measurement: an offset somebody else scrolled to is read through the
            // geometry it gives. One the grid wrote itself was worked out without it, and is worked out again.
            if (placed) this.#topKeptOverCeiling = this.#topShown(this.#geometry, this.#topPx);
            return;
        }
        // An offset past the furthest the new ceiling lets the browser hold was cut there by the browser as it laid the
        // rows out, which is no scroll of anybody's. Its scroll event is still to come, or, where something on the page
        // read a layout first, has been heard as a scroll to that end. The grid's own offsets never reach it: a
        // compressed spacer stops a margin short of the ceiling.
        const furthest = ceilingPx + this.#grid.bandHeightPx - this.#visibleHeightPx;
        const from = this.#scrolledFrom;
        const short = ViewportGeometry.layoutCeilingMarginPx / 2;
        if (from !== undefined && from.topPx > furthest
            && Math.abs(this.#topPx - (ceilingPx - this.#visibleHeightPx)) <= this.#grid.bandHeightPx + short) {
            this.#topKeptOverCeiling = this.#topShown(from.geometry, from.topPx);
            return;
        }
        // Otherwise the view gives way to a scroll the grid has not heard yet. Within two pixels it is the same offset:
        // this far down the browser keeps it in single precision, in pixels of the zoom that changed.
        if (this.#topPx <= furthest && Math.abs(this.#grid.scroller.scrollTop - this.#topPx) > 2) return;
        this.#topKeptOverCeiling = this.#topShown(this.#geometry, this.#topPx);
    }

    #groupSpansNow(): GroupSpanIndex | undefined {
        const state = this.#grid.state;
        if (state.groupSpans === undefined) return undefined;
        if (this.#groupSpans?.state !== state) {
            this.#groupSpans = { state, index: new GroupSpanIndex(state.groupSpans, state.windowStart, state.windowStart + state.window.length) };
        }
        return this.#groupSpans.index;
    }

    // A merge that reaches past the rows or the columns names cells that are not there, and is refused by name (ADR-0877).
    #checkMergedCells(): void {
        const { mergedCells } = this.#grid.state;
        const rows = this.#grid.totalRows;
        const columns = this.#grid.options.columns.length;
        const checked = this.#mergedChecked;
        if (mergedCells === undefined || (checked?.mergedCells === mergedCells && checked.rows === rows && checked.columns === columns)) return;
        const past = mergedCells.ranges.find(range => bottomRow(range) >= rows || rightColumn(range) >= columns);
        if (past !== undefined) {
            throw new RangeError(`The merged range at (${past.topRow}, ${past.leftColumn}), ${past.rowCount} × ${past.columnCount}, reaches outside the grid (${rows} rows × ${columns} columns) (ADR-0877).`);
        }
        this.#mergedChecked = { mergedCells, rows, columns };
    }

    /** The offsets a view handed back stood at, which the next resolve keeps inside the rows shown, and the pass writes (ADR-0331). */
    standAt(topPx: number, leftPx: number): void {
        this.#topPx = topPx;
        this.#leftPx = leftPx;
        this.#moved = true;
        this.#unclamped = true;
    }

    /** Under a pager a row may stand on another page, which is turned to with the row revealed on it, as a key that reveals
     * the Focus does (ADR-0015). */
    turnPageTo(row: number): void {
        if (!this.#grid.pager.show(row)) return;
        this.#topPx = defined(this.#geometry, 'the geometry a page turn resolves').scrollTopToReveal(row, 0);
        this.resolve();
        this.#grid.invalidate();
    }

    /** The model scrolled a step, which the next pass writes with the rows it paints there, and the slice resolved at it.
     * Whether it moved. */
    step(topPx: number, leftPx: number): boolean {
        if (topPx === this.#topPx && leftPx === this.#leftPx) return false;
        this.#topPx = topPx;
        this.#leftPx = leftPx;
        this.#moved = true;
        this.resolve();
        return true;
    }

    /** How far apart the rows stand (ADR-0870): every one at the grid's row height while no geometry is resolved. */
    get placement(): RowPlacement {
        return this.#geometry?.rows ?? new EvenRows(this.#grid.options.metrics.rowHeightPx);
    }
}
