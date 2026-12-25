// A Chart Period (ADR-0939): a stretch counted back from the end of the data, which a range may say in place of its two ends and a button over a chart of
// dates offers. Held to C#'s `ChartPeriod` by the shared cases.
import { addMonths, atMilliseconds, dateOf, dayNumber, millisecondsOf, momentOf, msPerDay } from './day-numbers';
import type { ChartDefinition } from './definition';
import type { AxisClock, ChartPeriod, ChartPeriodChoice, ChartPeriodUnit } from './model';
import { heldPositions } from './tasks';

const lengths = { minute: 60_000, hour: 3_600_000, day: msPerDay, week: 7 * msPerDay } as const;
const months = { month: 1, quarter: 3, year: 12 } as const;

/** A Chart Period as it is counted. */
export interface CountedPeriod {
    readonly count: number;
    readonly unit: ChartPeriodUnit;
}

/** How a Chart Period is written, for whoever wrote it another way. */
export const periodsAreWritten = '\'1 month\', \'3 months\', \'5 days\' or \'year to date\': a number, then minute, hour, day, week, month, quarter or year, in the plural for any number but 1';

const periodPattern = /^(?<count>[1-9]\d{0,4}) (?<unit>minute|hour|day|week|month|quarter|year)(?<plural>s?)$/u;

const isMonths = (unit: string): unit is keyof typeof months => Object.hasOwn(months, unit);
const isLength = (unit: string): unit is keyof typeof lengths => Object.hasOwn(lengths, unit);

/** The period a text says, counted; `year to date` as itself, and `undefined` for a text that says none. */
export function readPeriod(text: string): CountedPeriod | 'year to date' | undefined {
    if (text === 'year to date') {
        return text;
    }
    const said = periodPattern.exec(text);
    if (said === null) {
        return undefined;
    }
    const [, digits, unit = '', plural] = said;
    const count = Number(digits);
    return !(isMonths(unit) || isLength(unit)) || (plural === '') !== (count === 1) ? undefined : { count, unit };
}

/** Whether a text says a Chart Period. */
export const isPeriod = (text: string): text is ChartPeriod => readPeriod(text) !== undefined;

/** Whether a text says what a button may show. */
export const isPeriodChoice = (text: string): text is ChartPeriodChoice => text === 'all' || isPeriod(text);

// The last millisecond, counted from 0001-01-01, that a period of data ending at `last` leaves out: exactly one period before it, or the one before the
// year began; -1 where it reaches back past the first day there is.
function leftOutTo(period: ChartPeriod, last: number): number {
    const read = readPeriod(period);
    if (read === undefined) {
        throw new RangeError(`'${period}' is no Chart Period, which is written ${periodsAreWritten} (ADR-0939).`);
    }
    const { day, ms } = momentOf(last);
    const date = dateOf(day);
    if (read === 'year to date') {
        return dayNumber(date.year, 1, 1) * msPerDay - 1;
    }
    const { count, unit } = read;
    if (isLength(unit)) {
        return Math.max(-1, millisecondsOf(last) - count * lengths[unit]);
    }
    const back = addMonths(date, -count * months[unit]);
    return back.year < 1 ? -1 : dayNumber(back.year, back.month, back.day) * msPerDay + ms;
}

/** Where `period` of data that end at `last` begins: the first position after what stands exactly one period before it, on the axis' Clock. */
export function periodStart(period: ChartPeriod, last: number, clock: AxisClock): number {
    const out = leftOutTo(period, last);
    return clock === 'day' ? Math.floor(out / msPerDay) + 1 : atMilliseconds(out + 1);
}

/** The first and the last position a definition holds; `undefined` where it holds none. */
export function extentOf({ series }: ChartDefinition): { readonly from: number; readonly to: number } | undefined {
    let [from, to] = [Infinity, -Infinity];
    for (const s of series) {
        const { sampler } = s;
        for (const x of heldPositions(s)) {
            [from, to] = [Math.min(from, x), Math.max(to, x)];
        }
        if (sampler !== undefined) {
            [from, to] = [Math.min(from, sampler.from), Math.max(to, sampler.to)];
        }
    }
    return from > to ? undefined : { from, to };
}

/**
 * Where `period` begins in a definition of dates, and the last position it is counted from; `undefined` where it leaves nothing out, on any other axis and where
 * the definition holds no position.
 */
export function periodIn(period: ChartPeriod, definition: ChartDefinition): { readonly from: number; readonly to: number } | undefined {
    const extent = extentOf(definition);
    const { values, clock } = definition.axis;
    return extent === undefined || values !== 'dates' || !isBeforePeriod(period, extent.to, extent.from) ? undefined
        : { from: periodStart(period, extent.to, clock), to: extent.to };
}

/** Whether `position` stands before `period` of data that end at `last`. */
export const isBeforePeriod = (period: ChartPeriod, last: number, position: number): boolean => millisecondsOf(position) <= leftOutTo(period, last);
