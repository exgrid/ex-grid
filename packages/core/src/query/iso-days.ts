// Days and months as ISO's calendar counts them, free of any zone.

import type { IsoDay } from './dates';

/** A month, January being 1. */
export interface CalendarMonth {
    readonly year: number;
    readonly month: number;
}

/** The day's midnight in UTC. A Date's UTC fields are the proleptic Gregorian calendar's, which is ISO's; setUTCFullYear takes a year below 100 as it is. */
export function utc({ year, month, day }: IsoDay): Date {
    const at = new Date(0);
    at.setUTCFullYear(year, month - 1, day);
    return at;
}

/** The day `days` after another; `undefined` outside the years 1 to 9999, which are all a date here can hold. */
export function dayAfter(day: IsoDay, days: number): IsoDay | undefined {
    const at = utc({ ...day, day: day.day + days });
    const year = at.getUTCFullYear();
    return year < 1 || year > 9999 ? undefined : { year, month: at.getUTCMonth() + 1, day: at.getUTCDate() };
}

/** The month `months` after another; `undefined` outside the years 1 to 9999. */
export function monthAfter({ year, month }: CalendarMonth, months: number): CalendarMonth | undefined {
    const at = (year * 12) + (month - 1) + months;
    const to = { year: Math.floor(at / 12), month: (((at % 12) + 12) % 12) + 1 };
    return to.year < 1 || to.year > 9999 ? undefined : to;
}

/** The day of the week, Sunday being 0. */
export function weekdayOf(day: IsoDay): number {
    return utc(day).getUTCDay();
}
