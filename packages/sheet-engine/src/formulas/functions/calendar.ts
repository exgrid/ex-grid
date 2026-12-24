// WEEKNUM, ISOWEEKNUM, DAYS360, NETWORKDAYS.INTL, WORKDAY.INTL, DATEVALUE and TIMEVALUE, admitted from Microsoft's
// documentation (C#'s Functions.Calendar.cs; ADR-0840).
import { currentYear, parseDateTime, parseNumber } from '../../constant-parser';
import { dateFromSerial, daysInMonth, maximumSerial, serialDayOfWeek, serialFromDate } from '../../date-serial';
import { trimChar } from '../../dotnet';
import { defined, elementAt } from '../../must';
import type { FunctionCall } from '../function-definition';
import { Operand } from '../operand';
import { holidaysOf, workdayDate } from './dates';
import { numberArgument, numberResult, optionalNumber, scalarArgument, truthOf } from './shared';

/** A date argument cut down to its day; one outside 0 to 31 December 9999 is `#NUM!`. A boolean is refused, as no page says how it is read. */
function dayArgument(call: FunctionCall, index: number): number | Operand {
    const value = scalarArgument(call, index);
    if (value instanceof Operand) return value;
    if (value?.kind === 'boolean') return call.evaluator.refuse();
    const given = numberArgument(call, index);
    if (given instanceof Operand) return given;
    const serial = Math.floor(given);
    return serial < 0 || serial > maximumSerial ? Operand.ofError('#NUM!') : serial;
}

/** The serial of 1 January of a year from 1900 to 9999. */
function newYear(year: number): number {
    return defined(serialFromDate(year, 1, 1), 'the first of January from 1900 to 9999');
}

/** The first day of the week each `return_type` of WEEKNUM counts from, 0 for Sunday; 21 is the ISO week. */
const weekStarts: Readonly<Record<number, number>> = { 1: 0, 2: 1, 11: 1, 12: 2, 13: 3, 14: 4, 15: 5, 16: 6, 17: 0 };

/**
 * WEEKNUM: the week holding 1 January is week 1, and weeks begin on the day `return_type` says; type 21 is
 * ISOWEEKNUM. Another type is `#NUM!`. Refused: serial 0, a day of no week.
 */
export function weekNum(call: FunctionCall): Operand {
    const serial = dayArgument(call, 0);
    if (serial instanceof Operand) return serial;
    const type = optionalNumber(call, 1, 1);
    if (type instanceof Operand) return type;
    if (Math.trunc(type) === 21) return isoWeek(call, serial);
    const start = weekStarts[Math.trunc(type)];
    if (start === undefined) return Operand.ofError('#NUM!');
    if (serial === 0) return call.evaluator.refuse();
    const first = newYear(dateFromSerial(serial).year);
    return numberResult(Math.trunc((serial - first + ((serialDayOfWeek(first) - start + 7) % 7)) / 7) + 1);
}

export function isoWeekNum(call: FunctionCall): Operand {
    const serial = dayArgument(call, 0);
    return serial instanceof Operand ? serial : isoWeek(call, serial);
}

/** The ISO 8601 week: weeks begin on Monday, and week 1 holds the year's first Thursday. Refused before 1 March 1900, where Excel's days of the week are not the calendar's. */
function isoWeek(call: FunctionCall, serial: number): Operand {
    if (serial <= 60) return call.evaluator.refuse();
    const thursday = serial + 3 - ((serialDayOfWeek(serial) + 6) % 7);
    return numberResult(Math.trunc((thursday - newYear(dateFromSerial(thursday).year)) / 7) + 1);
}

function isFebruaryEnd(date: { readonly year: number; readonly month: number; readonly day: number }): boolean {
    return date.month === 2 && date.day >= daysInMonth(date.year, 2);
}

/** The US method's days from one day of the month to another. */
function daysBetween(from: number, to: number): number {
    return (to === 31 && from >= 30 ? 30 : to) - Math.min(from, 30);
}

/**
 * DAYS360: the days between two dates in a year of twelve 30-day months. By the US method (`method` FALSE or left
 * out) a start on the 31st is the 30th, and an end on the 31st is the 1st of the next month where the start is
 * before the 30th, and the 30th otherwise; by the European method each 31st is the 30th. A start after the end
 * gives a negative number. Refused: serial 0, and under the US method a date on February's last day, for which the documentation's
 * rule and the known answers part, and a start after the end where taking the dates the other way round gives
 * another number.
 */
export function days360(call: FunctionCall): Operand {
    const start = dayArgument(call, 0);
    if (start instanceof Operand) return start;
    const end = dayArgument(call, 1);
    if (end instanceof Operand) return end;
    if (start === 0 || end === 0) return call.evaluator.refuse();
    let european = false;
    if (call.has(2)) {
        const method = scalarArgument(call, 2);
        if (method instanceof Operand) return method;
        const truth = method === undefined ? false : truthOf(method);
        if (truth === undefined) return Operand.ofError('#VALUE!');
        european = truth;
    }
    const first = dateFromSerial(start);
    const last = dateFromSerial(end);
    const months = (last.year - first.year) * 360 + (last.month - first.month) * 30;
    if (european) return numberResult(months + Math.min(last.day, 30) - Math.min(first.day, 30));
    if (isFebruaryEnd(first) || isFebruaryEnd(last)) return call.evaluator.refuse();
    const days = daysBetween(first.day, last.day);
    if (start > end && days !== -daysBetween(last.day, first.day)) return call.evaluator.refuse();
    return numberResult(months + days);
}

function daysOff(days: readonly number[]): readonly boolean[] {
    return Array.from({ length: 7 }, (_, d) => days.includes(d));
}

/** Which days of the week are off, Sunday first, for each `weekend` number: 1 to 7 two days, 11 to 17 one. */
function weekendOf(number: number): readonly boolean[] | undefined {
    if (number >= 1 && number <= 7) return daysOff([(number + 5) % 7, (number + 6) % 7]);
    if (number >= 11 && number <= 17) return daysOff([number - 11]);
    return undefined;
}

/**
 * The `weekend` argument of NETWORKDAYS.INTL and WORKDAY.INTL: a number (`weekendOf`), 1 when left out, another
 * `#NUM!`; or a text of seven characters from Monday, `1` a day off and `0` a workday, another `#VALUE!`. Refused:
 * a boolean, and a blank cell.
 */
function weekendArgument(call: FunctionCall, index: number): readonly boolean[] | Operand {
    if (!call.has(index)) return defined(weekendOf(1), 'Saturday and Sunday');
    const value = scalarArgument(call, index);
    if (value instanceof Operand) return value;
    if (value === undefined || value.kind === 'boolean') return call.evaluator.refuse();
    if (value.kind === 'text') {
        const text = value.text;
        if (!/^[01]{7}$/.test(text) || text.length !== 7) return Operand.ofError('#VALUE!');
        return Array.from({ length: 7 }, (_, d) => text.charAt((d + 6) % 7) === '1');
    }
    return weekendOf(Math.trunc(value.number)) ?? Operand.ofError('#NUM!');
}

/** NETWORKDAYS.INTL: as NETWORKDAYS, over the days off `weekend` names; none is a workday where every day is off. */
export function networkDaysIntl(call: FunctionCall): Operand {
    const start = workdayDate(call, 0);
    if (start instanceof Operand) return start;
    const end = workdayDate(call, 1);
    if (end instanceof Operand) return end;
    const weekend = weekendArgument(call, 2);
    if (weekend instanceof Operand) return weekend;
    const holidays = holidaysOf(call, 3);
    if (holidays instanceof Operand) return holidays;
    const [from, to, sign] = start <= end ? [start, end, 1] : [end, start, -1];
    const works = (serial: number): boolean => !elementAt(weekend, serialDayOfWeek(serial));
    const weeks = Math.trunc((to - from + 1) / 7);
    let counted = weeks * weekend.filter(off => !off).length;
    for (let serial = from + weeks * 7; serial <= to; serial++) if (works(serial)) counted++;
    for (const h of holidays) if (h >= from && h <= to && works(h)) counted--;
    return numberResult(counted === 0 ? 0 : sign * counted);
}

/** WORKDAY.INTL: as WORKDAY, over the days off `weekend` names; a week with no workday is `#VALUE!`. */
export function workdayIntl(call: FunctionCall): Operand {
    const start = workdayDate(call, 0);
    if (start instanceof Operand) return start;
    const daysGiven = numberArgument(call, 1);
    if (daysGiven instanceof Operand) return daysGiven;
    const weekend = weekendArgument(call, 2);
    if (weekend instanceof Operand) return weekend;
    if (weekend.every(off => off)) return Operand.ofError('#VALUE!');
    const holidays = holidaysOf(call, 3);
    if (holidays instanceof Operand) return holidays;
    let remaining = Math.abs(Math.trunc(daysGiven));
    const step = daysGiven < 0 ? -1 : 1;
    let serial = start;
    while (remaining > 0) {
        serial += step;
        if (serial < 0 || serial > maximumSerial) return Operand.ofError('#NUM!');
        if (!elementAt(weekend, serialDayOfWeek(serial)) && !holidays.has(serial)) remaining--;
    }
    return numberResult(serial);
}

/**
 * The serial a text's date and time make, for DATEVALUE and TIMEVALUE: the text read as a typed date or time is,
 * under the Sheet's culture. A Value that is no text, an empty text and a text that is a number are `#VALUE!`.
 * Refused: any other text the Sheet does not read as a date, since Excel reads more forms of one than it does.
 */
function dateText(call: FunctionCall): number | Operand {
    const value = scalarArgument(call, 0);
    if (value instanceof Operand) return value;
    if (value?.kind !== 'text') return Operand.ofError('#VALUE!');
    const text = trimChar(value.text, ' ');
    const parsed = parseDateTime(text, call.evaluator.culture, currentYear());
    if (parsed !== undefined) return parsed.serial;
    // A typed date that names its month takes no time after it; the text of one does.
    const space = text.indexOf(' ');
    if (space > 0) {
        const [day, time] = [text.slice(0, space), trimChar(text.slice(space), ' ')].map(part => parseDateTime(part, call.evaluator.culture, currentYear())?.serial);
        if (day !== undefined && day >= 1 && time !== undefined && time < 1) return day + time;
    }
    return text === '' || parseNumber(text, call.evaluator.culture) !== undefined ? Operand.ofError('#VALUE!') : call.evaluator.refuse();
}

/** DATEVALUE: the serial of the day a text names, its time left out. Refused: a text that is a time alone. */
export function dateValue(call: FunctionCall): Operand {
    const serial = dateText(call);
    if (serial instanceof Operand) return serial;
    return serial < 1 ? call.evaluator.refuse() : numberResult(Math.floor(serial));
}

/** TIMEVALUE: the fraction of a day a text's time is, its date left out. Refused: a text that is a date alone. */
export function timeValue(call: FunctionCall): Operand {
    const serial = dateText(call);
    if (serial instanceof Operand) return serial;
    return Number.isInteger(serial) && serial !== 0 ? call.evaluator.refuse() : numberResult(serial - Math.floor(serial));
}
