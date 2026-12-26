// The indicators a Consumer may ask for along a price or a quantity (ADR-0940), as ExChart.Engine's `Indicator` is: a
// moving average, Bollinger Bands, an RSI, a MACD and the rest, each computed by one named method and handed back as the
// series, the lines and the note a chart of it takes. The chart computes none on its own: a Consumer calls this,
// explicitly, or a Chart Spec asks for one by its kind. Every average is summed afresh over its own values, so the
// answer at a position does not depend on where the data begins to be read, and both engines add in the same order.
// Held to the C# engine's by the shared cases in tests/cases/chart/indicators.json.
import { chartSeries } from './definition';
import { grouped, roundTrip } from './invariant-text';
import type { AxisScale, ChartPoint, ChartSeries, ChartSeriesOptions, IntervalBound, ReferenceLine, SeriesInterval } from './model';
import { defined, elementAt } from './must';
import { candlesOf, hasOpen, periodName, wholeBar } from './price-ranges';
import { invariantText, toNumber } from './values';

/** What an Indicator computes (ADR-0940). `periods` counts the rows of the data, or the candles where a Price Range is merged to a period. */
export type IndicatorRule =
    /** The mean of the last `periods` values: the same weight on each, a weight falling by one a value back, one highest in the middle, or a share of the way to each value. */
    | { readonly kind: 'simpleAverage' | 'weightedAverage' | 'triangularAverage' | 'exponentialAverage'; readonly periods: number }
    /** The mean of the last `periods` values, 20 by default, in a band `width` standard deviations wide on either side, 2 by default. */
    | { readonly kind: 'bollingerBands'; readonly periods?: number; readonly width?: number }
    /** The part of the moves that are rises, from 0 to 100, averaged as Wilder did; over 14 by default. */
    | { readonly kind: 'rsi'; readonly periods?: number }
    /** The `fast` exponential average less the `slow` one, 12 and 26 by default, with the average of that over `signal`, 9 by default. */
    | { readonly kind: 'macd'; readonly fast?: number; readonly slow?: number; readonly signal?: number }
    /** What a value is above the one `periods` before it, 10 by default, or how much of that one it is above it. */
    | { readonly kind: 'momentum' | 'rateOfChange'; readonly periods?: number }
    /** Where the close stands between the lowest low and the highest high of `periods`, 14 by default, from 0 to 100, averaged over `smoothed` and that over `signal`, 3 each by default. */
    | { readonly kind: 'stochastic'; readonly periods?: number; readonly smoothed?: number; readonly signal?: number }
    /** The range of a period, the gap from the close before it included, averaged as Wilder did; over 14 by default. */
    | { readonly kind: 'averageTrueRange'; readonly periods?: number }
    /** The mean price weighed by volume, added up from the start of each day, or from the first row where it never restarts. */
    | { readonly kind: 'volumeWeightedPrice'; readonly restarts?: 'daily' | 'never' }
    /** The volume of the rows that closed higher less that of those that closed lower, added up; or each row's by where its close stands in its range. */
    | { readonly kind: 'onBalanceVolume' | 'accumulationDistribution' };

/** What an {@link IndicatorRule} computes. */
export type IndicatorKind = IndicatorRule['kind'];

/** One indicator of a series (ADR-0940): what a chart of it takes, computed and named. */
export interface Indicator {
    /** Its method and what it is computed over, as a dealer writes it: `SMA 20`, `MACD 12, 26, 9`. */
    readonly name: string;
    /** Its series, to stand in the chart after the one it is of: over it, or in a panel of the indicator's name. */
    readonly series: readonly ChartSeriesOptions[];
    /** The lines its panel is read against, such as an RSI's 30 and 70; often none. */
    readonly referenceLines: readonly ReferenceLine[];
    /** How high its panel stands against the price's, by the panel's name; none for one drawn over the series. */
    readonly panelHeights: Readonly<Record<string, number>>;
    /** That its panel is proportional whatever the price's axis is, by the panel's name (ADR-0964); none for one drawn over the series. */
    readonly panelScales: Readonly<Record<string, AxisScale>>;
    /** How it was computed and where it has no value, in one line of the chart's Notes. */
    readonly note: string;
}

type Column = readonly (number | null)[];

// Where the first value of a column stands: past its end where it has none.
function begins(values: Column): number {
    const first = values.findIndex(v => v !== null);
    return first === -1 ? values.length : first;
}

/** What the kinds read, and how each number of a rule is held: its default, `undefined` where it must be said. */
interface Recipe {
    readonly bars: boolean;
    readonly volume: boolean;
    readonly numbers: Readonly<Record<string, number | undefined>>;
}

const averages: Recipe = { bars: false, volume: false, numbers: { periods: undefined } };

/** Every kind, in the order a refusal lists them. */
export const indicatorRecipes: ReadonlyMap<IndicatorKind, Recipe> = new Map<IndicatorKind, Recipe>([
    ['simpleAverage', averages], ['exponentialAverage', averages], ['weightedAverage', averages], ['triangularAverage', averages],
    ['bollingerBands', { bars: false, volume: false, numbers: { periods: 20, width: 2 } }],
    ['rsi', { bars: false, volume: false, numbers: { periods: 14 } }],
    ['macd', { bars: false, volume: false, numbers: { fast: 12, slow: 26, signal: 9 } }],
    ['momentum', { bars: false, volume: false, numbers: { periods: 10 } }],
    ['rateOfChange', { bars: false, volume: false, numbers: { periods: 10 } }],
    ['stochastic', { bars: true, volume: false, numbers: { periods: 14, smoothed: 3, signal: 3 } }],
    ['averageTrueRange', { bars: true, volume: false, numbers: { periods: 14 } }],
    ['volumeWeightedPrice', { bars: true, volume: true, numbers: {} }],
    ['onBalanceVolume', { bars: true, volume: true, numbers: {} }],
    ['accumulationDistribution', { bars: true, volume: true, numbers: {} }],
]);

/** The numbers a kind reads, each with its default, `undefined` where a rule must say it. */
export const numbersOf = (kind: IndicatorKind): Readonly<Record<string, number | undefined>> => defined(indicatorRecipes.get(kind), `the recipe of '${kind}'`).numbers;

// One row of what an indicator is computed over; a figure that is missing leaves the row with none of them.
interface Row {
    readonly x: number;
    readonly close: number | null;
    readonly high: number | null;
    readonly low: number | null;
    readonly volume: number | null;
}

/**
 * The indicator `rule` asks for of `of`, a Level, an Amount or a Price Range: its series, its lines and its note. It has no value until as many values as it
 * is computed over stand in a row, and begins again after one that is missing; it is never computed over fewer.
 */
export function indicatorOf(of: ChartSeriesOptions | ChartSeries, rule: IndicatorRule): Indicator {
    const source = chartSeries(of);
    const refusal = indicatorRefusal(source, rule);
    if (refusal !== undefined) {
        throw new TypeError(refusal);
    }
    return new Computing(source, rowsOf(source)).run(rule);
}

/** Why `rule` cannot be computed of `of`, or `undefined`. */
export function indicatorRefusal(of: ChartSeries, rule: IndicatorRule): string | undefined {
    const recipe = indicatorRecipes.get(rule.kind);
    if (recipe === undefined) {
        return `'${rule.kind}' is no indicator; it is one of ${[...indicatorRecipes.keys()].join(', ')}.`;
    }
    if (of.kind !== 'level' && of.kind !== 'amount' && of.kind !== 'priceRange') {
        return `'${of.name}' is a series an indicator is not computed along: it is of a Level, an Amount or a Price Range.`;
    }
    if (of.stack !== undefined) {
        return `'${of.name}' stands in the stack '${of.stack}', where a line along it alone would be read against the others: take it out of the stack, or hand in the total as a series.`;
    }
    if (of.sampler !== undefined || of.thinned.length > 0) {
        return `'${of.name}' does not hold its values whole, and an indicator is computed over every one: hand it in as points.`;
    }
    if (recipe.bars && of.kind !== 'priceRange') {
        return `'${rule.kind}' reads the highs, the lows${recipe.volume ? ', the closes and the volumes' : ' and the closes'} of a Price Range, and '${of.name}' has one value at a position.`;
    }
    if (recipe.volume && of.bars.length > 0 && of.bars.every(b => b.volume === undefined || b.volume === null)) {
        return `'${rule.kind}' reads the volumes of a Price Range, and '${of.name}' has none.`;
    }
    const at = new Set<number>();
    for (const { x } of of.points) {
        if (at.has(x)) {
            return `'${of.name}' has two values at ${roundTrip(x)}, and an indicator is computed along one a position.`;
        }
        at.add(x);
    }
    const said = new Map<string, unknown>(Object.entries(rule));
    for (const [name, value] of Object.entries(recipe.numbers)) {
        const number = said.get(name) === undefined ? value : said.get(name);
        if (name === 'width' ? !(typeof number === 'number' && Number.isFinite(number) && number > 0) : !(typeof number === 'number' && Number.isInteger(number) && number >= least(rule.kind, name) && number <= mostPeriods)) {
            return number === undefined ? `'${rule.kind}' says over how many ${name} it is computed.`
                : `${typeof number === 'number' || typeof number === 'string' ? String(number) : 'What is given'} is no ${name} of '${rule.kind}': it is a ${name === 'width' ? 'number above 0' : `whole number from ${String(least(rule.kind, name))} to ${grouped(mostPeriods)}`}.`;
        }
    }
    if (rule.kind === 'macd') {
        const { fast = 12, slow = 26 } = rule;
        if (fast >= slow) {
            return `'macd' is a faster average less a slower one, and ${String(fast)} is no fewer than ${String(slow)}.`;
        }
    }
    if (rule.kind === 'volumeWeightedPrice' && rule.restarts !== 'never' && of.bars.length > 0 && of.bars.every(b => Number.isInteger(b.x))) {
        return `'${of.name}' has a row a day, over which a price weighed by volume that begins again each day is the row's own: let it never restart, or hand in the rows within the days.`;
    }
    return undefined;
}

// No chart is read against an average of more, and each value is added up again at every position.
const mostPeriods = 10_000;

// One value is its own average, and has no spread: only what is averaged a second time may be over one.
const least = (kind: IndicatorKind, name: string): number => (name === 'smoothed' || name === 'signal' || kind === 'momentum' || kind === 'rateOfChange' ? 1 : 2);

// What an indicator is computed over, in order: the rows of the data, or the candles a Price Range is merged to, each at its last row.
function rowsOf(of: ChartSeries): readonly Row[] {
    if (of.kind !== 'priceRange') {
        return of.points.toSorted((a, b) => a.x - b.x).map(p => ({ x: p.x, close: p.y === null ? null : toNumber(p.y), high: null, low: null, volume: null }));
    }
    if (of.mergeTo !== undefined && of.mergeTo !== 'row') {
        return candlesOf(of, -Infinity, Infinity, of.mergeTo).map(c => ({ x: c.to, close: c.close, high: c.high, low: c.low, volume: c.volume }));
    }
    const open = hasOpen(of.bars);
    return of.bars.map(b => {
        const { high, low, close, volume } = b;
        return high === null || low === null || close === null || !wholeBar(b, open) ? { x: b.x, close: null, high: null, low: null, volume: null }
            : { x: b.x, close: toNumber(close), high: toNumber(high), low: toNumber(low), volume: volume === undefined || volume === null ? null : toNumber(volume) };
    });
}

class Computing {
    readonly #of: ChartSeries;
    readonly #rows: readonly Row[];
    readonly #closes: Column;
    // What the note calls the values, and what a price of the indicator is written with.
    readonly #values: string;
    readonly #written: Pick<ChartSeriesOptions, 'format' | 'formatCode'>;

    constructor(of: ChartSeries, rows: readonly Row[]) {
        this.#of = of;
        this.#rows = rows;
        this.#closes = rows.map(r => r.close);
        const merged = of.mergeTo === undefined || of.mergeTo === 'row' ? '' : `${periodName(of.mergeTo).toLowerCase()} `;
        this.#values = of.kind === 'priceRange' ? `${merged}closes` : 'values';
        this.#written = of.format !== undefined ? { format: of.format } : { formatCode: of.formatCode === undefined ? placesCode(of) : of.formatCode };
    }

    run(rule: IndicatorRule): Indicator {
        const values = this.#values;
        switch (rule.kind) {
            case 'simpleAverage':
            case 'weightedAverage':
            case 'triangularAverage':
            case 'exponentialAverage': {
                const n = rule.periods;
                const [short, points, how] = this.#average(rule.kind, n);
                const name = `${short} ${String(n)}`;
                return this.#over(name, `${short.toLowerCase()}-${String(n)}`, points, how, n);
            }
            case 'bollingerBands': {
                const { periods: n = 20, width = 2 } = rule;
                const [name, said] = [`Bollinger ${String(n)}, ${roundTrip(width)}`, roundTrip(width)];
                const middle = weighed(this.#closes, evenly(n));
                const spread = windowed(this.#closes, n, held => {
                    const mean = held.reduce((sum, v) => sum + v, 0) / n;
                    return Math.sqrt(held.reduce((sum, v) => sum + (v - mean) * (v - mean), 0) / n);
                });
                const [lower, upper] = [both(middle, spread, (mean, deviation) => mean - width * deviation), both(middle, spread, (mean, deviation) => mean + width * deviation)];
                const bounds = this.#rows.map((r, i): IntervalBound => ({ x: r.x, lower: elementAt(lower, i), upper: elementAt(upper, i) })).slice(begins(middle));
                return this.#over(name, `bollinger-${String(n)}-${said}`, middle,
                    `is the mean of the last ${String(n)} ${values}, in a band ${said} standard deviations of the same ${String(n)}, divided by ${String(n)}, on either side`, n,
                    { interval: { meaning: `±${said}σ`, bounds, style: 'band' } });
            }
            case 'rsi': {
                const { periods: n = 14 } = rule;
                const moves = both(this.#closes, earlier(this.#closes, 1), (value, before) => value - before);
                const rises = begun(moves.map(m => (m === null ? null : Math.max(m, 0))), n, wilder(n));
                const falls = begun(moves.map(m => (m === null ? null : Math.max(-m, 0))), n, wilder(n));
                const name = `RSI ${String(n)}`;
                return this.#apart(name, [{ key: `rsi-${String(n)}`, name, values: both(rises, falls, (rise, fall) => (rise + fall === 0 ? null : 100 * rise / (rise + fall))), ...outOf100 }],
                    `is the part of the moves between ${values} that are rises, from 0 to 100, each side averaged over ${String(n)} as Wilder did`, n + 1,
                    { referenceLines: levels(name, 30, 70), still: 'the values do not move' });
            }
            case 'macd': {
                const { fast = 12, slow = 26, signal = 9 } = rule;
                const line = both(begun(this.#closes, fast, exponential(fast)), begun(this.#closes, slow, exponential(slow)), (quick, late) => quick - late);
                const averaged = begun(line, signal, exponential(signal));
                const numbers = [fast, slow, signal].map(String);
                const [name, key] = [`MACD ${numbers.join(', ')}`, `macd-${numbers.join('-')}`];
                return this.#apart(name, [
                    { key, name, values: line },
                    { key: `${key}-signal`, name: `Signal ${String(signal)}`, values: averaged },
                    { key: `${key}-difference`, name: 'MACD less signal', values: both(line, averaged, (value, mean) => value - mean), kind: 'amount' },
                ], `is EMA ${String(fast)} less EMA ${String(slow)} of the ${values}, its signal EMA ${String(signal)} of that, and its bars the one less the other; each EMA is begun at the mean of its first values`, slow);
            }
            case 'momentum': {
                const { periods: n = 10 } = rule;
                const name = `Momentum ${String(n)}`;
                return this.#apart(name, [{ key: `momentum-${String(n)}`, name, values: both(this.#closes, earlier(this.#closes, n), (value, before) => value - before) }],
                    `is each of the ${values} less the one ${String(n)} before it`, n + 1);
            }
            case 'rateOfChange': {
                const { periods: n = 10 } = rule;
                const [name, before] = [`ROC ${String(n)}`, earlier(this.#closes, n)];
                // A change from zero or from below it is no part of it that a reader would read the right way round.
                const none = both(this.#closes, before, (_, from) => (from > 0 ? null : from)).filter(v => v !== null).length;
                return this.#apart(name, [{ key: `roc-${String(n)}`, name, values: both(this.#closes, before, (value, from) => (from > 0 ? (value - from) / from : null)), formatCode: '0.0%' }],
                    `is the change of each of the ${values} from the one ${String(n)} before it, as a part of that one${none === 0 ? '' : `, and has no value at ${grouped(none)}, where that is not above zero`}`, n + 1,
                    { still: 'the values it is measured from are not above zero' });
            }
            case 'stochastic': {
                const { periods: n = 14, smoothed = 3, signal = 3 } = rule;
                const lowest = windowed(this.#rows.map(r => r.low), n, held => Math.min(...held));
                const range = both(windowed(this.#rows.map(r => r.high), n, held => Math.max(...held)), lowest, (high, low) => (high === low ? null : high - low));
                const k = weighed(both(both(this.#closes, lowest, (value, low) => value - low), range, (above, whole) => 100 * above / whole), evenly(smoothed));
                const numbers = [n, smoothed, signal].map(String);
                const [name, key] = [`Stochastic ${numbers.join(', ')}`, `stochastic-${numbers.join('-')}`];
                return this.#apart(name, [
                    { key, name: `%K ${String(n)}, ${String(smoothed)}`, values: k, ...outOf100 },
                    { key: `${key}-signal`, name: `%D ${String(signal)}`, values: weighed(k, evenly(signal)), ...outOf100 },
                ], `is where the close stands between the lowest low and the highest high of the last ${String(n)} ${this.#candles()}, from 0 to 100, averaged over ${String(smoothed)} (%K), and that over ${String(signal)} (%D)`,
                n + smoothed - 1, { referenceLines: levels(name, 20, 80), still: 'the prices do not move' });
            }
            case 'averageTrueRange': {
                const { periods: n = 14 } = rule;
                const before = earlier(this.#closes, 1);
                const ranges = this.#rows.map(({ high, low }, i) => {
                    const close = elementAt(before, i);
                    return high === null || low === null ? null : close === null ? high - low : Math.max(high - low, Math.abs(high - close), Math.abs(low - close));
                });
                const name = `ATR ${String(n)}`;
                return this.#apart(name, [{ key: `atr-${String(n)}`, name, values: begun(ranges, n, wilder(n)), fromZero: false }],
                    `is the range of each of the ${this.#candles()}, the gap from the close before it included, averaged over ${String(n)} as Wilder did`, n);
            }
            case 'volumeWeightedPrice': {
                const { restarts = 'daily' } = rule;
                let [traded, volume, day, lost] = [0, 0, Number.NaN, false];
                const prices = this.#rows.map(({ x, high, low, close, volume: v }) => {
                    if (restarts === 'daily' && Math.floor(x) !== day) {
                        [traded, volume, day, lost] = [0, 0, Math.floor(x), false];
                    }
                    if (high === null || low === null || close === null || v === null) {
                        lost = true;
                    } else {
                        traded += (high + low + close) / 3 * v;
                        volume += v;
                    }
                    return lost || volume === 0 ? null : traded / volume;
                });
                return this.#over(restarts === 'daily' ? 'VWAP' : 'Anchored VWAP', restarts === 'daily' ? 'vwap' : 'vwap-anchored', prices,
                    `is the mean of high, low and close weighed by volume, added up from ${restarts === 'daily' ? 'the start of each day' : 'the first row'}`, 0, { addsUp: true });
            }
            case 'onBalanceVolume': {
                const before = earlier(this.#closes, 1);
                return this.#addedUp('OBV', 'obv', ({ close, volume }, i) => {
                    const from = i === 0 ? close : elementAt(before, i);
                    return close === null || from === null || volume === null ? null : close > from ? volume : close < from ? -volume : 0;
                }, 'adds the volume where the close is above the one before it and takes it off where it is below, from 0 at the first row');
            }
            case 'accumulationDistribution':
                return this.#addedUp('A/D', 'ad', ({ high, low, close, volume }) =>
                    (high === null || low === null || close === null || volume === null ? null : high === low ? 0 : (close - low - (high - close)) / (high - low) * volume),
                'adds each row\'s volume by where its close stands in its range, from all of it at the high to all of it taken off at the low');
            default: throw new Error(`Internal: ${String(rule satisfies never)} is not an indicator.`);
        }
    }

    // What each row adds, added up along the axis until a row that lacks a figure.
    #addedUp(name: string, key: string, of: (row: Row, i: number) => number | null, how: string): Indicator {
        let sum: number | null = 0;
        const values = this.#rows.map((row, i) => {
            const more = of(row, i);
            sum = sum === null || more === null ? null : sum + more;
            return sum;
        });
        return this.#apart(name, [{ key, name, values, formatCode: '#,##0', fromZero: false }], how, 0, { addsUp: true });
    }

    #average(kind: 'simpleAverage' | 'weightedAverage' | 'triangularAverage' | 'exponentialAverage', n: number): readonly [short: string, values: Column, how: string] {
        const last = `is the mean of the last ${String(n)} ${this.#values}`;
        switch (kind) {
            case 'simpleAverage':
                return ['SMA', weighed(this.#closes, evenly(n)), last];
            case 'weightedAverage':
                return ['WMA', weighed(this.#closes, Array.from({ length: n }, (_, i) => i + 1)), `${last}, the latest weighed ${String(n)} times and the earliest once`];
            case 'triangularAverage':
                return ['TMA', weighed(this.#closes, Array.from({ length: n }, (_, i) => Math.min(i + 1, n - i))), `${last}, the middle weighed most and the ends once`];
            case 'exponentialAverage':
                return ['EMA', begun(this.#closes, n, exponential(n)), `goes 2/${String(n + 1)} of the way from itself to each of the ${this.#values}, begun at the mean of the first ${String(n)}`];
            default: throw new Error(`Internal: ${String(kind satisfies never)} is not an average.`);
        }
    }

    #candles(): string {
        return this.#of.mergeTo === undefined || this.#of.mergeTo === 'row' ? 'rows' : `${periodName(this.#of.mergeTo).toLowerCase()} candles`;
    }

    // A line on the axis the series is read on.
    #over(name: string, key: string, values: Column, how: string, needs: number, { addsUp = false, ...look }: { readonly addsUp?: boolean; readonly interval?: SeriesInterval } = {}): Indicator {
        const { panel, axis, kind, fromZero, reachesZero } = this.#of;
        return {
            name, referenceLines: [], panelHeights: {}, panelScales: {}, note: this.#note(name, how, values, needs, 'the first row lacks a figure', addsUp),
            series: [{ ...this.#line({ key, name, values }), panel, axis, fromZero: kind === 'priceRange' ? fromZero === true : reachesZero, ...look }],
        };
    }

    // Lines, and bars, in a panel of the indicator's own.
    #apart(name: string, parts: readonly [Part, ...Part[]], how: string, needs: number,
        { referenceLines = [], still = 'the first row lacks a figure', addsUp = false }: { readonly referenceLines?: readonly ReferenceLine[]; readonly still?: string; readonly addsUp?: boolean } = {}): Indicator {
        return {
            name, referenceLines, panelHeights: { [name]: panelHeight }, panelScales: { [name]: 'proportional' }, note: this.#note(name, how, parts[0].values, needs, still, addsUp),
            series: parts.map(part => ({ ...this.#line(part), panel: name })),
        };
    }

    #line({ key, name, values, ...look }: Part): ChartSeriesOptions {
        // What is computed from a forecast is one too (ADR-0812).
        const { id, forecasts } = this.#of;
        // What it needs before its first value is no gap in it, so its points begin there.
        return {
            id: `${id}/${key}`, name, kind: 'level', points: this.#rows.map((r, i): ChartPoint => ({ x: r.x, y: elementAt(values, i) })).slice(begins(values)),
            ...(forecasts.length === 0 ? {} : { forecasts }), ...(look.formatCode === undefined ? this.#written : {}), ...look,
        };
    }

    // What it is, and where it has no value: `needs` is how many values in a row it is computed over, and `still` why there is none where they are there.
    #note(name: string, how: string, values: Column, needs: number, still: string, addsUp: boolean): string {
        if (values.every(v => v === null)) {
            const held = longest(this.#closes);
            return held >= Math.max(needs, 1) ? `${name} has no value: ${still}.`
                : `${name} has no value: it needs ${grouped(Math.max(needs, 1))} ${this.#values} in a row, and there ${held === 1 ? 'is' : 'are'} ${grouped(held)}.`;
        }
        const lacking = this.#rows.filter(r => r.close === null || (addsUp && r.volume === null)).length;
        return `${name} ${how}.${lacking === 0 ? '' : ` ${grouped(lacking)} ${lacking === 1 ? 'row lacks' : 'rows lack'} a figure, and ${addsUp ? 'nothing is added up after one' : 'it begins again after one'}.`}`;
    }
}

// One line of an indicator, or its bars, and how it is looked at where that is not the series' own.
interface Part {
    readonly key: string;
    readonly name: string;
    readonly values: Column;
    readonly kind?: 'amount';
    readonly formatCode?: string;
    readonly fromZero?: boolean;
}

// A price is read before what is computed from it, so its panel stands twice as high.
const panelHeight = 0.5;

const outOf100 = { formatCode: '0.0', fromZero: false };

const levels = (panel: string, low: number, high: number): readonly ReferenceLine[] => [{ name: 'Overbought', at: high, panel }, { name: 'Oversold', at: low, panel }];

const evenly = (n: number): readonly number[] => Array.from({ length: n }, () => 1);

const exponential = (n: number) => (before: number, value: number): number => before + 2 / (n + 1) * (value - before);

const wilder = (n: number) => (before: number, value: number): number => (before * (n - 1) + value) / n;

// What `of` makes of two columns' values where both are there.
const both = (a: Column, b: Column, of: (a: number, b: number) => number | null): Column =>
    a.map((v, i) => { const w = elementAt(b, i); return v === null || w === null ? null : of(v, w); });

// The value `n` before each, where none between them is missing.
const earlier = (values: Column, n: number): Column => windowed(values, n + 1, held => elementAt(held, 0));

// What `of` makes of the last `n` values at each position, where all of them are there.
function windowed(values: Column, n: number, of: (held: readonly number[]) => number): Column {
    let run: number[] = [];
    return values.map(v => {
        if (v === null) {
            run = [];
            return null;
        }
        run.push(v);
        if (run.length > n) {
            run.shift();
        }
        return run.length < n ? null : of(run);
    });
}

function weighed(values: Column, weights: readonly number[]): Column {
    const whole = weights.reduce((a, b) => a + b, 0);
    return windowed(values, weights.length, held => held.reduce((sum, v, i) => sum + v * elementAt(weights, i), 0) / whole);
}

// An average each value moves on from where it was, begun at the mean of the first `n` in a row.
function begun(values: Column, n: number, next: (before: number, value: number) => number): Column {
    let [held, sum, average] = [0, 0, 0];
    return values.map(v => {
        if (v === null) {
            [held, sum] = [0, 0];
            return null;
        }
        held++;
        if (held <= n) {
            sum += v;
            average = sum / n;
        } else {
            average = next(average, v);
        }
        return held < n ? null : average;
    });
}

function longest(values: Column): number {
    let [most, run] = [0, 0];
    for (const v of values) {
        run = v === null ? 0 : run + 1;
        most = Math.max(most, run);
    }
    return most;
}

/** The code a price computed from a series is written with where the series says none: as many decimals as its values show, and two at least. */
export function placesCode(of: ChartSeries): string {
    const values = of.kind === 'priceRange' ? of.bars.flatMap(b => [b.high, b.low, b.close]) : of.points.map(p => p.y);
    let places = 2;
    for (const value of values) {
        const text = value === null ? '' : invariantText(value);
        const point = text.indexOf('.');
        places = Math.max(places, text.includes('E') ? 8 : point < 0 ? 0 : Math.min(8, text.length - 1 - point));
    }
    return `#,##0.${'0'.repeat(places)}`;
}
