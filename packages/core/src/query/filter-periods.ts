// The periods a Date column is filtered by, as "this month" and "the last 30 days" (ADR-0854): what each is on a given
// day. A period is a name for bounds, never a condition a source evaluates: the grid writes the bounds, and writes them
// again as the day turns.

import type { IsoDay } from './dates';
import { dayAfter, monthAfter, weekdayOf, type CalendarMonth } from './iso-days';

const filterPeriodList = [
    'today', 'yesterday', 'tomorrow',
    'thisWeek', 'lastWeek', 'nextWeek',
    'thisMonth', 'lastMonth', 'nextMonth',
    'thisQuarter', 'lastQuarter', 'nextQuarter',
    'thisYear', 'lastYear', 'nextYear', 'yearToDate',
    'last7Days', 'last30Days', 'last90Days', 'last6Months', 'last12Months', 'last24Months',
] as const;

/** A run of days named by where today stands in it (ADR-0854). */
export type FilterPeriod = (typeof filterPeriodList)[number];

/** Every {@link FilterPeriod}, in the order the filter panel offers them. */
export const filterPeriods: readonly FilterPeriod[] = Object.freeze(filterPeriodList);

/** The first day of a period, and the day after its last. */
export interface FilterPeriodDays {
    /** The period's first day. */
    readonly from: IsoDay;
    /** The day after its last: a condition on it is `from` or later, and earlier than this. */
    readonly before: IsoDay;
}

/**
 * The days of `period` as they are on `today` (ADR-0854), or `undefined` where they run past the days a calendar has. A week begins on `weekStart`, 0 for Sunday to
 * 6 for Saturday, a quarter in January, April, July and October. "The last 30 days" are thirty, today the last of them,
 * and "the last 6 months" begin the day after today's date six months ago, the month's last day where it has no such date.
 */
export function filterPeriodDays(period: FilterPeriod, today: IsoDay, weekStart: number): FilterPeriodDays | undefined {
    const tomorrow = dayAfter(today, 1);
    const days = (offset: number, count: number): FilterPeriodDays | undefined => run(dayAfter(today, offset), dayAfter(today, offset + count));
    // `count` whole months, the first `offset` months from `month`.
    const months = (month: number, offset: number, count: number): FilterPeriodDays | undefined => {
        const base = { year: today.year, month };
        return run(firstOf(monthAfter(base, offset)), firstOf(monthAfter(base, offset + count)));
    };
    const week = (offset: number): FilterPeriodDays | undefined => days((offset * 7) - ((weekdayOf(today) - weekStart + 7) % 7), 7);
    const quarter = today.month - ((today.month - 1) % 3);
    const back = (count: number): FilterPeriodDays | undefined => {
        const month = monthAfter(today, -count);
        const next = firstOf(month === undefined ? undefined : monthAfter(month, 1));
        const last = next === undefined ? undefined : dayAfter(next, -1);
        const same = last === undefined ? undefined : { ...last, day: Math.min(last.day, today.day) };
        return run(same === undefined ? undefined : dayAfter(same, 1), tomorrow);
    };
    switch (period) {
        case 'today': return days(0, 1);
        case 'yesterday': return days(-1, 1);
        case 'tomorrow': return days(1, 1);
        case 'thisWeek': return week(0);
        case 'lastWeek': return week(-1);
        case 'nextWeek': return week(1);
        case 'thisMonth': return months(today.month, 0, 1);
        case 'lastMonth': return months(today.month, -1, 1);
        case 'nextMonth': return months(today.month, 1, 1);
        case 'thisQuarter': return months(quarter, 0, 3);
        case 'lastQuarter': return months(quarter, -3, 3);
        case 'nextQuarter': return months(quarter, 3, 3);
        case 'thisYear': return months(1, 0, 12);
        case 'lastYear': return months(1, -12, 12);
        case 'nextYear': return months(1, 12, 12);
        case 'yearToDate': return run({ year: today.year, month: 1, day: 1 }, tomorrow);
        case 'last7Days': return days(-6, 7);
        case 'last30Days': return days(-29, 30);
        case 'last90Days': return days(-89, 90);
        case 'last6Months': return back(6);
        case 'last12Months': return back(12);
        case 'last24Months': return back(24);
        default: throw new RangeError(`'${String(period satisfies never)}' is not a period a column is filtered by (ADR-0854).`);
    }
}

function firstOf(month: CalendarMonth | undefined): IsoDay | undefined {
    return month === undefined ? undefined : { ...month, day: 1 };
}

function run(from: IsoDay | undefined, before: IsoDay | undefined): FilterPeriodDays | undefined {
    return from === undefined || before === undefined ? undefined : { from, before };
}
