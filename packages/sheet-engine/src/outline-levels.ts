// The groups of a Sheet's rows or columns (C#'s OutlineLevels.cs; ADR-0820): how deep in Excel's Group each one is, held as
// runs, so a file's outline opens and is saved as it was.

/** The deepest a row or column is grouped, as Excel's (ADR-0820). */
const deepest = 7;

/** A run of rows, or of columns, grouped alike (ADR-0820): positions `first` to `last`, both 0-based and both inside it. */
export interface OutlineRun {
    /** The run's first position, 0-based. */
    readonly first: number;
    /** The run's last position, 0-based and not before `first`. */
    readonly last: number;
    /** How many groups hold it, 1 to 7; 0 for one in no group, which a run names only because a collapsed group is marked on it. */
    readonly level: number;
    /** Whether the group beside it is collapsed: the mark a file keeps on the row or column that summarises the group. */
    readonly collapsed: boolean;
}

/**
 * The groups of a Sheet's rows, or of its columns (CONTEXT.md, Outline Level; ADR-0820): runs of 0-based positions, in
 * order, none overlapping another, and on which side of a group its summary stands. ExSheet carries them and draws no
 * outline. Immutable: an insertion or a deletion makes another.
 */
export class OutlineLevels {
    /** Nothing grouped, and a summary after its group, as Excel's default is. */
    static readonly none = new OutlineLevels([], false);

    /** The runs, in order, none overlapping another; two that touch differ in their level or their mark. */
    readonly runs: readonly OutlineRun[];

    /** Whether a group's summary stands before it, above its rows or left of its columns; after it otherwise. */
    readonly summaryBefore: boolean;

    private constructor(runs: readonly OutlineRun[], summaryBefore: boolean) {
        this.runs = runs;
        this.summaryBefore = summaryBefore;
    }

    /**
     * The groups `runs` name, in any order, those that touch and are grouped alike made one. Throws a RangeError for a run
     * that is not two whole numbers from 0 with `first` at most `last`, a level that is not a whole number from 0 to 7, a run
     * that names neither a level nor a mark, and runs that overlap.
     */
    static of(runs: readonly OutlineRun[], summaryBefore = false): OutlineLevels {
        let last = -1;
        const sorted = runs.toSorted((a, b) => a.first - b.first);
        for (const run of sorted) {
            const range = `${String(run.first)} to ${String(run.last)}`;
            if (!Number.isSafeInteger(run.first) || !Number.isSafeInteger(run.last) || run.first < 0 || run.last < run.first) {
                throw new RangeError(`${range} is not a run of positions (ADR-0820).`);
            }
            if (!Number.isInteger(run.level) || run.level < 0 || run.level > deepest) {
                throw new RangeError(`${String(run.level)} is not an outline level; a level is a whole number from 0 to ${String(deepest)} (ADR-0820).`);
            }
            if (run.level === 0 && !run.collapsed) throw new RangeError(`The run ${range} is in no group and marks none collapsed; leave it out (ADR-0820).`);
            if (run.first <= last) throw new RangeError(`The run ${range} overlaps another, which ends at ${String(last)} (ADR-0820).`);
            last = run.last;
        }
        return new OutlineLevels(joined(sorted), summaryBefore);
    }

    /** Whether nothing is grouped, nothing marked, and a summary stands where Excel's default puts it: what a document records nothing for. */
    get isEmpty(): boolean {
        return this.runs.length === 0 && !this.summaryBefore;
    }

    /** The run that holds `position`, or `undefined` where it is in no group and marks none. */
    at(position: number): OutlineRun | undefined {
        let low = 0;
        let high = this.runs.length - 1;
        while (low <= high) {
            const middle = (low + high) >> 1;
            const run = this.runs[middle];
            if (run === undefined) return undefined;
            if (position < run.first) high = middle - 1;
            else if (position > run.last) low = middle + 1;
            else return run;
        }
        return undefined;
    }

    /** How many groups hold `position`. */
    levelAt(position: number): number {
        const run = this.at(position);
        return run === undefined ? 0 : run.level;
    }

    /**
     * These after `count` positions are inserted at `start` (ADR-0820 section 3): a position at or after `start` moves on by
     * `count`, and the inserted ones are in every group that has a position on both sides of them. @internal
     */
    inserted(start: number, count: number): OutlineLevels {
        const runs: OutlineRun[] = [];
        for (const run of this.runs) {
            if (run.first < start) runs.push({ ...run, last: Math.min(run.last, start - 1) });
        }
        const level = start === 0 ? 0 : Math.min(this.levelAt(start - 1), this.levelAt(start));
        if (level > 0) runs.push({ first: start, last: start + count - 1, level, collapsed: false });
        for (const run of this.runs) {
            if (run.last >= start) runs.push({ ...run, first: Math.max(run.first, start) + count, last: run.last + count });
        }
        return new OutlineLevels(joined(runs), this.summaryBefore);
    }

    /** These after `count` positions are deleted from `start` (ADR-0820 section 3): one deleted is gone, and those after move up. @internal */
    deleted(start: number, count: number): OutlineLevels {
        const end = start + count;
        const runs: OutlineRun[] = [];
        for (const run of this.runs) {
            if (run.first < start) runs.push({ ...run, last: Math.min(run.last, start - 1) });
            if (run.last >= end) runs.push({ ...run, first: Math.max(run.first, end) - count, last: run.last - count });
        }
        return new OutlineLevels(joined(runs), this.summaryBefore);
    }

    /** These with nothing past `last` (a Sheet Size's edge). @internal */
    within(last: number): OutlineLevels {
        return new OutlineLevels(this.runs.filter(run => run.first <= last).map(run => (run.last <= last ? run : { ...run, last })), this.summaryBefore);
    }

    /** Whether these group what `other` groups, with the same marks and the summary on the same side. */
    equals(other: OutlineLevels): boolean {
        return this.summaryBefore === other.summaryBefore && this.runs.length === other.runs.length
            && this.runs.every((run, i) => {
                const theirs = other.runs.at(i);
                return theirs !== undefined && run.first === theirs.first && run.last === theirs.last && alike(run, theirs);
            });
    }
}

function alike(a: OutlineRun, b: OutlineRun): boolean {
    return a.level === b.level && a.collapsed === b.collapsed;
}

/** `runs`, in order and none overlapping, with those that touch and are grouped alike made one. */
function joined(runs: readonly OutlineRun[]): OutlineRun[] {
    const out: OutlineRun[] = [];
    for (const { first, last, level, collapsed } of runs) {
        const before = out.at(-1);
        if (before !== undefined && before.last + 1 === first && alike(before, { first, last, level, collapsed })) out[out.length - 1] = { ...before, last };
        else out.push({ first, last, level, collapsed });
    }
    return out;
}
