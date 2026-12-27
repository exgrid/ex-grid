import { FormatCode } from '@ex-grid/core';
import { edgesOf } from './bin-edges';
import { roundTrip } from './invariant-text';
import type { AxisValues, ChartAxis, ChartSeries, ChartValue, SeriesKind } from './model';
import { clockOf, finerClock, momentOf, momentText } from './day-numbers';
import { elementAt, unreachable } from './must';

/** A chart that cannot be drawn as it was asked for, said by name (spine rule 1). */
export class ChartRefusedError extends Error {
    /** A refusal saying why. */
    constructor(message: string) {
        super(message);
        this.name = 'ChartRefusedError';
    }
}

/** A value as a number, for geometry only (ADR-0251). */
export function toNumber(value: ChartValue): number {
    return typeof value === 'bigint' ? Number(value) : value;
}

/** A value written invariantly, with every digit it was handed in with. */
export function invariantText(value: ChartValue): string {
    return typeof value === 'bigint' ? value.toString() : roundTrip(value);
}

/** A series' value written through its format or its format code (ADR-0420), or invariantly. */
export function writeValue(series: ChartSeries, value: ChartValue): string {
    if (series.format !== undefined) {
        return series.format(value);
    }
    return series.formatCode === undefined ? invariantText(value) : writeCodeValue(series.formatCode, value);
}

/** A value written through a format code the definition checked. */
export const writeCodeValue = (code: string, value: ChartValue): string => codeOf(code).format(value, 'invariant');

/**
 * An axis' or a series' Excel format code, read by the family's reader both cores write a code with (ADR-0420,
 * ADR-0342): the reader, or why it cannot be read, a phrase completing "the format code …".
 */
export function readCode(code: string): FormatCode | string {
    const reading = FormatCode.tryParse(code);
    return 'format' in reading ? reading.format : reading.reason;
}

// Each code read once, as C# reads it once as the definition is made: a writer is asked at every tick and pointer move.
const readings = new Map<string, FormatCode | string>();

// A code the definition checked: one it could not read never reaches a writer.
function codeOf(code: string): FormatCode {
    let reading = readings.get(code);
    if (reading === undefined) {
        reading = readCode(code);
        readings.set(code, reading);
    }
    if (typeof reading === 'string') {
        throw new Error(`Internal: the format code "${code}" was written with, which the definition refuses: it ${reading}.`);
    }
    return reading;
}

/** Whether the axis' format or format code writes its positions, in place of its own writing. */
export function axisWrites(axis: ChartAxis): boolean {
    return axis.format !== undefined || axis.formatCode !== undefined;
}

const ticksPerDay = 864_000_000_000n;

/**
 * A position through a code: a Dates axis' day number as the date and time it is, as .NET ticks; a Numbers axis'
 * as the number. A fraction of a day is its time to the millisecond, so that `hh:mm` writes 09:30 and never the
 * 09:29 a double falls short to (ADR-0816).
 */
export function writeCodePosition(code: FormatCode, values: AxisValues, position: number): string {
    if (values !== 'dates') {
        return code.format(position, 'invariant');
    }
    const { day, ms } = momentOf(position);
    return code.format(BigInt(day) * ticksPerDay + BigInt(ms) * 10_000n, 'invariant');
}

/** A Row Key, a node's name or a surface's value written as C# writes an object into a sentence. */
export function writeObject(value: unknown): string {
    if (typeof value === 'number') {
        return roundTrip(value);
    }
    if (typeof value === 'string') {
        return value;
    }
    // C# writes a bool as `True` or `False`.
    if (typeof value === 'boolean') {
        return value ? 'True' : 'False';
    }
    if (typeof value === 'bigint') {
        return value.toString();
    }
    // C# interpolates a null as nothing.
    if (value === null || value === undefined) {
        return '';
    }
    // Any other key is written as data, which names it where C#'s `ToString()` of an object would name only its type.
    return JSON.stringify(value);
}

/** A labels axis' position named alone, with the groups it stands in before it: `North America / Canada` (ADR-0755). */
export function labelName(axis: ChartAxis, index: number): string {
    const label = elementAt(axis.labels, index);
    return axis.groups.length === 0 ? label : [...elementAt(axis.groups, index), label].join(' / ');
}

/** A position as a tick is written: through the axis' code where it has one, whatever the code leaves out (ADR-0420). */
export function writeTickPosition(axis: ChartAxis, position: number): string {
    return axis.format === undefined && axis.formatCode !== undefined ? writeCodePosition(codeOf(axis.formatCode), axis.values, position)
        : writePoint(axis, position);
}

/** A position said alone, written as the axis writes it (ADR-0250), or in full where its code writes two of the chart's alike (ADR-0816); one in bins as its bin (ADR-0903). */
export function writePosition(axis: ChartAxis, position: number): string {
    return axis.binWidth === undefined || axis.named.some(n => n[0] === position) ? writePoint(axis, position)
        : edgesOf(position, axis.binWidth).map(edge => writePoint(axis, edge)).join(' – ');
}

/** The stretch from one position to another: `a – b`, or in bins from the first one's lower edge to the last one's upper (ADR-0903). */
export function writeSpan(axis: ChartAxis, from: number, to: number): string {
    const { binWidth } = axis;
    return binWidth === undefined ? `${writePosition(axis, from)} – ${writePosition(axis, to)}`
        : `${writePoint(axis, edgesOf(from, binWidth)[0])} – ${writePoint(axis, edgesOf(to, binWidth)[1])}`;
}

/** A place on the axis said alone, as {@link writePosition} says a position: on one divided into bins the place itself, and not the bin it is the middle of (ADR-0903). */
export function writePoint(axis: ChartAxis, position: number): string {
    if (axis.format !== undefined) {
        return axis.format(position);
    }
    if (axis.formatCode !== undefined && !axis.saysInFull) {
        return writeCodePosition(codeOf(axis.formatCode), axis.values, position);
    }
    switch (axis.values) {
        case 'dates':
            return momentText(position, axis.clock);
        case 'labels':
            return position >= 0 && position < axis.labels.length && position === Math.floor(position)
                ? labelName(axis, position)
                : roundTrip(position);
        case 'numbers': {
            const named = axis.named.find(n => n[0] === position);
            return named === undefined ? roundTrip(position) : named[1];
        }
        default:
            return unreachable(axis.values);
    }
}

// 9999-12-31, the last day a date is written of.
const lastDay = 3_652_058;

/**
 * A position the data need not hold, an Event Mark's or a Reference Line's: as the axis writes it, but a date in full where the axis writes
 * the day beside it, or the minute beside a time, the same, as `mmm yyyy` and `d mmm` do. A time the chart's days do not have is said (ADR-0816).
 */
export function writePlace(axis: ChartAxis, at: number): string {
    if (axis.values !== 'dates') {
        return writePoint(axis, at);
    }
    const clock = finerClock(axis.clock, clockOf(at));
    const inFull = momentText(at, clock);
    if (!axisWrites(axis)) {
        return inFull;
    }
    const written = writePosition(axis, at);
    const beside = [1, ...(clock === 'day' ? [] : [clock === 'minute' ? 1 / 1440 : clock === 'second' ? 1 / 86_400 : 1 / 86_400_000])];
    return beside.flatMap(step => [at - step, at + step]).some(x => x >= 0 && x < lastDay + 1 && writePosition(axis, x) === written) ? inFull : written;
}

/** Where a position the data need not hold stands: on an axis of whole days a time stands at its day, where that day's point is (ADR-0816). */
export function standsAt(axis: ChartAxis, at: number): number {
    return axis.values === 'dates' && axis.clock === 'day' ? momentOf(at).day : at;
}

/** Whether a position is within the dates that can be written, 0001-01-01 to 9999-12-31. */
export function isDatePosition(position: number): boolean {
    return position >= 0 && position < lastDay + 1;
}

/** The length in years of the interval between two positions, which an Amount per period is divided by. */
export function yearsBetween(axis: ChartAxis, from: number, to: number): number {
    switch (axis.values) {
        case 'dates':
            return (to - from) / axis.daysPerYear;
        case 'numbers':
            return to - from;
        case 'labels':
            throw new Error('A category axis has no length.');
        default:
            return unreachable(axis.values);
    }
}

/** A Series Kind as the C# engine names it in a sentence. */
export function kindName(kind: SeriesKind): string {
    switch (kind) {
        case 'level':
            return 'Level';
        case 'rateOverInterval':
            return 'RateOverInterval';
        case 'amountPerPeriod':
            return 'AmountPerPeriod';
        case 'observation':
            return 'Observation';
        case 'priceRange':
            return 'PriceRange';
        case 'amount':
            return 'Amount';
        case 'change':
            return 'Change';
        case 'distribution':
            return 'Distribution';
        case 'span':
            return 'Span';
        case 'profile':
            return 'Profile';
        case 'part':
            return 'Part';
        case 'flow':
            return 'Flow';
        case 'stage':
            return 'Stage';
        case 'node':
            return 'Node';
        case 'task':
            return 'Task';
        default:
            return unreachable(kind);
    }
}

/** The horizontal axis' title in the files and the summary: its own, or what its positions are. */
export function axisTitle(axis: ChartAxis): string {
    return axis.title.length > 0 ? axis.title : axis.values === 'dates' ? 'Date' : 'X';
}
