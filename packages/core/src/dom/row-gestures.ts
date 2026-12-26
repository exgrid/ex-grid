// The Row Heading's drag (ADR-0871): a row made taller or shorter by its heading's lower edge, applied on release and
// never live, as a column's is by its header's right one (ADR-0016). What a pixel means is here; the listeners and the
// elements are the grid's.

import type { RowRange } from '../viewport/row-range';
import type { OrderTaken } from './order-taken';

/** What `onRowHeightChanged` hears (ADR-0871): the height the user asked for, and for which rows. The grid changes
 * nothing; a row moves when its source names another height for it (ADR-0870). */
export interface GridRowHeightChange {
    /** The rows, by position in the whole result, in runs that rise and never touch: the row whose edge was dragged, or
     * every row wholly selected where it is one of them. A million rows wholly selected are one run. */
    readonly rows: readonly RowRange[];
    /** The height for each of them, in CSS pixels. `undefined` where the user double-clicked the edge: as tall as the
     * row needs, which is no height of its own. */
    readonly heightPx: number | undefined;
    /** The Row Sequence Version the positions were read under (ADR-0011): a Consumer that writes them down elsewhere
     * drops a change taken against another. */
    readonly rowSequenceVersion: number;
}

/** A drag on a row's edge: the row by position, and the order and source that position was read in. */
export interface RowResizeGesture {
    readonly row: number;
    readonly startClientY: number;
    readonly startHeightPx: number;
    readonly against: OrderTaken;
}

/** The least a drag or a typed height makes a row: under it the edge would leave nothing to press the row, or drag it
 * back, by. */
export const leastRowHeightPx = 10;

/** The height a drag has reached with the pointer at `clientY`. */
export function draggedRowHeightPx({ startHeightPx, startClientY }: RowResizeGesture, clientY: number): number {
    return Math.max(leastRowHeightPx, startHeightPx + (clientY - startClientY));
}

/** The rows a gesture on `grabbed`'s edge acts on: every row a whole-row range covers when the grabbed one is among
 * them, and the grabbed one alone otherwise, as for columns (FN-12c). */
export function rowsResizedWith(wholeRows: readonly RowRange[], grabbed: number): readonly RowRange[] {
    return wholeRows.some(({ start, count }) => grabbed >= start && grabbed < start + count) ? wholeRows : [Object.freeze({ start: grabbed, count: 1 })];
}
