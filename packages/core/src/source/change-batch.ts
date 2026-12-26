// A Change Batch (ADR-0141): what a live source's rows did since its last version, applied as one, so the
// grid shows the version before it or the one after it and never half of it.

import type { RowKey } from './row-key';

/**
 * The rows added, the rows changed and the Row Keys removed since the source's last version. A changed row
 * is found by its key, is a new object under that key (identity, not a change in place, says a row changed;
 * ADR-0003), and keeps the place in the source's order of the row it replaces; an added row goes at the
 * end, in this order. Any of the three may be left out. The lists are read when the batch is applied, and
 * not kept.
 */
export interface GridChangeBatch<Row> {
    /** The rows the batch adds. */
    readonly added?: readonly Row[];
    /** The rows the batch changes, each a new object under a key the source holds. */
    readonly changed?: readonly Row[];
    /** The keys of the rows the batch removes. */
    readonly removedKeys?: readonly RowKey[];
}

/** Whose a change handed to a live source is (ADR-0790 section 4): the user's own write, or the undo or redo of one. */
export type GridChangeBy = 'user' | 'undo' | 'redo';

/** How a live source takes a change. */
export interface GridChangeOptions {
    /**
     * Whose the change is, where the application's own store made it for the user (ADR-0790). Such a change reaches the
     * grid at once and wears no Change Highlight, as a row given to `replaceRow` does, and for an undo or a redo the
     * grid selects the cells it put back. Left out, the change is live data: gathered, and highlighted.
     */
    readonly by?: GridChangeBy;
}
