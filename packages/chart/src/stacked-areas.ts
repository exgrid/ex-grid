// The Levels of a Stack (ADR-0900): where each stands on the others, only where every one of them has a value, and the areas between them, parted
// where a value passes zero. No pixel is read here; the scene places what this says. The port of the C# engine's `StackedAreas`, held to it by the
// shared cases under tests/cases/chart/.
import { isHeld, positionsOf, type Stack } from './bars';
import { cutTo, pointAt, pointOver, stairs, type Stair } from './held';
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
    /** Whether the point is at the position, and not before or after it with a value a held Level holds here (ADR-0944). */
    readonly own: boolean;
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
    /** Every position any of its series has a point at, in order, and of a Stack that holds its values the ends that cut one. */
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
 * shares in a Stack drawn in them (ADR-0901). One that holds its values between its points (ADR-0944) is cut to what lies from `from` to `to`. */
export function standingLevels(stack: Stack, from = -Infinity, to = Infinity): StandingStack {
    if (isHeld(stack)) {
        return standingHeld(stack, from, to);
    }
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
                own.push(Object.freeze({ x, base: base / wholeAt(k) + 0, end: end / wholeAt(k) + 0, point, value, own: true }));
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
            for (let first = 0; first < sides.length;) {
                const negative = elementAt(sides, first);
                const next = sides.indexOf(!negative, first);
                const last = next < 0 ? sides.length : next;
                elementAt(areas, member).push(Object.freeze(knots.slice(first, last + 1).map(({ at }, n) => {
                    const v = elementAt(heights, first + n);
                    const base = elementAt(negative ? down : up, first + n);
                    // The edges of a Stack of shares bend at its positions only, no value of it passing zero.
                    const whole = shares === undefined ? 1 : Math.abs(wholeAt(at));
                    return Object.freeze({ at, base: base / whole, end: (base + (negative ? Math.min(v, 0) : Math.max(v, 0))) / whole });
                })));
                first = last;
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

// How a Stack of Levels that hold their values stands: over a stretch between two positions wherever each of its series holds one over it, in stairs.
function standingHeld(stack: Stack, from: number, to: number): StandingStack {
    const { members, shares } = stack;
    // A share changes where any series of the whole does, a hidden one too.
    const positions = cutTo(positionsOf(shares === undefined ? stack : shares.of), from, to);
    // Where each series stands on the ones before it with the values `found` gives, which are those at `x`, or undefined where one of them has none or there is
    // no whole.
    const standing = (x: number, found: (s: ChartSeries) => ReturnType<typeof pointAt>): readonly StandingPoint[] | undefined => {
        const held = members.map(found);
        const whole = shares === undefined ? 1 : shares.of.members.some(s => found(s) === undefined) ? undefined : shares.wholeAt(x);
        let [up, down] = [0, 0];
        const points = held.flatMap((h): StandingPoint[] => {
            if (h === undefined || h.point.y === null || whole === undefined) {
                return [];
            }
            const height = toNumber(h.point.y);
            const base = height < 0 ? down : up;
            const end = base + height;
            [up, down] = height < 0 ? [up, end] : [end, down];
            return [Object.freeze({ x, base: base / whole + 0, end: end / whole + 0, point: h.index, value: h.point.y, own: h.point.x === x })];
        });
        return points.length === members.length ? points : undefined;
    };
    const at = positions.map(x => standing(x, s => pointAt(s, x)));
    const over = positions.slice(1).map((next, k) => {
        const x = elementAt(positions, k);
        return standing(elementAt(members, 0).held === 'preceding' ? next : x, s => pointOver(s, x, next));
    });
    const runs = stairs(positions.length, k => over[k], k => at[k]);
    return Object.freeze({
        positions,
        series: new Map(members.map((s, member) => [s.id, Object.freeze({
            points: Object.freeze(at.flatMap(points => (points === undefined ? [] : [elementAt(points, member)]))),
            areas: Object.freeze(runs.flatMap(run => sidesOf(run, member))),
        })] as const)),
    });
}

// One series' areas along a run of stairs, each on one side of zero: where a value changes sign at once, one ends on what it stands on and the next starts there.
function sidesOf(run: readonly Stair<readonly StandingPoint[]>[], member: number): readonly (readonly AreaKnot[])[] {
    const areas: AreaKnot[][] = [];
    let area: AreaKnot[] = [];
    let below: boolean | undefined;
    const add = (at: number, base: number, end: number): void => {
        const last = area.at(-1);
        if (!(last?.at === at && last.base === base && last.end === end)) {
            area.push(Object.freeze({ at, base, end }));
        }
    };
    for (const { at, held } of run) {
        const { base, end, value } = elementAt(held, member);
        const isDown = toNumber(value) < 0;
        const last = area.at(-1);
        if (last !== undefined && below !== isDown) {
            add(at, last.base, last.base);
            areas.push(area);
            area = [];
            add(at, base, base);
        }
        below = isDown;
        add(at, base, end);
    }
    return area.length === 0 ? areas : [...areas, area];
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
        const y = pointAt(member, x)?.point.y;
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
