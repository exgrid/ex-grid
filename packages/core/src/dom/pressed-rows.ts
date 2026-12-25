// The row a press acts on (ADR-0142, LV-12). A button or a checkbox names its row by what was painted: the row, its position, and
// the order and source it was painted under. By the time the press is answered the rows may have moved, so the row is looked for
// again, by its key where the source has one, and the press is refused where it can no longer be named.

import { keyOf } from '../source/row-key';
import type { GridHost } from './grid-host';
import type { OrderTaken } from './order-taken';
import type { PressedRow } from './pressed-row';

/** What a press on a row asks of the grid. */
export type PressedRowsHost<Row> = Pick<GridHost<Row>,
    'editedRow' | 'inHand' | 'kept' | 'sequence' | 'source' | 'state'>;

/** The row a press acts on, or why it acts on none, and the row it was made on while the Window holds it. */
export type TakenRow<Row> = { readonly row: Row }
    | { readonly refused: 'sourceChanged' | 'rowLeftTheWindow' | 'orderMoved'; readonly held: Row | undefined };

/** Notes the row each element was painted for, and says which row a press on it acts on now, or why none. */
export class PressedRows<Row> {
    readonly #grid: PressedRowsHost<Row>;
    // What each painted row element was painted for, and the order and source the last pass painted under, so
    // a press on one of its buttons names its row (ADR-0142). Every row in the DOM is the last pass's.
    readonly #rowsPainted = new WeakMap<Element, { readonly row: Row; readonly index: number }>();
    #paintedUnder: OrderTaken | undefined;

    constructor(grid: PressedRowsHost<Row>) {
        this.#grid = grid;
    }

    /** Where a row in hand stands in the result: in the Window, or beside it as a Pinned Row, the one at `near` first. */
    positionOf(row: Row, near: number): number | undefined {
        if (this.#grid.inHand.at(near)?.row === row) return near;
        const slice = this.#grid.state.window.indexOf(row);
        return slice === -1 ? this.#grid.state.pinned?.find(held => held.row === row)?.position : this.#grid.state.windowStart + slice;
    }

    /** The row a press acts on, taken as it is now, or why it acts on none. One made on what a source since replaced painted
     * names no row of this one's, whatever it holds there; one held behind earlier input whose row left the Window
     * meanwhile has lost it, though it came back (`left`, ADR-0240's note of 2026-10-19). Acted on the newest rows the
     * source holds: one that gathers live changes puts them out first (D5). A refusal names the row only while the Window
     * holds it (ADR-0160). */
    take(pressed: PressedRow<Row>, left: boolean): TakenRow<Row> {
        if (pressed.source !== this.#grid.source) return { refused: 'sourceChanged', held: undefined };
        this.#grid.source.publishGathered?.();
        this.#grid.kept.reconcile();
        const now = left ? { refused: 'rowLeftTheWindow' as const } : this.now(pressed);
        return 'refused' in now ? { refused: now.refused, held: this.#windowHolds(pressed.row) ? pressed.row : undefined } : now;
    }

    /** The row a press acts on now (ADR-0142, LV-12): with a Row Key, the row under the pressed row's key,
     * wherever the Window holds it (ADR-0140); without one, the pressed instance while the Window holds it,
     * else the row at the position it was pressed at, while the order it was pressed under holds. */
    now(pressed: PressedRow<Row>): { readonly row: Row } | { readonly refused: 'rowLeftTheWindow' | 'orderMoved' } {
        const rowKey = this.#grid.source.rowKey;
        if (rowKey !== undefined) {
            // A key met twice in one Window names its row only where it was pressed (ADR-0140).
            const at = this.#grid.editedRow.positionOfKey(keyOf(rowKey, pressed.row, 'The row an action was pressed on'), pressed.index);
            const found = at === undefined ? undefined : this.#grid.inHand.at(at);
            return found === undefined ? { refused: 'rowLeftTheWindow' } : found;
        }
        if (this.#grid.state.window.includes(pressed.row)) return { row: pressed.row };
        if (this.#grid.sequence() !== pressed.sequence) return { refused: 'orderMoved' };
        const at = this.#grid.inHand.at(pressed.index);
        return at === undefined ? { refused: 'rowLeftTheWindow' } : at;
    }

    // Whether the Window holds a row: by its key where the source keys its rows, else as the instance.
    #windowHolds(row: Row): boolean {
        const rowKey = this.#grid.source.rowKey;
        if (rowKey === undefined) return this.#grid.state.window.includes(row);
        const key = keyOf(rowKey, row, 'The row an action was pressed on');
        return this.#grid.state.window.some(held => keyOf(rowKey, held, 'A row of the Window') === key);
    }

    /** Whether two painted rows are one row: by its key where the source keys its rows, else by its position
     * under the same order, a new instance there being its new version (ADR-0140). */
    same(was: PressedRow<Row>, now: PressedRow<Row>): boolean {
        const rowKey = this.#grid.source.rowKey;
        if (rowKey === undefined) return was.sequence === now.sequence && was.index === now.index;
        return keyOf(rowKey, was.row, 'The row an action was pressed on') === keyOf(rowKey, now.row, 'A row of the Window');
    }

    /** A pass painted the rows under this order. */
    paintingUnder(order: OrderTaken): void {
        this.#paintedUnder = order;
    }

    /** An element painted for a row, which a press inside it names. */
    note(element: Element, row: Row, index: number): void {
        this.#rowsPainted.set(element, { row, index });
    }

    /** The row a button was painted in, under the order and source of the pass that painted it. */
    of(button: Element): PressedRow<Row> | undefined {
        // A Cell Button beside the Focus stands in no row, and is noted by itself (ADR-0774).
        const element = button.closest('[role="row"], .ex-cell-button-at-focus');
        const painted = element === null ? undefined : this.#rowsPainted.get(element);
        const under = this.#paintedUnder;
        return painted === undefined || under === undefined ? undefined : { ...painted, ...under };
    }

    /** Whether a row command's row is gone from the Window, where the source it was made on is still bound: one a
     * replaced source painted is refused as that at its turn. Without a Row Key, a new instance at the position it was
     * pressed at, under the order it was pressed under, is that row's new version, and the row has not left (ADR-0140). */
    hasLeft(pressed: PressedRow<Row>): boolean {
        if (pressed.source !== this.#grid.source) return false;
        const now = this.now(pressed);
        return 'refused' in now && now.refused === 'rowLeftTheWindow';
    }
}
