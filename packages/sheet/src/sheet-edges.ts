// Where Ctrl+arrow stops on a Sheet (ADR-0050, item 2), answered as Excel answers it from the Sheet's blanks,
// the counterpart of C#'s SheetEdges. A cell is filled when it holds an Entry — a Formula whose Value is empty
// text is filled, as in Excel — and blank otherwise; formatting alone does not fill a cell.
//
// - From a filled cell whose neighbour in that direction is filled: to the last filled cell of that block.
// - Otherwise — from a blank cell, or from the last cell of a block: to the next filled cell along the line, or
//   to the Sheet's edge when there is none.
// - At the Sheet's edge: nowhere.
// - Over rows and columns the Sheet does not show, all of it is read over the shown cells alone, as the arrows move
//   (ADR-0731 section 4).
//
// The filled cells are indexed per column and per row, each line's positions kept sorted, and kept in step with
// every change the Sheet reports, so an answer never walks the blanks between two blocks.

import type { GridDirection } from '@ex-grid/core';
import { CellAddress, HiddenPositions, SheetSize, type Sheet, type SheetChange } from '@ex-grid/sheet-engine';
import { elementAt, unreachable } from './must';

/** The first index of a sorted list whose value is at least `value`; the list's length when none is. */
function lowerBound(sorted: readonly number[], value: number): number {
    let low = 0;
    let high = sorted.length;
    while (low < high) {
        const middle = (low + high) >>> 1;
        if (elementAt(sorted, middle) < value) low = middle + 1;
        else high = middle;
    }
    return low;
}

function holds(sorted: readonly number[], value: number): boolean {
    const at = lowerBound(sorted, value);
    return at < sorted.length && sorted[at] === value;
}

/** The index of a Sheet's filled cells, which answers where Ctrl+arrow stops (ADR-0050, item 2). */
export class SheetEdges {
    readonly #rowsByColumn = new Map<number, number[]>();
    readonly #columnsByRow = new Map<number, number[]>();

    /** The index of every filled cell of the Sheet. */
    static of(sheet: Sheet): SheetEdges {
        const edges = new SheetEdges();
        for (const address of sheet.entryAddresses) edges.#set(address, true);
        return edges;
    }

    /**
     * Brings the index up to date after a change the Sheet reported. Every cell that became filled or blank is
     * among the change's Value changes: a blank cell has no Value and a filled one has one.
     */
    update(sheet: Sheet, change: SheetChange): void {
        for (const address of change.valueChanges) this.#set(address, sheet.getEntry(address) !== undefined);
    }

    /** The cell Ctrl+arrow reaches from `from`, a cell shown, in the direction, on a Sheet of `size`, whose edge it stops at
     * (ADR-0460), over the cells `hiddenRows` and `hiddenColumns` leave shown (ADR-0731 section 4). */
    find(from: CellAddress, direction: GridDirection, size: SheetSize = SheetSize.excel,
        hiddenRows: HiddenPositions = HiddenPositions.none, hiddenColumns: HiddenPositions = HiddenPositions.none): CellAddress {
        const rows = (step: -1 | 1): number => along(this.#rowsByColumn.get(from.column), from.row, step, size.rows, hiddenRows);
        const columns = (step: -1 | 1): number => along(this.#columnsByRow.get(from.row), from.column, step, size.columns, hiddenColumns);
        switch (direction) {
            case 'up': return new CellAddress(rows(-1), from.column);
            case 'down': return new CellAddress(rows(1), from.column);
            case 'left': return new CellAddress(from.row, columns(-1));
            case 'right': return new CellAddress(from.row, columns(1));
            default: return unreachable(direction);
        }
    }

    #set(address: CellAddress, filled: boolean): void {
        mark(this.#rowsByColumn, address.column, address.row, filled);
        mark(this.#columnsByRow, address.row, address.column, filled);
    }
}

// Where the key stops along one line of `count` positions, `filled` of them holding an Entry, walked over the shown ones:
// `index` counts those, so a hidden run is one step.
function along(filled: readonly number[] | undefined, at: number, step: -1 | 1, count: number, hidden: HiddenPositions): number {
    const last = count - hidden.hiddenBefore(count) - 1;
    let index = hidden.shownIndexOf(at) + step;
    if (index < 0 || index > last) return at;
    const edge = hidden.positionOfShown(step > 0 ? last : 0);
    if (filled === undefined || filled.length === 0) return edge;
    let next = hidden.positionOfShown(index);
    if (holds(filled, at) && holds(filled, next)) {
        for (;;) {
            index += step;
            if (index < 0 || index > last) return next;
            const beyond = hidden.positionOfShown(index);
            if (!holds(filled, beyond)) return next;
            next = beyond;
        }
    }
    // The first filled cell past this one that is shown.
    for (let i = step > 0 ? lowerBound(filled, next) : lowerBound(filled, next + 1) - 1; i >= 0 && i < filled.length; i += step) {
        const beyond = elementAt(filled, i);
        if (!hidden.has(beyond)) return beyond;
    }
    return edge;
}

function mark(index: Map<number, number[]>, line: number, position: number, filled: boolean): void {
    const positions = index.get(line);
    if (filled) {
        if (positions === undefined) {
            index.set(line, [position]);
            return;
        }
        const at = lowerBound(positions, position);
        if (positions[at] !== position) positions.splice(at, 0, position);
        return;
    }
    if (positions === undefined) return;
    const at = lowerBound(positions, position);
    if (positions[at] !== position) return;
    positions.splice(at, 1);
    if (positions.length === 0) index.delete(line);
}
