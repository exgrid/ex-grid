// The Levels of a Stack (ADR-0900): where each stands on the others, only where every one of them has a value, and the areas between them, parted
// where a value passes zero. No pixel is read here; the scene places what this says. The port of the C# engine's `StackedAreas`, held to it by the
// shared cases under tests/cases/chart/.
import type { Stack } from './bars';
import type { ChartSeries, ChartValue } from './model';
import { defined, elementAt } from './must';
import { lowerBound } from './numbers';
import { toNumber } from './values';

/** Where a Level of a Stack stands at one position, in the vertical axis' units. */
export interface StandingPoint {
    /** The position. */
    readonly x: number;
    /** What the ones before it come to on its side of zero, which it starts at. */
    readonly base: number;
    /** What they come to with it. */
    readonly end: number;
    /** The index of the series' point. */
    readonly point: number;
    /** The series' own value. */
    readonly value: ChartValue;
}

/** Where an area's two edges are, at a position or between two. */
export interface AreaKnot {
    /** The index of the position it is at, or of the one before it and how far on it is towards the next. */
    readonly at: number;
    /** The edge at the area under it, or at zero. */
    readonly base: number;
    /** The outer edge. */
    readonly end: number;
}

/** One Level of a Stack. */
export interface StandingLevel {
    /** Where it stands, at each position at which the Stack does. */
    readonly points: readonly StandingPoint[];
    /** Its areas, each on one side of zero and unbroken, straight from knot to knot. */
    readonly areas: readonly (readonly AreaKnot[])[];
}

/** A Stack of Levels as it stands. */
export interface StandingStack {
    /** Every position any of its series has a point at, in order. */
    readonly positions: readonly number[];
    /** Its series, by identity. */
    readonly series: ReadonlyMap<string, StandingLevel>;
}

/** Whether a series is a Level drawn as an area of its Stack (ADR-0900). */
export const isStackedLevel = (s: ChartSeries): boolean => s.kind === 'level' && s.stack !== undefined;

// The indices from one to another that follow without a gap.
type Run = readonly [first: number, last: number];

interface HeldValue {
    readonly point: number;
    readonly value: ChartValue;
    readonly height: number;
}

/** How `stack`, whose series are Levels, stands: a position at which one of them has no value is a gap in all of them, and so is one with no
 * shares in a Stack drawn in them (ADR-0901). */
export function standingLevels(stack: Stack): StandingStack {
    const { shares } = stack;
    const positions = [...new Set((shares === undefined ? stack : shares.of).members.flatMap(s => s.points.map(p => p.x)))].toSorted((a, b) => a - b);
    const wholes = positions.map(x => (shares === undefined ? 1 : shares.wholes.get(x)));
    const wholeAt = (k: number): number => defined(wholes[k], 'a whole where the stack stands');
    const held = stack.members.map(s => {
        const own = positions.map((): HeldValue | undefined => undefined);
        s.points.forEach(({ x, y }, point) => {
            if (y !== null) {
                own[lowerBound(positions, x)] = { point, value: y, height: toNumber(y) };
            }
        });
        return own;
    });
    const valueOf = (member: number, k: number): HeldValue => defined(elementAt(held, member)[k], 'a value where the stack stands');
    // What shares are of stands on one side of zero at a position, whichever that is, and they stand up from zero.
    const valueAt = (member: number, k: number): number => (shares === undefined ? valueOf(member, k).height : Math.abs(valueOf(member, k).height));

    const points = stack.members.map((): StandingPoint[] => []);
    const runs: Run[] = [];
    let start: number | undefined;
    positions.forEach((x, k) => {
        const stands = wholes[k] !== undefined && held.every(own => own[k] !== undefined);
        if (stands) {
            start = start === undefined ? k : start;
            let [up, down] = [0, 0];
            points.forEach((own, member) => {
                const { point, value, height } = valueOf(member, k);
                const base = height < 0 ? down : up;
                const end = base + height;
                [up, down] = height < 0 ? [up, end] : [end, down];
                own.push(Object.freeze({ x, base: base / wholeAt(k) + 0, end: end / wholeAt(k) + 0, point, value }));
            });
        }
        if (start !== undefined && (!stands || k === positions.length - 1)) {
            runs.push([start, stands ? k : k - 1]);
            start = undefined;
        }
    });
    const areas = stack.members.map((): (readonly AreaKnot[])[] => []);
    for (const run of runs.filter(([first, last]) => last > first)) {
        const knots = knotsOf(run, stack.members.length, valueAt);
        const up = knots.map(() => 0);
        const down = knots.map(() => 0);
        stack.members.forEach((_, member) => {
            const heights = knots.map(({ k, at }) => heightAt(valueAt(member, k), at === k ? 0 : valueAt(member, k + 1), at - k));
            const sides = knots.slice(1).map((_next, j) => {
                const { k, at } = elementAt(knots, j);
                return isBelow(valueAt(member, k), valueAt(member, k + 1), at - k);
            });
            for (let from = 0; from < sides.length;) {
                const negative = elementAt(sides, from);
                const next = sides.indexOf(!negative, from);
                const to = next < 0 ? sides.length : next;
                elementAt(areas, member).push(Object.freeze(knots.slice(from, to + 1).map(({ at }, n) => {
                    const v = elementAt(heights, from + n);
                    const base = elementAt(negative ? down : up, from + n);
                    // The edges of a Stack of shares bend at its positions only, no value of it passing zero.
                    const whole = shares === undefined ? 1 : Math.abs(wholeAt(at));
                    return Object.freeze({ at, base: base / whole, end: (base + (negative ? Math.min(v, 0) : Math.max(v, 0))) / whole });
                })));
                from = to;
            }
            heights.forEach((v, j) => {
                up[j] = elementAt(up, j) + Math.max(v, 0);
                down[j] = elementAt(down, j) + Math.min(v, 0);
            });
        });
    }
    return Object.freeze({
        positions: Object.freeze(positions),
        series: new Map(stack.members.map((s, member) => [s.id, Object.freeze({
            points: Object.freeze(elementAt(points, member)), areas: Object.freeze(elementAt(areas, member)),
        })] as const)),
    });
}

// Where the edges of a run's areas may bend: at its positions, and where the value of any of its series passes zero between two, since what stands
// on that series bends there too.
function knotsOf([first, last]: Run, members: number, valueAt: (member: number, k: number) => number): { readonly k: number; readonly at: number }[] {
    const knots: { readonly k: number; readonly at: number }[] = [];
    for (let k = first; k < last; k++) {
        const between = new Set<number>();
        for (let member = 0; member < members; member++) {
            const at = k + passesZero(valueAt(member, k), valueAt(member, k + 1));
            if (at > k && at < k + 1) {
                between.add(at);
            }
        }
        knots.push({ k, at: k }, ...[...between].toSorted((a, b) => a - b).map(at => ({ k, at })));
    }
    knots.push({ k: last, at: last });
    return knots;
}

// How far from `a` towards `b` a value that changes sign passes zero; 0 where it does not.
const passesZero = (a: number, b: number): number => ((a < 0 && b > 0) || (a > 0 && b < 0) ? a / (a - b) : 0);

const heightAt = (a: number, b: number, along: number): number => (along === 0 ? a : a + (b - a) * along);

// Whether a value on its way from `a` to `b` is below zero just after `along`.
function isBelow(a: number, b: number, along: number): boolean {
    const zero = passesZero(a, b);
    return zero === 0 ? a < 0 || b < 0 : (along < zero ? a : b) < 0;
}

/** Where the Level `id` stands in `stack` at `x`, or `undefined` where the Stack is not drawn there. */
export function standingAt(stack: Stack, id: string, x: number): Pick<StandingPoint, 'base' | 'end'> | undefined {
    let [up, down] = [0, 0];
    let own: Pick<StandingPoint, 'base' | 'end'> | undefined;
    const whole = stack.shares === undefined ? 1 : stack.shares.wholeAt(x);
    if (whole === undefined) {
        return undefined;
    }
    for (const member of stack.members) {
        const y = member.points.find(p => p.x === x)?.y;
        if (y === undefined || y === null) {
            return undefined;
        }
        const v = toNumber(y);
        const base = v < 0 ? down : up;
        [up, down] = v < 0 ? [up, base + v] : [base + v, down];
        own = member.id === id ? Object.freeze({ base: base / whole + 0, end: (base + v) / whole + 0 }) : own;
    }
    return own;
}

/** Why a Level cannot stand in its Stack as declared (ADR-0900), or `undefined`. */
export function stackedLevelRefusal(s: ChartSeries): string | undefined {
    if (!isStackedLevel(s)) {
        return undefined;
    }
    const of = `'${s.name}' is in the stack '${String(s.stack)}'`;
    if (s.fromZero === false) {
        return `${of}, which is always drawn from zero.`;
    }
    if (s.sampler !== undefined) {
        return `${of}, but is a function: a stack adds up values, which are handed in as points.`;
    }
    if (s.interpolated || s.segments.length > 0) {
        return `${of}, but is interpolated or has segments: a curve between quotes is no part of a sum.`;
    }
    if (s.thinned.length > 0) {
        return `${of}, but its Chart Source kept other rows of it than of the others: a sum needs the same ones.`;
    }
    return s.interval === undefined ? undefined : `${of}, and has an interval, which would lie over the areas beside it: draw it in a panel of its own.`;
}
