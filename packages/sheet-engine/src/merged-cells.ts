// A Sheet's Merged Cells (C#'s MergedCells.cs; ADR-0877): rectangles, found by the rows they span in a tree over their
// first rows, so one merge as tall as the Sheet costs a question about any row no more than a short one does.
import { CellAddress } from './cell-address';
import { CellRange } from './cell-range';

/**
 * The Merged Cells of a Sheet (CONTEXT.md, Merged Cell; ADR-0877): ranges of two cells or more, in the reading order of
 * their first cells, no two of which share a cell. The first cell of each, its top-left one, holds its Entry; the others
 * are covered and hold none. Immutable: merging or unmerging makes another.
 */
export class MergedCells {
    /** No Merged Cell. */
    static readonly none = new MergedCells([]);

    /** The Merged Cells, in the reading order of their first cells. */
    readonly ranges: readonly CellRange[];

    // The last row reached by each range and by those on either side of it in the tree the sorted list stands for.
    readonly #reaches: readonly number[];

    private constructor(sorted: readonly CellRange[]) {
        this.ranges = sorted;
        const reaches = sorted.map(range => range.last.row);
        const reach = (low: number, high: number): number => {
            if (low > high) return -1;
            const middle = (low + high) >> 1;
            const most = Math.max(rangeAt(sorted, middle).last.row, reach(low, middle - 1), reach(middle + 1, high));
            reaches[middle] = most;
            return most;
        };
        reach(0, sorted.length - 1);
        this.#reaches = reaches;
    }

    /** The Merged Cells `ranges` are, in any order. Throws a RangeError for a range of one cell, or two that share one. */
    static of(ranges: Iterable<CellRange>): MergedCells {
        const list = [...ranges].toSorted((a, b) => a.first.compareTo(b.first));
        for (const range of list) if (range.cellCount < 2) throw new RangeError(`${range.toString()} is one cell; a Merged Cell is made of two or more.`);
        const shared = MergedCells.sharing(list);
        if (shared !== undefined) throw new RangeError(`${shared[0].toString()} and ${shared[1].toString()} share a cell, and both are merged.`);
        return new MergedCells(list);
    }

    /** The first two of `ranges` that share a cell, in reading order, or `undefined`: what `of` refuses. */
    static sharing(ranges: readonly CellRange[]): readonly [CellRange, CellRange] | undefined {
        const all = new MergedCells(ranges.toSorted((a, b) => a.first.compareTo(b.first)));
        for (const range of all.ranges) {
            const other = all.touching(range).find(touched => touched !== range);
            if (other !== undefined) return [range, other];
        }
        return undefined;
    }

    /** Whether there is none. */
    get isEmpty(): boolean {
        return this.ranges.length === 0;
    }

    /** The Merged Cell `address` is a cell of, its first or a covered one; `undefined` for a cell of its own. */
    at(address: CellAddress): CellRange | undefined {
        return this.isEmpty ? undefined : this.touching(new CellRange(address))[0];
    }

    /** Whether `address` is covered: a cell of a Merged Cell other than its first, which holds no Entry. */
    isCovered(address: CellAddress): boolean {
        return this.at(address)?.first.equals(address) === false;
    }

    /** The Merged Cells that share a cell with `range`, in the reading order of their first cells. */
    touching(range: CellRange): readonly CellRange[] {
        const found: CellRange[] = [];
        const search = (low: number, high: number): void => {
            if (low > high) return;
            const middle = (low + high) >> 1;
            const reach = this.#reaches[middle];
            if (reach === undefined || reach < range.first.row) return;
            search(low, middle - 1);
            const merged = rangeAt(this.ranges, middle);
            if (merged.first.row > range.last.row) return;
            if (touch(merged, range)) found.push(merged);
            search(middle + 1, high);
        };
        search(0, this.ranges.length - 1);
        return found;
    }

    /** The first Merged Cell `range` holds a part of and not the whole, or `undefined`. */
    cutBy(range: CellRange): CellRange | undefined {
        return this.isEmpty ? undefined : this.touching(range).find(merged => !holds(range, merged));
    }

    /** These without those inside `range`. Throws for one that it cuts. @internal */
    cleared(range: CellRange): MergedCells {
        const inside = new Set(this.touching(range));
        if (inside.size === 0) return this;
        const cut = this.cutBy(range);
        if (cut !== undefined) throw new RangeError(`${range.toString()} holds a part of the Merged Cell ${cut.toString()}.`);
        return new MergedCells(this.ranges.filter(merged => !inside.has(merged)));
    }

    /** These and `ranges`, none of which shares a cell with them or with another. @internal */
    adding(ranges: readonly CellRange[]): MergedCells {
        return ranges.length === 0 ? this : MergedCells.of([...this.ranges, ...ranges]);
    }

    /** These without any that shares a cell with one of `ranges`. @internal */
    without(ranges: readonly CellRange[]): MergedCells {
        const gone = new Set(ranges.flatMap(range => this.touching(range)));
        return gone.size === 0 ? this : new MergedCells(this.ranges.filter(merged => !gone.has(merged)));
    }

    /**
     * These after `count` rows or columns are inserted at `start`: one that starts at or after it moves, one it lies inside
     * grows, and one pushed past `last`, the Sheet's edge, ends there, or is no longer merged. @internal
     */
    inserted(axis: 'rows' | 'columns', start: number, count: number, last: number): MergedCells {
        return this.#moved(axis, (first, end) => (end < start ? [first, end] : [first >= start ? first + count : first, Math.min(end + count, last)]));
    }

    /** These after `count` rows or columns are deleted from `start`: each keeps the cells that are left, and one of one cell is no longer merged. @internal */
    deleted(axis: 'rows' | 'columns', start: number, count: number): MergedCells {
        const past = start + count;
        return this.#moved(axis, (first, end) => [
            first < start ? first : Math.max(first, past) - count,
            end < start ? end : Math.max(end, past - 1) - count,
        ]);
    }

    /** Whether `other` merges the same cells. */
    equals(other: MergedCells): boolean {
        return this === other || (this.ranges.length === other.ranges.length && this.ranges.every((range, i) => other.ranges[i]?.equals(range) === true));
    }

    #moved(axis: 'rows' | 'columns', move: (first: number, last: number) => readonly [number, number]): MergedCells {
        if (this.isEmpty) return this;
        const moved: CellRange[] = [];
        let changed = false;
        for (const range of this.ranges) {
            const rows = axis === 'rows';
            const [first, last] = rows ? move(range.first.row, range.last.row) : move(range.first.column, range.last.column);
            if (first === (rows ? range.first.row : range.first.column) && last === (rows ? range.last.row : range.last.column)) {
                moved.push(range);
                continue;
            }
            changed = true;
            if (last < first) continue;
            const now = rows ? new CellRange(new CellAddress(first, range.first.column), new CellAddress(last, range.last.column))
                : new CellRange(new CellAddress(range.first.row, first), new CellAddress(range.last.row, last));
            if (now.cellCount > 1) moved.push(now);
        }
        // Rows and columns keep their order as they move, and so do the first cells: two never come to share one.
        return changed ? new MergedCells(moved.toSorted((a, b) => a.first.compareTo(b.first))) : this;
    }
}

function touch(a: CellRange, b: CellRange): boolean {
    return a.first.row <= b.last.row && a.last.row >= b.first.row && a.first.column <= b.last.column && a.last.column >= b.first.column;
}

function holds(outer: CellRange, inner: CellRange): boolean {
    return outer.contains(inner.first) && outer.contains(inner.last);
}

function rangeAt(ranges: readonly CellRange[], index: number): CellRange {
    const range = ranges[index];
    if (range === undefined) throw new Error('Internal: a Merged Cell inside the bounds of a search.');
    return range;
}
