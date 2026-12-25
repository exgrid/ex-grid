// A Distribution's boxes (ADR-0907): what one may hold, which box is whole, and the helper a Consumer may call to make them of
// the values themselves, as ExChart.Engine's `Distributions` does. The chart never computes: a Consumer calls the helper,
// explicitly, and hands in what it answers, which says how the quartiles were computed and what the whiskers reach. The arithmetic
// is the C# engine's, step for step (tests/cases/chart/distributions.json).
import { exactSum } from './bars';
import { grouped, roundTrip, toSignificant } from './invariant-text';
import type { ChartAxis, ChartSeries, ChartValue, Distribution, DistributionBox, OutlinePlace, OutlineWidths } from './model';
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
    /** How densely the values lie from its lowest place to its highest (ADR-0947); empty where it has no outline. */
    readonly outline: readonly DrawnOutlinePlace[];
    /** Every value, the lowest first (ADR-0947); empty where the box does not hold them. */
    readonly values: readonly number[];
    /** The index of the box, and of the series' point it stands for. */
    readonly point: number;
}

/** One place of a box's outline in the axis' units (ADR-0947). */
export interface DrawnOutlinePlace {
    /** The height. */
    readonly value: number;
    /** How densely the values lie there. */
    readonly density: number;
}

/** What `distributionOf` makes of the values at a position (ADR-0907): what the whiskers reach, and what is drawn beside the box (ADR-0947). */
export interface DistributionRule {
    /**
     * `fences` for the last value within one and a half times the box's length past the quartiles, which is the default; `extremes` for the lowest and
     * the highest value, so that none lies beyond.
     */
    readonly whiskers?: 'fences' | 'extremes';
    /** Two percentiles the whiskers reach in place of either, such as `[5, 95]`. */
    readonly percentiles?: readonly [lower: number, upper: number];
    /** Whether each box has an outline of how densely its values lie, a violin's (ADR-0947), and how it is estimated. None by default. */
    readonly outline?: boolean | OutlineRule;
    /** Whether each box holds every value, drawn as a dot at its own height (ADR-0947). Not by default. */
    readonly dots?: boolean;
}

/** How `distributionOf` estimates the outlines of its boxes (ADR-0947). */
export interface OutlineRule {
    /** How far a value counts to either side of itself, in the values' units: the Gaussian kernel's standard deviation. By default each box has Silverman's, from its own values. */
    readonly bandwidth?: number;
    /** What the outlines' widths compare: `each` for a scale of its own, which is the default, and `shared` for one scale. */
    readonly widths?: OutlineWidths;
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

/** The fewest values `distributionOf` estimates an outline of (ADR-0947): under it the shape is the kernel's more than the values'. */
export const fewestOutlined = 10;

const figures = ['low', 'lowerQuartile', 'median', 'upperQuartile', 'high'] as const;

const names: Readonly<Record<(typeof figures)[number], string>> = {
    low: 'its lower whisker', lowerQuartile: 'its lower quartile', median: 'its median', upperQuartile: 'its upper quartile', high: 'its upper whisker',
};

/** Whether a box has its five figures. */
export const isWhole = (box: DistributionBox): boolean => figures.every(f => box[f] !== null);

/** The whole boxes of a Distribution, in the order given. */
export function boxesOf(series: ChartSeries): readonly DrawnBox[] {
    return series.distribution === undefined ? [] : series.distribution.boxes.flatMap(({ x, low, lowerQuartile, median, upperQuartile, high, mean = null, beyond = [], outline = [], values = [] }, point): DrawnBox[] =>
        (low === null || lowerQuartile === null || median === null || upperQuartile === null || high === null ? [] : [Object.freeze({
            x, low: toNumber(low), lowerQuartile: toNumber(lowerQuartile), median: toNumber(median), upperQuartile: toNumber(upperQuartile), high: toNumber(high),
            mean: mean === null ? null : toNumber(mean), beyond: Object.freeze(beyond.map(toNumber)),
            outline: Object.freeze(outline.map(({ value, density }) => Object.freeze({ value: toNumber(value), density }))),
            values: Object.freeze(values.map(toNumber).toSorted((a, b) => a - b)), point,
        })]));
}

/** The lowest and the highest height a box draws, its values beyond, its mean and its outline included. */
export const reachOf = ({ low, high, mean, beyond, outline }: DrawnBox): readonly [low: number, high: number] => {
    const all = [low, high, ...(mean === null ? [] : [mean]), ...beyond, ...outline.map(o => o.value)];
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
    if (distribution.boxes.some(isOutlined) && (distribution.density === undefined || distribution.density.trim() === '')) {
        return `'${s.name}' does not say how its outlines were estimated: name it in density ("a Gaussian kernel of bandwidth 5").`;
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

/** Whether a box has an outline of how densely its values lie (ADR-0947). */
export const isOutlined = ({ outline = [] }: DistributionBox): boolean => outline.length > 0;

/** Whether a box holds every one of its values (ADR-0947). */
export const isDotted = ({ values = [] }: DistributionBox): boolean => values.length > 0;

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
    const shape = outlineRefusal(box, write) ?? valuesRefusal(box);
    if (shape !== undefined || beyond.length === 0) {
        return shape;
    }
    if (low === null || high === null) {
        return `${write(elementAt(beyond, 0))} lies beyond whiskers that are missing.`;
    }
    const inside = beyond.find(v => toNumber(v) >= toNumber(low) && toNumber(v) <= toNumber(high));
    return inside === undefined ? undefined : `${write(inside)} is given as beyond the whiskers, which reach from ${write(low)} to ${write(high)}.`;
}

// Why a box's outline is no shape about its values (ADR-0947).
function outlineRefusal({ outline = [] }: DistributionBox, write: (v: ChartValue) => string): string | undefined {
    if (outline.length === 0) {
        return undefined;
    }
    if (outline.length === 1) {
        return 'its outline has one place, and a shape goes from one to another.';
    }
    const odd = outline.find(o => !(Number.isFinite(o.density) && o.density >= 0));
    if (odd !== undefined) {
        return `its outline has a density of ${String(odd.density)} at ${write(odd.value)}: one is zero or above.`;
    }
    const back = outline.findIndex((o, i) => i > 0 && !(toNumber(o.value) > toNumber(elementAt(outline, i - 1).value)));
    if (back > 0) {
        return `its outline goes from ${write(elementAt(outline, back - 1).value)} to ${write(elementAt(outline, back).value)}: its places rise.`;
    }
    return outline.every(o => o.density === 0) ? 'its outline is of no density anywhere.' : undefined;
}

const inOrder = (of: readonly ChartValue[]): number[] => of.map(toNumber).toSorted((a, b) => a - b);

// Why the values a box holds are not those its figures are of (ADR-0947).
function valuesRefusal({ values = [], beyond = [], count = null, low, high, ...box }: DistributionBox): string | undefined {
    if (values.length === 0) {
        return undefined;
    }
    if (low === null || high === null || !isWhole({ low, high, ...box })) {
        return 'it holds its values, and lacks a figure of them.';
    }
    if (count !== null && count !== values.length) {
        return `it holds ${grouped(values.length)} ${values.length === 1 ? 'value' : 'values'}, and says it stands for ${grouped(count)}.`;
    }
    const [past, given] = [inOrder(values).filter(v => v < toNumber(low) || v > toNumber(high)), inOrder(beyond)];
    return past.length === given.length && past.every((v, i) => v === given[i]) ? undefined
        : `${grouped(past.length)} of the values it holds ${past.length === 1 ? 'lies' : 'lie'} beyond the whiskers, and ${given.length === past.length ? 'others are' : `${grouped(given.length)} ${given.length === 1 ? 'is' : 'are'}`} given as beyond.`;
}

/**
 * What a panel's Distributions must say of themselves (ADR-0907): what their boxes hold, once for all that say the same, how many values are missing, and how
 * many boxes stand for few. Where there is `roomy` about them, what is drawn there too (ADR-0947).
 */
export function distributionNotes(members: readonly ChartSeries[], from: number, to: number, roomy: boolean): string[] {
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
        for (const said of [says, ...(roomy ? shapeNotes(distribution, shown) : [])]) {
            const same = held.get(said);
            if (same === undefined) {
                held.set(said, [name]);
            } else {
                same.push(name);
            }
        }
        const bare = roomy && shown.some(isOutlined) ? shown.filter(b => !isOutlined(b)).length : 0;
        const few = shown.filter(b => b.count !== undefined && b.count !== null && b.count < fewestValues).length;
        rest.push(
            ...(missing === 0 ? [] : [`${name}: ${missing === 1 ? '1 value is' : `${grouped(missing)} values are`} missing, and in no box.`]),
            ...(few === 0 ? [] : [`${name}: ${few === 1 ? '1 box stands' : `${grouped(few)} boxes stand`} for fewer than ${String(fewestValues)} values.`]),
            ...(bare === 0 ? [] : [`${name}: ${bare === 1 ? '1 box has' : `${grouped(bare)} boxes have`} no outline.`]));
    }
    return [...[...held].map(([says, of]) => `${listed(of)}: ${says}`), ...rest];
}

// What is drawn about the boxes says of itself (ADR-0947): how an outline was estimated and what its width means, and what a dot is.
function shapeNotes({ density = '', widths = 'each' }: Distribution, shown: readonly DistributionBox[]): string[] {
    return [
        ...(shown.some(isOutlined) ? [`an outline is wider where the values lie closer together, estimated with ${density}; ${widths === 'shared'
            ? 'one width is one density in all of them.' : 'each has a scale of its own, so widths compare within one and not between two.'}`] : []),
        ...(shown.some(isDotted) ? [`each dot is a value at its own height${shown.some(b => isDotted(b) && b.beyond !== undefined && b.beyond.length > 0) ? ', an open one beyond the whiskers' : ''
            }, and stands aside where it would touch another.`] : []),
    ];
}

/** Up to three names, or two and how many more. */
export const listed = (of: readonly string[]): string => (of.length <= 3 ? of.join(', ') : `${of.slice(0, 2).join(', ')} and ${String(of.length - 2)} more`);

/**
 * The boxes of the values at each position (ADR-0907), for a series of the kind `distribution`: the quartiles as Excel's QUARTILE.INC computes them, the
 * whiskers as `rule` says, every value past them one by one, the mean and the count; where the rule asks, the outline of how densely they lie, and the values
 * themselves (ADR-0947). It says in `quartiles`, `whiskers` and `density` what it did, and how many values were missing, which the chart's Notes repeat. A position
 * with no value has a box of none, and one of fewer than ten values, or of ten alike, no outline.
 */
export function distributionOf(groups: Iterable<DistributionGroup>, rule: DistributionRule = {}): Distribution {
    const { whiskers, percentiles, outline = false } = rule;
    const { bandwidth, widths = 'each' }: OutlineRule = typeof outline === 'boolean' ? {} : outline;
    if (bandwidth !== undefined && !(Number.isFinite(bandwidth) && bandwidth > 0)) {
        throw new TypeError(`${String(bandwidth)} is no bandwidth: it is how far a value counts to either side of itself, above zero.`);
    }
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
        ...(outline === false ? {} : {
            density: `a Gaussian kernel ${bandwidth === undefined ? 'of Silverman\'s bandwidth' : `of bandwidth ${roundTrip(bandwidth)}`} where there are ${String(fewestOutlined)} values or more`, widths,
        }),
    };
}

// The box of some values in order.
function boxOf(x: number, sorted: readonly ChartValue[], { whiskers = 'fences', percentiles, outline = false, dots = false }: DistributionRule): DistributionBox {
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
        ...(outline === false ? {} : { outline: outlineOf(sorted.map(toNumber), typeof outline === 'boolean' ? undefined : outline.bandwidth) }),
        ...(dots ? { values: sorted } : {}),
    };
}

// The most places an outline is estimated at, more than a plot has pixels, and the fewest, so that its curves are none of a few straight lines.
const [mostPlaces, fewestPlaces] = [1000, 64];

// How far from itself a value counts, in bandwidths: past it the kernel is under a hundred-millionth of its height.
const kernelReach = 6;

// How densely some values in order lie, from the lowest to the highest and no further, since past them there are none: the mean of a Gaussian about each. Its places
// are a quarter of a bandwidth apart. The figures have six digits, which two engines agree on where the last of sixteen may differ.
function outlineOf(sorted: readonly number[], asked: number | undefined): readonly OutlinePlace[] {
    const [lowest, highest] = [elementAt(sorted, 0), elementAt(sorted, sorted.length - 1)];
    const bandwidth = asked === undefined ? silverman(sorted) : asked;
    if (sorted.length < fewestOutlined || lowest === highest || bandwidth === 0) {
        return [];
    }
    const steps = Math.max(fewestPlaces, Math.min(mostPlaces, Math.ceil((highest - lowest) / (bandwidth / 4))));
    const height = 1 / (sorted.length * bandwidth * Math.sqrt(2 * Math.PI));
    let first = 0;
    return Array.from({ length: steps + 1 }, (_, i): OutlinePlace => {
        const value = i === steps ? highest : lowest + (highest - lowest) * i / steps;
        while (elementAt(sorted, first) < value - kernelReach * bandwidth) {
            first++;
        }
        let sum = 0;
        for (let j = first; j < sorted.length && elementAt(sorted, j) <= value + kernelReach * bandwidth; j++) {
            const away = (elementAt(sorted, j) - value) / bandwidth;
            sum += Math.exp(-0.5 * away * away);
        }
        return { value, density: sum === 0 ? 0 : toSignificant(sum * height, 6) };
    });
}

// Silverman's rule of thumb, as R's bw.nrd0 has it: 0.9 of the lesser of the standard deviation and the quartiles' distance over 1.34, over the fifth root of how many
// values there are. Four digits, which is more than a bandwidth means. Zero where the values are all alike.
function silverman(sorted: readonly number[]): number {
    const mean = sorted.reduce((sum, v) => sum + v, 0) / sorted.length;
    const deviation = Math.sqrt(sorted.reduce((sum, v) => sum + (v - mean) * (v - mean), 0) / (sorted.length - 1));
    const between = (toNumber(quantile(sorted, 75)) - toNumber(quantile(sorted, 25))) / 1.34;
    const spread = between > 0 ? Math.min(deviation, between) : deviation;
    return spread > 0 ? toSignificant(0.9 * spread * sorted.length ** -0.2, 4) : 0;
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
