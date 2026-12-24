// A Distribution's boxes (ADR-0907): what one may hold, which box is whole, and the helper a Consumer may call to make them of
// the values themselves, as ExChart.Engine's `Distributions` does. The chart never computes: a Consumer calls the helper,
// explicitly, and hands in what it answers, which says how the quartiles were computed and what the whiskers reach. The arithmetic
// is the C# engine's, step for step (tests/cases/chart/distributions.json).
import { exactSum } from './bars';
import { grouped, roundTrip, toSignificant } from './invariant-text';
import type { ChartAxis, ChartSeries, ChartValue, Distribution, DistributionBox } from './model';
import { defined, elementAt } from './must';
import { greatest, least } from './numbers';
import { powerOf } from './tick-writing';
import { ChartRefusedError, toNumber, writePosition, writeValue } from './values';

/** A whole box in the axis' units (ADR-0907). */
export interface DrawnBox {
    /** The position across. */
    readonly x: number;
    /** Where the lower whisker ends. */
    readonly low: number;
    /** The lower quartile, the box's foot. */
    readonly lowerQuartile: number;
    /** The median. */
    readonly median: number;
    /** The upper quartile, the box's top. */
    readonly upperQuartile: number;
    /** Where the upper whisker ends. */
    readonly high: number;
    /** The mean, or `null`. */
    readonly mean: number | null;
    /** The values beyond the whiskers. */
    readonly beyond: readonly number[];
    /** The index of the box, and of the series' point it stands for. */
    readonly point: number;
}

/** What the whiskers of the boxes `distributionOf` makes reach (ADR-0907). */
export interface DistributionRule {
    /**
     * `fences` for the last value within one and a half times the box's length past the quartiles, which is the default; `extremes` for the lowest and
     * the highest value, so that none lies beyond.
     */
    readonly whiskers?: 'fences' | 'extremes';
    /** Two percentiles the whiskers reach in place of either, such as `[5, 95]`. */
    readonly percentiles?: readonly [lower: number, upper: number];
}

/** The values at one position of a Distribution (ADR-0907). */
export interface DistributionGroup {
    /** The position: a label's index, a number or a day number. */
    readonly x: number;
    /** Its values, in any order; a missing one is `null`. */
    readonly values: Iterable<ChartValue | null>;
}

/** The fewest values a box says no more than it knows of: it shows five figures. */
export const fewestValues = 5;

const figures = ['low', 'lowerQuartile', 'median', 'upperQuartile', 'high'] as const;

const names: Readonly<Record<(typeof figures)[number], string>> = {
    low: 'its lower whisker', lowerQuartile: 'its lower quartile', median: 'its median', upperQuartile: 'its upper quartile', high: 'its upper whisker',
};

/** Whether a box has its five figures. */
export const isWhole = (box: DistributionBox): boolean => figures.every(f => box[f] !== null);

/** The whole boxes of a Distribution, in the order given. */
export function boxesOf(series: ChartSeries): readonly DrawnBox[] {
    return series.distribution === undefined ? [] : series.distribution.boxes.flatMap(({ x, low, lowerQuartile, median, upperQuartile, high, mean = null, beyond = [] }, point): DrawnBox[] =>
        (low === null || lowerQuartile === null || median === null || upperQuartile === null || high === null ? [] : [Object.freeze({
            x, low: toNumber(low), lowerQuartile: toNumber(lowerQuartile), median: toNumber(median), upperQuartile: toNumber(upperQuartile), high: toNumber(high),
            mean: mean === null ? null : toNumber(mean), beyond: Object.freeze(beyond.map(toNumber)), point,
        })]));
}

/** The lowest and the highest height a box draws, its values beyond and its mean included. */
export const reachOf = ({ low, high, mean, beyond }: DrawnBox): readonly [low: number, high: number] => {
    const all = [low, high, ...(mean === null ? [] : [mean]), ...beyond];
    return [least(all), greatest(all)];
};

/** Why a series cannot be drawn as boxes, or `undefined` where it can, or is none (ADR-0907). */
export function distributionRefusal(s: ChartSeries, axis: ChartAxis): string | undefined {
    const { distribution } = s;
    if (s.kind !== 'distribution') {
        return distribution === undefined ? undefined : `'${s.name}' has boxes, but is not a Distribution.`;
    }
    if (distribution === undefined || s.sampler !== undefined || s.points.length !== distribution.boxes.length) {
        return `'${s.name}' is a Distribution, handed in as its boxes (low, lower quartile, median, upper quartile, high), not as points.`;
    }
    if (distribution.whiskers.trim() === '') {
        return `'${s.name}' does not say what its whiskers reach: name it ("the lowest and the highest value", "percentiles 5 and 95").`;
    }
    if (s.segments.length > 0 || s.interpolated) {
        return `'${s.name}' is a Distribution, which is drawn as boxes: it is not interpolated and has no segments.`;
    }
    if (s.keys?.marker !== undefined) {
        return `'${s.name}' is a Distribution, which is drawn as boxes: a marker key has no marker to choose.`;
    }
    const seen = new Set<number>();
    for (const box of distribution.boxes) {
        if (!Number.isFinite(box.x)) {
            return `'${s.name}' has a box at ${String(box.x)}, which is no position.`;
        }
        if (seen.has(box.x)) {
            return `'${s.name}' has two boxes at ${writePosition(axis, box.x)}: make one of all the values there, or give them positions of their own.`;
        }
        seen.add(box.x);
        const refusal = disagreement(s, box);
        if (refusal !== undefined) {
            return `'${s.name}' at ${writePosition(axis, box.x)}: ${refusal}`;
        }
    }
    return undefined;
}

// Where a box's figures cannot all be of the same values.
function disagreement(s: ChartSeries, box: DistributionBox): string | undefined {
    const { count = null, beyond = [], low, high } = box;
    const write = (v: ChartValue): string => writeValue(s, v);
    if (count !== null && !(Number.isInteger(count) && count >= 1)) {
        return `${roundTrip(count)} is no number of values a box stands for.`;
    }
    const held = figures.flatMap(f => { const v = box[f]; return v === null ? [] : [[names[f], v] as const]; });
    const wrong = held.findIndex(([, v], i) => i > 0 && toNumber(elementAt(held, i - 1)[1]) > toNumber(v));
    if (wrong > 0) {
        const [[under, a], [over, b]] = [elementAt(held, wrong - 1), elementAt(held, wrong)];
        return `${under} ${write(a)} is above ${over} ${write(b)}.`;
    }
    if (beyond.length === 0) {
        return undefined;
    }
    if (low === null || high === null) {
        return `${write(elementAt(beyond, 0))} lies beyond whiskers that are missing.`;
    }
    const inside = beyond.find(v => toNumber(v) >= toNumber(low) && toNumber(v) <= toNumber(high));
    return inside === undefined ? undefined : `${write(inside)} is given as beyond the whiskers, which reach from ${write(low)} to ${write(high)}.`;
}

/**
 * What a panel's Distributions must say of themselves (ADR-0907): what their boxes hold, once for all that say the same, how many values are missing, and how
 * many boxes stand for few.
 */
export function distributionNotes(members: readonly ChartSeries[], from: number, to: number): string[] {
    const held = new Map<string, string[]>();
    const rest: string[] = [];
    for (const { name, distribution } of members) {
        const shown = distribution === undefined ? [] : distribution.boxes.filter(b => b.x >= from && b.x <= to && isWhole(b));
        if (distribution === undefined || shown.length === 0) {
            continue;
        }
        const { whiskers, quartiles = '', missing = 0 } = distribution;
        const method = quartiles.trim() === '' ? '' : ` (${quartiles})`;
        const mean = shown.some(b => b.mean !== undefined && b.mean !== null) ? ', the cross the mean' : '';
        const says = `a box holds the middle half of the values${method}, the line in it is the median${mean}, and the whiskers reach ${whiskers}.`;
        const same = held.get(says);
        if (same === undefined) {
            held.set(says, [name]);
        } else {
            same.push(name);
        }
        const few = shown.filter(b => b.count !== undefined && b.count !== null && b.count < fewestValues).length;
        rest.push(
            ...(missing === 0 ? [] : [`${name}: ${missing === 1 ? '1 value is' : `${grouped(missing)} values are`} missing, and in no box.`]),
            ...(few === 0 ? [] : [`${name}: ${few === 1 ? '1 box stands' : `${grouped(few)} boxes stand`} for fewer than ${String(fewestValues)} values.`]));
    }
    return [...[...held].map(([says, of]) => `${listed(of)}: ${says}`), ...rest];
}

/** Up to three names, or two and how many more. */
export const listed = (of: readonly string[]): string => (of.length <= 3 ? of.join(', ') : `${of.slice(0, 2).join(', ')} and ${String(of.length - 2)} more`);

/**
 * The boxes of the values at each position (ADR-0907), for a series of the kind `distribution`: the quartiles as Excel's QUARTILE.INC computes them, the
 * whiskers as `rule` says, every value past them one by one, the mean and the count. It says in `quartiles` and `whiskers` what it did, and how many values were
 * missing, which the chart's Notes repeat. A position with no value has a box of none.
 */
export function distributionOf(groups: Iterable<DistributionGroup>, rule: DistributionRule = {}): Distribution {
    const { whiskers, percentiles } = rule;
    if (whiskers !== undefined && percentiles !== undefined) {
        throw new TypeError('A rule gives the percentiles the whiskers reach or the name of what they reach, not both.');
    }
    if (percentiles !== undefined && !(percentiles[0] >= 0 && percentiles[0] <= 25 && percentiles[1] >= 75 && percentiles[1] <= 100)) {
        throw new TypeError(`The whiskers cannot reach percentiles ${roundTrip(percentiles[0])} and ${roundTrip(percentiles[1])}: the one is from 0 to 25 and the other from 75 to 100, outside the box.`);
    }
    let missing = 0;
    const boxes = [...groups].map(({ x, values }): DistributionBox => {
        const all = [...values];
        const held = all.flatMap(v => (v === null ? [] : [finite(v)])).toSorted((a, b) => (toNumber(a) < toNumber(b) ? -1 : toNumber(a) > toNumber(b) ? 1 : 0));
        missing += all.length - held.length;
        return held.length === 0 ? { x, low: null, lowerQuartile: null, median: null, upperQuartile: null, high: null } : boxOf(x, held, rule);
    });
    return {
        whiskers: percentiles !== undefined ? `percentiles ${roundTrip(percentiles[0])} and ${roundTrip(percentiles[1])}`
            : whiskers === 'extremes' ? 'the lowest and the highest value' : 'the last value within 1.5 times the box\'s length',
        quartiles: 'QUARTILE.INC', missing, boxes,
    };
}

// The box of some values in order.
function boxOf(x: number, sorted: readonly ChartValue[], { whiskers = 'fences', percentiles }: DistributionRule): DistributionBox {
    const [lowerQuartile, median, upperQuartile] = [quantile(sorted, 25), quantile(sorted, 50), quantile(sorted, 75)];
    const [q1, q3] = [toNumber(lowerQuartile), toNumber(upperQuartile)];
    const [lowest, highest] = [elementAt(sorted, 0), elementAt(sorted, sorted.length - 1)];
    let [low, high]: [ChartValue, ChartValue] = [lowest, highest];
    if (percentiles !== undefined) {
        [low, high] = [quantile(sorted, percentiles[0]), quantile(sorted, percentiles[1])];
    } else if (whiskers === 'fences') {
        const reach = 1.5 * (q3 - q1);
        const size = Math.max(Math.abs(q1), Math.abs(q3));
        const [from, to] = [toFifteen(q1 - reach, size), toFifteen(q3 + reach, size)];
        // A whisker ends at a value, or where none lies between the box and its reach at the box (ADR-0907).
        low = defined(sorted.find(v => toNumber(v) >= from), 'the value at the lower whisker');
        high = defined(sorted.findLast(v => toNumber(v) <= to), 'the value at the upper whisker');
        low = toNumber(low) > q1 ? lowerQuartile : low;
        high = toNumber(high) < q3 ? upperQuartile : high;
    }
    const [l, h] = [toNumber(low), toNumber(high)];
    const mean = toNumber(exactSum(sorted)) / sorted.length;
    return {
        x, low, lowerQuartile, median, upperQuartile, high, mean: toFifteen(mean, mean), beyond: sorted.filter(v => toNumber(v) < l || toNumber(v) > h),
        count: sorted.length,
    };
}

// The value at a percentile of the sorted ones, between the two it stands between: Excel's QUARTILE.INC and PERCENTILE.INC. Its rank is counted in whole
// numbers, as 23,655 hundredths: 249 times 0.95 is a hair under 236.55, and the figure between two values would be a hair under too.
function quantile(sorted: readonly ChartValue[], percentile: number): ChartValue {
    let scale = 1;
    while (scale < 1e9 && Math.round(percentile * scale) / scale !== percentile) {
        scale *= 10;
    }
    const [rank, whole] = [(sorted.length - 1) * (scale < 1e9 ? Math.round(percentile * scale) : percentile * scale), 100 * scale];
    const past = rank % whole;
    const below = Math.round((rank - past) / whole);
    const low = elementAt(sorted, below);
    if (past === 0) {
        return low;
    }
    const [from, to] = [toNumber(low), toNumber(elementAt(sorted, below + 1))];
    return from === to ? low : toFifteen(from + past / whole * (to - from), Math.max(Math.abs(from), Math.abs(to)));
}

// A figure computed of values as large as `size`, to fifteen of their digits, so that the half of 0.1 and 0.2 is 0.15 and no hair above it, and the middle of
// -1,000.1 and 1,000.2 is 0.05. Never "-0".
function toFifteen(value: number, size: number): number {
    if (!Number.isFinite(value)) {
        return value;
    }
    const digits = value === 0 ? 0 : Math.min(15, 15 + powerOf(value) - powerOf(size));
    return digits < 1 ? 0 : toSignificant(value, digits);
}

function finite(value: ChartValue): ChartValue {
    if (!Number.isFinite(toNumber(value))) {
        throw new ChartRefusedError(`${String(value)} is in no box; a value is finite, and a missing one is null.`);
    }
    return value;
}
