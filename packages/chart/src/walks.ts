// A Change series' walk (ADR-0751): where it stands after each of its positions, from the totals it was handed and the
// changes between them, and what of that nobody can know. No pixel is read here; the scene places what this says. The
// port of the C# engine's `Walks`, held to it by the shared cases under tests/cases/chart/.
import { ExactTotal, type DrawnBar } from './bars';
import type { ChartAxis, ChartPoint, ChartSeries, ChartValue, WalkPart } from './model';
import { elementAt } from './must';
import { toNumber, writePosition, writeValue } from './values';

/** One position of a walk (ADR-0751). */
export interface WalkStep {
    /** The position. */
    readonly x: number;
    /** The index of the series' point. */
    readonly point: number;
    /** What the point is. */
    readonly part: WalkPart;
    /** The change, the total handed in, or the sum added up; `null` where there is none. */
    readonly value: ChartValue | null;
    /** Where the walk stands after it; `null` where a change before it has no value. */
    readonly stands: ChartValue | null;
    /** The height its bar starts at, or `null` where it has no bar. */
    readonly base: number | null;
    /** At a total, what the walk before it comes to, where that is another figure; `null` otherwise. */
    readonly otherwise: ChartValue | null;
    /** The positions of the changes with no value since the last total. */
    readonly missing: readonly number[];
}

/** What a point is in a walk: a change, where it does not say. */
export const partOf = (p: ChartPoint): WalkPart => (p.part === undefined ? 'change' : p.part);

const walks = new WeakMap<ChartSeries, readonly WalkStep[]>();

/** The walk of a Change series, in the order of its positions (ADR-0751). */
export function walkOf(s: ChartSeries): readonly WalkStep[] {
    const known = walks.get(s);
    if (known !== undefined) {
        return known;
    }
    const steps: WalkStep[] = [];
    let sum = new ExactTotal();
    // How far apart two figures of this run may be and still be one: what the doubles added lose (ADR-0751).
    let added = 0;
    let greatest = 0;
    let missing: readonly number[] = [];
    const inOrder = s.points.map((p, point) => ({ p, point })).toSorted((a, b) => a.p.x - b.p.x);
    for (const { p, point } of inOrder) {
        const part = partOf(p);
        const before = missing.length > 0 ? null : sum.value;
        const step = (value: ChartValue | null, stands: ChartValue | null, base: number | null, otherwise: ChartValue | null): void => {
            steps.push(Object.freeze({ x: p.x, point, part, value, stands, base, otherwise, missing }));
        };
        if (part === 'sum') {
            step(before, before, before === null ? null : 0, null);
            continue;
        }
        if (part === 'total') {
            if (p.y === null) {
                step(null, before, null, null);
                continue;
            }
            const y = toNumber(p.y);
            const apart = before !== null && added > 0
                && Math.abs(toNumber(before) - y) > (added + 1) * Number.EPSILON * Math.max(greatest, Math.abs(y));
            missing = [];
            step(p.y, p.y, 0, apart ? before : null);
            sum = new ExactTotal();
            sum.add(p.y);
            added = 0;
            greatest = Math.abs(y);
            continue;
        }
        if (p.y === null) {
            missing = Object.freeze([...missing, p.x]);
            step(null, null, null, null);
            continue;
        }
        sum.add(p.y);
        added++;
        const stands = missing.length > 0 ? null : sum.value;
        greatest = Math.max(greatest, Math.abs(toNumber(p.y)), Math.abs(toNumber(sum.value)));
        step(p.y, stands, before === null ? null : toNumber(before), null);
    }
    const walk = Object.freeze(steps);
    walks.set(s, walk);
    return walk;
}

/** The bars of a walk: a change from where it stood before to where it stands after, a total from zero. */
export function walkBars(s: ChartSeries): readonly DrawnBar[] {
    return Object.freeze(walkOf(s).flatMap(step => {
        if (step.base === null || step.stands === null) {
            return [];
        }
        const end = toNumber(step.stands);
        const role = step.part !== 'change' ? 'total' : end > step.base ? 'rise' : end < step.base ? 'fall' : 'unchanged';
        return [Object.freeze({ x: step.x, base: step.base, end, point: step.point, role } as const)];
    }));
}

/** Why a Change cannot be drawn as a walk, or `undefined` when it can (ADR-0751). */
export function changeRefusal(s: ChartSeries, axis: ChartAxis): string | undefined {
    if (s.kind !== 'change') {
        const marked = s.points.find(p => p.part !== undefined);
        return marked === undefined ? undefined
            : `'${s.name}' marks ${writePosition(axis, marked.x)} as a ${partOf(marked)}, which is a part of a walk: only a Change has one.`;
    }
    if (s.segments.length > 0 || s.interpolated) {
        return `'${s.name}' is a Change, which is drawn as bars: it is not interpolated and has no segments.`;
    }
    if (s.keys?.marker !== undefined || s.keys?.lineStyle !== undefined) {
        const [key, chosen] = s.keys.marker === undefined ? ['line-style', 'line'] : ['marker', 'marker'];
        return `'${s.name}' is a Change, whose bars rise and fall by their fill: a ${key} key has no ${chosen} to choose.`;
    }
    const seen = new Set<number>();
    for (const p of s.points) {
        if (!Number.isFinite(p.x)) {
            return `'${s.name}' has a change at ${String(p.x)}, which is no position.`;
        }
        if (seen.has(p.x)) {
            return `'${s.name}' has two values at ${writePosition(axis, p.x)}: a walk takes one step at a position.`;
        }
        seen.add(p.x);
        if (p.part === 'sum' && p.y !== null) {
            return `'${s.name}' has a value at ${writePosition(axis, p.x)}, which the chart is asked to add up: hand it in as a total, or with no value.`;
        }
    }
    // Past a double's range the walk's figures would not be numbers, whichever way they are added.
    return Number.isFinite(s.points.reduce((sum, p) => sum + (p.y === null ? 0 : Math.abs(toNumber(p.y))), 0)) ? undefined
        : `'${s.name}' adds up to more than a number holds.`;
}

/** What a walk must say of itself between two positions (ADR-0751): a total the changes do not come to, and where a
 * change without a value leaves it unknown. */
export function walkNotes(s: ChartSeries, axis: ChartAxis, from: number, to: number): string[] {
    const walk = walkOf(s);
    const notes: string[] = [];
    for (const [i, step] of walk.entries()) {
        if (step.otherwise !== null && step.value !== null && step.x >= from && step.x <= to) {
            notes.push(`${s.name}: the changes bring it to ${writeValue(s, step.otherwise)} at ${writePosition(axis, step.x)}, and its total there is ${writeValue(s, step.value)}.`);
        }
        // Said once a run, at its last missing change.
        const next = walk.slice(i + 1).find(n => (n.part === 'total' && n.value !== null) || (n.part === 'change' && n.value === null));
        if (step.part !== 'change' || step.value !== null || (next !== undefined && next.part === 'change')) {
            continue;
        }
        const first = elementAt(step.missing, 0);
        if (first <= to && (next === undefined || next.x >= from)) {
            notes.push(`${s.name}: ${lacking(axis, step.missing)}, so where it stands is not known ${next === undefined ? 'after that' : `until ${writePosition(axis, next.x)}`}.`);
        }
    }
    return notes;
}

/** The changes with no value, as a sentence says them. */
export function lacking(axis: ChartAxis, missing: readonly number[]): string {
    return missing.length === 1 ? `no value at ${writePosition(axis, elementAt(missing, 0))}` : `no value at ${String(missing.length)} positions`;
}
