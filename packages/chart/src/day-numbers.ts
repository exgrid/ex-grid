// A date on a Dates axis is its day number, as C#'s `DateOnly.DayNumber` counts it: days since
// 0001-01-01 in the proleptic Gregorian calendar (ADR-0251). The arithmetic here is the calendar's own,
// so the two cores put a month's first day on the same position.
import type { AxisClock } from './model';
import { elementAt } from './must';

/** A calendar date: its year, its month from 1 and its day from 1. */
export interface CivilDate {
    readonly year: number;
    readonly month: number;
    readonly day: number;
}

// Day 0 of the count is 1970-01-01's distance from 0001-01-01.
const epoch = 719_162;

/** The day number of a date. */
export function dayNumber(year: number, month: number, day: number): number {
    // Howard Hinnant's days_from_civil, counted from 1970-01-01.
    const y = month <= 2 ? year - 1 : year;
    const era = Math.floor(y / 400);
    const yoe = y - era * 400;
    const mp = (month + 9) % 12;
    const doy = Math.floor((153 * mp + 2) / 5) + day - 1;
    const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
    return era * 146_097 + doe - 719_468 + epoch;
}

/** The date of a whole day number. */
export function dateOf(dayNumberValue: number): CivilDate {
    if (!Number.isSafeInteger(dayNumberValue) || dayNumberValue < 0 || dayNumberValue > 3_652_058) {
        throw new RangeError(`${String(dayNumberValue)} is not a day number between 0001-01-01 and 9999-12-31.`);
    }
    // Howard Hinnant's civil_from_days.
    const z = dayNumberValue - epoch + 719_468;
    const era = Math.floor(z / 146_097);
    const doe = z - era * 146_097;
    const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36_524) - Math.floor(doe / 146_096)) / 365);
    const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
    const mp = Math.floor((5 * doy + 2) / 153);
    const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
    const month = mp < 10 ? mp + 3 : mp - 9;
    return { year: yoe + era * 400 + (month <= 2 ? 1 : 0), month, day };
}

/** A position as C#'s `(int)` cast takes it to a day: its whole part, towards zero. */
export function wholeDay(position: number): number {
    return Math.trunc(position);
}

export function daysInMonth(year: number, month: number): number {
    return dayNumber(month === 12 ? year + 1 : year, month === 12 ? 1 : month + 1, 1) - dayNumber(year, month, 1);
}

/** C#'s `DateOnly.AddMonths`: the same day `months` later, or the month's last where it has fewer days. */
export function addMonths(date: CivilDate, months: number): CivilDate {
    const index = date.year * 12 + (date.month - 1) + months;
    const year = Math.floor(index / 12);
    const month = index - year * 12 + 1;
    return { year, month, day: Math.min(date.day, daysInMonth(year, month)) };
}

export const msPerDay = 86_400_000;

/**
 * The day a position falls on and the milliseconds into it (ADR-0816): a day number's fraction is the time of that day, to the
 * nearest millisecond, which a double at today's day numbers holds and a tick of 100 nanoseconds is lost in.
 */
export function momentOf(position: number): { readonly day: number; readonly ms: number } {
    const day = Math.floor(position);
    const ms = Math.round((position - day) * msPerDay);
    return ms === msPerDay ? { day: day + 1, ms: 0 } : { day, ms };
}

/** The position of a time, in milliseconds, on a day. */
export function atMoment(day: number, ms: number): number {
    return day + ms / msPerDay;
}

/** A position as whole milliseconds since 0001-01-01, which a double holds exactly to 9999-12-31. */
export function millisecondsOf(position: number): number {
    const { day, ms } = momentOf(position);
    return day * msPerDay + ms;
}

/** The position `milliseconds` after 0001-01-01. */
export function atMilliseconds(milliseconds: number): number {
    const day = Math.floor(milliseconds / msPerDay);
    return atMoment(day, milliseconds - day * msPerDay);
}

const ticksPerMillisecond = 10_000n;

/** The position of a Date's clock value (ADR-0064), at the millisecond it falls in: what is finer is in no position (ADR-0816). */
export function positionOfTicks(ticks: bigint): number {
    return atMilliseconds(Number(ticks / ticksPerMillisecond));
}

/** Whether a Date's clock value is finer than a millisecond. */
export const finerThanMillisecond = (ticks: bigint): boolean => ticks % ticksPerMillisecond !== 0n;

const clocks: readonly AxisClock[] = ['day', 'minute', 'second', 'millisecond'];

/** The coarsest Clock that tells a position whole (ADR-0816). */
export function clockOf(position: number): AxisClock {
    const { ms } = momentOf(position);
    return ms === 0 ? 'day' : ms % 60_000 === 0 ? 'minute' : ms % 1000 === 0 ? 'second' : 'millisecond';
}

/** The finer of two Clocks. */
export function finerClock(a: AxisClock, b: AxisClock): AxisClock {
    return clocks.indexOf(a) >= clocks.indexOf(b) ? a : b;
}

/** A time of day written to its Clock: `09:30`, `09:30:05`, `09:30:05.250`. */
export function timeText(ms: number, clock: AxisClock): string {
    const minutes = `${two(Math.floor(ms / 3_600_000))}:${two(Math.floor(ms / 60_000) % 60)}`;
    if (clock === 'day' || clock === 'minute') {
        return minutes;
    }
    const seconds = `${minutes}:${two(Math.floor(ms / 1000) % 60)}`;
    return clock === 'second' ? seconds : `${seconds}.${String(ms % 1000).padStart(3, '0')}`;
}

/**
 * A position written to a Clock: `2026-06-11`, `2026-06-11 09:30`. A time on 0001-01-01, the day on which .NET and Arrow hold a time
 * without a date, is written alone (ADR-0816).
 */
export function momentText(position: number, clock: AxisClock): string {
    if (clock === 'day') {
        return isoDate(dateOf(wholeDay(position)));
    }
    const { day, ms } = momentOf(position);
    return day === 0 ? timeText(ms, clock) : `${isoDate(dateOf(day))} ${timeText(ms, clock)}`;
}

const momentPattern = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/u;

/**
 * The position of a day or a moment written `2026-06-11`, `2026-06-11 09:30`, `2026-06-11T09:30:05.250`, or `undefined` where the text is
 * none: a zone, an offset and a time finer than a millisecond are not read past.
 */
export function readMoment(text: string): { readonly position: number; readonly timed: boolean } | undefined {
    const match = momentPattern.exec(text);
    if (match === null) {
        return undefined;
    }
    // A day alone is its midnight, and a time says its seconds and what is after them only where it has them.
    const [, y = '', mo = '', d = '', h = '0', mi = '0', s = '0', fraction = ''] = match;
    const [year, month, day, hour, minute, second] = [Number(y), Number(mo), Number(d), Number(h), Number(mi), Number(s)];
    if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month) || hour > 23 || minute > 59 || second > 59) {
        return undefined;
    }
    const ms = ((hour * 60 + minute) * 60 + second) * 1000 + Number(fraction.padEnd(3, '0'));
    return { position: atMoment(dayNumber(year, month, day), ms), timed: match[4] !== undefined };
}

/** The day of the week as C#'s `DayOfWeek` numbers it: Sunday 0 to Saturday 6. 0001-01-01 was a Monday. */
export function dayOfWeek(dayNumberValue: number): number {
    return (dayNumberValue + 1) % 7;
}

const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const two = (n: number): string => String(n).padStart(2, '0');
const four = (n: number): string => String(n).padStart(4, '0');

/** `yyyy-MM-dd`. */
export function isoDate(date: CivilDate): string {
    return `${four(date.year)}-${two(date.month)}-${two(date.day)}`;
}

/** `yyyy-MM`. */
export function yearMonth(date: CivilDate): string {
    return `${four(date.year)}-${two(date.month)}`;
}

/** `yyyy`. */
export function yearOnly(date: CivilDate): string {
    return four(date.year);
}

/** `MMM`, the month abbreviated as the invariant culture abbreviates it. */
export function monthName(date: CivilDate): string {
    return elementAt(monthNames, date.month - 1);
}

/** `MMM yyyy`, the month abbreviated as the invariant culture abbreviates it. */
export function monthYear(date: CivilDate): string {
    return `${monthName(date)} ${four(date.year)}`;
}
