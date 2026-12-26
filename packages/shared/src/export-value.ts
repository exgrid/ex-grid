// What a value of a row is in a file (ADR-1004): the one reading that the CSV and the .xlsx writers share, bundled into
// each package that writes one. The C# packages read a value the same way (dotnet/src/Shared/Exports), held by the
// shared cases under tests/cases/export.

import { roundTrip } from './invariant';

/** A day, and a time of it where the value has one, as the clock of its own offset shows it. */
export interface ExportDate {
    readonly year: number;
    readonly month: number;
    readonly day: number;
    /** The time of day; `undefined` for a day alone. */
    readonly nanoseconds: number | undefined;
    /** `+09:00`, where the value carries an offset. */
    readonly offset: string | undefined;
}

/** What a value is in a file. */
export type ExportValue =
    | { readonly kind: 'blank' }
    | { readonly kind: 'text'; readonly text: string }
    /** In invariant digits; `finite` is false for NaN and the infinities, which no spreadsheet has a number for. */
    | { readonly kind: 'number'; readonly text: string; readonly finite: boolean }
    | { readonly kind: 'boolean'; readonly value: boolean }
    | { readonly kind: 'date'; readonly date: ExportDate }
    /** A value no file holds, and why, as a sentence that follows the row and the column. */
    | { readonly kind: 'refused'; readonly reason: string };

const blank: ExportValue = Object.freeze({ kind: 'blank' });
const yes: ExportValue = Object.freeze({ kind: 'boolean', value: true });
const no: ExportValue = Object.freeze({ kind: 'boolean', value: false });

/** Reads a value by what it is, never by what its column declares: the file says what the row holds. */
export function exportValue(value: unknown): ExportValue {
    if (value === null) return blank;
    switch (typeof value) {
        case 'undefined': return blank;
        case 'string': return { kind: 'text', text: value };
        // Adding zero makes a negative zero the zero it reads as.
        case 'number': return { kind: 'number', text: roundTrip(value + 0), finite: Number.isFinite(value) };
        case 'bigint': return { kind: 'number', text: value.toString(), finite: true };
        case 'boolean': return value ? yes : no;
        case 'object': return objectValue(value);
        case 'function':
        case 'symbol': return refused(`a ${typeof value} is not a value a file holds.`);
        default: throw new Error(`Internal: a value of the type ${typeof value}, which JavaScript does not have.`);
    }
}

function refused(reason: string): ExportValue {
    return { kind: 'refused', reason };
}

function objectValue(value: object): ExportValue {
    const tag = Object.prototype.toString.call(value);
    switch (tag) {
        case '[object Temporal.PlainDate]': return dated(value, false, undefined);
        case '[object Temporal.PlainDateTime]': return dated(value, true, undefined);
        case '[object Temporal.ZonedDateTime]': {
            const offset: unknown = Reflect.get(value, 'offset');
            return typeof offset === 'string' ? dated(value, true, offset) : refused('the Temporal.ZonedDateTime does not hold its offset.');
        }
        case '[object Temporal.Instant]': {
            const utc = called(value, 'toZonedDateTimeISO', 'UTC');
            return typeof utc === 'object' && utc !== null ? dated(utc, true, '+00:00') : refused('the Temporal.Instant does not hold the moment it names.');
        }
        case '[object Temporal.PlainTime]': {
            const nanoseconds = timeOf(value);
            return nanoseconds === undefined ? refused('the Temporal.PlainTime does not hold the time it names.') : { kind: 'text', text: timeText(nanoseconds) };
        }
        case '[object Date]': return moment(value);
        default: {
            const digits = decimalDigits(value);
            // An object of the application's own, such as a decimal library's value, is written as its own text, as a cell shows it.
            return digits === undefined ? { kind: 'text', text: String(value) } // oxlint-disable-line typescript/no-base-to-string -- the value's own text is the rule, whatever object it is
                : { kind: 'number', text: digits, finite: true };
        }
    }
}

// A `Date` holds an instant and no offset, so it is written in UTC's, as the grid shows it.
function moment(value: object): ExportValue {
    const milliseconds = called(value, 'getTime');
    if (typeof milliseconds !== 'number' || !Number.isFinite(milliseconds)) return refused('the Date is not a valid date.');
    const utc = new Date(milliseconds);
    return {
        kind: 'date',
        date: {
            year: utc.getUTCFullYear(), month: utc.getUTCMonth() + 1, day: utc.getUTCDate(), offset: '+00:00',
            nanoseconds: ((milliseconds % 86_400_000) + 86_400_000) % 86_400_000 * 1_000_000,
        },
    };
}

function dated(value: object, timed: boolean, offset: string | undefined): ExportValue {
    // The day it names in ISO's calendar, whatever calendar it is held in.
    const iso: unknown = Reflect.get(value, 'calendarId') === 'iso8601' ? value : called(value, 'withCalendar', 'iso8601');
    const [year, month, day] = typeof iso === 'object' && iso !== null ? [whole(iso, 'year'), whole(iso, 'month'), whole(iso, 'day')] : [];
    const nanoseconds = timed ? timeOf(value) : undefined;
    if (year === undefined || month === undefined || day === undefined || (timed && nanoseconds === undefined)) {
        return refused('the Temporal value does not hold the date it names.');
    }
    return { kind: 'date', date: { year, month, day, nanoseconds, offset } };
}

function timeOf(value: object): number | undefined {
    const [hour, minute, second] = [whole(value, 'hour'), whole(value, 'minute'), whole(value, 'second')];
    const [milli, micro, nano] = [whole(value, 'millisecond'), whole(value, 'microsecond'), whole(value, 'nanosecond')];
    if (hour === undefined || minute === undefined || second === undefined || milli === undefined || micro === undefined || nano === undefined) return undefined;
    return (((hour * 60 + minute) * 60 + second) * 1_000 + milli) * 1_000_000 + micro * 1_000 + nano;
}

// The digits of an exact decimal held as a whole number and its places, as a Snapshot and the grid's core hold one.
function decimalDigits(value: object): string | undefined {
    const mantissa: unknown = Reflect.get(value, 'mantissa');
    const scale: unknown = Reflect.get(value, 'scale');
    if (typeof mantissa !== 'bigint' || typeof scale !== 'number' || !Number.isSafeInteger(scale) || scale < 0) return undefined;
    const digits = (mantissa < 0n ? -mantissa : mantissa).toString().padStart(scale + 1, '0');
    const point = digits.length - scale;
    return `${mantissa < 0n ? '-' : ''}${digits.slice(0, point)}${scale === 0 ? '' : `.${digits.slice(point)}`}`;
}

function whole(value: object, name: string): number | undefined {
    const read: unknown = Reflect.get(value, name);
    return typeof read === 'number' && Number.isSafeInteger(read) ? read : undefined;
}

function called(value: object, name: string, ...args: unknown[]): unknown {
    const method: unknown = Reflect.get(value, name);
    return typeof method === 'function' ? Reflect.apply(method, value, args) : undefined;
}

function padded(value: number, digits: number): string {
    return value.toString().padStart(digits, '0');
}

function timeText(nanoseconds: number): string {
    const seconds = Math.floor(nanoseconds / 1_000_000_000);
    const fraction = nanoseconds % 1_000_000_000;
    return `${padded(Math.floor(seconds / 3_600), 2)}:${padded(Math.floor(seconds / 60) % 60, 2)}:${padded(seconds % 60, 2)}`
        + (fraction === 0 ? '' : `.${padded(fraction, 9).replace(/0+$/, '')}`);
}

/** A date's text: `2026-09-30`, `2026-09-30 12:00:00`, `2026-09-30 12:00:00.5+09:00`. The day and the time stand a space
 * apart, as the grid shows them, which spreadsheets and databases read as one moment. */
export function exportDateText({ year, month, day, nanoseconds, offset }: ExportDate): string {
    // A year outside 0 to 9999 is ISO's extended year, with its sign and six digits, as the grid shows it.
    const years = year >= 0 && year <= 9999 ? padded(year, 4) : `${year < 0 ? '-' : '+'}${padded(Math.abs(year), 6)}`;
    return `${years}-${padded(month, 2)}-${padded(day, 2)}${nanoseconds === undefined ? '' : ` ${timeText(nanoseconds)}`}${offset === undefined ? '' : offset}`;
}

/** Whether a file carries `text`: no half of a surrogate pair without the other, which UTF-8 has no bytes for. */
export function wholeText(text: string): boolean {
    // With the `u` flag a pair is one character, so only a half alone is in the range.
    return !/[\uD800-\uDFFF]/u.test(text);
}
