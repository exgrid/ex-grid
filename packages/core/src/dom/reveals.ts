// Bringing a cell into view (ADR-0012). What is to be shown is noted by the gesture and done by the next pass, which moves the offsets
// and paints the rows there in one task. After it come the repaint a remote desktop needs, and the page's own scroll to the cell
// (ADR-0204), which the browser makes: the grid measures nothing.

import type { ColumnGeometry } from '../columns/column-geometry';
import { defined } from '../must';
import { sameCell, type CellPosition } from '../selection/cell';
import { bottomRow, rightColumn, spansEveryColumn, spansEveryRow, type SelectionRange } from '../selection/range';
import type { ViewportGeometry } from '../viewport/viewport-geometry';
import type { KeyReveal } from './key-moves';
import type { GridHost } from './grid-host';

/** What bringing a cell into view asks of the grid. */
export type RevealsHost<Row> = Pick<GridHost<Row>,
    'columnWidths' | 'destroyed' | 'extent' | 'hover' | 'kept' | 'keyboard' | 'options' | 'pager' | 'painted'
    | 'reports' | 'root' | 'scroll' | 'scroller' | 'settled' | 'state' | 'totalRows'>;

/** A reveal's repaint under way (ADR-0012, 2026-10-08): where the reveal left the scroller, and what stops
 * the frame it waits for. */
interface Repaint {
    readonly top: number;
    readonly left: number;
    cancel: () => void;
}

/** A page follow (ADR-0204): armed by a move for the Focus it moved to and the cell its reveal brought into
 * the Viewport, and asked once that cell is painted. `rowsKept` says the reveal left the rows where the user had
 * them, as it does for a range of whole columns (ADR-0052). */
interface Follow {
    readonly focus: CellPosition;
    readonly target: CellPosition;
    readonly rowsKept?: boolean;
}

/** A run of columns brought into view across only, the rows left where they are: a header Find found (ADR-0333 §1), or a
 * column named from outside (ADR-0058). */
interface ColumnsReveal {
    readonly first: number;
    readonly last: number;
}

/** Brings a cell into view in the next pass, repaints after it, and has the page follow the cell the Focus went to. */
export class Reveals<Row> {
    readonly #grid: RevealsHost<Row>;
    // What the next pass brings into view, and how many reveals moved the page's rows or columns.
    #owed: KeyReveal | ColumnsReveal | undefined;
    #revealed = 0;
    #repaint: Repaint | undefined;
    // The page follow waiting for its cell to be painted, how many were asked of the browser, and what calls off the one under way.
    #armed: Follow | undefined;
    #followed = 0;
    #cancelFollow: (() => void) | undefined;

    constructor(grid: RevealsHost<Row>) {
        this.#grid = grid;
    }

    /** The next pass brings a cell into view, in place of what it was to bring there before (ADR-0012); `toEdit` where the
     * cell is shown to be edited (ADR-0877). */
    show(target: CellPosition, toEdit = false): void {
        this.#owed = { target, extending: undefined, rowStart: false, stepRows: 0, ...(toEdit ? { toEdit } : {}) };
    }

    /** The next pass brings into view the end that moved of a range being extended, which may be larger than the Viewport
     * (ADR-0052). */
    showReached(target: CellPosition, extending: SelectionRange | undefined): void {
        this.#owed = { target, extending, rowStart: false, stepRows: 0 };
    }

    /** The next pass brings a run of columns into view across only, the rows left where they are. */
    showColumns(first: number, last: number): void {
        this.#owed = { first, last };
    }

    /** A cell the Focus stands on is brought into view, and the page follows it (ADR-0204). */
    showAndFollow(focus: CellPosition, toEdit = false): void {
        this.show(focus, toEdit);
        this.#armed = { focus, target: focus };
    }

    /** What a key moved the Focus or the Extent to is brought into view, and the page follows it (ADR-0204). */
    byKey(reveal: KeyReveal, focus: CellPosition | undefined): void {
        this.#owed = reveal;
        if (focus !== undefined) this.#armed = { focus, target: reveal.target };
    }

    /** The user scrolled away from a move whose cell is not painted yet: the page no longer follows it (ADR-0204). */
    scrolledAway(): void {
        this.#armed = undefined;
    }

    /** Whether a reveal's repaint is under way, or a page follow is still to come: none is owed while the box holds no row,
     * since what a follow then waits for is the browser's to bring (ADR-0220). */
    get underWay(): boolean {
        return this.repainting || this.#cancelFollow !== undefined || (this.#armed !== undefined && this.#grid.scroll.visible !== undefined);
    }

    /** A reveal's repaint is the browser's business: meanwhile the grid stands where the reveal left the scroller (ADR-0012). */
    get repainting(): boolean {
        return this.#repaint !== undefined;
    }

    /** How many reveals and page follows there have been, which the root says for a test to wait on. */
    get counts(): { readonly revealed: number; readonly followed: number } {
        return { revealed: this.#revealed, followed: this.#followed };
    }

    /** The grid goes: neither the repaint nor the follow under way is finished. */
    giveUp(): void {
        this.#cancelFollow?.();
        this.#repaint?.cancel();
    }

    /** Moves the model to where a key's reveal is going, and resolves the slice there, so the pass paints
     * the rows at the offset it then writes (ADR-0012, 2026-09-29). Whether there is an offset to write. */
    stage(): boolean {
        // A box too small for a row has no offset to reveal at: the reveal stays owed for the pass that has one,
        // so a key that moved the Focus meanwhile brings it into view once the box grows back (ADR-0040).
        if (this.#grid.scroll.geometry === undefined) return false;
        const reveal = this.#owed;
        this.#owed = undefined;
        if (reveal === undefined) return false;
        const columns = this.#grid.columnWidths.styles.geometry;
        if ('first' in reveal) {
            // Its last column, then its first, so a run wider than the Viewport shows its start. A pinned column is in
            // view already.
            let left = this.#grid.scroll.leftPx;
            if (reveal.last < columns.count) left = columns.scrollLeftToReveal(reveal.last, left);
            if (reveal.first < columns.count) left = columns.scrollLeftToReveal(reveal.first, left);
            return this.#moveTo(this.#grid.scroll.topPx, left);
        }
        const { target } = reveal;
        if (target.row >= this.#grid.totalRows || target.column >= columns.count) return false;
        // While extending, an axis the range spans end to end is not scrolled for (ADR-0052, 2026-09-29).
        const range = reveal.extending;
        const extent = this.#grid.extent;
        const keepsRows = range !== undefined && spansEveryRow(range, extent);
        // The keyboard crosses pages; dragging does not (ADR-0015): a cell carried past the page's edge turns the
        // page, and the reveal then places it in the new one. A page turn is the pager's scroll, so an extension the
        // view does not scroll down for turns none.
        if (!keepsRows) this.#grid.pager.show(target.row);
        const geometry = defined(this.#grid.scroll.geometry, 'the geometry a page turn resolves');
        let top = this.#grid.scroll.topPx;
        if (keepsRows) {
            const follow = this.#armed;
            if (follow !== undefined) this.#armed = { ...follow, rowsKept: true };
        } else {
            // PageUp and PageDown scroll by the rows the Focus moved, through the mapping, so a compressed grid
            // moves by rows (ADR-0053); the reveal still runs over the stepped offset.
            const stepped = reveal.stepRows === 0
                ? this.#grid.scroll.topPx
                : geometry.scrollTopStepped(this.#grid.scroll.topPx, geometry.rows.spanPx(target.row - reveal.stepRows, target.row));
            top = this.#topShowing(reveal, geometry, stepped);
            // A key to the result's first or last row takes the scrolling rows to their start or end with it, where
            // the row it reached is a Pinned Row the reveal does not move for (ADR-0600, section 4).
            if (geometry.isPinnedRow(target.row) && reveal.resultEdge === 'start') top = 0;
            if (geometry.isPinnedRow(target.row) && reveal.resultEdge === 'end') top = geometry.maxScrollTopPx;
        }
        // "Go to the beginning" is not "make this cell visible": with Pinned Columns the two come apart.
        let left = reveal.rowStart ? 0 : this.#leftShowing(reveal, columns);
        if (range !== undefined && spansEveryColumn(range, extent) && !reveal.rowStart) left = this.#grid.scroll.leftPx;
        return this.#moveTo(top, left);
    }

    // The offsets that show a reveal's cell. A Merged Cell is shown whole where there is room (ADR-0877 section 3). One there is no room
    // for is left where it is while a row, or a column's start, of it shows, and is otherwise shown from the cell a key came to it by;
    // to be edited it is shown from its start, where its text is written.
    #topShowing(reveal: KeyReveal, geometry: ViewportGeometry, from: number): number {
        const { row } = reveal.target;
        const span = this.#spanOf(reveal);
        if (span === undefined || span.rowCount === 1 || geometry.isPinnedRow(row)) return geometry.scrollTopToReveal(row, from);
        const roomPx = geometry.viewportHeightPx - geometry.leadingBandPx - geometry.trailingBandPx;
        const heightPx = geometry.rows.throughPx(span.topRow, bottomRow(span));
        if (heightPx <= roomPx) return geometry.scrollTopToReveal(span.topRow, geometry.scrollTopToReveal(bottomRow(span), from));
        if (reveal.toEdit !== true) {
            const shownPx = geometry.contentOffsetAt(from) + geometry.leadingBandPx;
            const topPx = geometry.offsetPxOf(span.topRow);
            const seenPx = Math.min(topPx + heightPx, shownPx + roomPx) - Math.max(topPx, shownPx);
            if (seenPx >= this.#grid.options.metrics.rowHeightPx) return from;
        }
        return geometry.scrollTopToReveal(reveal.toEdit === true ? span.topRow : row, from);
    }

    #leftShowing(reveal: KeyReveal, columns: ColumnGeometry): number {
        const from = this.#grid.scroll.leftPx;
        const { column } = reveal.target;
        const span = this.#spanOf(reveal);
        if (span === undefined || span.columnCount === 1) return columns.scrollLeftToReveal(column, from);
        // Its part in the Pinned Columns is always shown. The editor lies over all of it, so to edit the rest is brought beside.
        if (span.leftColumn < columns.pinnedCount) {
            return columns.scrollLeftToReveal(reveal.toEdit === true && rightColumn(span) >= columns.pinnedCount ? columns.pinnedCount : column, from);
        }
        const roomPx = columns.viewportWidthPx - columns.pinnedWidthPx;
        const leftPx = columns.offsetPxOf(span.leftColumn);
        const rightPx = columns.offsetPxOf(rightColumn(span) + 1);
        if (rightPx - leftPx <= roomPx) return columns.scrollLeftToReveal(span.leftColumn, columns.scrollLeftToReveal(rightColumn(span), from));
        if (reveal.toEdit !== true) {
            const shownPx = from + columns.pinnedWidthPx;
            if (Math.min(rightPx, shownPx + roomPx) - Math.max(leftPx, shownPx) >= this.#grid.options.metrics.rowHeightPx) return from;
        }
        return columns.scrollLeftToReveal(reveal.toEdit === true ? span.leftColumn : column, from);
    }

    // The Merged Cell a reveal is of, or none where its cell is one, where a range is being extended, whose end is followed, and
    // under a pager, whose pages show their rows alone (ADR-0015).
    #spanOf({ target, extending }: KeyReveal): SelectionRange | undefined {
        return extending !== undefined || this.#grid.options.pageSize !== undefined ? undefined : this.#grid.state.mergedCells?.at(target);
    }

    // Moves the offsets a reveal asked for, whether it moved anything.
    #moveTo(top: number, left: number): boolean {
        if (top === this.#grid.scroll.topPx && left === this.#grid.scroll.leftPx) return false;
        // A reveal that moves the rows under a still pointer takes the band, as a scroll does; this pass paints
        // it gone.
        if (top !== this.#grid.scroll.topPx) this.#grid.hover.forget();
        this.#revealed += 1;
        this.#repaint?.cancel();
        this.#repaint = undefined;
        return this.#grid.scroll.step(top, left);
    }

    /** A reveal's repaint (ADR-0012, 2026-10-08): under Citrix with hardware acceleration off, a far reveal
     * left the Viewport white until the offset moved once more. So the offset moves a pixel in the frame
     * after the reveal's and back in the frame after that. The grid hears nothing of it (repainting), and a
     * scroll the user makes in between stands: the move back is not made, and the offset is read again. The
     * move back writes the value the reveal wrote, on the moved axis only. */
    repaintAfter(writtenTop: number, writtenLeft: number): void {
        this.#repaint?.cancel();
        const scroller = this.#grid.scroller;
        const current: Repaint = { top: scroller.scrollTop, left: scroller.scrollLeft, cancel: () => { /* no frame asked yet */ } };
        this.#repaint = current;
        current.cancel = this.#grid.reports.nextFrame(this.#grid.root, () => {
            if (this.#repaint !== current) return;
            if (scroller.scrollTop !== current.top || scroller.scrollLeft !== current.left) {
                this.#endRepaint();
                return;
            }
            // Away from the edge the offset stands at, so the move is never clamped to nothing; across, where
            // the rows cannot scroll at all.
            scroller.scrollTop = current.top + (current.top > 0 ? -1 : 1);
            const across = scroller.scrollTop === current.top;
            if (across) scroller.scrollLeft = current.left + (current.left > 0 ? -1 : 1);
            const moved = { top: scroller.scrollTop, left: scroller.scrollLeft };
            if (moved.top === current.top && moved.left === current.left) {
                this.#endRepaint();
                return;
            }
            current.cancel = this.#grid.reports.nextFrame(this.#grid.root, () => {
                if (this.#repaint !== current) return;
                if (scroller.scrollTop !== moved.top || scroller.scrollLeft !== moved.left) {
                    this.#endRepaint();
                    return;
                }
                if (across) scroller.scrollLeft = writtenLeft;
                else scroller.scrollTop = writtenTop;
                this.#endRepaint();
            });
        });
    }

    // The offset is read once more: a write the browser clamped stands where it landed, not where it was asked to. Where
    // the user scrolled during the repaint, their offset stands.
    #endRepaint(): void {
        this.#repaint = undefined;
        this.#grid.scroll.read();
        this.#grid.settled.look();
    }

    /** Numbers a page follow once the cell it brings in is painted (ADR-0204), and asks the browser after
     * the frame that paints it, and after a reveal's repaint. One whose Focus has moved on is dropped. */
    stageFollow(): void {
        const follow = this.#armed;
        if (follow === undefined) return;
        const focus = this.#grid.kept.selection.focus;
        if (focus === undefined || !sameCell(focus, follow.focus)) {
            this.#armed = undefined;
            return;
        }
        if (!this.#grid.painted.hasCell(follow.target)) {
            // A target whose row is painted and whose column is not is one no later pass will paint on its own: the
            // reveal moved the axis the Selection grew on and left the other where the user had it, so the Extent of
            // whole rows is the last column, off to the right for ever (ADR-0052). Rows still on their way are the
            // other case, and that follow stays armed for the pass that paints them. Whole columns are the same on the
            // other axis: the reveal left the rows where the user had them, so the Extent, the last row, is one no
            // later pass reaches either. Dropped rather than kept, or the Settled Mark would never come back
            // (ADR-0220).
            if (follow.rowsKept === true || this.#grid.painted.hasRow(follow.target.row)) this.#armed = undefined;
            return;
        }
        this.#armed = undefined;
        this.#followed += 1;
        this.#cancelFollow?.();
        const afterPaint = (): void => {
            let cancelTimer: (() => void) | undefined;
            const cancelFrame = this.#grid.reports.nextFrame(this.#grid.root, () => {
                cancelTimer = this.#grid.reports.clock.setTimer(() => {
                    if (this.#repaint !== undefined) {
                        afterPaint();
                        return;
                    }
                    this.#cancelFollow = undefined;
                    this.#followNow(follow);
                    this.#grid.settled.look();
                }, 0);
            });
            this.#cancelFollow = () => {
                cancelFrame();
                cancelTimer?.();
            };
        };
        afterPaint();
    }

    // The browser places, the grid does not measure (ADR-0204): the page moves the cell into the window at
    // the nearest edge, only while the keyboard is still this grid's and the Focus is the one the follow
    // was taken for. The grid's own scroller is the grid's, and is put back if the browser moved it.
    #followNow(follow: Follow): void {
        const focus = this.#grid.kept.selection.focus;
        if (this.#grid.destroyed || focus === undefined || !sameCell(focus, follow.focus) || !this.#grid.keyboard.isHere()) return;
        const element = this.#grid.root.querySelector(`#${CSS.escape(this.#grid.painted.idOf(follow.target))}`);
        if (element === null) return;
        const scroller = this.#grid.scroller;
        const top = scroller.scrollTop;
        const left = scroller.scrollLeft;
        element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (scroller.scrollTop !== top) scroller.scrollTop = top;
        if (scroller.scrollLeft !== left) scroller.scrollLeft = left;
    }
}
