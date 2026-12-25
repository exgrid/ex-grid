// The days, months and years the ticks of a Dates axis stand in, whose names are said once under them (ADR-0816, ADR-0946).

import { dateOf, dayNumber, daysInMonth, isoDate, momentOf, monthYear, yearOnly } from './day-numbers';
import { elementAt } from './must';
import { lowerBound } from './numbers';

/** What stands under the ticks: the day of their times, the month of their days, or the year of their months. */
export type AxisSpan = 'day' | 'month' | 'year';

// One of them, from its first day up to the next one's.
interface NamedSpan {
    readonly name: string;
    readonly from: number;
    readonly to: number;
}

function spanAt(span: AxisSpan, day: number): NamedSpan {
    const date = dateOf(day);
    if (span === 'day') {
        return { name: isoDate(date), from: day, to: day + 1 };
    }
    const { year } = date;
    const [first, last] = span === 'year' ? [1, 12] : [date.month, date.month];
    return { name: span === 'year' ? yearOnly(date) : monthYear(date), from: dayNumber(year, first, 1), to: dayNumber(year, last, daysInMonth(year, last)) + 1 };
}

/** The dates an axis spaces evenly, or the bars and the candles along one in proportion to time: those shown, in order, and the last one before them, where the range leaves one out. */
export interface Sessions {
    readonly shown: readonly number[];
    readonly before: number | undefined;
    /** Half the room each bar has along the axis, in days (ADR-0946); `undefined` where the axis spaces its dates evenly. */
    readonly half?: number;
}

/** One of them with the ends of its line, in pixels. */
export interface SpanLine {
    readonly name: string;
    readonly start: number;
    readonly end: number;
}

/**
 * Those between `from` and `to`, each on a line as long as the part of it that is on the `plot`: from `map` or, where dates are spaced evenly, over its `sessions`. A line
 * goes round the whole of each bar that stands in its span. A range that ends as one begins ends with the one before it, unless a bar stands there.
 */
export function spanLines(span: AxisSpan, from: number, to: number, map: (position: number) => number, sessions: Sessions | undefined,
    plot: { readonly start: number; readonly length: number }): readonly SpanLine[] {
    const { start, length } = plot;
    if (sessions !== undefined && sessions.half === undefined) {
        const { shown } = sessions;
        const slot = length / Math.max(1, shown.length);
        return spansOver(span, shown).map(s => ({ name: s.name, start: start + s.from * slot, end: start + s.to * slot }));
    }
    const edge = sessions === undefined ? map : edgeBeside(sessions, map);
    return spansBetween(span, from, to, sessions !== undefined).map(s => ({ name: s.name, start: Math.max(start, edge(s.from)), end: Math.min(start + length, edge(s.to)) }));
}

// Where one span ends and the next one begins: at its day, moved past the bars either side of it that would lie across it.
function edgeBeside({ shown, half = 0 }: Sessions, map: (position: number) => number): (day: number) => number {
    return day => {
        const next = lowerBound(shown, day);
        const [before, after] = [shown[next - 1], shown[next]];
        return Math.min(Math.max(map(day), before === undefined ? -Infinity : map(before + half)), after === undefined ? Infinity : map(after - half));
    };
}

function spansBetween(span: AxisSpan, from: number, to: number, isWhole: boolean): readonly NamedSpan[] {
    const last = momentOf(to);
    const end = isWhole || last.ms > 0 ? last.day + 1 : last.day;
    let own = spanAt(span, momentOf(from).day);
    const spans = [own];
    while (own.to < end) {
        own = spanAt(span, own.to);
        spans.push(own);
    }
    return spans;
}

// Those the evenly spaced `sessions` stand in, by the places of their first session and of the one after their last.
function spansOver(span: AxisSpan, sessions: readonly number[]): readonly NamedSpan[] {
    const spans: NamedSpan[] = [];
    for (let i = 0; i < sessions.length;) {
        const own = spanAt(span, momentOf(elementAt(sessions, i)).day);
        const next = Math.max(i + 1, lowerBound(sessions, own.to));
        spans.push({ name: own.name, from: i, to: next });
        i = next;
    }
    return spans;
}

/** Whether each is told by its name: every one between two others has the room for its own on its line, and so has one at least. */
export function areNamed(spans: readonly SpanLine[], textWidth: (text: string) => number, gap: number): boolean {
    const fits = spans.map(({ name, start, end }) => textWidth(name) + gap <= end - start);
    return fits.some(Boolean) && fits.slice(1, -1).every(Boolean);
}
