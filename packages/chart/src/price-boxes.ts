// Prices in whole boxes (ADR-0943): how many a price holds, counted exactly in the decimals it was handed in with, what a Price Range drawn in
// them may not be, and how many places along the axis each of its runs takes. The same arithmetic as ExChart.Engine's `PriceBoxes`.
import { roundTrip } from './invariant-text';
import type { ChartAxis, ChartSeries, ChartValue, PriceBar } from './model';
import { differenceOf } from './spans';
import { invariantText, toNumber, writePosition } from './values';

// A value as a whole number of the last decimal of it.
interface Digits {
    readonly whole: bigint;
    readonly places: number;
}

const written = /^(-?\d+)(?:\.(\d+))?(?:E([+-]\d+))?$/u;

function digitsOf(value: ChartValue): Digits {
    if (typeof value === 'bigint') {
        return { whole: value, places: 0 };
    }
    const text = roundTrip(value);
    const match = written.exec(text);
    const [, before, after, exponent] = match === null ? [] : match;
    if (before === undefined) {
        throw new Error(`Internal: ${text} is not a number as it is written.`);
    }
    const fraction = after === undefined ? '' : after;
    const places = fraction.length - (exponent === undefined ? 0 : Number(exponent));
    const whole = BigInt(before + fraction);
    return places >= 0 ? { whole, places } : { whole: whole * 10n ** BigInt(-places), places: 0 };
}

/** The boxes of one size, on whose multiples prices are counted. */
export class Boxes {
    readonly #size: ChartValue;
    readonly #digits: Digits;

    constructor(size: ChartValue) {
        this.#size = size;
        this.#digits = digitsOf(size);
    }

    /** The last multiple at or below a price. */
    below(price: ChartValue): number {
        const [a, b] = this.#over(price);
        return Number(floorOf(a, b));
    }

    /** The first multiple at or above a price. */
    above(price: ChartValue): number {
        const [a, b] = this.#over(price);
        return Number(-floorOf(-a, b));
    }

    /** The multiple nearest a price; the higher of two that are as near. */
    nearest(price: ChartValue): number {
        const [a, b] = this.#over(price);
        return Number(floorOf(2n * a + b, 2n * b));
    }

    /** The price at a multiple. */
    at(count: number): ChartValue {
        const { whole, places } = this.#digits;
        const price = whole * BigInt(count);
        return typeof this.#size === 'bigint' ? price : Number(`${String(price)}E-${String(places)}`);
    }

    // A price and the box in the last decimal of either.
    #over(price: ChartValue): readonly [bigint, bigint] {
        const [p, box] = [digitsOf(price), this.#digits];
        const places = Math.max(p.places, box.places);
        return [p.whole * 10n ** BigInt(places - p.places), box.whole * 10n ** BigInt(places - box.places)];
    }
}

function floorOf(a: bigint, b: bigint): bigint {
    const whole = a / b;
    return a % b !== 0n && a < 0n ? whole - 1n : whole;
}

// The least runs of boxes a row may be, and what stands in the way of one.
function rowRefusal(s: ChartSeries, axis: ChartAxis, size: ChartValue, bar: PriceBar): string | undefined {
    const row = `'${s.name}', the row of ${writePosition(axis, bar.x)}`;
    const { open, high, low, close } = bar;
    if (open === null || high === null || low === null || close === null) {
        return `${row}: a run of boxes has an open, a high, a low and a close, and this one lacks a figure.`;
    }
    if (bar.volume !== undefined && bar.volume !== null) {
        return `${row}: a run of boxes has no volume to draw, since a box is not a stretch of time.`;
    }
    const [from, to] = [toNumber(open), toNumber(close)];
    if (from === to) {
        return `${row}: a run of boxes from ${invariantText(open)} to ${invariantText(close)} goes neither up nor down.`;
    }
    if (toNumber(high) !== Math.max(from, to) || toNumber(low) !== Math.min(from, to)) {
        return `${row}: a run of boxes reaches no further than its open and its close, and this one from ${invariantText(low)} to ${invariantText(high)}.`;
    }
    // A run need not stand on multiples itself.
    const [boxes, long] = [new Boxes(size), differenceOf(open, close)];
    return boxes.below(long) === boxes.above(long) ? undefined
        : `${row}: from ${invariantText(open)} to ${invariantText(close)} is no whole number of boxes of ${invariantText(size)}.`;
}

/** Why a chart's prices cannot be drawn in boxes, or `undefined` where none are or they can (ADR-0943). */
export function boxesRefusal(axis: ChartAxis, series: readonly ChartSeries[]): string | undefined {
    for (const s of series) {
        if (s.inBoxes === undefined) {
            continue;
        }
        const { size } = s.inBoxes;
        if (s.kind !== 'priceRange') {
            return `'${s.name}' is drawn in boxes, which the rows of a Price Range are.`;
        }
        if (!(toNumber(size) > 0)) {
            return `'${s.name}' is drawn in boxes of ${invariantText(size)}: a box is above zero.`;
        }
        if (!axis.packed) {
            return `'${s.name}' is drawn in boxes, which are no stretches of time: they stand on a packed axis.`;
        }
        if (s.mergeTo !== undefined) {
            return `'${s.name}' is drawn in boxes, and fixes a candle period: boxes do not merge.`;
        }
        const other = series.find(o => o !== s && o.kind === 'priceRange');
        if (other !== undefined) {
            return `'${s.name}' is drawn in boxes, and '${other.name}' beside it is a Price Range too: each would want places of its own along the axis.`;
        }
        for (const bar of s.bars) {
            const refusal = rowRefusal(s, axis, size, bar);
            if (refusal !== undefined) {
                return refusal;
            }
        }
    }
    return undefined;
}

/** How many boxes a run goes, whichever way. */
export function boxesIn(size: ChartValue, open: number, close: number): number {
    return Math.round(Math.abs(close - open) / toNumber(size));
}

/** How many places along the axis each position takes (ADR-0943): one for each brick of its run, and one for any other. */
export function placesTaken(series: readonly ChartSeries[]): (position: number) => number {
    const bricks = series.find(s => s.inBoxes?.as === 'bricks');
    if (bricks?.inBoxes === undefined) {
        return () => 1;
    }
    const known = taken.get(bricks);
    if (known !== undefined) {
        return known;
    }
    const { size } = bricks.inBoxes;
    const runs = new Map(bricks.bars.flatMap(b => (b.open === null || b.close === null ? [] : [[b.x, boxesIn(size, toNumber(b.open), toNumber(b.close))] as const])));
    const places = (position: number): number => {
        const run = runs.get(position);
        return run === undefined ? 1 : run;
    };
    taken.set(bricks, places);
    return places;
}

const taken = new WeakMap<ChartSeries, (position: number) => number>();

/** The categories in range, in order, each with the places it takes along the axis: one, or one for each of its bricks. */
export class Slots {
    /** The positions, in order. */
    readonly positions: readonly number[];
    /** How many places they take together. */
    readonly places: number;
    readonly #rooms: ReadonlyMap<number, readonly [from: number, to: number]>;

    constructor(positions: readonly number[], placesAt: (position: number) => number) {
        const rooms = new Map<number, readonly [number, number]>();
        let places = 0;
        for (const x of positions) {
            if (rooms.has(x)) {
                throw new Error(`Internal: the position ${String(x)} is named twice.`);
            }
            const to = places + placesAt(x);
            rooms.set(x, [places, to]);
            places = to;
        }
        this.positions = Object.freeze([...positions]);
        this.places = places;
        this.#rooms = rooms;
    }

    /** How many places a position takes; none for one that is not among them. */
    widthOf(position: number): number {
        const [from, to] = this.#rooms.get(position) ?? [0, 0];
        return to - from;
    }

    /** From where to where a position stands, in places from the first; `undefined` for one that is not among them. */
    roomOf(position: number): readonly [from: number, to: number] | undefined {
        return this.#rooms.get(position);
    }
}
