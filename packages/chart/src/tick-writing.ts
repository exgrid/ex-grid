// How a scale's ticks are written (ADR-0810): with the decimals its step needs, so no two read alike, and by the
// format code its series share where they declare one. The port of the C# engine's `TickWriting`, held to it by the
// shared cases under tests/cases/chart/.
import { upToPlaces } from './invariant-text';
import type { AxisSide, ChartSeries } from './model';
import { greatest, least } from './numbers';
import { readCode } from './values';

// A tick has at most this many decimals unless its step needs more.
const usualPlaces = 4;

// The decimals that write `value`, and every multiple of it, exactly to twelve significant digits: 3 for 0.005, 6 for
// 0.000025, and -2 for 500, whose last two digits before the point are zeros.
export function placesOf(value: number): number {
    if (value === 0) {
        return 0;
    }
    const written = Math.abs(value).toExponential(11);
    const at = written.indexOf('e');
    return written.slice(0, at).replace('.', '').replace(/0+$/, '').length - 1 - Number(written.slice(at + 1));
}

/** The power of ten of `value`'s first digit: 5 for 150000, and 0 for 0. */
export function powerOf(value: number): number {
    return value === 0 ? 0 : Number(Math.abs(value).toExponential(11).split('e')[1]);
}

/** What a scale's ticks are written to: the decimals its step needs, and the power of ten its longest number starts at. */
export interface TickDigits {
    /** The decimals, negative where the step is a multiple of ten or more. */
    readonly places: number;
    /** The power of ten of the first digit, which an exponent's code counts its decimals from. */
    readonly power: number;
}

/** What the multiples of `step` are written to on a scale from `lo` to `hi`. */
export function digitsOfStep(step: number, lo: number, hi: number): TickDigits {
    return { places: placesOf(step), power: powerOf(Math.max(Math.abs(lo), Math.abs(hi))) };
}

/** What a logarithmic scale's tick is written to: what it needs itself. */
export function digitsOfTick(value: number): TickDigits {
    return { places: placesOf(value), power: powerOf(value) };
}

/** What an axis ticked at `positions` is written to: the smallest distance between two of them stands for its step. */
export function digitsBetween(positions: readonly number[]): TickDigits {
    const sorted = positions.toSorted((a, b) => a - b);
    const gaps = sorted.flatMap((x, i) => {
        const before = sorted[i - 1];
        return before === undefined || x === before ? [] : [x - before];
    });
    return {
        places: gaps.length === 0 ? 0 : -powerOf(least(gaps)),
        power: sorted.length === 0 ? 0 : powerOf(greatest(sorted.map(Math.abs))),
    };
}

/**
 * `value` as a tick of a scale: through `code` where the scale has one, given the decimals it lacks, or as a plain
 * number with up to four decimals, or as many as its step needs where that is more.
 */
export function writeTick(value: number, digits: TickDigits, code?: string): string {
    if (code !== undefined) {
        const reading = readCode(withPlaces(code, digits));
        // A code at the reader's longest has no room for the decimals; the plain number is never two ticks alike.
        if (typeof reading !== 'string') {
            return reading.format(value, 'invariant');
        }
    }
    return upToPlaces(value, Math.max(usualPlaces, digits.places));
}

/**
 * `value` as a scale `span` long says it in a sentence, or beside a key: with its own decimals, up to two digits finer
 * than the span, so an end that is no multiple of a step is not written to its twelfth digit.
 */
export function writeWithin(value: number, span: number, code?: string): string {
    const own = placesOf(value);
    return writeTick(value, { places: span > 0 ? Math.min(own, 2 - powerOf(span)) : own, power: powerOf(value) }, code);
}

/** A value read off a scale `span` long that no code writes, by the height it is drawn at: with its own decimals, to a thousandth of the span's own size at the finest (ADR-0818). */
export function writeReadValue(value: number, span: number): string {
    return writeTick(value, { places: Math.min(placesOf(value), 3 - powerOf(span)), power: powerOf(value) });
}

/** A value the chart worked out itself, beside one it was given, on a scale `span` long: as a plain number, to a thousandth of the span's own size at the finest. */
export function writeComputed(value: number, span: number): string {
    return upToPlaces(value, Math.max(0, 3 - powerOf(span)));
}

/**
 * The code that writes one side's axis of one panel: the one its series share, hidden ones included. A series that
 * declares none has no say; two that declare different codes leave the axis to plain numbers. An axis of shares is in percent,
 * whatever its values are written with (ADR-0901).
 */
export function sharedCode(series: readonly ChartSeries[], panel: string, side: AxisSide): string | undefined {
    const read = series.filter(s => s.panel === panel && s.axis === side);
    if (read.some(s => s.share)) {
        return '0%';
    }
    const codes = new Set(read.flatMap(s => (s.formatCode === undefined ? [] : [s.formatCode])));
    return codes.size === 1 ? [...codes][0] : undefined;
}

/**
 * `code` with the decimals it lacks to write a tick, each section given its own: a `%` moves the point two places, a
 * scaling comma three, and an exponent to the scale's first digit.
 */
export function withPlaces(code: string, digits: TickDigits): string {
    return sectionsOf(code).map(section => sectionWithPlaces(section, digits)).join(';');
}

// The positions of a code's characters that are neither quoted nor escaped.
function plainPositions(code: string): number[] {
    const plain: number[] = [];
    for (let i = 0; i < code.length; i++) {
        const c = code.charAt(i);
        if (c === '"') {
            i = code.indexOf('"', i + 1);
        } else if (c === '\\') {
            i++;
        } else {
            plain.push(i);
        }
    }
    return plain;
}

function sectionsOf(code: string): string[] {
    const sections: string[] = [];
    let start = 0;
    for (const i of plainPositions(code).filter(at => code.charAt(at) === ';')) {
        sections.push(code.slice(start, i));
        start = i + 1;
    }
    sections.push(code.slice(start));
    return sections;
}

function sectionWithPlaces(section: string, { places, power }: TickDigits): string {
    let exponent = false;
    let point = -1;
    let whole = 0;
    let fraction = 0;
    let last = -1;
    let percents = 0;
    // The commas after the last digit, before the point or past the decimals, each dividing by a thousand.
    let scaling: number[] = [];
    for (const i of plainPositions(section)) {
        const c = section.charAt(i);
        if (c === '%') {
            percents++;
        } else if (c === 'E' || c === 'e') {
            exponent = true;
        } else if (c === '.') {
            point = i;
        } else if ((c === '0' || c === '#') && !exponent) {
            last = i;
            if (point < 0) {
                whole++;
                scaling = [];
            } else {
                fraction++;
            }
        } else if (c === ',' && last >= 0) {
            scaling.push(i);
        }
    }
    const lacks = places - 2 * percents + 3 * scaling.length + (exponent ? power - (whole - 1) : 0) - fraction;
    if (last < 0 || lacks <= 0) {
        return section;
    }
    if (point >= 0) {
        const at = Math.max(point, last) + 1;
        return section.slice(0, at) + (fraction > 0 ? section.charAt(last) : '0').repeat(lacks) + section.slice(at);
    }
    // A comma divides where it follows the digits, so the scaling ones stay after them, before the point.
    const rest = scaling.reduceRight((text, at) => text.slice(0, at) + text.slice(at + 1), section).slice(last + 1);
    return `${section.slice(0, last + 1)}${','.repeat(scaling.length)}.${'0'.repeat(lacks)}${rest}`;
}
