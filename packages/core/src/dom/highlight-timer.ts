// The Change Highlights' one timer (ADR-0068): it stands for the earliest end among the marks painted now, and no mark has one of its
// own.

import type { GridHost } from './grid-host';

/** What the Change Highlights' timer asks of the grid. */
export type HighlightTimerHost<Row> = Pick<GridHost<Row>,
    'destroyed' | 'invalidate' | 'reports'>;

/** The shortest and longest waits the Change Highlight timer is armed for (ADR-0068). */
const shortestHighlightWaitMs = 1;

const longestHighlightWaitMs = 24 * 60 * 60 * 1000;

/** Has the rows painted again when the first of the Change Highlights painted now ends. */
export class HighlightTimer<Row> {
    readonly #grid: HighlightTimerHost<Row>;
    // The one Change Highlight timer and the end it is armed for, while a mark is painted (ADR-0068).
    #timer: { readonly cancel: () => void; readonly end: number } | undefined;

    constructor(grid: HighlightTimerHost<Row>) {
        this.#grid = grid;
    }

    /** Arms the one timer for the earliest end among the Change Highlights painted now (ADR-0068), after every pass
     * that can paint or drop a mark. With no mark painted, no timer stands. When it fires, the rows are painted
     * again, and only those whose marks ended by then are rebuilt. */
    arm(earliest: number | undefined): void {
        if (earliest === undefined || this.#grid.destroyed) {
            this.stop();
            return;
        }
        if (this.#timer !== undefined && this.#timer.end === earliest) return;
        this.stop();
        const end = earliest;
        const { clock } = this.#grid.reports;
        // An end already passed is waited for by a millisecond rather than none, so the timer never fires inside the
        // pass that armed it; a far one is waited for a day at a time, as a timer's delay is bounded.
        const wait = Math.min(Math.max(end - clock.now(), shortestHighlightWaitMs), longestHighlightWaitMs);
        // oxlint-disable-next-line ex-grid/no-timer-for-rest -- a mark's own end, not a rest
        const cancel = clock.setTimer(() => {
            this.#timer = undefined;
            if (this.#grid.destroyed) return;
            // A timer can fire a moment before the clock reaches its end, and a wait cut short fires long before:
            // neither ends a mark, and the timer is armed again for what remains.
            if (clock.now() < end) {
                this.arm(end);
                return;
            }
            this.#grid.invalidate();
        }, wait);
        this.#timer = { cancel, end };
    }

    stop(): void {
        if (this.#timer === undefined) return;
        this.#timer.cancel();
        this.#timer = undefined;
    }
}
