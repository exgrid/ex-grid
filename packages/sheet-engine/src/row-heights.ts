// The heights set on a Sheet's rows by hand (C#'s SheetRowHeights.cs; ADR-0873): held as runs, so a height set on every
// row of a Sheet holds three numbers, not a million.

/** A run of rows of one height set by hand: from `first` to `last`, both 0-based and both that tall, in points (ADR-0873). */
export interface SheetRowHeightRun {
    /** The run's first row, 0-based. */
    readonly first: number;
    /** The run's last row, 0-based and not before `first`. */
    readonly last: number;
    /** The height, in points: more than 0 and at most 409.5. */
    readonly height: number;
}

/** The tallest a row is, in points: Excel's most (ADR-0873). */
export const maxRowHeight = 409.5;

/**
 * The heights set by hand on a Sheet's rows (CONTEXT.md, Row Height; ADR-0873): runs of 0-based rows, in order, none
 * overlapping, and two that touch of different heights. A row in none of them is automatic: it is as tall as what it
 * shows. Immutable: setting a height makes another.
 */
export class SheetRowHeights {
    /** No height set: every row is automatic. */
    static readonly none = new SheetRowHeights([]);

    /** The runs, in order. */
    readonly runs: readonly SheetRowHeightRun[];

    private constructor(runs: readonly SheetRowHeightRun[]) {
        this.runs = runs;
    }

    /**
     * The heights `runs` set, in any order. Throws a RangeError for a run that is not two whole numbers from 0 with
     * `first` at most `last`, a height that is not more than 0 and at most 409.5, or a row given two heights.
     */
    static of(runs: readonly SheetRowHeightRun[]): SheetRowHeights {
        for (const run of runs) {
            checkRun(run.first, run.last);
            checkRowHeight(run.height);
        }
        const sorted = runs.toSorted((a, b) => a.first - b.first);
        sorted.forEach((run, i) => {
            const before = sorted[i - 1];
            if (before !== undefined && before.last >= run.first) throw new RangeError(`Row ${String(run.first + 1)} is given a height twice.`);
        });
        return new SheetRowHeights(joined(sorted));
    }

    /** Whether no row has a height set by hand. */
    get isEmpty(): boolean {
        return this.runs.length === 0;
    }

    /** The height set on `row`, in points, or `undefined` for a row that is automatic. */
    at(row: number): number | undefined {
        let low = 0;
        let high = this.runs.length - 1;
        while (low <= high) {
            const middle = (low + high) >> 1;
            const run = this.runs[middle];
            if (run === undefined) throw new Error('Internal: a run inside the bounds of a search.');
            if (row < run.first) high = middle - 1;
            else if (row > run.last) low = middle + 1;
            else return run.height;
        }
        return undefined;
    }

    /** These with the rows `first` to `last` given `height`, in points, or made automatic again where it is `undefined`. @internal */
    set(first: number, last: number, height: number | undefined): SheetRowHeights {
        checkRun(first, last);
        checkRowHeight(height);
        const kept: SheetRowHeightRun[] = [];
        for (const run of this.runs) {
            if (run.last < first || run.first > last) {
                kept.push(run);
                continue;
            }
            if (run.first < first) kept.push({ ...run, last: first - 1 });
            if (run.last > last) kept.push({ ...run, first: last + 1 });
        }
        if (height !== undefined) kept.push({ first, last, height });
        return new SheetRowHeights(joined(kept.toSorted((a, b) => a.first - b.first)));
    }

    /**
     * These after `count` rows are inserted at `start`: a row at or after it moves down with its height, and the inserted
     * rows take the one of the row before them where `taken`, as a column's width is taken (ADR-0046). @internal
     */
    inserted(start: number, count: number, taken: boolean): SheetRowHeights {
        const runs: SheetRowHeightRun[] = [];
        for (const run of this.runs) {
            if (run.last < start) runs.push(run);
            else if (run.first >= start) runs.push({ first: run.first + count, last: run.last + count, height: run.height });
            else {
                runs.push({ ...run, last: start - 1 });
                runs.push({ first: start + count, last: run.last + count, height: run.height });
            }
        }
        const moved = new SheetRowHeights(joined(runs));
        const above = taken && start > 0 ? this.at(start - 1) : undefined;
        return above === undefined ? moved : moved.set(start, start + count - 1, above);
    }

    /** These after `count` rows are deleted from `start`: a deleted row's height goes with it, and those after move up. @internal */
    deleted(start: number, count: number): SheetRowHeights {
        const end = start + count;
        const runs: SheetRowHeightRun[] = [];
        for (const run of this.runs) {
            if (run.first < start) runs.push({ ...run, last: Math.min(run.last, start - 1) });
            if (run.last >= end) runs.push({ first: Math.max(run.first, end) - count, last: run.last - count, height: run.height });
        }
        return new SheetRowHeights(joined(runs));
    }

    /** These with nothing past the row `last`, a Sheet's edge. @internal */
    within(last: number): SheetRowHeights {
        const end = this.runs.at(-1);
        if (end === undefined || end.last <= last) return this;
        return last < 0 ? SheetRowHeights.none : this.set(last + 1, end.last, undefined);
    }

    /** Whether `other` sets the same heights on the same rows. */
    equals(other: SheetRowHeights): boolean {
        return this === other || (this.runs.length === other.runs.length && this.runs.every((run, i) => {
            const its = other.runs[i];
            return its?.first === run.first && its.last === run.last && its.height === run.height;
        }));
    }
}

/** `height`, checked: in points, more than 0 and at most 409.5, or `undefined` for automatic. @internal */
export function checkRowHeight(height: number | undefined): number | undefined {
    if (height === undefined || (height > 0 && height <= maxRowHeight)) return height;
    throw new RangeError(`A row's height is more than 0 and at most ${String(maxRowHeight)} points, not ${String(height)}; a row of no height is a hidden one (ADR-0731).`);
}

function checkRun(first: number, last: number): void {
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 0 || last < first) {
        throw new RangeError(`A run of rows goes from a whole number of at least 0 to one not before it, not ${String(first)} to ${String(last)}.`);
    }
}

// Sorted runs with those that touch and are of one height made one.
function joined(runs: readonly SheetRowHeightRun[]): readonly SheetRowHeightRun[] {
    const list: SheetRowHeightRun[] = [];
    for (const run of runs) {
        const before = list.at(-1);
        if (before !== undefined && before.last + 1 === run.first && before.height === run.height) list[list.length - 1] = { ...before, last: run.last };
        else list.push(run);
    }
    return list;
}
