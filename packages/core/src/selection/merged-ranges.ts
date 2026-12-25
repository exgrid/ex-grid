import type { CellPosition } from './cell';
import { bottomRow, rangeCellCount, rangeContains, rightColumn, sameRange, selectionRange, type SelectionRange } from './range';
import { itemAt } from '../must';

/**
 * Cells a Grid Source has merged (CONTEXT.md, Merged Cell; ADR-0877): rectangles of two cells or more, in positions of the
 * order they are handed with, no two of which share a cell. Each is one cell to the grid, named by its first, top-left one.
 * Immutable, and found by the rows they span, so that one as tall as the result costs a question no more than a short one.
 * @public
 */
export class MergedRanges {
    /** None. */
    static readonly none: MergedRanges = new MergedRanges([]);

    /** The rectangles, by their first rows and then their first columns. */
    readonly ranges: readonly SelectionRange[];

    // The last row reached by each range and by those on either side of it in the tree the sorted list stands for.
    readonly #reaches: readonly number[];

    private constructor(sorted: readonly SelectionRange[]) {
        this.ranges = Object.freeze(sorted);
        const reaches = sorted.map(bottomRow);
        const reach = (low: number, high: number): number => {
            if (low > high) return -1;
            const middle = (low + high) >> 1;
            const most = Math.max(bottomRow(itemAt(sorted, middle)), reach(low, middle - 1), reach(middle + 1, high));
            reaches[middle] = most;
            return most;
        };
        reach(0, sorted.length - 1);
        this.#reaches = reaches;
    }

    /** The merges `ranges` are, in any order. Throws a RangeError for a range of one cell, or two that share one. */
    static of(ranges: Iterable<SelectionRange>): MergedRanges {
        const sorted = Array.from(ranges, ({ topRow, leftColumn, rowCount, columnCount }) => selectionRange(topRow, leftColumn, rowCount, columnCount))
            .toSorted((a, b) => (a.topRow === b.topRow ? a.leftColumn - b.leftColumn : a.topRow - b.topRow));
        if (sorted.length === 0) return MergedRanges.none;
        const single = sorted.find(range => rangeCellCount(range) === 1);
        if (single !== undefined) throw new RangeError(`The merged range at (${single.topRow}, ${single.leftColumn}) is one cell; a merge holds two or more (ADR-0877).`);
        const made = new MergedRanges(sorted);
        for (const range of sorted) {
            const other = made.touching(range).find(touched => touched !== range);
            if (other !== undefined) {
                throw new RangeError(`The merged ranges at (${range.topRow}, ${range.leftColumn}) and (${other.topRow}, ${other.leftColumn}) share a cell (ADR-0877).`);
            }
        }
        return made;
    }

    /** Whether there is none. */
    get isEmpty(): boolean {
        return this.ranges.length === 0;
    }

    /** The merge the cell is part of, its first cell or another; `undefined` for a cell of its own. */
    at(position: CellPosition): SelectionRange | undefined {
        return this.isEmpty ? undefined : this.touching(selectionRange(position.row, position.column, 1, 1))[0];
    }

    /** The merges that share a cell with `range`, by their first rows and then their first columns. */
    touching(range: SelectionRange): readonly SelectionRange[] {
        const found: SelectionRange[] = [];
        const bottom = bottomRow(range);
        const right = rightColumn(range);
        const search = (low: number, high: number): void => {
            if (low > high) return;
            const middle = (low + high) >> 1;
            if (itemAt(this.#reaches, middle) < range.topRow) return;
            search(low, middle - 1);
            const merged = itemAt(this.ranges, middle);
            if (merged.topRow > bottom) return;
            if (bottomRow(merged) >= range.topRow && merged.leftColumn <= right && rightColumn(merged) >= range.leftColumn) found.push(merged);
            search(middle + 1, high);
        };
        search(0, this.ranges.length - 1);
        return found;
    }

    /** The smallest rectangle that holds `range` and cuts no merge: `range` itself where it cuts none. */
    grown(range: SelectionRange): SelectionRange {
        let now = range;
        for (;;) {
            let { topRow, leftColumn } = now;
            let bottom = bottomRow(now);
            let right = rightColumn(now);
            for (const merged of this.touching(now)) {
                topRow = Math.min(topRow, merged.topRow);
                leftColumn = Math.min(leftColumn, merged.leftColumn);
                bottom = Math.max(bottom, bottomRow(merged));
                right = Math.max(right, rightColumn(merged));
            }
            const next = selectionRange(topRow, leftColumn, bottom - topRow + 1, right - leftColumn + 1);
            if (sameRange(next, now)) return now;
            now = next;
        }
    }

    /** Whether `other` merges the same cells. */
    equals(other: MergedRanges): boolean {
        return this === other || (this.ranges.length === other.ranges.length && this.ranges.every((range, i) => sameRange(range, itemAt(other.ranges, i))));
    }
}

/** The cell a merge is named by: its first, top-left one. */
export function firstCell(range: SelectionRange): CellPosition {
    return Object.freeze({ row: range.topRow, column: range.leftColumn });
}

/** The merge `position` is part of where `range` holds the merge's first cell, and otherwise the cell itself: whole columns
 * and whole rows may cut one (ADR-0877 section 3). */
export function spanWithin(position: CellPosition, range: SelectionRange, merged: MergedRanges | undefined): SelectionRange {
    const span = merged?.at(position);
    return span !== undefined && rangeContains(range, firstCell(span)) ? span : selectionRange(position.row, position.column, 1, 1);
}
