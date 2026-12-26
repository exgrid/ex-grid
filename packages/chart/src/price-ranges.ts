// A Price Range's candles (ADR-0300, ADR-0302): its rows, and those rows merged into the market's own
// periods where the plot cannot hold one a row.
import { atMoment, dateOf, dayNumber, dayOfWeek, millisecondsOf, momentOf, msPerDay, wholeDay } from './day-numbers';
import type { CandlePeriod, ChartAxis, ChartSeries, PriceBar } from './model';
import { defined, elementAt } from './must';
import { percentTwoPlaces } from './invariant-text';
import { greatest, least } from './numbers';
import { toNumber, writePosition, writeValue } from './values';

/** A candle as drawn, in the data's units: one row, or a merged candle standing for several (ADR-0302). */
export interface DrawnCandle {
    /** The first position it stands for. */
    readonly from: number;
    /** The last. */
    readonly to: number;
    /** Where it is centred. */
    readonly x: number;
    /** Its open, or `null` for a High-Low-Close bar. */
    readonly open: number | null;
    /** Its high. */
    readonly high: number;
    /** Its low. */
    readonly low: number;
    /** Its close. */
    readonly close: number;
    /** Its volume, or `null`. */
    readonly volume: number | null;
    /** How many rows it stands for. */
    readonly rows: number;
    /** Its close above its own open, drawn hollow (ADR-0300). */
    readonly rising: boolean;
    /** Its close equal to its own open, drawn as one horizontal line. */
    readonly unchanged: boolean;
}

const minute = 60_000;

/** The market's periods, finest first, each with its name as the title and the Notes say it, and its length in milliseconds, the longest where it varies. */
const periods: Readonly<Record<Exclude<CandlePeriod, 'row'>, { readonly name: string; readonly length: number }>> = {
    minute: { name: '1-minute', length: minute },
    fiveMinutes: { name: '5-minute', length: 5 * minute },
    fifteenMinutes: { name: '15-minute', length: 15 * minute },
    halfHour: { name: '30-minute', length: 30 * minute },
    hour: { name: 'Hourly', length: 60 * minute },
    fourHours: { name: '4-hour', length: 240 * minute },
    day: { name: 'Daily', length: msPerDay },
    week: { name: 'Weekly', length: 7 * msPerDay },
    month: { name: 'Monthly', length: 31 * msPerDay },
    quarter: { name: 'Quarterly', length: 92 * msPerDay },
    year: { name: 'Yearly', length: 366 * msPerDay },
};

/** How a series' rows stand in time, in milliseconds: when its day opens, how near its nearest rows are, and the greatest step they all stand on. */
interface RowClock {
    readonly open: number;
    readonly nearest: number;
    readonly step: number;
}

const clocks = new WeakMap<ChartSeries, RowClock>();

// A day opens at the earliest time of day any row has, to the quarter of an hour: 09:30 in New York, 09:15 in Mumbai, midnight where the market
// never closes. The rows are the whole series', so narrowing the range moves no candle's edges.
function rowClockOf(series: ChartSeries): RowClock {
    const known = clocks.get(series);
    if (known !== undefined) {
        return known;
    }
    const withOpen = hasOpen(series.bars);
    let open = msPerDay;
    let nearest = 0;
    let step = 0;
    let before: number | undefined;
    for (const b of series.bars) {
        if (!wholeBar(b, withOpen)) {
            continue;
        }
        const at = millisecondsOf(b.x);
        open = Math.min(open, momentOf(b.x).ms);
        if (before !== undefined && at > before) {
            nearest = nearest === 0 ? at - before : Math.min(nearest, at - before);
            step = commonStep(step, at - before);
        }
        before = at;
    }
    const clock = Object.freeze({ open: Math.floor(open / (15 * minute)) * 15 * minute, nearest, step });
    clocks.set(series, clock);
    return clock;
}

function commonStep(a: number, b: number): number {
    return b === 0 ? a : commonStep(b, a % b);
}

/**
 * Whether a series' rows make candles of a period (ADR-0302): it is no shorter than what lies between them, and one within the day is whole rows
 * long, since two rows of ten minutes and then one are no candles of a quarter of an hour.
 */
export function makes(series: ChartSeries, period: CandlePeriod): boolean {
    if (period === 'row') {
        return true;
    }
    const { nearest, step } = rowClockOf(series);
    const { length } = periods[period];
    return length >= nearest && (length >= msPerDay || step === 0 || length % step === 0);
}

/** How far apart a series' nearest rows are, as the Notes say it: `10 minutes`. */
export function rowsApart(series: ChartSeries): string {
    const { nearest } = rowClockOf(series);
    const units: readonly (readonly [length: number, name: string])[] = [[msPerDay, 'day'], [60 * minute, 'hour'], [minute, 'minute'], [1_000, 'second'], [1, 'millisecond']];
    const [length, name] = defined(units.find(([l]) => nearest % l === 0), 'a unit of a whole number of milliseconds');
    const count = nearest / length;
    return `${String(count)} ${name}${count === 1 ? '' : 's'}`;
}

/** The start of the period a position of a series falls in: the row itself, the period's first moment in its day, or its first day. */
export function periodStart(series: ChartSeries, x: number, period: CandlePeriod): number {
    if (period === 'row') {
        return x;
    }
    const { length } = periods[period];
    if (length < msPerDay) {
        const { day, ms } = momentOf(x);
        const { open } = rowClockOf(series);
        return atMoment(day, open + Math.floor((ms - open) / length) * length);
    }
    const day = wholeDay(momentOf(x).day);
    if (period === 'week') {
        return day - ((dayOfWeek(day) + 6) % 7);
    }
    const { year, month } = dateOf(day);
    if (period === 'month') {
        return dayNumber(year, month, 1);
    }
    if (period === 'quarter') {
        return dayNumber(year, Math.floor((month - 1) / 3) * 3 + 1, 1);
    }
    return period === 'year' ? dayNumber(year, 1, 1) : day;
}

/** A period's name, as the title and the Notes say it. */
export function periodName(period: Exclude<CandlePeriod, 'row'>): string {
    return periods[period].name;
}

/** The periods candles merge into, finest first, after a candle a row. */
export const candlePeriods: readonly CandlePeriod[] = Object.freeze([
    'row', 'minute', 'fiveMinutes', 'fifteenMinutes', 'halfHour', 'hour', 'fourHours', 'day', 'week', 'month', 'quarter', 'year',
]);

/** Whether a row makes a candle: all four values present, or three where the series has no open at all. */
export function wholeBar(bar: PriceBar, withOpen: boolean): boolean {
    return bar.high !== null && bar.low !== null && bar.close !== null && (!withOpen || bar.open !== null);
}

/** Whether any row has an open: a series with none is drawn as High-Low-Close bars. */
export function hasOpen(bars: readonly PriceBar[]): boolean {
    return bars.some(b => b.open !== null);
}

/** How many candles of `period` the rows between `from` and `to` make, counted no further than `most`. */
export function countCandles(series: ChartSeries, from: number, to: number, period: CandlePeriod, most: number): number {
    const open = hasOpen(series.bars);
    let count = 0;
    let last: number | undefined;
    for (const b of series.bars) {
        if (b.x >= from && b.x <= to && wholeBar(b, open)) {
            const start = periodStart(series, b.x, period);
            if (start !== last) {
                count++;
                last = start;
                if (count >= most) {
                    break;
                }
            }
        }
    }
    return count;
}

/** The candles of the rows between `from` and `to`, one a row or merged into `period`. */
export function candlesOf(series: ChartSeries, from: number, to: number, period: CandlePeriod): DrawnCandle[] {
    const open = hasOpen(series.bars);
    const groups = new Map<number, PriceBar[]>();
    for (const b of series.bars) {
        if (b.x >= from && b.x <= to && wholeBar(b, open)) {
            const key = periodStart(series, b.x, period);
            const group = groups.get(key);
            if (group === undefined) {
                groups.set(key, [b]);
            } else {
                group.push(b);
            }
        }
    }
    const candles: DrawnCandle[] = [];
    for (const bars of groups.values()) {
        const first = elementAt(bars, 0);
        const last = elementAt(bars, bars.length - 1);
        const volumes = bars.flatMap(b => (b.volume === undefined || b.volume === null ? [] : [toNumber(b.volume)]));
        const openValue = open && first.open !== null ? toNumber(first.open) : null;
        const close = toNumber(must(last.close));
        candles.push(Object.freeze({
            from: first.x,
            to: last.x,
            x: period === 'row' ? first.x : (first.x + last.x) / 2,
            open: openValue,
            high: greatest(bars.map(b => toNumber(must(b.high)))),
            low: least(bars.map(b => toNumber(must(b.low)))),
            close,
            volume: volumes.length > 0 ? volumes.reduce((a, b) => a + b, 0) : null,
            rows: bars.length,
            rising: openValue !== null && close > openValue,
            unchanged: openValue !== null && close === openValue,
        }));
    }
    return candles;
}

/** A candle's change from the previous close as a percentage, in brackets after its amount; nothing where the previous close is zero. */
export function percentChange(change: number, previous: number): string {
    return previous === 0 ? '' : ` (${change >= 0 ? '+' : ''}${percentTwoPlaces(change / previous)})`;
}

function must<T>(value: T | null): T {
    if (value === null) {
        throw new Error('Internal: a whole row is missing a value.');
    }
    return value;
}

/** The refusal of a row whose values disagree (ADR-0300), named by its row and its values, or `undefined`. */
export function disagreement(series: ChartSeries, axis: ChartAxis, bar: PriceBar): string | undefined {
    if (bar.high === null || bar.low === null || bar.close === null) {
        return undefined;
    }
    const h = toNumber(bar.high);
    const l = toNumber(bar.low);
    const c = toNumber(bar.close);
    const row = `'${series.name}', the row of ${writePosition(axis, bar.x)}`;
    const w = (v: number | bigint): string => writeValue(series, v);
    if (bar.open !== null) {
        const o = toNumber(bar.open);
        if (h < o) {
            return `${row}: high ${w(bar.high)} is below open ${w(bar.open)}.`;
        }
        if (l > o) {
            return `${row}: low ${w(bar.low)} is above open ${w(bar.open)}.`;
        }
    }
    if (h < c) {
        return `${row}: high ${w(bar.high)} is below close ${w(bar.close)}.`;
    }
    if (l > c) {
        return `${row}: low ${w(bar.low)} is above close ${w(bar.close)}.`;
    }
    if (h < l) {
        return `${row}: high ${w(bar.high)} is below low ${w(bar.low)}.`;
    }
    return undefined;
}
