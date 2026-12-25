// The Focus a toggle keeps (ADR-0011). A Header Group's toggle, a column menu's Move and a row's toggle are answered by the
// Consumer with other columns or other rows, which drop the Selection. What was pressed is remembered here, and the first answer
// finds the Focus's place in them, whether the Selection was dropped before it or by it.

import type { HeaderGroupToggle } from '../columns/header-groups';
import { cell as cellPosition, type CellPosition } from '../selection/cell';
import type { Selection } from '../selection/selection';
import type { GridSource } from '../source/grid-source';
import { keyOf, type RowKey } from '../source/row-key';
import type { TakenOptions } from './taken-options';
import type { GridHost } from './grid-host';

/** What the Focus a toggle remembers asks of the grid. */
export type ToggledFocusHost<Row> = Pick<GridHost<Row>,
    'bands' | 'editedRow' | 'inHand' | 'kept' | 'options' | 'reveals' | 'sequence' | 'source' | 'totalRows'>;

// The Focus a row's toggle remembers for the rows that answer it (ADR-0710): the row by its key, or by its position, and
// the state asked for, which tells the answer from rows that moved for another reason.
interface RowToggleFocus<Row> {
    readonly column: string;
    readonly row: number;
    readonly key: RowKey | undefined;
    readonly open: boolean;
    /** The Selection the Focus stands in: any other gesture's, and the toggle keeps nothing. */
    readonly selection: Selection;
    readonly source: GridSource<Row>;
    /** Whether the row was held under the header when it was pressed (ADR-0711). */
    readonly held: boolean;
}

// The Focus a Header Group's toggle remembers (ADR-0011's section "A Header Group's toggle keeps the Focus"), or a
// column menu's Move left or Move right (ADR-0581): what was notified, the toggle or the moved column's name, and the
// row by its key, or by its position under the order it was taken in. Let go when anything else placed or dropped the
// Focus first, which the Selection and the source it was taken under tell.
interface ToggleFocus {
    readonly toggle: HeaderGroupToggle | { readonly moved: string };
    readonly selection: Selection;
    readonly source: object;
    readonly sequence: number;
    readonly row: number;
    readonly key: RowKey | undefined;
}

/** Remembers where the Focus stood when a toggle was pressed, and finds that place in the columns or rows that answer it. */
export class ToggledFocus<Row> {
    readonly #grid: ToggledFocusHost<Row>;
    // The Focus a Header Group's toggle remembers for the columns push that answers it (ADR-0400, ADR-0011's section on the
    // toggle).
    #columns: ToggleFocus | undefined;
    // The Focus a row's toggle remembers for the rows that answer it (ADR-0710).
    #row: RowToggleFocus<Row> | undefined;

    constructor(grid: ToggledFocusHost<Row>) {
        this.#grid = grid;
    }

    /** A toggle or a move no longer heard remembers no Focus for an answer that will not come. */
    forgetUnheard(taken: TakenOptions<Row>): void {
        const kept = this.#columns;
        if (kept !== undefined && ('moved' in kept.toggle ? taken.onColumnOrderChanged : taken.onHeaderGroupToggled) === undefined) {
            this.#columns = undefined;
        }
    }

    /** A toggle's Focus is let go once anything else has placed or dropped the Focus, or the source is another. */
    review(standing: Selection): void {
        const toggled = this.#columns;
        if (toggled !== undefined && (toggled.selection !== standing || toggled.source !== this.#grid.source)) this.#columns = undefined;
    }

    /** Where the Focus a Header Group's toggle remembered stands in the columns that came (ADR-0011, ADR-0400 section 9), and
     * the page goes to it: in its column by name, or the group's first member, on its row by Row Key, or by position while
     * the order it was taken in holds. The first columns push after a toggle answers it, whatever it shows: only the Focus
     * comes back, by name, never the Selection. */
    afterColumns(names: readonly string[]): CellPosition | undefined {
        const toggled = this.#columns;
        this.#columns = undefined;
        if (toggled === undefined) return undefined;
        const { toggle } = toggled;
        // A moved column is found by its name, wherever the order the Consumer pushed put it (ADR-0581).
        const found = 'moved' in toggle ? names.indexOf(toggle.moved) : this.#grid.options.headerLayout.focusColumnAfter(toggle, names);
        const column = found === -1 ? undefined : found;
        if (column === undefined) return undefined;
        // A row the Window did not hold when the toggle was taken has no key, and one whose key the Window no longer
        // holds is not found by it: either is still its position while the order it was taken in holds.
        const byKey = toggled.key === undefined ? undefined : this.#grid.editedRow.positionOfKey(toggled.key, toggled.row);
        const row = byKey !== undefined ? byKey : this.#grid.sequence() === toggled.sequence ? toggled.row : undefined;
        if (row === undefined || row >= this.#grid.totalRows) return undefined;
        const kept = cellPosition(row, column);
        this.#grid.reveals.show(kept);
        return kept;
    }

    /** The Focus a row's toggle remembers for the rows that answer it (ADR-0710), standing in the toggle's cell now: the
     * row by its key where the source keys its rows. None where no answer will come. */
    keepOnRow(toggled: { readonly column: string; readonly index: number; readonly row: Row; readonly open: boolean } | undefined): void {
        const rowKey = this.#grid.source.rowKey;
        this.#row = toggled === undefined ? undefined : {
            column: toggled.column, row: toggled.index, open: toggled.open, selection: this.#grid.kept.selection, source: this.#grid.source,
            held: this.#grid.bands.heldRows.includes(toggled.index), key: rowKey === undefined ? undefined : keyOf(rowKey, toggled.row, 'The row a toggle was pressed on'),
        };
    }

    /** The Focus a row's toggle remembered, where the rows that came answer it and have dropped the Selection (ADR-0710,
     * ADR-0011); none where they do not, or the Selection stands. The rows below a toggled row come and go; the row
     * itself stays, found by its Row Key, or by its position where the source has none. Rows that move for another reason
     * first drop the Selection as they always do, and the Focus comes back with the answer, so what is left does not
     * depend on which came first. */
    afterRows(): CellPosition | undefined {
        const toggled = this.#row;
        const held = this.#grid.kept.selection;
        if (toggled === undefined) return undefined;
        const stands = held === toggled.selection;
        // Another gesture has placed the Focus since, or the source is another.
        if ((!stands && !held.isEmpty) || toggled.source !== this.#grid.source) {
            this.#row = undefined;
            return undefined;
        }
        const column = this.#grid.options.columns.findIndex(each => each.column.name === toggled.column);
        const at = toggled.key === undefined ? toggled.row : this.#grid.editedRow.positionOfKey(toggled.key, toggled.row);
        const found = at === undefined ? undefined : this.#grid.inHand.at(at);
        if (column === -1 || at === undefined || found === undefined || this.#grid.options.rowToggle?.isOpen(found.row) !== toggled.open) {
            this.#row = { ...toggled, selection: held };
            return undefined;
        }
        // Answered: whatever moves the rows next is another matter, and drops the Selection as ever.
        this.#row = undefined;
        // Pressed where it was held under the header, its rows scrolled past: closed, it stands where the page has left
        // it, so the page goes to it (ADR-0711).
        const kept = cellPosition(at, column);
        if (toggled.held) this.#grid.reveals.show(kept);
        return stands && !held.isEmpty ? undefined : kept;
    }

    /** The Focus a toggle or a move remembers for the columns push that answers it: the Focus's row, by its key where the
     * source keys its rows; none where there is no Focus. The Selection must be reconciled first. */
    keepForColumns(toggle: ToggleFocus['toggle']): void {
        const selection = this.#grid.kept.selection;
        const { focus } = selection;
        if (focus === undefined) {
            this.#columns = undefined;
            return;
        }
        const rowKey = this.#grid.source.rowKey;
        const held = this.#grid.inHand.at(focus.row);
        this.#columns = {
            toggle, selection, source: this.#grid.source, sequence: this.#grid.sequence(), row: focus.row,
            key: rowKey === undefined || held === undefined ? undefined : keyOf(rowKey, held.row, 'The row a toggle kept the Focus on'),
        };
    }
}
