// Whether a date Item passes a Date Filter (ADR-0882), the C# engine's PivotDateFilters member for member. An Item and
// an operand are compared as calendar days, whatever time an Item carries, and what a period such as last month means is
// read from one day, `today`, which the report's options say or the machine's clock does. A day is `yyyy-MM-dd`, whose
// text order is its order in time.

import type { PivotItemKey } from '../items/item-key';
import { pivotDateComparisons, type PivotDateComparison } from '../layout/pivot-enums';
import type { PivotDateFilter, PivotLayout } from '../layout/pivot-layout';
import { defined } from '../must';

/** The first day and the last, both included. */
export interface DayRange {
    readonly from: string;
    readonly to: string;
}

const firstMonth = pivotDateComparisons.indexOf('january');
const firstQuarter = pivotDateComparisons.indexOf('quarter1');

function partsOf(day: string): readonly [year: number, month: number, day: number] {
    return [Number(day.slice(0, 4)), Number(day.slice(5, 7)), Number(day.slice(8, 10))];
}

// A day by its year, month from 1 and day, any of the last two past its end carried on: day 0 is the month before's last.
function dayOf(year: number, month: number, day: number): string {
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    return date.toISOString().slice(0, 10);
}

function weekday(day: string): number {
    return new Date(`${day}T00:00:00Z`).getUTCDay();
}

function months(year: number, month: number, count: number): DayRange {
    return Object.freeze({ from: dayOf(year, month, 1), to: dayOf(year, month + count, 0) });
}

/** The day it is on this machine's clock, where it stands. */
export function localToday(): string {
    const now = new Date();
    return dayOf(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** The days a period told from `today` covers, or `undefined` for a comparison that reads no clock. A week starts on
 * Sunday, as Excel's does. */
export function periodOf(comparison: PivotDateComparison, today: string): DayRange | undefined {
    const [year, month, day] = partsOf(today);
    const days = (from: number, to: number): DayRange => Object.freeze({ from: dayOf(year, month, day + from), to: dayOf(year, month, day + to) });
    const week = (weeks: number): DayRange => {
        const sunday = weeks * 7 - weekday(today);
        return days(sunday, sunday + 6);
    };
    const quarter = month - ((month - 1) % 3);
    switch (comparison) {
        case 'tomorrow': return days(1, 1);
        case 'today': return days(0, 0);
        case 'yesterday': return days(-1, -1);
        case 'nextWeek': return week(1);
        case 'thisWeek': return week(0);
        case 'lastWeek': return week(-1);
        case 'nextMonth': return months(year, month + 1, 1);
        case 'thisMonth': return months(year, month, 1);
        case 'lastMonth': return months(year, month - 1, 1);
        case 'nextQuarter': return months(year, quarter + 3, 3);
        case 'thisQuarter': return months(year, quarter, 3);
        case 'lastQuarter': return months(year, quarter - 3, 3);
        case 'nextYear': return months(year + 1, 1, 12);
        case 'thisYear': return months(year, 1, 12);
        case 'lastYear': return months(year - 1, 1, 12);
        case 'yearToDate': return Object.freeze({ from: dayOf(year, 1, 1), to: today });
        case 'equals': case 'doesNotEqual': case 'before': case 'beforeOrEqual': case 'after': case 'afterOrEqual':
        case 'between': case 'notBetween': case 'quarter1': case 'quarter2': case 'quarter3': case 'quarter4':
        case 'january': case 'february': case 'march': case 'april': case 'may': case 'june': case 'july':
        case 'august': case 'september': case 'october': case 'november': case 'december':
            break;
    }
    return undefined;
}

/** Whether a filter's days move with the clock. */
export function readsToday(filter: PivotDateFilter | undefined): boolean {
    return filter !== undefined && periodOf(filter.comparison, '2000-01-01') !== undefined;
}

/** Whether a layout's report is another once the day is: one of its Date Filters is a period told from today. */
export function layoutReadsToday(layout: PivotLayout): boolean {
    return [...layout.filters, ...layout.rows, ...layout.columns].some(placement => readsToday(placement.dateFilter));
}

// The comparisons with one day, whose texts are in the days' order.
const byDay: ReadonlyMap<PivotDateComparison, (day: string, value: string) => boolean> = new Map([
    ['equals', (day, value) => day === value],
    ['doesNotEqual', (day, value) => day !== value],
    ['before', (day, value) => day < value],
    ['beforeOrEqual', (day, value) => day <= value],
    ['after', (day, value) => day > value],
    ['afterOrEqual', (day, value) => day >= value],
]);

/** Whether an Item passes the filter on the day `today`. `(blank)`, and an Item that is no date, passes a negation alone. */
export function passesDateFilter(filter: PivotDateFilter, item: PivotItemKey, today: string): boolean {
    if (item.kind !== 'date' || item.value === undefined) return filter.comparison === 'doesNotEqual' || filter.comparison === 'notBetween';
    return dayPassesDateFilter(filter, item.value.slice(0, 10), today);
}

/** Whether a day, `yyyy-MM-dd`, passes the filter on the day `today`: what a timeline draws (ADR-0883). */
export function dayPassesDateFilter(filter: PivotDateFilter, day: string, today: string): boolean {
    const { comparison } = filter;
    const period = periodOf(comparison, today);
    if (period !== undefined) return day >= period.from && day <= period.to;
    const at = pivotDateComparisons.indexOf(comparison);
    const month = Number(day.slice(5, 7));
    if (at >= firstMonth) return month === at - firstMonth + 1;
    if (at >= firstQuarter) return Math.ceil(month / 3) === at - firstQuarter + 1;
    const value = defined(filter.value, `the day of a Date Filter that is ${comparison}`);
    const single = byDay.get(comparison);
    if (single !== undefined) return single(day, value);
    const within = day >= value && day <= defined(filter.value2, `the second day of a Date Filter that is ${comparison}`);
    return comparison === 'notBetween' ? !within : within;
}
