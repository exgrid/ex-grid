// The two helpers a Consumer may call for a ranked chart and a Pareto chart (ADR-0904), as ExChart.Engine's `Ranking` and
// `Cumulative` are: names in the order of a value, and how much of the whole is reached at each position. The chart
// neither sorts nor adds up: a Consumer calls these, explicitly, hands their points in as an Amount and a Level, and puts
// their notes under the chart. Held to the C# engine's by the shared cases in tests/cases/chart/ranking.json.
import { ExactTotal } from './bars';
import { grouped } from './invariant-text';
import type { ChartPoint, ChartValue } from './model';
import { elementAt } from './must';
import { writeShare } from './shares';
import { invariantText, toNumber } from './values';

/** Which names stand first, and how many are kept (ADR-0904). */
export interface RankingRule {
    /** Whether the largest value stands first, or the smallest; `'largest'` where it is left out. */
    readonly first?: 'largest' | 'smallest';
    /** How many names are kept, from the first; every one where it is left out. */
    readonly most?: number;
}

/** How much of the whole is reached at each position (ADR-0904). */
export interface Cumulative {
    /** A Level's points: at each position the share of the whole it and the ones before it come to, 1 at the last; with no value where there is no whole. */
    readonly points: readonly ChartPoint[];
    /** What the shares are of, or why there are none, in one line. */
    readonly note: string;
}

/** Names in the order of their values (ADR-0904). */
export interface Ranking {
    /** The names, in order: the labels of the axis. */
    readonly names: readonly string[];
    /** Which of the names handed in stands at each position, counted from zero. */
    readonly order: readonly number[];
    /** An Amount's points: each name's value at its position. */
    readonly points: readonly ChartPoint[];
    /** How much of the whole is reached at each name; the whole is of every name, those left out included. */
    readonly cumulative: Cumulative;
    /** How many names there are and which stand first, and what those left out come to, in one line. */
    readonly note: string;
}

/** What the shares reached at each position are of, or why there are none, before either is said. */
export interface Reached {
    readonly points: readonly ChartPoint[];
    readonly whole: ChartValue | undefined;
    readonly why: string;
}

/** The share of the whole that each position and the ones before it come to; points at one position are a Stack's parts there. */
export function reachedAlong(points: Iterable<ChartPoint>): Reached {
    const along = [...points].toSorted((a, b) => a.x - b.x);
    const held = along.flatMap(p => (p.y === null ? [] : [finite(p.y)]));
    const missing = along.length - held.length;
    const total = new ExactTotal();
    const sums = along.map(p => {
        if (p.y !== null) {
            total.add(p.y);
        }
        return total.value;
    });
    const whole = total.value;
    const why = along.length === 0 ? 'there are no values'
        : missing > 0 ? `${grouped(missing)} ${missing === 1 ? 'value is' : 'values are'} missing`
            : held.some(v => v > 0) && held.some(v => v < 0) ? 'values lie on both sides of zero'
                : toNumber(whole) === 0 ? 'the values come to zero' : '';
    // The last of the points at a position says what is reached there.
    const reached = along.flatMap((p, i) => (i + 1 < along.length && elementAt(along, i + 1).x === p.x ? []
        : [Object.freeze({ x: p.x, y: why === '' ? toNumber(elementAt(sums, i)) / toNumber(whole) : null })]));
    return { points: Object.freeze(reached), whole: why === '' ? whole : undefined, why };
}

/** What `subject`, a line of the shares reached, is of, or why it has no value. */
export const reachedNote = (subject: string, { whole, why }: Reached, write: (value: ChartValue) => string): string =>
    (whole === undefined ? `${subject} has no value: ${why}.` : `${subject} is of ${write(whole)} in all.`);

/** The positions `values` stand at once they are ranked, each as its place among them: one with no value last, and equal ones in the order they came in. */
export function rankOrder(values: readonly (ChartValue | null)[], first: 'largest' | 'smallest'): readonly number[] {
    const way = first === 'largest' ? -1 : 1;
    const held = values.map((v, i) => ({ v: v === null ? null : finite(v), i }));
    return held.toSorted((a, b) => (a.v === null || b.v === null ? Number(a.v === null) - Number(b.v === null) : way * (a.v - b.v))).map(({ i }) => i);
}

/** What a ranking of `values` keeps and leaves out, in one line; `by` is what they are the values of, or empty. `shares` says whether the values add up, and
 * `stacked` whether each is a Stack's total, which one that lacks a part has none of. */
export function rankingNote(values: readonly (ChartValue | null)[], order: readonly number[], first: 'largest' | 'smallest', kept: number, by: string, shares: boolean, stacked: boolean): string {
    const count = values.length;
    if (count === 0) {
        return 'There are no names to rank.';
    }
    const missing = values.filter(v => v === null).length;
    const left = count - kept;
    const names = `${grouped(count)} ${count === 1 ? 'name' : 'names'}`;
    const none = missing === 0 ? '' : `; ${grouped(missing)} ${stacked ? `${missing === 1 ? 'lacks a part and has' : 'lack a part and have'} no total` : `${missing === 1 ? 'has' : 'have'} no value`}`;
    if (left === 0) {
        return `${names}, the ${first}${by === '' ? '' : ` ${by}`} first${none}.`;
    }
    const { whole } = reachedAlong(values.map((y, x) => ({ x, y })));
    const others = new ExactTotal();
    if (whole !== undefined) {
        for (const i of order.slice(kept)) {
            const value = elementAt(values, i);
            if (value !== null) {
                others.add(value);
            }
        }
    }
    const come = !shares || whole === undefined ? none : `; the other ${left === 1 ? 'one comes' : `${grouped(left)} come`} to ${writeShare(toNumber(others.value) / toNumber(whole))} of the whole`;
    return `The ${kept === 1 ? '' : `${grouped(kept)} `}${first} of ${names}${by === '' ? '' : ` by ${by}`}${come}.`;
}

/**
 * How much of the whole is reached at each position (ADR-0904): the points of a Level that says, at each, the share that it and the
 * ones before it come to. Points at one position are the parts of a Stack there. There are no shares, and the note says why, where a
 * value is missing, values lie on both sides of zero, or they come to zero.
 */
export function cumulativeOf(points: Iterable<ChartPoint>): Cumulative {
    const reached = reachedAlong(points);
    return Object.freeze({ points: reached.points, note: reachedNote('The cumulative share', reached, figure) });
}

/** The names in the order of their values, a missing one being `null` and last (ADR-0904): the largest first and every one kept, unless `rule` says otherwise. */
export function rankingOf(names: Iterable<string>, values: Iterable<ChartValue | null>, rule: RankingRule = {}): Ranking {
    const { first = 'largest', most } = rule;
    const [all, held] = [[...names], [...values]];
    if (all.length !== held.length) {
        throw new TypeError(`${grouped(all.length)} names have ${grouped(held.length)} values: each has one, and a missing one is null.`);
    }
    if (most !== undefined && !(Number.isInteger(most) && most >= 1)) {
        throw new TypeError(`${String(most)} is no number of names to keep; it is a whole one from 1 up.`);
    }
    const order = rankOrder(held, first);
    const kept = most === undefined ? order.length : Math.min(most, order.length);
    const points = order.map((at, x) => Object.freeze({ x, y: elementAt(held, at) }));
    const cumulative = cumulativeOf(points);
    return Object.freeze({
        names: Object.freeze(order.slice(0, kept).map(at => elementAt(all, at))),
        order: Object.freeze(order.slice(0, kept)),
        points: Object.freeze(points.slice(0, kept)),
        cumulative: Object.freeze({ points: Object.freeze(cumulative.points.slice(0, kept)), note: cumulative.note }),
        note: rankingNote(held, order, first, kept, '', true, false),
    });
}

/** A figure in a sentence: a whole number in groups of three. */
export function figure(value: ChartValue): string {
    const n = toNumber(value);
    return Number.isSafeInteger(n) ? grouped(n) : invariantText(value);
}

function finite(value: ChartValue): number {
    const n = toNumber(value);
    if (!Number.isFinite(n)) {
        throw new RangeError(`${String(value)} has no place among values; a value is finite, and a missing one is null.`);
    }
    return n;
}
