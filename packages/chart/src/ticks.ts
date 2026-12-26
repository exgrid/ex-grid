// Ticks and labels for both axes (ticket 04). Text is never measured: widths come from the estimate the
// caller hands in (ADR-0021).
import { areNamed, spanLines, type AxisSpan, type Sessions } from './axis-spans';
import {
    addMonths, atMilliseconds, dateOf, dayNumber, isoDate, millisecondsOf, momentOf, monthName, monthYear, msPerDay, timeText, wholeDay, yearMonth, yearOnly, type CivilDate,
} from './day-numbers';
import { upToPlaces } from './invariant-text';
import type { AxisClock, ChartAxis } from './model';
import { elementAt, unreachable } from './must';
import { least, lowerBound, roundHalfToEven, roundToDigits } from './numbers';
import { digitsBetween, digitsOfStep, digitsOfTick, writeTick, type TickDigits } from './tick-writing';
import { writePoint, writeTickPosition } from './values';

/** Where a horizontal axis puts its ticks. */
export type TickPlacement =
    /** The default for the axis: calendar boundaries for dates, round numbers for numbers, every category. */
    | 'auto'
    /** At calendar boundaries, the finest that fits: years, quarters, months or days, and a clock's hours, minutes and seconds where the positions have times (ADR-0816). */
    | 'calendar'
    /** At every position some series has a point at. */
    | 'everyPoint'
    /** At the market's tenors counted from the first date: 1M, 3M, 6M, 1Y, 2Y, 3Y, 5Y, 7Y, 10Y … */
    | 'tenors'
    /** At the positions the axis names. */
    | 'named';

/** How a date tick is labelled: the finest format the ticks need, 2026, 2026-10, 2026-10-19, Oct 2026, or a tenor. */
export type DateLabel = 'auto' | 'year' | 'yearMonth' | 'date' | 'monthYear' | 'tenor';

/** How the horizontal axis is ticked and labelled: three independent choices. */
export interface AxisStyle {
    /** Where the ticks go; `auto` by default. */
    readonly placement?: TickPlacement;
    /** How a date tick is labelled; `auto` by default. */
    readonly label?: DateLabel;
    /** The labels' angle: 0 (the default), 45 or 90 degrees, read upwards. */
    readonly angle?: number;
}

/** A tick: where it stands on the axis, and its label, or `null` where it was left out so as not to touch its neighbour. */
export interface AxisTick {
    /** The position, in the axis' units. */
    readonly position: number;
    /** The label, or `null`. */
    readonly label: string | null;
}

/** The ticks of an axis, laid out: every tick is drawn; a label that would touch its neighbour is left out. */
export interface AxisTicks {
    /** The ticks, in order. */
    readonly ticks: readonly AxisTick[];
    /** How far the labels reach from the axis, in pixels. */
    readonly depth: number;
    /** How many ticks kept their label. */
    readonly labelled: number;
    /** The angle the labels are written at: the one asked for, or the one at which the names under bars fit (ADR-0750). */
    readonly angle: number;
    /** What the labels leave unsaid and is to be named under them: the day of a time (ADR-0816), the month of a day or the year of a month (ADR-0946). */
    readonly under?: AxisSpan;
}

/** Round-number ticks: the range they cover and their step. */
export interface NiceTicks {
    /** The first tick. */
    readonly min: number;
    /** The last. */
    readonly max: number;
    /** The step between them. */
    readonly step: number;
}

const tenorMonths = [1, 3, 6, 12, 24, 36, 60, 84, 120, 180, 240, 300, 360, 480, 600] as const;

/** A tenor in years written as the market writes it: 6M, 18M, 1Y, 2.5Y. */
export function tenor(years: number): string {
    const months = years * 12;
    if (Math.abs(months - roundHalfToEven(months)) < 1e-6) {
        const m = roundHalfToEven(months);
        return m % 12 === 0 ? `${String(Math.trunc(m / 12))}Y` : `${String(m)}M`;
    }
    const weeks = years * 52;
    if (years < 1 / 12 && Math.abs(weeks - roundHalfToEven(weeks)) < 1e-6) {
        return `${String(roundHalfToEven(weeks))}W`;
    }
    return `${upToPlaces(years, 2)}Y`;
}

/** The whole decades that hold `min` to `max`, both above zero: the bounds of a logarithmic axis (ADR-0290). */
export function decades(min: number, max: number): readonly [min: number, max: number] {
    if (!(min > 0) || !(max > 0)) {
        return [1, 10];
    }
    const lo = 10 ** Math.floor(Math.log10(min) + 1e-9);
    const hi = 10 ** Math.ceil(Math.log10(max) - 1e-9);
    return hi > lo ? [lo, hi] : [lo, lo * 10];
}

/**
 * A logarithmic axis' ticks between `min` and `max`, both above zero (ADR-0290): every 1, 2 and 5 times a
 * power of ten across up to three decades, every power of ten across more, every whole multiple within one.
 */
export function logSteps(min: number, max: number): readonly number[] {
    if (!(min > 0) || !(max > min)) {
        return min > 0 ? [min] : [];
    }
    const span = Math.log10(max / min);
    const multiples = span < 1 ? [1, 2, 3, 4, 5, 6, 7, 8, 9] : span <= 3 ? [1, 2, 5] : [1];
    const ticks: number[] = [];
    for (let e = Math.floor(Math.log10(min)) - 1; e <= Math.ceil(Math.log10(max)); e++) {
        for (const m of multiples) {
            const t = roundToDigits(m * 10 ** e, 12 - Math.min(12, Math.max(0, e)));
            if (t >= min * (1 - 1e-9) && t <= max * (1 + 1e-9)) {
                ticks.push(t);
            }
        }
    }
    return ticks;
}

/** Round-number ticks covering `min` to `max`, about `target` of them, at a step of 1, 2, 2.5 or 5 times a power of ten. */
export function nice(min: number, max: number, target = 5): NiceTicks {
    let lo = min;
    let hi = max;
    if (lo === hi) {
        const pad = lo === 0 ? 1 : Math.abs(lo) / 10;
        lo -= pad;
        hi += pad;
    }
    const raw = (hi - lo) / Math.max(target, 1);
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map(f => f * mag).find(s => s >= raw * (1 - 1e-9));
    if (step === undefined) {
        throw new Error(`Internal: no round step covers ${String(raw)}.`);
    }
    return covering(lo, hi, step);
}

/** {@link nice} for counts, none of whose ticks is a part of one (ADR-0903): a step of 1 where it would be less, and of 2 where it
 * would be 2.5, the one round step above 1 that is no whole number. */
export function niceCounts(min: number, max: number, target = 5): NiceTicks {
    const { step } = nice(min, max, target);
    return covering(min, max === min ? min + 1 : max, Number.isInteger(step) ? step : step < 1 ? 1 : 2);
}

function covering(lo: number, hi: number, step: number): NiceTicks {
    return { min: Math.floor(lo / step + 1e-9) * step, max: Math.ceil(hi / step - 1e-9) * step, step };
}

/** The positions of round-number ticks from `min` to `max` at `step`. */
export function steps(min: number, max: number, step: number): readonly number[] {
    const n = Math.trunc(roundHalfToEven((max - min) / step));
    if (n + 1 < 0) {
        throw new RangeError(`${String(n + 1)} ticks is not a count.`);
    }
    return Array.from({ length: n + 1 }, (_, i) => roundToDigits(min + i * step, 12));
}

/**
 * The horizontal axis' ticks over `from` to `to`, placed on the plot by `map`, in pixels, with labels left
 * out where they would touch. `points` are the positions series have points at; `sessions` are those of an axis that spaces dates evenly,
 * or the bars and candles of one that does not, where a tick stands at the first of its step and a step with none has no tick (ADR-0816, ADR-0946). `textWidth` estimates a
 * label's width and `lineHeight` is a label's height, in pixels.
 */
export function horizontalTicks(axis: ChartAxis, style: AxisStyle, from: number, to: number, points: Iterable<number>,
    map: (position: number) => number, sessions: Sessions | undefined, textWidth: (text: string) => number, lineHeight: number, gap = 4): AxisTicks {
    const { placement: declared = 'auto', angle = 0 } = style;
    const placement: TickPlacement = declared === 'auto'
        ? axis.values === 'dates' ? 'calendar' : axis.values === 'labels' ? 'everyPoint' : axis.named.length > 0 ? 'named' : 'calendar'
        : declared;
    const label = style.label === undefined ? 'auto' : style.label;
    const ticks: (readonly [number, string])[] = [];
    let under: AxisSpan | undefined;
    // A style that names how dates are written says it for every tick, and times without a date are of no day (ADR-0946).
    const grouped = axis.grouped && label === 'auto' && !timesAlone(from, to);
    const plot = sessions !== undefined && sessions.half === undefined ? roomOf(sessions.shown, map) : Math.abs(map(to + halfOf(sessions)) - map(from - halfOf(sessions)));
    // Two short numbers side by side need more between them than two dates do.
    const room: TickRoom = { plot, textWidth, gap: grouped ? Math.max(gap, lineHeight / 2) : gap };
    const isNamedUnder = (span: AxisSpan): boolean => areNamedUnder(span, from, to, map, sessions, room);
    if (axis.effectiveScale === 'logarithmic' && from > 0) {
        for (const x of logSteps(from, to)) {
            ticks.push([x, axis.format === undefined ? writeTick(x, digitsOfTick(x), axis.formatCode) : axis.format(x)]);
        }
    } else if (axis.values === 'labels') {
        axis.labels.forEach((text, i) => ticks.push([i, text]));
    } else if (placement === 'named') {
        for (const [position, text] of axis.named) {
            if (position >= from && position <= to) {
                ticks.push([position, text]);
            }
        }
    } else if (axis.values === 'dates' && from === to && (placement === 'calendar' || placement === 'everyPoint')) {
        // One date alone has no step and no room under it: it says all of itself.
        ticks.push([from, label === 'auto' ? writePoint(axis, from) : ownLabel(label, from, from, 'day', 'day')]);
    } else if (placement === 'everyPoint') {
        const xs = [...new Set([...points].filter(x => x >= from && x <= to))].toSorted((a, b) => a - b);
        const digits = digitsBetween(axis.values === 'numbers' ? xs : []);
        const unit = grouped && xs.length > 1 ? coarser(unitOf(axis.clock), unitApart(least(xs.slice(1).map((x, i) => x - elementAt(xs, i))))) : unitOf(axis.clock);
        const over = spanOver(unit);
        const parted = grouped && (over === undefined || over === 'day' || isNamedUnder(over));
        if (parted) {
            under = over;
        } else if (axis.values === 'dates' && label === 'auto' && axis.clock !== 'day') {
            under = !(axis.formatCode !== undefined && writesDay(axis)) && !timesAlone(from, to) ? 'day' : undefined;
        }
        for (const x of xs) {
            ticks.push([x, axis.values === 'numbers' ? numberLabel(axis, x, digits) : parted ? partLabel(x, unit, axis.clock) : labelOf(axis, label, x, from, unitOf(axis.clock), axis.clock)]);
        }
    } else if (placement === 'tenors') {
        for (const m of tenorMonths) {
            const x = axis.values === 'dates' ? dayOfDate(addMonths(dateOf(wholeDay(from)), m)) : from + m / 12;
            if (x <= to) {
                ticks.push([x, axis.values === 'dates' && label !== 'tenor' && label !== 'auto' ? labelOf(axis, label, x, from, 'day', 'day') : tenor(m / 12)]);
            }
        }
    } else if (axis.values === 'dates') {
        const coded = axis.formatCode !== undefined && label === 'auto' && !grouped ? codedCalendar(axis, from, to, sessions, room) : undefined;
        const { unit, standing } = coded === undefined ? ownCalendar(axis, label, from, to, sessions, room, grouped ? isNamedUnder : undefined) : coded;
        if (ofClock(unit)) {
            under = label === 'auto' && !(coded !== undefined && writesDay(axis)) && !timesAlone(from, to) ? 'day' : undefined;
        } else if (grouped) {
            under = spanOver(unit);
        }
        // A tick at a session says the session's own time, and one of a clock's step what the step has.
        const clock = sessions === undefined ? (unit === 'second' || unit === 'millisecond' ? unit : 'minute') : axis.clock;
        for (const x of standing) {
            ticks.push([x, coded !== undefined ? writeTickPosition(axis, x) : grouped ? partLabel(x, unit, clock) : ownLabel(label, x, from, unit, clock)]);
        }
        const [first, second] = ticks;
        if (sessions?.half !== undefined && first !== undefined && second !== undefined
            && Math.abs(map(second[0]) - map(first[0])) < (textWidth(first[1]) + textWidth(second[1])) / 2 + room.gap) {
            // The first bar of a month whose rest is not there gives way to the next month's.
            ticks.shift();
        }
    } else {
        const n = nice(from, to, 6);
        const digits = digitsOfStep(n.step, from, to);
        for (const x of steps(n.min, n.max, n.step)) {
            if (x >= from - 1e-9 && x <= to + 1e-9) {
                ticks.push([x, writeTick(x, digits, axis.formatCode)]);
            }
        }
    }
    const fitted = fitLabels(ticks, angle, map, textWidth, lineHeight, room.gap);
    return under === undefined ? fitted : Object.freeze({ ...fitted, under });
}

// What the labels of a unit leave unsaid where they stand in groups (ADR-0946).
const spanOver = (unit: Unit): AxisSpan | undefined => (ofClock(unit) ? 'day' : unit === 'day' ? 'month' : unit === 'year' ? undefined : 'year');

// A tick's own part of its date, which what stands under it makes whole: `19`, `Oct`, or a time.
function partLabel(x: number, unit: Unit, clock: AxisClock): string {
    if (ofClock(unit) || unit === 'year') {
        return ownLabel('auto', x, x, unit, clock);
    }
    const date = dateOf(wholeDay(x));
    return unit === 'day' ? String(date.day) : monthName(date);
}

// Whether the months or the years under the ticks have the room for their names (ADR-0946).
function areNamedUnder(span: AxisSpan, from: number, to: number, map: (position: number) => number, sessions: Sessions | undefined, { plot, textWidth, gap }: TickRoom): boolean {
    return areNamed(spanLines(span, from, to, map, sessions, { start: map(from - halfOf(sessions)), length: plot }), textWidth, gap);
}

const halfOf = (sessions: Sessions | undefined): number => (sessions?.half === undefined ? 0 : sessions.half);

/** Keeps each label whose footprint along the axis clears the last kept one's; every tick stays. */
export function fitLabels(ticks: readonly (readonly [position: number, label: string])[], angle: number, map: (position: number) => number,
    textWidth: (text: string) => number, lineHeight: number, gap: number): AxisTicks {
    const rad = angle * Math.PI / 180;
    const result: AxisTick[] = [];
    let lastEnd = -Infinity;
    let depth = 0;
    let labelled = 0;
    for (const [x, text] of ticks) {
        const w = textWidth(text);
        // Along the axis a label at an angle takes its height's share, not its width's; read upwards, it
        // is anchored at its tick, so its footprint starts there.
        const along = w * Math.cos(rad) + lineHeight * Math.sin(rad);
        const px = map(x);
        const start = angle === 0 ? px - along / 2 : px - lineHeight * Math.sin(rad) / 2;
        if (start >= lastEnd + gap) {
            result.push(Object.freeze({ position: x, label: text }));
            labelled++;
            lastEnd = start + along;
            depth = Math.max(depth, w * Math.sin(rad) + lineHeight * Math.cos(rad));
        } else {
            result.push(Object.freeze({ position: x, label: null }));
        }
    }
    return Object.freeze({ ticks: Object.freeze(result), depth, labelled, angle });
}

/** The chart around the names under its bars, in pixels: how far across they may reach, and how far down. */
export interface NameRoom {
    /** The chart's width, which no name crosses. */
    readonly width: number;
    /** How far down a name at an angle may reach; one that would reach further is cut. */
    readonly depth: number;
}

/**
 * The names under bars (ADR-0750): each category's, written at the first of the asked angle, 45 and 90 degrees at
 * which every one of them stands clear of its neighbours and inside the chart. Where even upright names do not
 * fit, those that would touch are left out, which `labelled` counts.
 */
export function nameTicks(names: readonly (readonly [position: number, name: string])[], asked: number, map: (position: number) => number,
    textWidth: (text: string) => number, lineHeight: number, room: NameRoom, gap = 4): AxisTicks {
    const placed = names.map(([position, name]) => ({ position, name, x: map(position) }));
    for (const angle of asked < 45 ? [asked, 45] : asked < 90 ? [asked] : []) {
        const sin = Math.sin(angle * Math.PI / 180);
        const cos = Math.cos(angle * Math.PI / 180);
        let end = -Infinity;
        let depth = 0;
        const ticks: AxisTick[] = [];
        for (const { position, name, x } of placed) {
            // A slanted name is cut where it would reach too far down or past the chart's left edge, unless it would
            // keep more of itself upright.
            const length = angle === 0 ? Infinity : Math.min(room.depth / sin, (x - lineHeight * sin / 2) / cos);
            if (length < room.depth && textWidth(name) > length) {
                break;
            }
            const label = cut(name, length, textWidth);
            const w = textWidth(label);
            // Slanted names lie side by side, so what keeps them apart is their height across the slant.
            const start = angle === 0 ? x - w / 2 : x - lineHeight / sin;
            if (start < end || (angle === 0 && (start < 0 || x + w / 2 > room.width))) {
                break;
            }
            end = angle === 0 ? x + w / 2 + gap : x;
            depth = Math.max(depth, w * sin + lineHeight * cos);
            ticks.push(Object.freeze({ position, label }));
        }
        if (ticks.length === placed.length) {
            return Object.freeze({ ticks: Object.freeze(ticks), depth, labelled: ticks.length, angle });
        }
    }
    return fitLabels(placed.map(({ position, name }) => [position, cut(name, room.depth, textWidth)] as const), 90, map, textWidth, lineHeight, 0);
}

// A name cut to `length` pixels, `…` saying so.
export function cut(name: string, length: number, textWidth: (text: string) => number): string {
    if (textWidth(name) <= length) {
        return name;
    }
    const letters = Array.from(name);
    let kept = letters.length;
    while (kept > 1 && textWidth(`${letters.slice(0, kept).join('').trimEnd()}…`) > length) {
        kept--;
    }
    return `${letters.slice(0, kept).join('').trimEnd()}…`;
}

type ClockUnit = 'millisecond' | 'second' | 'minute' | 'hour';

type Unit = ClockUnit | 'day' | 'month' | 'quarter' | 'year';

interface CalendarStep {
    readonly kind: Unit;
    readonly every: number;
}

const stepsOf = (kind: Unit, every: readonly number[]): readonly CalendarStep[] => every.map(n => ({ kind, every: n }));

// A clock's steps, each a whole number of times in the unit above it, then the calendar's.
const calendarSteps: readonly CalendarStep[] = [
    ...stepsOf('millisecond', [1, 2, 5, 10, 20, 50, 100, 200, 500]), ...stepsOf('second', [1, 2, 5, 10, 15, 30]), ...stepsOf('minute', [1, 2, 5, 10, 15, 30]),
    ...stepsOf('hour', [1, 2, 3, 6, 12]), ...stepsOf('day', [1, 2, 7]), ...stepsOf('month', [1]), ...stepsOf('quarter', [1]), ...stepsOf('month', [6]),
    ...stepsOf('year', [1, 2, 5, 10, 25, 50]),
];

const unitOrder: readonly Unit[] = ['millisecond', 'second', 'minute', 'hour', 'day', 'month', 'quarter', 'year'];

const clockUnits: Readonly<Record<ClockUnit, number>> = { millisecond: 1, second: 1000, minute: 60_000, hour: 3_600_000 };

const ofClock = (unit: Unit): unit is ClockUnit => unit in clockUnits;

// The unit no tick is finer than, for the positions' Clock.
const unitOf = (clock: AxisClock): Unit => clock;

const coarser = (a: Unit, b: Unit): Unit => (unitOrder.indexOf(a) >= unitOrder.indexOf(b) ? a : b);

// A day whose names are the longest a code writes: a Wednesday in September, in the evening.
const widestDay = dayNumber(2026, 9, 30) + 22 / 24;

/** A part of a moment a date code writes. */
export type DatePart = 'year' | 'month' | 'day' | 'weekday' | 'hour' | 'minute' | 'second' | 'millisecond';

/**
 * The parts of a moment a date code tells apart (ADR-0420, ADR-0816), found by writing moments that differ in one of them alone. A weekday's
 * name is no day, since it comes again in a week, and a clock of twelve hours without its half is no hour.
 */
export function partsWritten(write: (position: number) => string): ReadonlySet<DatePart> {
    const day = dayNumber(2001, 2, 3);
    const time = ((4 * 60 + 5) * 60 + 6) * 1000 + 7;
    const at = (d: number, ms: number): string => write(atMilliseconds(d * msPerDay + ms));
    const text = at(day, time);
    const hour = 3_600_000;
    const probes: readonly (readonly [DatePart, readonly string[]])[] = [
        ['year', [at(dayNumber(2002, 2, 3), time)]], ['month', [at(dayNumber(2001, 3, 3), time)]], ['day', [at(day + 1, time), at(day + 7, time)]],
        ['hour', [at(day, time + hour), at(day, time + 12 * hour)]], ['minute', [at(day, time + 60_000)]], ['second', [at(day, time + 1000)]],
        ['millisecond', [at(day, time + 1)]],
    ];
    const written = new Set(probes.flatMap(([part, others]) => (others.every(other => other !== text) ? [part] : [])));
    if (!written.has('day') && at(day + 1, time) !== text) {
        written.add('weekday');
    }
    return written;
}

/** Whether a code writes anything of the date: a day, its weekday, a month or a year. */
export const writesDate = (parts: ReadonlySet<DatePart>): boolean => (['day', 'weekday', 'month', 'year'] as const).some(part => parts.has(part));

const writesDay = (axis: ChartAxis): boolean => partsWritten(x => writeTickPosition(axis, x)).has('day');

// Whether every position is a time without a date, held on 0001-01-01 (ADR-0816).
const timesAlone = (from: number, to: number): boolean => from >= 0 && to < 1;

interface TickRoom {
    // The plot's length along the axis, in pixels.
    readonly plot: number;
    readonly textWidth: (text: string) => number;
    readonly gap: number;
}

interface Calendar {
    readonly unit: Unit;
    // Where its ticks stand.
    readonly standing: readonly number[];
}

// The finest step whose labels, at their usual width, fit side by side across the plot, and none finer than the positions' Clock. `isNamedUnder` is there where the
// labels stand in groups: then they are each their own part of a date, and a step is taken only where what stands under it is named (ADR-0946).
function ownCalendar(axis: ChartAxis, label: DateLabel, from: number, to: number, sessions: Sessions | undefined, room: TickRoom, isNamedUnder: ((span: AxisSpan) => boolean) | undefined): Calendar {
    const { textWidth } = room;
    // A tick at a session says the session's own time.
    const timed = (unit: Unit): string => timeText(0, sessions !== undefined ? axis.clock : unit === 'second' || unit === 'millisecond' ? unit : 'minute');
    const width = (unit: Unit): number => textWidth(unit === 'year' ? '2026' : ofClock(unit) ? timed(unit)
        : isNamedUnder === undefined ? (unit === 'day' ? '2026-10-19' : '2026-10') : unit === 'day' ? '30' : 'May');
    // Times without a date have no day to be ticked at.
    const last: Unit = timesAlone(from, to) && axis.clock !== 'day' ? 'hour' : 'year';
    const offered = calendarSteps.filter(s => coarser(s.kind, last) === last);
    const found = finestThatFits(offered, coarser(label === 'auto' ? unitOf(axis.clock) : 'day', apartOf(sessions)), from, to, sessions, room, width, isNamedUnder);
    if (found !== undefined) {
        return found;
    }
    const step = elementAt(offered, offered.length - 1);
    return { unit: step.kind, standing: standingAt(from, to, step, sessions, Infinity) };
}

// The finest step the axis' code tells apart, so no two ticks read alike, whose labels fit as wide as the code writes a long date (ADR-0420);
// a code of the time alone takes no step of a day or more. `undefined` where that leaves no tick to write (ADR-0816).
function codedCalendar(axis: ChartAxis, from: number, to: number, sessions: Sessions | undefined, room: TickRoom): Calendar | undefined {
    const write = (x: number): string => writeTickPosition(axis, x);
    const parts = partsWritten(write);
    const written = unitOrder.find(unit => parts.has(unit === 'quarter' ? 'month' : unit) || (unit === 'day' && parts.has('weekday')));
    if (written === undefined) {
        throw new Error('Internal: a code that tells no dates apart was not refused.');
    }
    const offered = writesDate(parts) ? calendarSteps : calendarSteps.filter(s => ofClock(s.kind));
    const width = room.textWidth(write(widestDay));
    const found = finestThatFits(offered, coarser(coarser(unitOf(axis.clock), written), apartOf(sessions)), from, to, sessions, room, () => width);
    return found === undefined || found.standing.length === 0 ? undefined : found;
}

// What tells positions from one another where at least `days` lie between any two: a bar of a month is said by its month, whichever of its days it stands at.
const unitApart = (days: number): Unit => (days >= 365 ? 'year' : days >= 28 ? 'month' : 'millisecond');

const apartOf = (sessions: Sessions | undefined): Unit => (sessions?.half === undefined || sessions.shown.length < 2 ? 'millisecond' : unitApart(2 * sessions.half));

function finestThatFits(offered: readonly CalendarStep[], finest: Unit, from: number, to: number, sessions: Sessions | undefined, room: TickRoom,
    width: (unit: Unit) => number, isNamedUnder?: (span: AxisSpan) => boolean): Calendar | undefined {
    const { plot, textWidth, gap } = room;
    // A step within the day needs the room for each day's name under it (ADR-0816).
    const days = sessions === undefined || sessions.half !== undefined ? to - from : new Set(sessions.shown.map(x => momentOf(x).day)).size;
    const named = Math.floor(from) === Math.floor(to) || plot / days >= textWidth('2026-10-19') + gap;
    for (const s of offered) {
        if (unitOrder.indexOf(s.kind) < unitOrder.indexOf(finest) || (ofClock(s.kind) && !named)) {
            continue;
        }
        const label = width(s.kind) + gap;
        const standing = standingAt(from, to, s, sessions, plot / label);
        if (plot / Math.max(1, standing.length) < label) {
            continue;
        }
        const span = ofClock(s.kind) ? undefined : spanOver(s.kind);
        if (isNamedUnder === undefined || span === undefined || isNamedUnder(span)) {
            return { unit: s.kind, standing };
        }
    }
    return undefined;
}

// The plot's length under evenly spaced sessions: from the first to the last, and half a slot at either end. The range itself may end
// where no session stands. One session has the room for any name.
function roomOf(shown: readonly number[], map: (position: number) => number): number {
    const slots = shown.length - 1;
    return slots < 1 ? Infinity : Math.abs(map(elementAt(shown, slots)) - map(elementAt(shown, 0))) * shown.length / slots;
}

// Where a step's ticks stand, at least as many as are too many where there are more than `most`. On an axis that spaces dates evenly each is
// the first session of its step, and a step with none has no tick: Monday's is not Saturday's (ADR-0816).
function standingAt(from: number, to: number, step: CalendarStep, sessions: Sessions | undefined, most: number): readonly number[] {
    if (sessions?.half !== undefined) {
        return standingAtBars(from, to, step, sessions, sessions.half, most);
    }
    if (sessions !== undefined && step.kind === 'day' && step.every < 7) {
        // Every other day is every other day that traded, or a weekend would leave two side by side.
        return firstSessions(sessions, msPerDay, Infinity).filter((_, i) => i % step.every === 0);
    }
    if (!ofClock(step.kind)) {
        if (sessions === undefined) {
            return calendarTicks(from, to, step.kind, step.every);
        }
        // Packed sessions begin at an open, not at midnight, and the day it opens is shown whole.
        const [open = to] = firstSessions(sessions, msPerDay, 1);
        const ticks = calendarTicks(Math.min(from, Math.floor(open)), to, step.kind, step.every);
        return ticks.flatMap((x, i) => {
            const at = sessions.shown[lowerBound(sessions.shown, x)];
            const next = ticks[i + 1];
            return at === undefined || (next !== undefined && at >= next) ? [] : [at];
        });
    }
    const length = clockUnits[step.kind] * step.every;
    if (sessions === undefined) {
        const ticks: number[] = [];
        const end = millisecondsOf(to);
        for (let ms = Math.ceil(millisecondsOf(from) / length) * length; ms <= end && ticks.length <= most; ms += length) {
            ticks.push(atMilliseconds(ms));
        }
        return ticks;
    }
    return firstSessions(sessions, length, most);
}

// Where the ticks of an axis in proportion to time stand among its bars (ADR-0946): each at the first bar of its step, and at the step's own start where it has none and
// no bar lies there. A step the range starts in the middle of has none.
function standingAtBars(from: number, to: number, { kind, every }: CalendarStep, sessions: Sessions, half: number, most: number): readonly number[] {
    const { shown, before } = sessions;
    if (ofClock(kind)) {
        return standingWithin(from, to, clockUnits[kind] * every, sessions, half, most);
    }
    // A step of days is counted from the range's first, and a longer one from the month or the year the first bar is of, where the bars lie so far apart.
    const day = Math.floor(from);
    const { year, month } = dateOf(day);
    const apart = apartOf(sessions);
    const starts = calendarTicks(apart === 'year' ? dayNumber(year, 1, 1) : apart === 'month' ? dayNumber(year, month, 1) : day, to, kind, every);
    return starts.flatMap((start, i) => {
        const next = starts[i + 1];
        const at = lowerBound(shown, start);
        const [last = -Infinity, bar = Infinity] = [shown[at - 1], shown[at]];
        if (bar < (next === undefined ? Infinity : next)) {
            return before !== undefined && before >= start ? [] : [bar];
        }
        return start < from || start - last <= half || bar - start <= half ? [] : [start];
    });
}

// The same for a step of `length` milliseconds, which may be far shorter than the bars are apart: the starts that lie under a bar are passed over at once.
function standingWithin(from: number, to: number, length: number, { shown, before }: Sessions, half: number, most: number): readonly number[] {
    // Whole milliseconds, which a position's fraction of a day is a little off.
    const bars = shown.map(millisecondsOf);
    const [first, end, room] = [millisecondsOf(from), millisecondsOf(to), Math.round(2 * half * msPerDay) / 2];
    const stepOf = (ms: number): number => Math.floor(ms / length) * length;
    const ticks: number[] = [];
    for (let start = stepOf(first); start <= end && ticks.length <= most;) {
        const at = lowerBound(bars, start);
        const [last = -Infinity, bar = Infinity] = [bars[at - 1], bars[at]];
        if (bar < start + length) {
            if (before === undefined || millisecondsOf(before) < start) {
                ticks.push(elementAt(shown, at));
            }
            start += length;
        } else if (start - last <= room || bar - start <= room) {
            start = Math.max(start + length, stepOf(bar - start <= room ? bar : last + room));
        } else {
            if (start >= first) {
                ticks.push(atMilliseconds(start));
            }
            start += length;
        }
    }
    return ticks;
}

// The first session of each step of `length` milliseconds, at most one more than `most`. The step the range starts in the middle of has
// none, as across a proportional axis; the data's own first step has, at the open.
function firstSessions(sessions: Sessions, length: number, most: number): readonly number[] {
    const ticks: number[] = [];
    let before = sessions.before === undefined ? -Infinity : Math.floor(millisecondsOf(sessions.before) / length);
    for (const x of sessions.shown) {
        const at = Math.floor(millisecondsOf(x) / length);
        if (at > before && ticks.length <= most) {
            ticks.push(x);
            before = at;
        }
    }
    return ticks;
}

const dayOfDate = (d: CivilDate): number => dayNumber(d.year, d.month, d.day);

function calendarTicks(from: number, to: number, kind: Exclude<Unit, ClockUnit>, every: number): number[] {
    const start = wholeDay(Math.ceil(from));
    const end = wholeDay(Math.floor(to));
    const first = dateOf(start);
    let d: CivilDate = kind === 'day' ? first : { year: first.year, month: 1, day: 1 };
    const result: number[] = [];
    for (let day = dayOfDate(d); day <= end; day = dayOfDate(d)) {
        let on: boolean;
        switch (kind) {
            case 'day':
                on = true;
                break;
            case 'month':
                on = d.day === 1 && (d.month - 1) % every === 0;
                break;
            case 'quarter':
                on = d.day === 1 && (d.month - 1) % 3 === 0;
                break;
            case 'year':
                on = d.day === 1 && d.month === 1 && d.year % every === 0;
                break;
            default:
                return unreachable(kind);
        }
        if (on && day >= start) {
            result.push(day);
        }
        d = kind === 'day' ? dateOf(day + every) : kind === 'year' ? addMonths(d, 12) : addMonths(d, 1);
    }
    return result;
}

// A number axis' label: the name declared for the position, or the position as a tick (ADR-0810).
function numberLabel(axis: ChartAxis, x: number, digits: TickDigits): string {
    const named = axis.named.find(n => n[0] === x);
    return named === undefined ? writeTick(x, digits, axis.formatCode) : named[1];
}

// A code writes a date tick, unless the axis' style names how date ticks are labelled (ADR-0420); a Format,
// written for the values a column holds, leaves the ticks to the axis' own labels.
function labelOf(axis: ChartAxis, style: DateLabel, x: number, first: number, unit: Unit, clock: AxisClock): string {
    return axis.formatCode !== undefined && style === 'auto' ? writeTickPosition(axis, x) : ownLabel(style, x, first, unit, clock);
}

function ownLabel(style: DateLabel, x: number, first: number, unit: Unit, clock: AxisClock): string {
    if (style === 'auto' && ofClock(unit)) {
        return timeText(momentOf(x).ms, clock);
    }
    const d = dateOf(wholeDay(x));
    const label = style === 'auto' ? unit === 'year' ? 'year' : unit === 'day' ? 'date' : 'yearMonth' : style;
    switch (label) {
        case 'year':
            return yearOnly(d);
        case 'yearMonth':
            return yearMonth(d);
        case 'monthYear':
            return monthYear(d);
        case 'tenor': {
            const a = dateOf(wholeDay(first));
            return tenor(((d.year - a.year) * 12 + d.month - a.month) / 12);
        }
        case 'date':
            return isoDate(d);
        default:
            return unreachable(label);
    }
}
