import { clamp, finite, finitePositive, wholeAtLeast } from './checks';
import type { GroupSpanIndex } from './group-spans';
import { EvenRows, RowHeights, rowOffsetsOf, rowOffsetsWithPanels, type RowOffsets, type RowPlacement } from './row-heights';
import { rowRange, type RowRange } from './row-range';

/** The rows a height is worked out from: how many, at which height, and the heights of those that have one of their own,
 * the first of the rows being the one at `heightsFrom`. */
export interface StackedRows {
    readonly rowHeightPx: number;
    readonly totalRowCount: number;
    readonly rowHeights: RowHeights | undefined;
    readonly panelHeights: RowHeights | undefined;
    readonly heightsFrom: number;
}

// Where the rows stand, or none while every one of them is at the grid's height: heights named for no row of these leave
// ADR-0013's arithmetic as it is, bit for bit.
function offsetsOf({ rowHeightPx, totalRowCount, rowHeights, panelHeights, heightsFrom }: StackedRows): RowOffsets | undefined {
    if (panelHeights !== undefined) return rowOffsetsWithPanels(rowHeights, panelHeights, heightsFrom, totalRowCount, rowHeightPx);
    return rowHeights === undefined ? undefined : rowOffsetsOf(rowHeights, heightsFrom, totalRowCount, rowHeightPx);
}

/**
 * The vertical arithmetic of the Viewport: how tall the scrollable area is, which rows a scroll offset
 * puts on screen, and where those rows sit inside it. With every row at the grid's height each of these is one
 * multiplication (ADR-0013); where the source names heights of their own for some rows, it is a search over the runs
 * of equal height and the same multiplication (ADR-0870). Either way the height is a number the core holds: the
 * selection overlay and the cell editor read the same numbers, so a height only the stylesheet knew would drift
 * them out of alignment.
 *
 * Two offsets live here, and above the Layout Ceiling they differ (ADR-0053): the scroll offset `s` the
 * browser holds, and the content offset `c(s) = s × k` the rows are computed from. Where the true height
 * fits under the ceiling the browser told, k is 1 and every answer is ADR-0013's, bit for bit. Every
 * reader of vertical geometry goes through this one mapping; none multiplies by k itself.
 */
export class ViewportGeometry {
    /**
     * The tallest true height a result may have, refused by name past it (VZ-8): the Layout Ceiling at a
     * display scale and page zoom of 100%. Chromium clamps any layout length just under 2^25 zoomed
     * pixels, which at scale 1 is 33,554,428 CSS px (ADR-0053). Past this the tail could not be reached
     * even at 100%, so it is refused whatever the machine's scale; under it, a smaller ceiling at a higher
     * scale or zoom is met by compressing.
     */
    static readonly maxScrollHeightPx = 33_554_428;

    /**
     * The tallest true height a result may have where its rows have heights of their own (ADR-0870): four times
     * {@link ViewportGeometry.maxScrollHeightPx}, which is compressed at every scale. Such a result cannot be made to
     * fit by a shorter row height, and at four times a wheel notch still moves less than a Viewport.
     */
    static readonly maxVariedHeightPx = RowHeights.maxResultHeightPx;

    /** How far short of the told ceiling a compressed spacer stops, so a ceiling that moves by a fraction
     * of a pixel under zoom cannot clamp it after all (ADR-0053). */
    static readonly layoutCeilingMarginPx = 256;

    /**
     * How far short of {@link ViewportGeometry.maxScrollTopPx} a compressed grid already shows the last
     * row flush with the bottom. The browser quantises `scrollTop` to device pixels and can stop short of
     * the arithmetic maximum (measured at 150%), and at k = 1.25 that pixel cut the last row by more than
     * one (ADR-0053).
     */
    static readonly endSlackPx = 2;

    /** The grid's row height: that of every row the source names no height for (ADR-0013, ADR-0870). */
    readonly rowHeightPx: number;
    /** The height the rows are painted in: what the Viewport has left once the Scrollbar Gutter and the
     * header band are taken out. */
    readonly viewportHeightPx: number;
    /** How many rows the scrollbar spans: the whole result, or one page under a pager (ADR-0015). */
    readonly totalRowCount: number;
    /** The true height of the rows: total rows × row height (ADR-0013), or the sum of their own (ADR-0870). */
    readonly contentHeightPx: number;
    /** The scrollbar's length: the true height where it fits under the Layout Ceiling, the room less
     * {@link ViewportGeometry.layoutCeilingMarginPx} where it does not (ADR-0053). */
    readonly scrollHeightPx: number;
    /** k in `c(s) = s × k`: 1 where the true height fits, and above it the ratio that makes both ends
     * exact, `(H − V) / (S − V − endSlackPx)` (ADR-0053). */
    readonly compression: number;
    /** Whether scroll and content offsets differ at all (ADR-0053). */
    readonly isCompressed: boolean;
    /** How many leading rows of the result are held under the header (ADR-0600): zero while pinning is
     * suspended, and every other member reads this, so they all agree on it. */
    readonly leadingPinnedCount: number;
    /** How many trailing rows of the result are held at the Viewport's bottom edge (ADR-0600): zero while
     * pinning is suspended. A result shorter than both counts together gives the leading rows what it has first,
     * and never holds a row at both edges. */
    readonly trailingPinnedCount: number;
    /** How many leading rows the grid was asked to pin, whether or not they are pinned now. */
    readonly requestedLeadingCount: number;
    /** How many trailing rows the grid was asked to pin, whether or not they are pinned now. */
    readonly requestedTrailingCount: number;
    /** Whether the Pinned Rows asked for are suspended because the room between their bands would be less than
     * one row, so every row scrolls together (ADR-0600, as ADR-0045 suspends Pinned Columns). */
    readonly isPinningSuspended: boolean;
    /** The most group rows held under the header at once (ADR-0711): the levels the source says, while they take no more
     * than half the room between the bands of Pinned Rows, and the outermost of them that do otherwise. */
    readonly heldGroupRowLimit: number;

    readonly #groupSpans: GroupSpanIndex | undefined;
    // Where the rows stand, by their positions from the first of these: undefined while every one of them is at the
    // grid's height, when ADR-0013's multiplications are used as they are.
    readonly #offsets: RowOffsets | undefined;
    readonly #rows: RowPlacement;
    readonly #scrollReachPx: number;

    /**
     * The arithmetic for rows of `rowHeightPx`, painted in `viewportHeightPx`, over `totalRowCount` rows,
     * where the rows' part of the scroll content may be laid out at most `scrollRoomPx` tall: the Layout
     * Ceiling the browser told, less whatever else stands in the same content. Unbounded when not given.
     * A true height that fits is used as it is; one that does not is compressed (ADR-0053). A true height
     * past {@link ViewportGeometry.maxScrollHeightPx} is refused whatever the room, counted with `headerBandPx`,
     * the header band that stands in the same scroll content above the rows (VZ-8).
     * `rowHeights` names the heights of the rows that have one of their own (ADR-0870), by position in the result, the
     * first of these rows being the one at `heightsFrom` (a page's first row under a pager). `panelHeights` names the rows
     * a Row Panel is open under, and how tall each is (ADR-0876), by the same positions.
     */
    constructor({
        rowHeightPx, viewportHeightPx, totalRowCount, scrollRoomPx = Number.POSITIVE_INFINITY, headerBandPx = 0,
        leadingPinnedCount = 0, trailingPinnedCount = 0, groupSpans, rowHeights, panelHeights, heightsFrom = 0,
    }: {
        readonly rowHeightPx: number;
        readonly viewportHeightPx: number;
        readonly totalRowCount: number;
        readonly scrollRoomPx?: number;
        readonly headerBandPx?: number;
        readonly leadingPinnedCount?: number;
        readonly trailingPinnedCount?: number;
        readonly groupSpans?: GroupSpanIndex | undefined;
        readonly rowHeights?: RowHeights | undefined;
        readonly panelHeights?: RowHeights | undefined;
        readonly heightsFrom?: number;
    }) {
        finitePositive(rowHeightPx, 'rowHeightPx', 'RowHeight is a finite, positive number of pixels (ADR-0013).');
        finitePositive(viewportHeightPx, 'viewportHeightPx', 'ViewportHeight is a finite, positive number of pixels (ADR-0013).');
        wholeAtLeast(totalRowCount, 0, 'totalRowCount');
        if (Number.isNaN(scrollRoomPx) || scrollRoomPx <= 0) {
            throw new RangeError(
                `The room under the Layout Ceiling is a positive number of pixels, or unbounded (ADR-0053). (scrollRoomPx: ${scrollRoomPx})`);
        }
        if (!(headerBandPx >= 0) || !Number.isFinite(headerBandPx)) {
            throw new RangeError(`The header band is a finite number of pixels, not negative (ADR-0013). (headerBandPx: ${headerBandPx})`);
        }
        wholeAtLeast(leadingPinnedCount, 0, 'leadingPinnedCount');
        wholeAtLeast(trailingPinnedCount, 0, 'trailingPinnedCount');
        wholeAtLeast(heightsFrom, 0, 'heightsFrom');
        const offsets = offsetsOf({ rowHeightPx, totalRowCount, rowHeights, panelHeights, heightsFrom });
        this.#offsets = offsets;
        this.#rows = offsets ?? new EvenRows(rowHeightPx);
        const contentHeightPx = offsets === undefined ? totalRowCount * rowHeightPx : offsets.contentHeightPx;
        if (offsets !== undefined && contentHeightPx + headerBandPx > ViewportGeometry.maxVariedHeightPx) {
            throw new Error(
                `${totalRowCount} rows at the heights their source names need ${contentHeightPx}px`
                + `${headerBandPx === 0 ? '' : ` under a ${headerBandPx}px header band`}, past the `
                + `${ViewportGeometry.maxVariedHeightPx}px a grid of rows with heights of their own can scroll (ADR-0870). `
                + 'Use shorter rows, close the panels under them, or page the result (ADR-0015).');
        }
        if (offsets === undefined && contentHeightPx + headerBandPx > ViewportGeometry.maxScrollHeightPx) {
            throw new Error(
                `${totalRowCount} rows at ${rowHeightPx}px need a scrollable area of ${contentHeightPx}px`
                + `${headerBandPx === 0 ? '' : ` under a ${headerBandPx}px header band`}, past the `
                + `${ViewportGeometry.maxScrollHeightPx}px a browser can scroll: the rows beyond it could never be reached. `
                + 'Use a shorter row height, or page the result (ADR-0015).');
        }

        this.rowHeightPx = rowHeightPx;
        this.viewportHeightPx = viewportHeightPx;
        this.totalRowCount = totalRowCount;
        this.contentHeightPx = contentHeightPx;
        // The leading rows take what the result has first, and a row is never held at both edges (ADR-0600).
        const leading = Math.min(leadingPinnedCount, totalRowCount);
        const trailing = Math.min(trailingPinnedCount, totalRowCount - leading);
        this.requestedLeadingCount = leadingPinnedCount;
        this.requestedTrailingCount = trailingPinnedCount;
        // Bands that would leave the rows between them less than one row show only pinned rows, and a Focus moved
        // into a scrolling row would stand under a band, unseen (ADR-0012). So every row scrolls together until the
        // box grows back; the counts asked for stand (ADR-0600, as ADR-0045 suspends Pinned Columns). A result held
        // whole by the bands has nothing to scroll between them, and is held as asked.
        this.isPinningSuspended = leading + trailing > 0 && leading + trailing < totalRowCount
            && viewportHeightPx - this.#bandsPx(leading, trailing) < rowHeightPx;
        this.leadingPinnedCount = this.isPinningSuspended ? 0 : leading;
        this.trailingPinnedCount = this.isPinningSuspended ? 0 : trailing;
        this.#groupSpans = groupSpans;
        this.heldGroupRowLimit = groupSpans === undefined ? 0 : Math.min(groupSpans.levels,
            Math.max(0, Math.floor((viewportHeightPx - this.#bandsPx(this.leadingPinnedCount, this.trailingPinnedCount)) / (2 * rowHeightPx))));
        // Rows of their own height may come to more than any browser lays out, whether or not one has told its ceiling
        // yet (ADR-0870), so they are never given more room than a display at 100% has.
        const roomPx = offsets === undefined ? scrollRoomPx : Math.min(scrollRoomPx, ViewportGeometry.maxScrollHeightPx - headerBandPx);
        if (contentHeightPx <= roomPx) {
            this.scrollHeightPx = contentHeightPx;
            this.compression = 1;
            this.isCompressed = false;
            this.#scrollReachPx = 0;
            return;
        }

        // Compressed: the spacer stops a margin short of the ceiling, and k is chosen so both ends are
        // exact: s = 0 shows the first row, and the last row is flush with the bottom from endSlackPx short
        // of the largest s on.
        const spacer = roomPx - ViewportGeometry.layoutCeilingMarginPx;
        if (spacer - ViewportGeometry.endSlackPx <= viewportHeightPx) {
            throw new Error(
                `The browser lays out at most ${roomPx}px of rows here, which leaves nothing to scroll a `
                + `${viewportHeightPx}px Viewport through ${contentHeightPx}px of content (ADR-0053).`);
        }
        this.scrollHeightPx = spacer;
        this.#scrollReachPx = spacer - viewportHeightPx - ViewportGeometry.endSlackPx;
        this.compression = (contentHeightPx - viewportHeightPx) / this.#scrollReachPx;
        this.isCompressed = true;
    }

    /** How tall these rows are together, their panels included: what a Viewport as high as its rows is made from, before
     * there is one to lay them out in (ADR-1021). */
    static contentHeightOf(rows: StackedRows): number {
        return offsetsOf(rows)?.contentHeightPx ?? rows.totalRowCount * rows.rowHeightPx;
    }

    /** Where the rows stand from one another, by position in the result: what is laid over the painted rows is placed
     * by it (ADR-0870). */
    get rows(): RowPlacement {
        return this.#rows;
    }

    /** The height of a row's cells: its own where the source names one (ADR-0870), the grid's otherwise. */
    heightPxOf(rowIndex: number): number {
        wholeAtLeast(rowIndex, 0, 'rowIndex');
        return this.#heightOf(rowIndex);
    }

    /** The room a row takes: its cells' height, and its Row Panel's under them where one is open (ADR-0876). */
    roomPxOf(rowIndex: number): number {
        wholeAtLeast(rowIndex, 0, 'rowIndex');
        return this.#offsets === undefined ? this.rowHeightPx : this.#offsets.roomOf(rowIndex);
    }

    // The height of a row's cells counted from the first of these, and where it starts: what every member below is written in.
    #heightOf(row: number): number {
        return this.#offsets === undefined ? this.rowHeightPx : this.#offsets.heightOf(row);
    }

    #topOf(row: number): number {
        return this.#offsets === undefined ? row * this.rowHeightPx : this.#offsets.topOf(row);
    }

    // The height of the first and the last so many rows together.
    #bandsPx(leading: number, trailing: number): number {
        return this.#offsets === undefined
            ? (leading + trailing) * this.rowHeightPx
            : this.#offsets.topOf(leading) + this.#offsets.contentHeightPx - this.#offsets.topOf(this.totalRowCount - trailing);
    }

    // The row a pixel of the content falls in, unclamped at the grid's height, where the caller clamps it.
    #rowOf(contentYPx: number): number {
        return this.#offsets === undefined ? Math.floor(contentYPx / this.rowHeightPx) : this.#offsets.rowAt(contentYPx);
    }

    /** How many rows of the grid's height one Viewport paints: what fits, plus the row straddling the bottom edge, which
     * at any offset that is not a multiple of the row height is half on screen. */
    get rowsPerViewport(): number {
        return Math.ceil(this.viewportHeightPx / this.rowHeightPx) + 1;
    }

    /** The furthest the browser scrolls the rows: the scrollbar's length less the readable height, or 0. */
    get maxScrollTopPx(): number {
        return Math.max(0, this.scrollHeightPx - this.viewportHeightPx);
    }

    /** The height of the band of leading Pinned Rows under the header (ADR-0600), or 0. */
    get leadingBandPx(): number {
        return this.#topOf(this.leadingPinnedCount);
    }

    /** The height of the band of trailing Pinned Rows at the Viewport's bottom edge (ADR-0600), or 0. */
    get trailingBandPx(): number {
        return this.#bandsPx(0, this.trailingPinnedCount);
    }

    /**
     * Where the band of trailing Pinned Rows stands in the readable area (ADR-0600): against the Viewport's bottom
     * edge, or, where the whole result is shorter than the Viewport, just after the rows before it, where its sticky
     * offset leaves it. Independent of the scroll offset: a result that overflows is scrolled no further than its end,
     * where the band's place in the flow is the bottom edge.
     */
    get trailingBandTopPx(): number {
        return Math.min(this.#topOf(this.firstTrailingRow), this.viewportHeightPx - this.trailingBandPx);
    }

    /** The first trailing Pinned Row: the total while none is pinned. */
    get firstTrailingRow(): number {
        return this.totalRowCount - this.trailingPinnedCount;
    }

    /** Whether a row is held at an edge while the others scroll (ADR-0600). */
    isPinnedRow(rowIndex: number): boolean {
        return rowIndex < this.leadingPinnedCount || (rowIndex >= this.firstTrailingRow && rowIndex < this.totalRowCount);
    }

    /** How many whole rows the room between the two bands holds: what PageUp and PageDown move by (ADR-0012). The rows
     * group rows can cover are not counted, whether or not they do now, so a page never passes over a row unseen and its
     * length does not depend on where it starts (ADR-0711). */
    get scrollingRowsShown(): number {
        return Math.floor((this.viewportHeightPx - this.leadingBandPx - this.trailingBandPx) / this.rowHeightPx) - this.heldGroupRowLimit;
    }

    /** How many rows PageUp or PageDown moves by from a row (ADR-0012): `scrollingRowsShown` while every row is at the
     * grid's height, and otherwise as many of the rows passed, the one reached among them, as the room between the
     * bands shows whole together, so no row is passed over unseen (ADR-0870). At least one. */
    pageRowsFrom(rowIndex: number, direction: 'up' | 'down'): number {
        wholeAtLeast(rowIndex, 0, 'rowIndex');
        const offsets = this.#offsets;
        if (offsets === undefined) return Math.max(1, this.scrollingRowsShown);
        const held = Math.max(this.heldGroupRowLimit * this.rowHeightPx, this.#clearancePx(rowIndex));
        const room = this.viewportHeightPx - this.leadingBandPx - this.trailingBandPx - held;
        if (direction === 'down') {
            const end = offsets.topOf(rowIndex + 1) + room;
            const past = end >= offsets.contentHeightPx ? this.totalRowCount : offsets.rowAt(end);
            return Math.max(1, past - rowIndex - 1);
        }
        const start = offsets.topOf(rowIndex) - room;
        if (start <= 0) return Math.max(1, rowIndex);
        const at = offsets.rowAt(start);
        return Math.max(1, rowIndex - (offsets.topOf(at) >= start ? at : at + 1));
    }

    /**
     * The group rows held under the header at a scroll offset, outermost first (ADR-0711): in each place down from the
     * top of the scrolling rows, the row of the group, at that depth, that the row scrolled to that place stands in,
     * where it has itself scrolled past the place. Whole rows in fixed places, from the offset alone.
     */
    heldGroupRowsAt(scrollTopPx: number): readonly number[] {
        const spans = this.#groupSpans;
        if (spans === undefined || this.totalRowCount === 0) return [];
        const top = this.contentOffsetAt(clamp(scrollTopPx, 0, this.maxScrollTopPx)) + this.leadingBandPx;
        const held: number[] = [];
        while (held.length < this.heldGroupRowLimit) {
            const y = top + this.heldGroupRowsPx(held);
            const row = this.#rowOf(y);
            if (row >= this.firstTrailingRow) break;
            const over = spans.over(row).filter(position => position >= this.leadingPinnedCount)[held.length];
            if (over === undefined || this.#topOf(over) >= y || !this.#holds([...held, over])) break;
            held.push(over);
        }
        return held;
    }

    /** The height the group rows given take together, held under the header (ADR-0711): where the one after them
     * stands, down from the first. */
    heldGroupRowsPx(held: readonly number[]): number {
        return this.#offsets === undefined ? held.length * this.rowHeightPx : held.reduce((px, row) => px + this.#heightOf(row), 0);
    }

    // Whether group rows of their own height leave the scrolling rows half the room between the bands, as
    // `heldGroupRowLimit` has those of the grid's height do (ADR-0711, ADR-0870).
    #holds(held: readonly number[]): boolean {
        return this.#offsets === undefined || this.heldGroupRowsPx(held) <= (this.viewportHeightPx - this.leadingBandPx - this.trailingBandPx) / 2;
    }

    /** The height kept clear, above a row scrolled to, for the group rows it stands under (ADR-0711). */
    groupRowsClearancePx(rowIndex: number): number {
        return this.#groupSpans === undefined || this.isPinnedRow(rowIndex) ? 0 : this.#clearancePx(rowIndex);
    }

    // Of the group rows a row stands under, those that are held over it: as many levels as there can be, each at the
    // grid's height, for a row past the Window, whose groups the source has not named yet.
    #clearancePx(rowIndex: number): number {
        const spans = this.#groupSpans;
        if (spans === undefined) return 0;
        const above = spans.above(rowIndex, this.leadingPinnedCount);
        if (this.#offsets === undefined || above === undefined) {
            return Math.min(this.heldGroupRowLimit, above === undefined ? spans.levels : above.length) * this.rowHeightPx;
        }
        const held: number[] = [];
        for (const over of above.slice(0, this.heldGroupRowLimit)) {
            if (!this.#holds([...held, over])) break;
            held.push(over);
        }
        return this.heldGroupRowsPx(held);
    }

    /** The scroll offset from which the content offset is at its end: the maximum less
     * {@link ViewportGeometry.endSlackPx} when compressed, the maximum otherwise. */
    get scrollReachPx(): number {
        return this.isCompressed ? this.#scrollReachPx : this.maxScrollTopPx;
    }

    /** The content offset a scroll offset shows, `c(s) = s × k` (ADR-0053): the identity, unclamped,
     * when not compressed; compressed, the offset is clamped to the scroll range first, as the slice is. */
    contentOffsetAt(scrollTopPx: number): number {
        return this.isCompressed ? clamp(scrollTopPx, 0, this.#scrollReachPx) * this.compression : scrollTopPx;
    }

    /** The scroll offset that shows a content offset: the inverse of `contentOffsetAt`, unrounded. */
    scrollTopAt(contentOffsetPx: number): number {
        return this.isCompressed ? contentOffsetPx / this.compression : contentOffsetPx;
    }

    /** A scroll offset moved so that the content moves by `contentDeltaPx`: an edge auto-scroll tick or
     * a PageUp/PageDown step, counted in rows, which must move rows and not scrollbar pixels
     * (ADR-0008/0012/0053). Clamped to the scroll range. */
    scrollTopStepped(scrollTopPx: number, contentDeltaPx: number): number {
        return this.isCompressed
            ? clamp(this.scrollTopAt(this.contentOffsetAt(scrollTopPx) + contentDeltaPx), 0, this.maxScrollTopPx)
            : clamp(scrollTopPx + contentDeltaPx, 0, this.maxScrollTopPx);
    }

    /**
     * The rows a scroll offset puts on screen, or `undefined` when there are none to paint. The offset is
     * clamped, so a position past the end (the total shrank under the user, or the browser has not yet
     * clamped its own scrollTop) lands on the last full Viewport instead of painting nothing.
     */
    sliceAt(scrollTopPx: number): RowRange | undefined {
        finite(scrollTopPx, 'scrollTopPx', 'A scroll offset is a finite number of pixels.');
        if (this.totalRowCount === 0) {
            return undefined;
        }
        if (this.#offsets !== undefined) {
            // From the row at the top edge to the one at the bottom edge, whose heights decide how many that is.
            const top = clamp(this.contentOffsetAt(scrollTopPx), 0, Math.max(0, this.contentHeightPx - this.viewportHeightPx));
            const first = this.#offsets.rowAt(top);
            return rowRange(first, this.#offsets.rowAt(top + this.viewportHeightPx) - first + 1);
        }
        const perViewport = this.rowsPerViewport;
        const first = clamp(
            Math.floor(Math.max(this.contentOffsetAt(scrollTopPx), 0) / this.rowHeightPx),
            0,
            Math.max(0, this.totalRowCount - perViewport));
        return rowRange(first, Math.min(perViewport, this.totalRowCount - first));
    }

    /** Where a row sits in the content: its true offset, which is also where it sits inside the
     * scrollable area whenever the height is not compressed. */
    offsetPxOf(rowIndex: number): number {
        wholeAtLeast(rowIndex, 0, 'rowIndex');
        return this.#topOf(rowIndex);
    }

    /**
     * Where a painted row is placed inside the scrollable area while the browser is scrolled to
     * `scrollTopPx`: `offsetPxOf` when not compressed; compressed, wherever puts it at `viewportTopPxOf`
     * once scrolled, so a compressed grid re-places its rows on every scroll (ADR-0053). Pass the offset
     * the browser reported, never the one asked for: `scrollTop` is quantised to device pixels.
     */
    paintedTopPxOf(rowIndex: number, scrollTopPx: number): number {
        wholeAtLeast(rowIndex, 0, 'rowIndex');
        return this.isCompressed
            ? this.#topOf(rowIndex) - this.contentOffsetAt(scrollTopPx) + scrollTopPx
            : this.#topOf(rowIndex);
    }

    /** Where a row's top edge stands relative to the top of the readable area at a scroll offset as the rows scroll,
     * its offset less c(s) (ADR-0053), whether or not a band holds the row (ADR-0600): where the scrolling layer
     * puts the row's room. */
    scrolledTopPxOf(rowIndex: number, scrollTopPx: number): number {
        wholeAtLeast(rowIndex, 0, 'rowIndex');
        return this.#topOf(rowIndex) - this.contentOffsetAt(scrollTopPx);
    }

    /** Where a row's top edge stands relative to the top of the readable area at a scroll offset, as the rows'
     * scrolling layer places it: `scrolledTopPxOf`, except that a Pinned Row stands where its band holds it
     * (ADR-0600). What a cell's box is laid out from: a popover, a message, an edge band. */
    viewportTopPxOf(rowIndex: number, scrollTopPx: number): number {
        wholeAtLeast(rowIndex, 0, 'rowIndex');
        // A Pinned Row stands where its band holds it, whatever the offset (ADR-0600).
        if (rowIndex < this.leadingPinnedCount) return this.#topOf(rowIndex);
        if (this.trailingPinnedCount > 0 && rowIndex >= this.firstTrailingRow && rowIndex < this.totalRowCount) {
            return this.trailingBandTopPx + this.#rows.spanPx(this.firstTrailingRow, rowIndex);
        }
        const held = this.heldGroupRowsAt(scrollTopPx);
        const place = held.indexOf(rowIndex);
        if (place !== -1) return this.leadingBandPx + this.heldGroupRowsPx(held.slice(0, place));
        return this.#topOf(rowIndex) - this.contentOffsetAt(scrollTopPx);
    }

    /**
     * The scroll offset that brings a row fully into view, moving as little as possible: "the Focus must
     * always be visible" (ADR-0012). A row already on screen returns the offset unchanged. Compressed, the
     * clamp is taken over content offsets and the answer rounded to a whole pixel towards showing the
     * whole row (ADR-0053).
     *
     * The header cancels out on this axis: it occupies the first row height of the content and covers
     * the first row height of the Viewport, so top-aligning row r is its offset exactly. A Pinned
     * Column covers the Viewport's edge without occupying anything ahead of the content, so do not read
     * one axis as the template for the other.
     *
     * Pinned Rows cover the Viewport's top and bottom edges as a Pinned Column covers its left (ADR-0600): a row
     * is revealed clear of both bands, and a Pinned Row, held in view already, moves nothing. The group rows held
     * under the header are cleared likewise, by as many as the row stands under (ADR-0711).
     *
     * A row taller than the room between the bands cannot be shown whole. One that fills the room already is left
     * where it is, so a press on the part in view moves nothing, and one that does not is shown from its top, where its
     * text starts (ADR-0870).
     */
    scrollTopToReveal(rowIndex: number, currentScrollTopPx: number): number {
        wholeAtLeast(rowIndex, 0, 'rowIndex');
        if (rowIndex >= this.totalRowCount) {
            throw new RangeError(`rowIndex is a row of the ${this.totalRowCount}, not ${rowIndex}.`);
        }
        finite(currentScrollTopPx, 'currentScrollTopPx', 'A scroll offset is a finite number of pixels.');

        const maxScrollTopPx = this.maxScrollTopPx;
        const current = clamp(currentScrollTopPx, 0, maxScrollTopPx);
        if (this.isPinnedRow(rowIndex) || this.heldGroupRowsAt(current).includes(rowIndex)) return current;
        const alignTop = this.#topOf(rowIndex) - this.leadingBandPx - this.groupRowsClearancePx(rowIndex);
        const alignBottom = this.#topOf(rowIndex) + this.#heightOf(rowIndex) - (this.viewportHeightPx - this.trailingBandPx);
        const shown = this.contentOffsetAt(current);
        if (this.#offsets !== undefined && shown >= alignTop && shown <= alignBottom) return current;
        if (!this.isCompressed) {
            // A Viewport shorter than one row cannot show a row whole; top-aligning shows where the value
            // starts.
            const offset = clamp(current, Math.min(alignBottom, alignTop), alignTop);
            return clamp(offset, 0, maxScrollTopPx);
        }

        // Compressed (ADR-0053): the same clamp, over content offsets, asked for back as s = c* / k. A row
        // already whole on screen leaves the offset where the browser put it. Otherwise the answer is a
        // whole CSS pixel, rounded towards showing the whole row (down when top-aligned, up when
        // bottom-aligned), so device-pixel quantisation costs under a pixel and a second reveal moves
        // nothing.
        const content = this.contentOffsetAt(current);
        const wanted = clamp(content, Math.min(alignBottom, alignTop), alignTop);
        if (wanted === content) {
            return current;
        }
        if (wanted >= this.contentHeightPx - this.viewportHeightPx) {
            return maxScrollTopPx;
        }
        if (wanted <= 0) {
            return 0;
        }
        const exact = this.scrollTopAt(wanted);
        const rounded = wanted < content ? Math.floor(exact) : Math.ceil(exact);
        return clamp(rounded, 0, maxScrollTopPx);
    }

    /**
     * Which row a pixel belongs to, or `undefined` when there are no rows: the inverse of `offsetPxOf`,
     * and the vertical half of turning a pointer position into a cell (ADR-0008). `contentYPx` is
     * measured from the top of the first row. A position outside the content is clamped rather than
     * refused: a drag that runs past the last row keeps extending to the last row.
     */
    rowAt(contentYPx: number): number | undefined {
        finite(contentYPx, 'contentYPx', 'A pointer position is a finite number of pixels.');
        if (this.totalRowCount === 0) {
            return undefined;
        }
        return clamp(this.#rowOf(contentYPx), 0, this.totalRowCount - 1);
    }

    /**
     * Which row a pixel of the readable area belongs to, `readableYPx` down from the top of the rows (under the
     * header), at a scroll offset; `undefined` when there are no rows. A Pinned Row covers the band it stands in,
     * so the pixels there belong to it and not to the row scrolled beneath (ADR-0600), as a Pinned Column's do
     * (ADR-0004), and so do those of a group row held under the header (ADR-0711). A drag that began on the row
     * `draggedFrom` reads past the group rows held, its own row excepted: the first row under them, so that it extends
     * row by row as the rows scroll and never leaps to where a group starts. A position outside the readable area is
     * clamped, as `rowAt` clamps one outside the content.
     */
    rowAtReadable(readableYPx: number, scrollTopPx: number, draggedFrom?: number): number | undefined {
        finite(readableYPx, 'readableYPx', 'A pointer position is a finite number of pixels.');
        finite(scrollTopPx, 'scrollTopPx', 'A scroll offset is a finite number of pixels.');
        if (this.totalRowCount === 0) return undefined;
        if (this.leadingPinnedCount > 0 && readableYPx < this.leadingBandPx) {
            return clamp(this.#rowOf(Math.max(0, readableYPx)), 0, this.leadingPinnedCount - 1);
        }
        const trailingTop = this.trailingBandTopPx;
        if (this.trailingPinnedCount > 0 && readableYPx >= trailingTop) {
            // Past the band's last row: below the Viewport, a pointer dragged out of it, the last row; and where a
            // result shorter than the Viewport ends, no row.
            const index = this.trailingBandRowAt(readableYPx - trailingTop);
            if (index !== undefined) return index;
            return trailingTop < this.#topOf(this.firstTrailingRow) ? this.totalRowCount - 1 : undefined;
        }
        const held = this.heldGroupRowsAt(scrollTopPx);
        const heldPx = this.heldGroupRowsPx(held);
        if (readableYPx < this.leadingBandPx + heldPx) {
            const over = this.heldGroupRowAt(held, Math.max(0, readableYPx - this.leadingBandPx));
            if (over !== undefined && (draggedFrom === undefined || draggedFrom === over)) return over;
            if (over !== undefined) return this.rowAt(this.contentOffsetAt(scrollTopPx) + this.leadingBandPx + heldPx);
        }
        // No row scrolls between the bands of a result they hold whole.
        if (this.leadingPinnedCount + this.trailingPinnedCount > 0 && this.leadingPinnedCount >= this.firstTrailingRow) return undefined;
        const row = this.rowAt(this.contentOffsetAt(scrollTopPx) + readableYPx);
        // Between the bands only a scrolling row is read: one still under a band is the band's (a pager's geometry
        // pins nothing and answers its own positions, so it is never clamped here).
        if (row === undefined || this.leadingPinnedCount + this.trailingPinnedCount === 0) return row;
        return clamp(row, Math.min(this.leadingPinnedCount, this.totalRowCount - 1), Math.max(0, this.firstTrailingRow - 1));
    }

    /** The trailing Pinned Row a pixel of their band belongs to, `bandYPx` down from its top, or `undefined` past it. */
    trailingBandRowAt(bandYPx: number): number | undefined {
        if (this.#offsets === undefined) {
            const index = Math.floor(bandYPx / this.rowHeightPx);
            return index < this.trailingPinnedCount ? this.firstTrailingRow + index : undefined;
        }
        return bandYPx < this.trailingBandPx ? this.#offsets.rowAt(this.#offsets.topOf(this.firstTrailingRow) + bandYPx) : undefined;
    }

    /** The group row of those held that a pixel belongs to, `heldYPx` down from the top of the first (ADR-0711), or
     * `undefined` past the last. */
    heldGroupRowAt(held: readonly number[], heldYPx: number): number | undefined {
        if (this.#offsets === undefined) return held[Math.floor(heldYPx / this.rowHeightPx)];
        return held.find((_, place) => heldYPx < this.heldGroupRowsPx(held.slice(0, place + 1)));
    }

    /** Whether a move from one painted position to another is a fling: more than one Viewport at once, so
     * every row changes and placeholders are painted until scrolling settles (ADR-0003, ADR-0004). Where rows have
     * heights of their own, a move past rows that fill a Viewport between them (ADR-0870): scrolling through a row
     * taller than the Viewport to the one after it is none. */
    isFling(paintedFirstRow: number, firstRow: number): boolean {
        if (this.#offsets !== undefined) {
            return this.#offsets.spanPx(Math.min(paintedFirstRow, firstRow) + 1, Math.max(paintedFirstRow, firstRow)) > this.viewportHeightPx;
        }
        return Math.abs(firstRow - paintedFirstRow) > this.rowsPerViewport;
    }
}
