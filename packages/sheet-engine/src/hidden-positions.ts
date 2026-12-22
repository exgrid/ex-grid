// A Sheet's hidden rows or hidden columns (C#'s HiddenPositions.cs; ADR-0731): positions held as runs, so a Sheet that
// hides every row below its data holds two numbers, not a million.

/** A run of hidden positions, from `first` to `last`, both 0-based and both hidden (ADR-0731). */
export interface HiddenRun {
    /** The run's first hidden position, 0-based. */
    readonly first: number;
    /** The run's last hidden position, 0-based and not before `first`. */
    readonly last: number;
}

/**
 * The rows, or the columns, a Sheet hides (CONTEXT.md, Hidden Rows and Columns; ADR-0731): runs of 0-based positions,
 * in order, none touching another. Immutable: hiding or showing makes another. ExSheet shows the grid the positions
 * this does not hold, so it also turns a position into its index among the shown ones and back.
 */
export class HiddenPositions {
    /** Nothing hidden. */
    static readonly none = new HiddenPositions([]);

    /** The runs, in order, none touching another. */
    readonly runs: readonly HiddenRun[];

    /** How many positions are hidden. */
    readonly count: number;

    private constructor(runs: readonly HiddenRun[]) {
        this.runs = runs;
        this.count = runs.reduce((sum, run) => sum + run.last - run.first + 1, 0);
    }

    /**
     * The positions `runs` hide, in any order, overlapping or touching: merged, as a Sheet Document's layout takes them
     * (`SheetDocumentLayout.hiddenRows`). Throws a RangeError for a run that is not two whole numbers from 0 with `first`
     * at most `last`.
     */
    static of(runs: readonly HiddenRun[]): HiddenPositions {
        for (const run of runs) checkRun(run.first, run.last);
        return new HiddenPositions(merged(runs));
    }

    /** Whether any position is hidden. */
    get isEmpty(): boolean {
        return this.runs.length === 0;
    }

    /** Whether `position` is hidden. */
    has(position: number): boolean {
        const run = this.#runAtOrBefore(position);
        return run !== undefined && position <= run.last;
    }

    /** Whether every position from `first` to `last` is hidden. */
    hasAll(first: number, last: number): boolean {
        const run = this.#runAtOrBefore(first);
        return run !== undefined && last <= run.last;
    }

    /** Whether any position from `first` to `last` is hidden. */
    hasAny(first: number, last: number): boolean {
        return this.runs.some(run => run.first <= last && run.last >= first);
    }

    /** These with the positions `first` to `last` hidden too. @internal */
    hide(first: number, last: number): HiddenPositions {
        checkRun(first, last);
        return new HiddenPositions(merged([...this.runs, { first, last }]));
    }

    /** These with the positions `first` to `last` shown. @internal */
    show(first: number, last: number): HiddenPositions {
        checkRun(first, last);
        const kept: HiddenRun[] = [];
        for (const run of this.runs) {
            if (run.last < first || run.first > last) {
                kept.push(run);
                continue;
            }
            if (run.first < first) kept.push({ first: run.first, last: first - 1 });
            if (run.last > last) kept.push({ first: last + 1, last: run.last });
        }
        return new HiddenPositions(kept);
    }

    /**
     * These after `count` positions are inserted at `start` (ADR-0731 section 2): a position at or after `start` moves
     * down by `count`, and the inserted positions are shown, so a run they fall inside is split. @internal
     */
    inserted(start: number, count: number): HiddenPositions {
        const runs: HiddenRun[] = [];
        for (const run of this.runs) {
            if (run.last < start) runs.push(run);
            else if (run.first >= start) runs.push({ first: run.first + count, last: run.last + count });
            else {
                runs.push({ first: run.first, last: start - 1 });
                runs.push({ first: start + count, last: run.last + count });
            }
        }
        return new HiddenPositions(runs);
    }

    /** These after `count` positions are deleted from `start` (ADR-0731 section 2): a hidden one deleted is gone, and those after move up. @internal */
    deleted(start: number, count: number): HiddenPositions {
        const end = start + count;
        const runs: HiddenRun[] = [];
        for (const run of this.runs) {
            const keptBefore = run.first < start ? { first: run.first, last: Math.min(run.last, start - 1) } : undefined;
            const keptAfter = run.last >= end ? { first: Math.max(run.first, end) - count, last: run.last - count } : undefined;
            if (keptBefore !== undefined) runs.push(keptBefore);
            if (keptAfter !== undefined) runs.push(keptAfter);
        }
        return new HiddenPositions(merged(runs));
    }

    /** These with nothing past `last` (a Sheet Size's edge). @internal */
    within(last: number): HiddenPositions {
        return last < 0 ? HiddenPositions.none : this.show(last + 1, Number.MAX_SAFE_INTEGER);
    }

    /** How many positions before `position` are hidden. */
    hiddenBefore(position: number): number {
        let hidden = 0;
        for (const run of this.runs) {
            if (run.first >= position) break;
            hidden += Math.min(run.last, position - 1) - run.first + 1;
        }
        return hidden;
    }

    /**
     * The index among the shown positions of `position`, the first shown at or after it when it is hidden: what the
     * grid calls it, as ExSheet shows the grid the positions not hidden (ADR-0731 section 3).
     */
    shownIndexOf(position: number): number {
        return position - this.hiddenBefore(position);
    }

    /** The position shown at `index` among the shown positions: `shownIndexOf`'s inverse over shown positions. */
    positionOfShown(index: number): number {
        let position = index;
        for (const run of this.runs) {
            if (run.first > position) break;
            position += run.last - run.first + 1;
        }
        return position;
    }

    /** Whether these hide what `other` hides. */
    equals(other: HiddenPositions): boolean {
        return this.runs.length === other.runs.length
            && this.runs.every((run, i) => {
                const theirs = other.runs.at(i);
                return theirs !== undefined && run.first === theirs.first && run.last === theirs.last;
            });
    }

    #runAtOrBefore(position: number): HiddenRun | undefined {
        let low = 0;
        let high = this.runs.length - 1;
        let found: HiddenRun | undefined;
        while (low <= high) {
            const middle = (low + high) >> 1;
            const run = this.runs[middle];
            if (run === undefined) break;
            if (run.first <= position) {
                found = run;
                low = middle + 1;
            } else {
                high = middle - 1;
            }
        }
        return found;
    }
}

function checkRun(first: number, last: number): void {
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 0 || last < first) {
        throw new RangeError(`${String(first)} to ${String(last)} is not a run of positions (ADR-0731).`);
    }
}

function merged(runs: readonly HiddenRun[]): HiddenRun[] {
    const sorted = runs.toSorted((a, b) => a.first - b.first);
    const out: HiddenRun[] = [];
    for (const run of sorted) {
        const last = out.at(-1);
        if (last !== undefined && run.first <= last.last + 1) out[out.length - 1] = { first: last.first, last: Math.max(last.last, run.last) };
        else out.push({ first: run.first, last: run.last });
    }
    return out;
}
