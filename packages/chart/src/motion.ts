// What a chart is on its way from the values it had to those it has (ADR-0963): another chart, of the values between the two. It is drawn on the scales of the one
// it is on its way to, so that every frame is a chart, and only its marks are shown of it.
import { ChartDefinition } from './definition';
import type { ChartAxis, ChartPoint, ChartSeries, ChartSeriesOptions, ChartSpan, ChartValue, IntervalBound, PriceBar, SeriesInterval, SeriesKind, SeriesTarget } from './model';
import { elementAt } from './must';
import { toNumber } from './values';

/** How a chart moves when its values change (ADR-0963). A chart without one is drawn at once as it now is, and a reader who asked for less motion always sees that. */
export interface ChartMotion {
    /** How long a change takes, in milliseconds: above 0, and at most 5,000; 400 by default. */
    readonly duration?: number;
    /** Whether the chart's first drawing is uncovered along its axis in that time, each mark in its place and at its value; `false` by default. */
    readonly opening?: boolean;
}

/** How long a change takes where it is not said, in milliseconds. */
export const usualMotion = 400;

/** The longest one may: what starts by itself and goes on for longer owes its reader a way to stop it (WCAG 2.2.2). */
export const longestMotion = 5000;

// The most points a chart may move: with more, a frame would come late.
const mostMoved = 2000;

/** Why a chart cannot move as `motion` says, if it cannot. */
export function motionRefusal(motion: unknown): string | undefined {
    if (typeof motion !== 'object' || motion === null) {
        return 'An ExChart\'s motion is an object that says how the chart moves, or absent for one that does not (ADR-0963).';
    }
    const { duration, opening }: { readonly duration?: unknown; readonly opening?: unknown } = motion;
    return duration !== undefined && (typeof duration !== 'number' || !(duration > 0) || duration > longestMotion) ? `An ExChart's motion takes above 0 and at most ${String(longestMotion)} ms (ADR-0963).`
        : opening !== undefined && typeof opening !== 'boolean' ? 'An ExChart\'s motion opens or does not: opening is true or false (ADR-0963).' : undefined;
}

/** How far a change is at `share` of its time: slow at both ends. */
export const eased = (share: number): number => (share < 0.5 ? 4 * share ** 3 : 1 - 4 * (1 - share) ** 3);

/** The chart `share` of the way, from 0 to 1. */
export type Passage = (share: number) => ChartDefinition;

// The kinds whose values are lengths, heights or angles at a place of their own. The others stand at once: an Observation has no identity, a Distribution is drawn from
// many values, and what the chart lays out itself may put another name in a place.
const moving: ReadonlySet<SeriesKind> = new Set<SeriesKind>(['level', 'rateOverInterval', 'amountPerPeriod', 'priceRange', 'amount', 'change', 'span', 'stage']);

/**
 * The way from `from` to `to`, or `null` where nothing moves: no value of a series is at a place it had another at before, or there are too many. On a logarithmic scale,
 * a value it cannot place was nowhere on it.
 */
export function passage(from: ChartDefinition, to: ChartDefinition, logarithmic: boolean): Passage | null {
    const placeOf = placesBefore(from.axis, to.axis);
    const count = to.series.reduce((sum, s) => sum + s.points.length, 0);
    if (placeOf === null || to.heatMap !== undefined || to.map !== undefined || count > mostMoved) {
        return null;
    }
    const has = (value: ChartValue): boolean => !logarithmic || toNumber(value) > 0;
    const ways = to.series.map(s => {
        const before = from.series.find(b => b.id === s.id);
        return before === undefined || !isAlike(before, s) ? null : wayOf(before, s, placeOf, has);
    });
    return ways.every(way => way === null) ? null
        : share => to.withSeries(to.series.map((s, i) => { const way = elementAt(ways, i); return way === null ? s : way(share); }));
}

// Where each position of `to` was on the axis before: itself, or the place its name had. `null` where the one axis has nothing to do with the other.
function placesBefore(from: ChartAxis, to: ChartAxis): ((position: number) => number | undefined) | null {
    if (from.values !== to.values || from.binWidth !== to.binWidth) {
        return null;
    }
    if (to.values !== 'labels') {
        return position => position;
    }
    const names = namesOf(to);
    const [were, are] = [placesOfNames(namesOf(from)), placesOfNames(names)];
    return position => {
        const name = names[position];
        return name === undefined || !are.has(name) ? undefined : were.get(name);
    };
}

// The place of each name that stands once: one that stands twice does not say which of them it was.
function placesOfNames(names: readonly string[]): ReadonlyMap<string, number> {
    const [places, twice] = [new Map<string, number>(), new Set<string>()];
    names.forEach((name, i) => {
        if (places.has(name)) {
            twice.add(name);
        }
        places.set(name, i);
    });
    twice.forEach(name => { places.delete(name); });
    return places;
}

// Each label with the groups it stands in, which tell the January of one year from that of the next.
const namesOf = ({ labels, groups }: ChartAxis): readonly string[] => labels.map((label, i) => JSON.stringify([groups[i], label]));

// Whether two series of one identity say the same thing of other values.
function isAlike(before: ChartSeries, s: ChartSeries): boolean {
    return moving.has(s.kind) && before.kind === s.kind && before.name === s.name && before.formatCode === s.formatCode && before.share === s.share && before.mirrored === s.mirrored
        && [before, s].every(({ sampler, thinned, inBoxes }) => sampler === undefined && thinned.length === 0 && inBoxes === undefined);
}

type Place = (position: number) => number | undefined;

// The values of one thing of a series, as many whichever of its kind it is.
type Values = readonly (ChartValue | null | undefined)[];

const differ = (was: Values, is: Values): boolean => is.some((value, i) => value !== was[i]);

const valuesAt = ({ x, y }: ChartPoint, bounds: ReadonlyMap<number, IntervalBound>): Values => [y, bounds.get(x)?.lower, bounds.get(x)?.upper];

// The way of one series, or `null` where none of its values was another before.
function wayOf(before: ChartSeries, s: ChartSeries, placeOf: Place, has: (value: ChartValue) => boolean): ((share: number) => ChartSeriesOptions) | null {
    // What of a series stood at the place each of these has now.
    const found = <T extends { readonly x: number }>(all: readonly T[], now: readonly T[]): readonly (T | undefined)[] => {
        const at = new Map(all.map(p => [p.x, p] as const));
        return now.map(({ x }) => { const place = placeOf(x); return place === undefined ? undefined : at.get(place); });
    };
    // Whether every value of what stands at a place had one before it, so that what belongs together goes together.
    const pairs = (was: Values, is: Values): boolean =>
        is.every((value, i) => { const own = was[i]; return isValue(value) === isValue(own) && (!isValue(own) || has(own)); });
    const between = <T extends { readonly x: number }>(all: readonly T[], now: readonly T[], read: (own: T) => Values, put: (own: T, values: readonly (number | null)[]) => T) => {
        const own = found(all, now).map((was, i) => {
            const [old, is] = [was === undefined ? null : read(was), read(elementAt(now, i))];
            return old === null || !pairs(old, is) || !differ(old, is) ? null : { old, is };
        });
        return own.every(o => o === null) ? null : (share: number): readonly T[] => now.map((p, i) => {
            const way = elementAt(own, i);
            return way === null ? p : put(p, way.is.map((value, k) => valueBetween(way.old[k], value, share)));
        });
    };
    if (s.kind === 'priceRange') {
        const bars = between<PriceBar>(before.bars, s.bars, b => [b.open, b.high, b.low, b.close, b.volume], (b, [open = null, high = null, low = null, close = null, volume = null]) => ({ ...b, open, high, low, close, volume }));
        return bars === null ? null : share => ({ ...s, bars: bars(share) });
    }
    if (s.spans !== undefined) {
        const spans = before.spans === undefined ? null : between<ChartSpan>(before.spans, s.spans, b => [b.from, b.to], (b, [from = null, to = null]) => ({ ...b, from, to }));
        return spans === null ? null : share => ({ ...s, spans: spans(share) });
    }
    // A value with an Interval goes with its bounds, or it could come to lie outside them.
    const { interval, target } = s;
    const bounds = boundsAt(interval);
    const boundsBefore = boundsAt(before.interval);
    const points = found(before.points, s.points).map((was, i) => {
        const p = elementAt(s.points, i);
        const [old, is] = [was === undefined || was.part !== p.part ? null : valuesAt(was, boundsBefore), valuesAt(p, bounds)];
        return old === null || !isValue(p.y) || !pairs(old, is) || !differ(old, is) ? null : { x: p.x, old, is };
    });
    const targets = target === undefined || before.target?.name !== target.name ? null
        : between(before.target.values, target.values, t => [t.value], (t, [value = null]) => ({ ...t, value }));
    if (targets === null && points.every(p => p === null)) {
        return null;
    }
    const ways = new Map(points.flatMap(p => (p === null ? [] : [[p.x, p] as const])));
    const valueOf = (x: number, k: number, share: number): number | null | undefined => { const way = ways.get(x); return way === undefined ? undefined : valueBetween(way.old[k], way.is[k], share); };
    return share => ({
        ...s,
        points: s.points.map(p => { const y = valueOf(p.x, 0, share); return y === undefined ? p : { ...p, y }; }),
        ...(interval === undefined ? {} : { interval: { ...interval, bounds: interval.bounds.map(b => {
            const [lower, upper] = [valueOf(b.x, 1, share), valueOf(b.x, 2, share)];
            return { ...b, ...(lower === undefined ? {} : { lower }), ...(upper === undefined ? {} : { upper }) };
        }) } satisfies SeriesInterval }),
        ...(target === undefined || targets === null ? {} : { target: { ...target, values: targets(share) } satisfies SeriesTarget }),
    });
}

const boundsAt = (interval: SeriesInterval | undefined): ReadonlyMap<number, IntervalBound> => new Map(interval?.bounds.map(b => [b.x, b] as const));

const isValue = (value: ChartValue | null | undefined): value is ChartValue => value !== null && value !== undefined;

// A value `share` of the way from the one to the other. Written so that of two pairs the one that is no lower at either end is no lower between them, as the low of a
// candle is of its open; `is` itself where there is none before it.
const valueBetween = (was: ChartValue | null | undefined, is: ChartValue | null | undefined, share: number): number | null =>
    (!isValue(is) ? null : !isValue(was) ? toNumber(is) : toNumber(was) * (1 - share) + toNumber(is) * share);
