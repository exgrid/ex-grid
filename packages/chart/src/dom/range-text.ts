// Chart Filters' range as text (ADR-0273): typed in the axis' own values — a date as yyyy-MM-dd, with its
// time where the chart's positions have one (ADR-0816), a category by its label, a number invariantly or by a named position — and written back the same way.
// A value that does not read as one is said, never guessed (spine rule 1).
import type { ChartAxis } from '../model';
import { atMoment, momentText, readMoment } from '../day-numbers';
import { roundTrip } from '../invariant-text';
import { unreachable } from '../must';
import { labelName } from '../values';

/** What a typed end reads as: the axis' own end where nothing was typed, a position, or nothing it holds. */
export type TypedEnd = { readonly read: true; readonly position: number | null } | { readonly read: false };

const unread: TypedEnd = Object.freeze({ read: false });

// .NET's OrdinalIgnoreCase: each UTF-16 unit by its simple upper case, so no unit becomes two.
function upper(text: string): string {
    return text.split('').map(c => {
        const u = c.toUpperCase();
        return u.length === c.length ? u : c;
    }).join('');
}

// .NET's NumberStyles.Float under the invariant culture, past the trimming already done: a sign, digits
// with one point, and an exponent; no group separator.
const floatText = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

/** The last moment of a day each Clock writes, so that the end shown again reads as the end it was. */
export const lastOfDay: Readonly<Record<ChartAxis['clock'], number>> = { day: 0, minute: 86_340_000, second: 86_399_000, millisecond: 86_399_999 };

/**
 * Reads `text` as a position of `axis`; empty or blank text is the axis' own end. Where the positions have times, a day alone is its start as
 * the range's `from` and the whole of it as its `to` (ADR-0816); where `dateless`, each is a time without a date.
 */
export function readEnd(axis: ChartAxis, text: string | null, end: 'from' | 'to', dateless: boolean): TypedEnd {
    if (text === null || text.trim() === '') {
        return { read: true, position: null };
    }
    const t = text.trim();
    switch (axis.values) {
        case 'dates': {
            const moment = readMoment(dateless ? `0001-01-01 ${t}` : t);
            if (moment === undefined || (moment.timed && axis.clock === 'day')) {
                return unread;
            }
            return { read: true, position: moment.timed || end === 'from' ? moment.position : atMoment(moment.position, lastOfDay[axis.clock]) };
        }
        case 'labels': {
            const names = axis.labels.map((_, at) => labelName(axis, at));
            let i = names.indexOf(t);
            if (i < 0) {
                i = names.findIndex(name => upper(name) === upper(t));
            }
            return i >= 0 ? { read: true, position: i } : unread;
        }
        case 'numbers': {
            const named = axis.named.find(([, label]) => upper(label) === upper(t));
            if (named !== undefined) {
                return { read: true, position: named[0] };
            }
            if (!floatText.test(t)) {
                return unread;
            }
            const value = Number(t);
            return Number.isFinite(value) ? { read: true, position: value } : unread;
        }
        default:
            return unreachable(axis.values);
    }
}

/** A position written as Chart Filters shows it: a date as yyyy-MM-dd, with its time where the positions have one, a category's label, a number round-trip. */
export function writeEnd(axis: ChartAxis, position: number): string {
    if (axis.values === 'dates') {
        return momentText(position, axis.clock);
    }
    if (axis.values === 'labels' && position >= 0 && position < axis.labels.length) {
        return labelName(axis, Math.trunc(position));
    }
    return roundTrip(position);
}
