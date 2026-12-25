// The rows asked of the source (ADR-0001). A pass whose rows the Window does not hold asks for them, once, until the Window moves.
// What cannot go on before the Focus's row is in hand waits here until it is, or until nothing brings it any more: a step of the
// history that brought the Focus there (ADR-0790), or typing on that row (ADR-0204's section of 2026-12-25).

import { rowRange, type RowRange } from '../viewport/row-range';
import type { GridHost } from './grid-host';
import type { GridSource } from '../source/grid-source';

/** What asking for rows asks of the grid. */
export type RowsAskedHost<Row> = Pick<GridHost<Row>,
    'destroyed' | 'inHand' | 'invalidate' | 'kept' | 'options' | 'passOwed' | 'scroll' | 'source' | 'state'>;

/** The rows asked of the source, and what waits for the Focus's. */
export class RowsAsked<Row> {
    readonly #grid: RowsAskedHost<Row>;
    // The Focus's position as the source was last told it, and the source (ADR-0051's section of 2026-12-25).
    #positionTold: { readonly source: GridSource<Row>; readonly position: number | undefined } | undefined;
    // The answer to what waits for the Focus's row, or none.
    #awaited: (() => void) | undefined;
    // The rows asked for last, where the Window stood as they were asked, and whether the source has answered.
    #last: { readonly range: RowRange; readonly windowStart: number; readonly windowCount: number; answered: boolean } | undefined;

    constructor(grid: RowsAskedHost<Row>) {
        this.#grid = grid;
    }

    /** The source names the Focus's row wherever its Window stands, where it can (ADR-0051's section of 2026-12-25). Told
     * before the pass asks for rows, so the state whose Window no longer holds the row names it. */
    tellPosition(): void {
        const source = this.#grid.source;
        const position = this.#grid.kept.selection.focus?.row;
        if (this.#positionTold?.position === position) return;
        this.#positionTold = { source, position };
        source.holdPosition?.(position);
    }

    /** A source let go of names no row for this grid any more: it may outlive it. */
    letGoOfPosition(): void {
        const told = this.#positionTold;
        this.#positionTold = undefined;
        if (told?.position !== undefined) told.source.holdPosition?.(undefined);
    }

    /** Asks the source for the rows on screen, where the Window does not hold them (ADR-0001). */
    ask(): void {
        // Mid-fling the range is passing through; settling raises the one landed on (ADR-0004).
        const range = this.#grid.scroll.visible;
        if (this.#grid.scroll.placeholderMode) return;
        const { window, windowStart } = this.#grid.state;
        // With a margin, the Window must hold the rows either side of those on screen too, or they are asked for now,
        // while those on screen may still be held. The request names the rows on screen all the same (ADR-0183).
        const needed = range === undefined ? undefined : this.#withMargin(range);
        if (range === undefined || needed === undefined || (needed.start >= windowStart && needed.start + needed.count <= windowStart + window.length)) {
            this.#last = undefined;
            return;
        }
        // Asked once, and not again until the Window moved: where it sits counts, never which instance it
        // is, or a source answering with rows that still miss would be asked forever (ADR-0001).
        const last = this.#last;
        if (last !== undefined && last.range.start === range.start && last.range.count === range.count
            && last.windowStart === windowStart && last.windowCount === window.length) {
            return;
        }
        const raised = { range, windowStart, windowCount: window.length, answered: false };
        this.#last = raised;
        // A source whose fetch fails says so through its own rejection, which reaches the page unheard as
        // any unhandled error does: nothing here makes it go away (ADR-0025), a `finally` included.
        void Promise.resolve(this.#grid.source.needRange(rowRange(range.start, range.count))).finally(() => {
            raised.answered = true;
            this.look();
        });
    }

    /** Another source, which was asked for nothing yet. */
    forget(): void {
        this.#last = undefined;
    }

    /** Asked, and answered without the row, the range is asked again: typing is a new gesture, and is told to be made again. */
    askAnew(): void {
        if (this.#last?.answered === true && !this.#grid.state.loading) this.#last = undefined;
    }

    // The rows on screen and the Range Request Margin either side, clamped into the total (ADR-0183): what the Window
    // must hold for no request to be made. Never short of the rows on screen, whatever the total says: a Window that
    // does not hold them is uncovered at any margin.
    #withMargin(onScreen: RowRange): RowRange {
        const margin = this.#grid.options.rangeRequestMargin;
        if (margin === 0) return onScreen;
        const end = onScreen.start + onScreen.count;
        const start = Math.max(0, onScreen.start - margin);
        // A total not known yet bounds nothing: the margin reaches past the Window's end however far it ends.
        const total = this.#grid.state.totalCount;
        const last = total === undefined ? end + margin : Math.max(end, Math.min(total, end + margin));
        return rowRange(start, last - start);
    }

    /** Kept once the Focus's row is in hand, or once nothing brings it any more. One input waits at a time: those after it
     * are held behind it. */
    focusRowAnswered(): Promise<void> {
        if (this.#awaited !== undefined) throw new Error('Internal: one input waits for the Focus\'s row at a time.');
        return new Promise(resolve => {
            this.#awaited = resolve;
            this.#grid.invalidate();
        });
    }

    /** Looked at once each pass has asked for the rows it shows, and once what it asked is answered. */
    look(): void {
        const awaited = this.#awaited;
        if (awaited === undefined || this.#focusRowIsComing()) return;
        this.#awaited = undefined;
        awaited();
    }

    // Whether the Focus's row is still to come: a pass or a fling's settle has yet to ask for it, or it was asked for and
    // the source has neither answered nor said that it is done loading.
    #focusRowIsComing(): boolean {
        const { focus } = this.#grid.kept.selection;
        if (this.#grid.destroyed || focus === undefined || this.#grid.inHand.forEdit(focus) !== undefined) return false;
        if (this.#grid.passOwed || this.#grid.scroll.placeholderMode) return true;
        const raised = this.#last;
        return raised !== undefined && focus.row >= raised.range.start && focus.row < raised.range.start + raised.range.count
            && (!raised.answered || this.#grid.state.loading);
    }
}
