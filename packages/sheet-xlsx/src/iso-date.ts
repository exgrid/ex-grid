import { serialFromDate } from '@ex-grid/sheet-engine';

// A date cell's ISO 8601 text (`t="d"`, ECMA-376 Part 1, §18.18.11) as the 1900 date system's serial (ADR-0330 §4), as
// ExSheet.Xlsx's IsoDate reads it: invariantly, never by the reader's culture, its time zone or today's date. A date with a
// time is its day's serial and the time's fraction of a day; a time alone is its fraction (a serial below 1, as Excel holds
// a time of day). A cell of Excel's has no time zone, so a written offset (`Z`, `+09:00`) is the writer's own, and the clock
// time written beside it is the one its reader saw: that clock time is carried, and the offset converts nothing.

// [0-9], never \d: ISO 8601 writes no other script's digits. A time follows a date after a T, and stands alone without one.
const shape = /^(?:(?<y>[0-9]{4})-(?<mo>[0-9]{2})-(?<d>[0-9]{2}))?(?<t>T)?(?:(?<h>[0-9]{2}):(?<mi>[0-9]{2})(?::(?<s>[0-9]{2})(?<f>\.[0-9]+)?)?)?(?<z>Z|[+-][0-9]{2}(?::?[0-9]{2})?)?$/;

/** The serial of `text`, or `undefined` when it is not an ISO 8601 date or time, or lies outside 1900 to 9999. */
export function isoDateSerial(text: string): number | undefined {
    const groups = shape.exec(text)?.groups;
    if (groups === undefined) return undefined;
    const { y, mo, d, t, h, mi, s, f } = groups;
    const hasDate = y !== undefined;
    const hasTime = h !== undefined;
    if (!hasDate && !hasTime) return undefined;
    // .NET's (?(y)T): a time after a date takes a T, and a time alone takes none.
    if ((t !== undefined) !== (hasDate && hasTime)) return undefined;

    let time = 0;
    if (hasTime) {
        const hours = Number(h);
        const minutes = Number(mi);
        const seconds = s === undefined ? 0 : Number(s);
        const fraction = f === undefined ? 0 : Number(`0${f}`);
        if (hours > 23 || minutes > 59 || seconds > 59) return undefined;
        time = (hours * 3600 + minutes * 60 + seconds + fraction) / 86400;
    }
    if (!hasDate) return time;

    // The engine's own count of the 1900 date system, its 29 February 1900 (60) included.
    const serial = serialFromDate(Number(y), Number(mo), Number(d));
    return serial === undefined ? undefined : serial + time;
}

/** A day's milliseconds. */
const day = 86_400_000;

/** The last day Excel shows: 31 December 9999. */
const lastDay = 2_958_465;

/**
 * The date a serial of the 1900 date system is, as a CSV holds it (ADR-1003): `2026-09-30`, with its time of day where it has
 * one, to the second or the millisecond (`2026-09-30 18:00:00`); `undefined` for a serial that is no day. The 29 February 1900
 * that Excel counts is written, as it is read.
 */
export function dayText(serial: number): string | undefined {
    const milliseconds = Math.floor(serial * day + 0.5);
    const whole = Math.floor(milliseconds / day);
    if (whole < 1 || whole > lastDay) return undefined;
    // From 1 March 1900 on, a serial counts a day that never was.
    const date = whole === 60 ? '1900-02-29' : new Date(Date.UTC(1899, 11, whole > 60 ? 30 : 31) + whole * day).toISOString().slice(0, 10);
    const rest = milliseconds - whole * day;
    return rest === 0 ? date : `${date} ${clock(rest)}`;
}

/** The time of day a serial below 1 is, to the second (`18:00:00`); `undefined` for any other, and for one between two
 * seconds, which no time read from a file is. */
export function timeOfDayText(serial: number): string | undefined {
    const milliseconds = Math.floor(serial * day + 0.5);
    return serial < 0 || milliseconds >= day || milliseconds % 1000 !== 0 ? undefined : clock(milliseconds);
}

function clock(milliseconds: number): string {
    const text = new Date(milliseconds).toISOString();
    return milliseconds % 1000 === 0 ? text.slice(11, 19) : text.slice(11, 23);
}
