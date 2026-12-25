// What happened, named above the plots (ADR-0815): what may be an Event Mark, which of them stand in the range shown, where
// each one's dot and name stand in their strip, and what the Notes, the summary and the files say of them. The port of the C#
// engine's `EventMarks`, held to it by the shared cases under tests/cases/chart/.
import { boxesOf } from './distributions';
import { pointAt } from './held';
import { grouped, roundTrip } from './invariant-text';
import type { Box } from './metrics';
import type { ChartAxis, ChartSeries, EventMark, ReferenceTone } from './model';
import { defined, elementAt } from './must';
import { greatest } from './numbers';
import type { DrawnCandle } from './price-ranges';
import type { ReferenceLabel } from './reference-lines';
import { stepHeight } from './series-drawing';
import { reachOfSpan, spansOf } from './spans';
import { digitsOfTick, writeTick } from './tick-writing';
import { isDatePosition, toNumber, writePlace } from './values';
import { walkOf } from './walks';

/** Why a chart of `series` on `axis` cannot draw `mark`, or `undefined`. */
export function eventRefusal(mark: EventMark, axis: ChartAxis, series: readonly ChartSeries[]): string | undefined {
    if (mark.name.trim() === '') {
        return 'An Event Mark does not say what happened: name it ("Rate cut", "Limit raised").';
    }
    const where = `'${mark.name}'`;
    if (axis.down) {
        return `${where} stands on a chart whose positions run down, where no strip of what happened is drawn yet: run them across, or say it in a Note.`;
    }
    if (!Number.isFinite(mark.at)) {
        return `${where} stands at ${roundTrip(mark.at)}, which is no position.`;
    }
    if (axis.values === 'dates' && !isDatePosition(mark.at)) {
        return `${where} stands at ${roundTrip(mark.at)}, which is no date: a date's position is its day number, from 0001-01-01 to 9999-12-31.`;
    }
    if (axis.values === 'labels' && !(Number.isInteger(mark.at) && mark.at >= 0 && mark.at < axis.labels.length)) {
        return `${where} stands at ${roundTrip(mark.at)}, which is not one of the axis' ${String(axis.labels.length)} labels: a category's position is its index among them.`;
    }
    if (mark.series === undefined) {
        return undefined;
    }
    const of = series.find(s => s.id === mark.series);
    if (of === undefined) {
        return `${where} stands on the series '${mark.series}', which the chart does not have.`;
    }
    if (of.kind === 'observation') {
        return `${where} stands on '${of.name}', an Observation, whose points share positions: label the point by its own name, or leave the series out.`;
    }
    return of.thinned.length === 0 ? undefined
        : `${where} stands on '${of.name}', of which its Chart Source kept only some points: the one it is about may not be among them. Leave the series out.`;
}

/** An Event Mark the chart shows, and its place across. */
export interface ShownEvent {
    /** Its index among the definition's Event Marks. */
    readonly event: number;
    /** Its place across, in pixels. */
    readonly x: number;
}

/** A dot of the strip (ADR-0815), in pixels: one Event Mark, or several closer than a dot is wide. */
export interface PlacedEventMark {
    /** The dot's centre across. */
    readonly x: number;
    /** Its centre's height. */
    readonly y: number;
    /** The Event Marks it stands for, left to right. */
    readonly events: readonly ShownEvent[];
    /** Their tone, or `null` where they have none or differ. */
    readonly tone: ReferenceTone | null;
    /** Their name, or `null` where it found no place. */
    readonly label: ReferenceLabel | null;
    /** The height the line from the dot to a name above it ends at, or `null` for a name beside it. */
    readonly pole: number | null;
}

/** The strip above the plots that names what happened (ADR-0815). */
export interface EventStrip {
    /** Its box, as wide as the plots. */
    readonly box: Box;
    /** Its dots, left to right. */
    readonly marks: readonly PlacedEventMark[];
}

/** The line a named dot of the strip draws down through a panel, in pixels (ADR-0815). */
export interface EventStem {
    /** Its place across. */
    readonly x: number;
    /** Its upper end's height. */
    readonly y1: number;
    /** Its lower end's: the panel's foot, or the point or the bar of the series its mark is about. */
    readonly y2: number;
    /** Its mark's tone, or `null`. */
    readonly tone: ReferenceTone | null;
}

/** The ring around the point of a series an Event Mark is about, in pixels (ADR-0815). */
export interface EventRing {
    /** Its centre across. */
    readonly x: number;
    /** Its centre's height. */
    readonly y: number;
    /** Its mark's tone, or `null`. */
    readonly tone: ReferenceTone | null;
}

/** The frame around the bar of a series an Event Mark is about, in pixels (ADR-0815). */
export interface EventFrame {
    /** Its box, clear of the bar's own. */
    readonly box: Box;
    /** Its mark's tone, or `null`. */
    readonly tone: ReferenceTone | null;
}

/** The radius of a dot of the strip, a marker's. */
export const eventRadius = (lineHeight: number): number => lineHeight / 5;

/** The radius of the ring around the point a mark is about, clear of the point's own marker. */
export const ringRadius = (lineHeight: number): number => lineHeight / 3;

/** How far the frame around the bar a mark is about stands from the bar. */
export const frameGap = 2;

/** How wide an Event Mark's text is in the tooltip before it is wrapped: never past the half of the chart the tooltip opens over. */
export const eventTextWidth = (lineHeight: number, chartWidth: number): number => Math.max(lineHeight, Math.min(lineHeight * 18, chartWidth / 2 - 2 * lineHeight));

/** The most lines of names a strip takes. */
const mostRows = 3;

/** A dot of the strip before the strip has its place down the chart. */
export interface LaidEventMark {
    readonly x: number;
    readonly events: readonly ShownEvent[];
    readonly text: string | null;
    /** The line of text its name stands on, counted up from the dots' own. */
    readonly row: number;
    readonly side: 'right' | 'left';
}

/** A strip laid out across, its height known and its place not. */
export interface LaidEvents {
    readonly marks: readonly LaidEventMark[];
    /** How many lines of names it takes. */
    readonly rows: number;
    /** The Event Marks whose names are not written, by index. */
    readonly unnamed: readonly number[];
}

/** The height of a strip of `rows` lines. */
export const stripHeight = (rows: number, lineHeight: number): number => (rows === 0 ? 0 : rows * lineHeight + lineHeight / 4);

// What a dot writes, the fuller first, each with how many of its events that names.
function textsOf(names: readonly string[]): (readonly [text: string, named: number])[] {
    const distinct = [...new Set(names)];
    const [first] = distinct;
    if (first === undefined) {
        throw new Error('Internal: a dot of the strip stands for no Event Mark.');
    }
    if (names.length === 1) {
        return [[first, 1]];
    }
    if (distinct.length === 1) {
        return [[`${first} ×${grouped(names.length)}`, names.length]];
    }
    const some: readonly [string, number] = [`${first} +${grouped(names.length - 1)}`, 1];
    return names.length <= 3 ? [[names.join(', '), names.length], some] : [some];
}

interface Span {
    readonly left: number;
    readonly right: number;
}

// The orders the names are tried in: from the latest or from the earliest, and each on every line to one side of its dot before the
// other, or on both sides of a line before the next. No one of them leaves out the fewest every time.
const orders: readonly { readonly latestFirst: boolean; readonly sideFirst: boolean }[] = [
    { latestFirst: true, sideFirst: true }, { latestFirst: true, sideFirst: false }, { latestFirst: false, sideFirst: true }, { latestFirst: false, sideFirst: false },
];

/**
 * Lays the dots and names of `shown` out over the plot's width, in at most a quarter of the chart's `height`: each name beside its own
 * dot, or on a line above, where it lies over no other name, no dot and no other name's line. Of the orders tried it keeps the one that
 * leaves out the fewest, on the fewest lines.
 */
export function layEvents(shown: readonly ShownEvent[], marks: readonly EventMark[], plot: Pick<Box, 'x' | 'width'>, lineHeight: number,
    textWidth: (text: string) => number, height: number): LaidEvents {
    const groups: ShownEvent[][] = [];
    for (const s of shown) {
        const last = groups.at(-1);
        if (last !== undefined && s.x - elementAt(last, 0).x < lineHeight / 2) {
            last.push(s);
        } else {
            groups.push([s]);
        }
    }
    if (groups.length === 0) {
        return { marks: [], rows: 0, unnamed: [] };
    }
    const most = Math.min(mostRows, Math.max(1, Math.floor(height / 4 / lineHeight)));
    let best: LaidEvents | undefined;
    for (const order of orders) {
        const laid = layGroups(groups, marks, plot, lineHeight, textWidth, most, order);
        if (best === undefined || laid.unnamed.length < best.unnamed.length || (laid.unnamed.length === best.unnamed.length && laid.rows < best.rows)) {
            best = laid;
        }
    }
    return defined(best, 'the strip laid out');
}

function layGroups(groups: readonly (readonly ShownEvent[])[], marks: readonly EventMark[], plot: Pick<Box, 'x' | 'width'>, lineHeight: number,
    textWidth: (text: string) => number, most: number, { latestFirst, sideFirst }: (typeof orders)[number]): LaidEvents {
    const r = eventRadius(lineHeight);
    // How far a name stands from its own dot or line, from another's, and from another name.
    const [gap, apart, between] = [lineHeight / 4, lineHeight * 0.4, lineHeight * 0.75];
    const [first, last] = [plot.x - 0.01, plot.x + plot.width + 0.01];
    const at = groups.map(g => elementAt(g, 0).x);
    const texts: Span[][] = Array.from({ length: most }, () => []);
    // The lines up to the names placed above the dots, each with the line of text it ends on.
    const poles: { readonly x: number; readonly row: number }[] = [];
    const rowsUp = Array.from({ length: most }, (_, row) => row);
    const sides = latestFirst ? ['right', 'left'] as const : ['left', 'right'] as const;
    const spots = sideFirst ? sides.flatMap(side => rowsUp.map(row => [row, side] as const)) : rowsUp.flatMap(row => sides.map(side => [row, side] as const));

    const place = (i: number, width: number): readonly [row: number, side: LaidEventMark['side']] | undefined => {
        const x = elementAt(at, i);
        return spots.find(([row, side]) => {
            const left = side === 'right' ? x + r + gap : x - r - gap - width;
            const right = left + width;
            const clear = left >= first && right <= last
                && elementAt(texts, row).every(t => (t.right + between <= left && t.right + apart <= x - r) || (t.left >= right + between && t.left >= x + r + apart))
                && (row === 0 ? at.every((o, j) => j === i || o + r + apart <= left || o - r >= right + apart)
                    : poles.every(p => p.row < row || p.x + apart <= left || p.x >= right + apart))
                // Its own line up may cross no name on the way.
                && texts.slice(1, Math.max(1, row)).every(line => line.every(t => t.right + apart <= x || t.left >= x + apart));
            if (clear) {
                elementAt(texts, row).push({ left, right });
                if (row > 0) {
                    poles.push({ x, row });
                }
            }
            return clear;
        });
    };
    const laid: LaidEventMark[] = groups.map((events, i) => ({ x: elementAt(at, i), events, text: null, row: 0, side: 'right' }));
    const named = groups.map(() => 0);
    const turns = groups.map((_, i) => i);
    for (const i of latestFirst ? turns.toReversed() : turns) {
        const mark = elementAt(laid, i);
        for (const [text, count] of textsOf(mark.events.map(e => elementAt(marks, e.event).name))) {
            const found = place(i, textWidth(text));
            if (found !== undefined) {
                const [row, side] = found;
                laid[i] = { ...mark, text, row, side };
                named[i] = count;
                break;
            }
        }
    }
    return {
        marks: laid,
        rows: 1 + greatest(laid.map(m => m.row)),
        unnamed: laid.flatMap((m, i) => m.events.slice(elementAt(named, i)).map(e => e.event)),
    };
}

/** The strip in its place, its foot at `foot`. */
export function placeStrip(laid: LaidEvents, marks: readonly EventMark[], plot: Pick<Box, 'x' | 'width'>, foot: number, lineHeight: number): EventStrip {
    const r = eventRadius(lineHeight);
    const height = stripHeight(laid.rows, lineHeight);
    const line = (row: number): number => foot - lineHeight / 8 - lineHeight / 2 - row * lineHeight;
    return Object.freeze({
        box: Object.freeze({ x: plot.x, y: foot - height, width: plot.width, height }),
        marks: Object.freeze(laid.marks.map(({ x, events, text, row, side }): PlacedEventMark => {
            const away = r + lineHeight / 4;
            return Object.freeze({
                x, y: line(0),
                events: Object.freeze(events.map(e => Object.freeze(e))),
                tone: toneOf(events.map(e => elementAt(marks, e.event))),
                label: text === null ? null : Object.freeze({ text, x: side === 'right' ? x + away : x - away, y: line(row), anchor: side === 'right' ? 'start' : 'end' }),
                pole: text === null || row === 0 ? null : line(row),
            });
        })),
    });
}

/** The tone several Event Marks share, or `null`. */
export function toneOf(marks: readonly EventMark[]): ReferenceTone | null {
    const [first] = marks;
    return first?.tone !== undefined && marks.every(m => m.tone === first.tone) ? first.tone : null;
}

/** The height `s` stands at where `x` is, in its own values: a candle's high, a step's over its interval; `undefined` where it holds none. */
export function heightAt(s: ChartSeries, axis: ChartAxis, candles: readonly DrawnCandle[], x: number): number | undefined {
    if (s.kind === 'priceRange') {
        return candles.find(c => c.from <= x && x <= c.to)?.high;
    }
    if (s.kind === 'distribution') {
        return boxesOf(s).find(b => b.x === x)?.high;
    }
    if (s.kind === 'span') {
        return spansOf(s).filter(b => b.x === x).map(b => reachOfSpan(b)[1])[0];
    }
    if (s.kind === 'amount' || s.kind === 'change') {
        // Its bars' points may be handed in any order (ADR-0750), and one of a walk with no bar holds none (ADR-0751).
        const held = s.kind === 'amount' ? s.points.find(p => p.x === x)?.y : walkOf(s).find(step => step.x === x && step.base !== null)?.stands;
        return held === undefined || held === null ? undefined : toNumber(held);
    }
    if (s.sampler !== undefined) {
        const v = x < s.sampler.from || x > s.sampler.to ? null : s.sampler.valueAt(x);
        return v === null ? undefined : toNumber(v);
    }
    if (s.held !== undefined) {
        const held = pointAt(s, x)?.point.y;
        return held === undefined || held === null ? undefined : toNumber(held);
    }
    // The first point at or after x.
    let i = 0;
    for (let high = s.points.length; i < high;) {
        const mid = (i + high) >>> 1;
        if (elementAt(s.points, mid).x < x) {
            i = mid + 1;
        } else {
            high = mid;
        }
    }
    const stepped = s.kind === 'rateOverInterval' || s.kind === 'amountPerPeriod';
    // A step that follows its point holds from the last point at or before x.
    if (stepped && s.step === 'following' && s.points[i]?.x !== x) {
        i--;
    }
    const p = s.points[i];
    if (p === undefined || p.y === null) {
        return undefined;
    }
    const inside = stepped && (s.step === 'preceding' ? i > 0 : i < s.points.length - 1);
    // A step's point at the data's edge has no interval, and stands at its own position alone.
    return inside ? stepHeight(s, axis, i) : p.x === x ? toNumber(p.y) : undefined;
}

/** The dot of `strip` a pointer at `x`, `y` is over: the one whose name it is on, or else the nearest across. */
export function eventMarkAt(strip: EventStrip, x: number, y: number, lineHeight: number, textWidth: (text: string) => number): number {
    const over = strip.marks.findIndex(({ label }) => {
        if (label === null || Math.abs(y - label.y) > lineHeight / 2) {
            return false;
        }
        const left = label.anchor === 'start' ? label.x : label.x - textWidth(label.text);
        return x >= left && x <= left + textWidth(label.text);
    });
    return over >= 0 ? over
        : strip.marks.reduce((best, m, i) => (Math.abs(m.x - x) < Math.abs(elementAt(strip.marks, best).x - x) ? i : best), 0);
}

/** An Event Mark's position as it is read: as a place is, and a number with every digit it has. */
export function eventPosition(axis: ChartAxis, at: number): string {
    return axis.values === 'numbers' && axis.formatCode !== undefined ? writeTick(at, digitsOfTick(at), axis.formatCode) : writePlace(axis, at);
}

/** What an Event Mark says of itself: its name and its position. */
export const sayEvent = (mark: EventMark, axis: ChartAxis): string => `${mark.name} at ${eventPosition(axis, mark.at)}`;

// Up to this many are named, and more are counted.
const mostNamed = 3;

/** What the Notes say of a chart's Event Marks: those outside the range, those whose series holds no value there, and those with no room for their names. */
export function eventNotes(marks: readonly EventMark[], axis: ChartAxis, outside: readonly number[], afloat: readonly number[], unnamed: readonly number[]): string[] {
    const some = (events: readonly number[]): string => (events.length <= mostNamed
        ? events.map(i => sayEvent(elementAt(marks, i), axis)).join(', ') : `${grouped(events.length)} of ${grouped(marks.length)}`);
    return ([
        ['Events outside the range drawn', outside],
        ['Events drawn on no point, their series holding no value there', afloat],
        ['Events with no room for their names', unnamed],
    ] as const).flatMap(([what, events]) => (events.length === 0 ? [] : [`${what}: ${some(events)}.`]));
}

// The most the summary says one by one.
const mostSaid = 10;

/** What the summary says of the Event Marks the chart shows, for a screen reader, or `undefined` where it shows none. */
export function summaryOfEvents(marks: readonly EventMark[], axis: ChartAxis, series: readonly ChartSeries[], strip: EventStrip | null): string | undefined {
    const shown = strip === null ? [] : strip.marks.flatMap(m => m.events.map(e => elementAt(marks, e.event)));
    if (shown.length === 0) {
        return undefined;
    }
    const said = shown.slice(0, mostSaid).map(m => {
        const on = m.series === undefined ? undefined : series.find(s => s.id === m.series);
        return `${sayEvent(m, axis)}${on === undefined ? '' : ` on ${on.name}`}${m.text === undefined ? '' : `: ${m.text.trim().replace(/\.+$/, '')}`}`;
    });
    const more = shown.length - said.length;
    return `${grouped(shown.length)} ${shown.length === 1 ? 'event' : 'events'}: ${said.join('; ')}${more === 0 ? '' : `; and ${grouped(more)} more`}.`;
}

/** An Event Mark as a field of a file writes it: its name, and its text after it. */
export const writeEvent = (mark: EventMark): string => (mark.text === undefined ? mark.name : `${mark.name}: ${mark.text}`);
