// The bins of an axis of numbers (ADR-0903): what an axis divided into them takes and how a bin is said, and the
// helper a Consumer may call to count values in them, as ExChart.Engine's `Bins` does. The chart never counts: a
// Consumer calls the helper, explicitly, and hands the counts in as an Amount, and its note says the rule and the
// width. The arithmetic is the C# engine's, step for step, so both answer the same bins (tests/cases/chart/bins.json).
import { onGrid } from './bin-edges';
import { grouped, roundTrip } from './invariant-text';
import type { ChartAxis, ChartPoint, ChartSeries, ChartValue } from './model';
import { elementAt, unreachable } from './must';
import { nice } from './ticks';
import { ChartRefusedError, toNumber, writePoint } from './values';

/** What the bins are to be: their width, or about how many; neither for the width the values ask for (ADR-0903). */
export interface BinRule {
    /** How wide each bin is, in the values' units. */
    readonly width?: number;
    /** About how many bins there are to be: the width is the round one next above what so many need. */
    readonly count?: number;
}

/** The most bins a rule that names no width gives. */
const mostChosen = 200;

/** The most bins there may be, which a width given can ask for. */
export const mostBins = 1_000;

// How near an edge a value is on it, in widths: 0.3 divided by 0.1 is a hair less than 3. Far from zero a quotient of doubles is less exact than that.
const onEdge = 1e-9;
const nearEdge = (at: number): number => Math.max(onEdge, Math.min(0.01, Math.abs(at) * 1e-15));

// What a series is that does not stand in bins, or `undefined`.
function outsideBins(s: ChartSeries): string | undefined {
    switch (s.kind) {
        case 'amount':
        case 'level':
            return undefined;
        case 'rateOverInterval':
            return 'a Rate over an interval';
        case 'amountPerPeriod':
            return 'an Amount per period';
        case 'observation':
            return 'an Observation';
        case 'priceRange':
            return 'a Price Range';
        case 'change':
            return 'a Change';
        case 'distribution':
            return 'a Distribution';
        case 'span':
            return 'a Span';
        case 'profile':
            return 'a Profile';
        case 'part':
            return 'a Part';
        case 'flow':
            return 'a Flow';
        case 'stage':
            return 'a Stage';
        case 'node':
            return 'of Nodes';
        case 'task':
            // Refused with what else of an axis tasks do not take (ADR-0962).
            return undefined;
        default:
            return unreachable(s.kind);
    }
}

/** Why the axis cannot be divided into its bins, or `undefined` where it can, or has none (ADR-0903). */
export function binRefusal(axis: ChartAxis, series: readonly ChartSeries[]): string | undefined {
    const { binWidth: width } = axis;
    if (width === undefined) {
        return undefined;
    }
    if (axis.values !== 'numbers') {
        return `The axis places ${axis.values}, which are not divided into bins: only an axis of numbers has a bin width.`;
    }
    if (!(width > 0) || width === Infinity) {
        return `The axis' bins are ${roundTrip(width)} wide, which is no width.`;
    }
    if (axis.effectiveScale !== 'proportional') {
        return 'An axis divided into bins is proportional: a bin is one width of the axis\' own units.';
    }
    for (const s of series) {
        const what = outsideBins(s);
        if (what !== undefined) {
            return `'${s.name}' is ${what}, which does not stand in bins: an axis with a bin width takes Amounts, and Levels over them.`;
        }
    }
    const xs = [...new Set(series.flatMap(s => s.points.map(p => p.x)))].toSorted((a, b) => a - b);
    const close = xs.findIndex((x, i) => i > 0 && x - elementAt(xs, i - 1) < width * (1 - onEdge));
    return close < 0 ? undefined
        : `The bins about ${writePoint(axis, elementAt(xs, close - 1))} and ${writePoint(axis, elementAt(xs, close))} lie over one another: each is ${writePoint(axis, width)} wide, and a point stands in the middle of its bin.`;
}

/**
 * The bins some values were divided into (ADR-0903): their width, where the first starts and how many there are, the rule the width came from,
 * and the line that says all of it. `binsOf` makes them.
 */
export class Bins {
    readonly #width: number;
    // The first bin is the one from `#first` widths to the next.
    readonly #first: number;
    readonly #length: number;
    readonly #method: string;
    readonly #values: number;
    readonly #missing: number;

    /** Bins as `binsOf` found them. */
    private constructor(width: number, first: number, length: number, method: string, values: number, missing: number) {
        this.#width = width;
        this.#first = first;
        this.#length = length;
        this.#method = method;
        this.#values = values;
        this.#missing = missing;
    }

    /** How wide each bin is: the axis' `binWidth`. */
    get width(): number {
        return this.#width;
    }

    /** The lower edge of the first bin. */
    get from(): number {
        return onGrid(this.#first * this.#width, this.#width);
    }

    /** The upper edge of the last. */
    get to(): number {
        return onGrid((this.#first + this.#length) * this.#width, this.#width);
    }

    /** How many bins there are, those that hold nothing included. */
    get length(): number {
        return this.#length;
    }

    /** The rule the width came from: `Sturges`, `Freedman–Diaconis`, or empty where the width was given, or how many there were to be. */
    get method(): string {
        return this.#method;
    }

    /** What the bins are, in one line: how many values they were made for, their count, their width, which edge each holds and the rule. */
    get note(): string {
        const missing = this.#missing === 0 ? '' : ` ${grouped(this.#missing)}${this.#values === 0 ? '' : ' more'} ${this.#missing === 1 ? 'has' : 'have'} no value.`;
        return this.#values === 0 ? `There are no values to divide into bins.${missing}` : `${grouped(this.#values)} ${this.#values === 1 ? 'value' : 'values'} in ${grouped(this.#length)} ${this.#length === 1 ? 'bin' : 'bins'} of ${figure(this.#width)}, each from its lower edge up to its upper one${
            this.#method === '' ? '' : ` (${this.#method}, rounded up)`}.${missing}`;
    }

    /** How many of `values` each bin holds, as an Amount's points: every bin, at its middle. A value no bin holds is refused, and a missing one counted nowhere. */
    count(values: Iterable<ChartValue | null>): readonly ChartPoint[] {
        const held = Array.from({ length: this.#length }, () => 0);
        for (const v of values) {
            if (v === null) {
                continue;
            }
            const value = finite(v);
            const i = indexOf(value, this.#width) - this.#first;
            if (i < 0 || i >= held.length) {
                throw new ChartRefusedError(`${roundTrip(value)} is in none of the bins${this.#length === 0 ? '' : `, which are from ${figure(this.from)} to ${figure(this.to)}`}: make them of every value that is counted.`);
            }
            held[i] = elementAt(held, i) + 1;
        }
        return Object.freeze(held.map((y, i) => Object.freeze({ x: this.#middle(this.#first + i), y })));
    }

    /** The middle of the bin `value` is counted in, where its bar stands: `undefined` for a missing value, which is counted nowhere. */
    middleOf(value: ChartValue | null): number | undefined {
        return value === null ? undefined : this.#middle(indexOf(finite(value), this.#width));
    }

    readonly #middle = (index: number): number => onGrid((index + 0.5) * this.#width, this.#width);

    /** The bins of `values` by `rule`; none, and a width of 1 where the rule names no other, where there are no values. */
    static of(values: Iterable<ChartValue | null>, rule: BinRule = {}): Bins {
        const { width: asked, count } = rule;
        if (asked !== undefined && count !== undefined) {
            throw new TypeError('A rule gives the bins\' width or how many there are to be, not both.');
        }
        if (asked !== undefined && (!(asked > 0) || asked === Infinity)) {
            throw new TypeError(`A bin ${roundTrip(asked)} wide has no width.`);
        }
        if (count !== undefined && !(Number.isInteger(count) && count >= 1 && count <= mostBins)) {
            throw new TypeError(`${roundTrip(count)} is no number of bins; it is a whole one from 1 to ${grouped(mostBins)}.`);
        }
        const all = [...values];
        const held = all.flatMap(v => (v === null ? [] : [finite(v)])).toSorted((a, b) => a - b);
        if (held.length === 0) {
            return new Bins(asked === undefined ? 1 : asked, 0, 0, '', 0, all.length);
        }
        const [low, high] = [elementAt(held, 0), elementAt(held, held.length - 1)];
        const [width, method] = asked === undefined ? chosen(held, count) : [asked, ''];
        const first = indexOf(low, width);
        const length = indexOf(high, width) - first + 1;
        if (!(length <= mostBins)) {
            throw new ChartRefusedError(`From ${figure(low)} to ${figure(high)} there are more than ${grouped(mostBins)} bins of ${figure(width)}: give a wider one.`);
        }
        return new Bins(width, first, length, method, held.length, all.length - held.length);
    }
}

/** The bins of an axis for `values` (ADR-0903), a missing one being `null`: of the width or about the number `rule` says, or of the width the values ask for. */
export const binsOf = (values: Iterable<ChartValue | null>, rule: BinRule = {}): Bins => Bins.of(values, rule);

// A figure in a sentence: a whole number in groups of three.
const figure = (n: number): string => (Number.isInteger(n) && Math.abs(n) < 1e15 ? grouped(n) : roundTrip(n));

function finite(value: ChartValue): number {
    const n = toNumber(value);
    if (!Number.isFinite(n)) {
        throw new RangeError(`${String(value)} is in no bin; a value is finite, and a missing one is null.`);
    }
    return n;
}

// The bin `value` is in, counted in widths from zero: the one it is the lower edge of where it stands on one.
function indexOf(value: number, width: number): number {
    const at = value / width;
    const edge = Math.round(at);
    return (Math.abs(at - edge) <= nearEdge(at) ? edge : Math.floor(at)) + 0;
}

// The width for `count` bins, or the narrower of the two rules', each rounded up, and what it is called.
function chosen(sorted: readonly number[], count: number | undefined): readonly [width: number, method: string] {
    const span = elementAt(sorted, sorted.length - 1) - elementAt(sorted, 0);
    const whole = sorted.every(v => Number.isInteger(v));
    if (span === 0) {
        return [1, ''];
    }
    const round = (width: number): number => {
        const { step } = nice(0, width, 1);
        return onGrid(whole ? Math.max(1, step === 2.5 ? 5 : step) : step, step);
    };
    if (count !== undefined) {
        return [round(span / count), ''];
    }
    const sturges = span / (Math.log2(sorted.length) + 1);
    const freedman = 2 * (quantile(sorted, 0.75) - quantile(sorted, 0.25)) / Math.cbrt(sorted.length);
    const [width, method] = freedman > 0 && freedman < sturges ? [freedman, 'Freedman–Diaconis'] : [sturges, 'Sturges'];
    return [round(Math.max(width, span / mostChosen)), method];
}

// The value a share of the way up the sorted ones, between the two it stands between, as NumPy's default has it.
function quantile(sorted: readonly number[], share: number): number {
    const at = (sorted.length - 1) * share;
    const below = Math.floor(at);
    const low = elementAt(sorted, below);
    return below + 1 < sorted.length ? low + (at - below) * (elementAt(sorted, below + 1) - low) : low;
}
