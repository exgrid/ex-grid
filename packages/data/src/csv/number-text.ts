// Numbers read from a CSV's text by hand (ADR-0064), as ExGrid.Data's NumberText reads them: a sign, digits —
// with the thousands separator only between groups of the column's sizes — and the decimal point followed by
// digits. Nothing else is a number: no currency, no percent, no exponent but a Double's. Trailing zeros after
// the point are not places, so `1.50` is 15 at one place.

import { maxDecimalScale } from '../decimal';
import { numberCulture } from './culture';
import { pointOf, thousandsOf, type PlannedColumn } from './schema';
import { writtenAsIs } from './tokenizer';
import { byteAt } from '../typed-reads';

/** How one column reads a number: its decimal point, its thousands separator and the sizes of the groups
 * it separates, and the culture's signs besides the hyphen-minus and the plus, which are always read. */
export interface NumberReading {
    readonly point: string;
    /** The thousands separator, or `''` for none. */
    readonly thousands: string;
    readonly groupSizes: readonly number[];
    /** The culture's negative sign when it is not a hyphen-minus, or `''`. */
    readonly minus: string;
    /** The culture's positive sign when it is not a plus, or `''`. */
    readonly plus: string;
    /** Whether a number is written as .NET's invariant culture writes one, without a thousands separator, so
     * that a Double is read from the field's own text. */
    readonly plain: boolean;
}

export function numberReading(column: PlannedColumn): NumberReading {
    const culture = column.culture === undefined ? undefined : numberCulture(column.culture);
    const point = pointOf(column);
    const thousands = thousandsOf(column);
    const minus = culture === undefined || culture.negativeSign === '-' ? '' : culture.negativeSign;
    const plus = culture === undefined || culture.positiveSign === '+' ? '' : culture.positiveSign;
    return Object.freeze({
        point,
        thousands,
        groupSizes: culture === undefined ? [3] : culture.groupSizes,
        minus,
        plus,
        plain: point === '.' && thousands === '' && minus === '' && plus === '',
    });
}

/** A number read: ± its digits, `scale` of them after the point, the trailing zeros there not counted. */
export interface ParsedNumber {
    readonly status: 'ok';
    readonly negative: boolean;
    /** The digits, without leading zeros; `''` for zero. */
    readonly digits: string;
    readonly scale: number;
    readonly hasPoint: boolean;
}

/** A number past the 128 bits ExGrid.Data reads one into, where it gives up: digits C# holds no kind of. */
export interface TooLong {
    readonly status: 'tooLong';
    /** Whether the decimal point had been read when the digits ran out of room. */
    readonly hasPoint: boolean;
}

const notANumber = Object.freeze({ status: 'notANumber' } as const);

/** The largest magnitude C#'s reader pushes another digit onto: (2^128 − 1 − 9) / 10. */
const pushLimit = ((1n << 128n) - 1n - 9n) / 10n;

/** The digits accumulated so far, which give up once one more would pass 128 bits, as C#'s Push does. */
class Digits {
    text = '';

    push(digit: string): boolean {
        if (this.text === '' && digit === '0') return true;
        // Thirty-eight digits are the first that can pass the limit; fewer never reach it.
        if (this.text.length >= 38 && BigInt(this.text) > pushLimit) return false;
        this.text += digit;
        return true;
    }
}

/** Where the digits begin after a sign — a hyphen-minus or a plus, or the culture's own — and whether it is negative. */
function sign(s: string, reading: NumberReading): { readonly at: number; readonly negative: boolean } {
    if (s.startsWith('-')) return { at: 1, negative: true };
    if (s.startsWith('+')) return { at: 1, negative: false };
    if (reading.minus !== '' && s.startsWith(reading.minus)) return { at: reading.minus.length, negative: true };
    if (reading.plus !== '' && s.startsWith(reading.plus)) return { at: reading.plus.length, negative: false };
    return { at: 0, negative: false };
}

function isDigit(s: string, at: number): boolean {
    const code = s.charCodeAt(at);
    return code >= 0x30 && code <= 0x39;
}

/** Whether the groups, left to right, have the sizes a culture writes: the rightmost of the first size, each
 * further left of the next, the last size repeating, and the leftmost of at most its size. */
function grouped(groups: readonly number[], sizes: readonly number[]): boolean {
    let next = 0;
    for (let g = groups.length - 1; g >= 0; g--) {
        const size = sizes[Math.min(next, sizes.length - 1)];
        const group = groups[g];
        if (size === undefined || group === undefined || size <= 0) return false;
        if (g === 0) return group >= 1 && group <= size;
        if (group !== size) return false;
        next++;
    }
    return true;
}

/** The byte a text of one character is written as, or -1 for any other text. */
function byteOf(text: string): number {
    return text.length === 1 && writtenAsIs(text) ? text.charCodeAt(0) : -1;
}

/**
 * Reads from a field's bytes the numbers most files hold, as {@link parseNumber} reads them from its text: a sign,
 * digits, with the thousands separator between groups of three, and the decimal point followed by digits, with at
 * most fifteen significant digits, which a double holds exactly. Neither a text nor a `bigint` is made of one. Any
 * other field is `NaN`, for `parseNumber` to read, or refuse, from its text.
 */
export class ShortNumbers {
    readonly #point: number;
    readonly #thousands: number;
    /** The places after the point of the number last read, the trailing zeros there not counted. */
    scale = 0;
    /** Whether the number last read holds a decimal point. */
    hasPoint = false;

    constructor(reading: NumberReading) {
        this.#point = byteOf(reading.point);
        // Only the sizes most cultures write are read here; a separator of any other is left to `parseNumber`.
        this.#thousands = reading.groupSizes.length === 1 && reading.groupSizes[0] === 3 ? byteOf(reading.thousands) : -1;
    }

    /** ± the digits of the number the bytes [`from`, `to`) write, with the ASCII spaces around it set aside, at
     * {@link scale} places; or `NaN`. A zero written with a minus is -0. */
    read(data: Uint8Array, from: number, to: number): number {
        const point = this.#point;
        const thousands = this.#thousands;
        let i = from;
        let end = to;
        while (i < end && byteAt(data, i) === 0x20) i++;
        while (end > i && byteAt(data, end - 1) === 0x20) end--;
        if (i === end) return Number.NaN;
        const first = byteAt(data, i);
        const negative = first === 0x2d;
        if (negative || first === 0x2b) i++;
        let mantissa = 0;
        let significant = 0;
        let digits = 0;
        let groups = 0;
        let inGroup = 0;
        for (; i < end; i++) {
            const byte = byteAt(data, i);
            if (byte >= 0x30 && byte <= 0x39) {
                digits++;
                inGroup++;
                if (significant === 0 && byte === 0x30) continue;
                mantissa = mantissa * 10 + (byte - 0x30);
                significant++;
                continue;
            }
            if (byte !== thousands) break;
            // The leftmost group has one to three digits, and each after it three.
            if (groups === 0 ? inGroup === 0 || inGroup > 3 : inGroup !== 3) return Number.NaN;
            if (++groups > 8) return Number.NaN;
            inGroup = 0;
        }
        if (groups > 0 && inGroup !== 3) return Number.NaN;
        let scale = 0;
        const hasPoint = i < end && byteAt(data, i) === point;
        if (hasPoint) {
            let zeros = 0;
            for (i++; i < end; i++) {
                const byte = byteAt(data, i);
                if (byte < 0x30 || byte > 0x39) break;
                digits++;
                if (byte === 0x30) {
                    zeros++;
                    continue;
                }
                // The zeros before a digit after the point are places; those at the end are not.
                for (; zeros > 0; zeros--) {
                    mantissa *= 10;
                    scale++;
                    if (significant > 0) significant++;
                }
                mantissa = mantissa * 10 + (byte - 0x30);
                scale++;
                significant++;
            }
        }
        // Past twenty-eight places no kind holds the number, which `parseNumber` then says.
        if (i !== end || digits === 0 || significant > 15 || scale > maxDecimalScale) return Number.NaN;
        this.scale = scale;
        this.hasPoint = hasPoint;
        return negative ? -mantissa : mantissa;
    }
}

/** The NaN .NET reads, whatever its sign: `double.NaN`, whose bits are 0xFFF8000000000000, little-endian. A
 * JavaScript NaN's are 0x7FF8000000000000, and the Snapshot keeps a double's bits as they are. */
export const dotnetNaN = Uint8Array.of(0, 0, 0, 0, 0, 0, 0xf8, 0xff);

/** The powers of ten a double holds exactly, each read from its text, which every engine reads exactly. */
const exactPowers = Object.freeze(Array.from({ length: 23 }, (_, power) => Number(`1e${power}`)));

/** The double nearest `mantissa` × 10^-`scale`, as `Number` reads it from the number's text: the quotient of two
 * numbers a double holds exactly is rounded once. `undefined` for a scale whose power of ten it does not hold. */
export function shortDouble(mantissa: number, scale: number): number | undefined {
    const power = exactPowers[scale];
    return power === undefined ? undefined : mantissa / power;
}

/** Reads `s`, already trimmed, as a fixed-point number under `reading`. */
export function parseNumber(s: string, reading: NumberReading): ParsedNumber | TooLong | typeof notANumber {
    const { at, negative } = sign(s, reading);
    let i = at;
    const digits = new Digits();
    const groups: number[] = [];
    let inGroup = 0;
    let integerDigits = 0;
    const { thousands, point } = reading;
    while (i < s.length) {
        if (isDigit(s, i)) {
            if (!digits.push(s.charAt(i))) return { status: 'tooLong', hasPoint: false };
            inGroup++;
            integerDigits++;
            i++;
            continue;
        }
        if (thousands !== '' && s.startsWith(thousands, i)) {
            if (inGroup === 0 || groups.length === 31) return notANumber;
            groups.push(inGroup);
            inGroup = 0;
            i += thousands.length;
            continue;
        }
        break;
    }
    if (groups.length > 0) {
        if (inGroup === 0) return notANumber;
        groups.push(inGroup);
        if (!grouped(groups, reading.groupSizes)) return notANumber;
    }
    let places = 0;
    let hasPoint = false;
    if (s.startsWith(point, i)) {
        hasPoint = true;
        i += point.length;
        let zeros = 0;
        for (; i < s.length && isDigit(s, i); i++) {
            const digit = s.charAt(i);
            if (digit === '0') {
                zeros++;
                continue;
            }
            for (; zeros > 0; zeros--) {
                if (!digits.push('0')) return { status: 'tooLong', hasPoint: true };
                places++;
            }
            if (!digits.push(digit)) return { status: 'tooLong', hasPoint: true };
            places++;
        }
        // ".00" is zero, written with digits.
        if (zeros > 0 && integerDigits + places === 0) integerDigits = 1;
    }
    if (i !== s.length || integerDigits + places === 0) return notANumber;
    return { status: 'ok', negative, digits: digits.text, scale: places, hasPoint };
}

/**
 * `s`, already trimmed, as .NET's invariant culture writes a floating-point number — a hyphen-minus, digits
 * without separators, a full stop and an exponent — or `undefined` when it is not a number as the column reads
 * one.
 */
export function normalizeDouble(s: string, reading: NumberReading): string | undefined {
    const { at, negative } = sign(s, reading);
    let i = at;
    let out = negative ? '-' : '';
    const groups: number[] = [];
    let inGroup = 0;
    let digits = 0;
    const { thousands, point } = reading;
    while (i < s.length) {
        if (isDigit(s, i)) {
            out += s.charAt(i);
            inGroup++;
            digits++;
            i++;
            continue;
        }
        if (thousands !== '' && s.startsWith(thousands, i)) {
            if (inGroup === 0 || groups.length === 31) return undefined;
            groups.push(inGroup);
            inGroup = 0;
            i += thousands.length;
            continue;
        }
        break;
    }
    if (groups.length > 0) {
        if (inGroup === 0) return undefined;
        groups.push(inGroup);
        if (!grouped(groups, reading.groupSizes)) return undefined;
    }
    if (s.startsWith(point, i)) {
        out += '.';
        i += point.length;
        for (; i < s.length && isDigit(s, i); i++) {
            out += s.charAt(i);
            digits++;
        }
    }
    if (digits === 0) return undefined;
    if (i < s.length && (s.charAt(i) === 'e' || s.charAt(i) === 'E')) {
        out += 'e';
        i++;
        if (s.charAt(i) === '+' || s.charAt(i) === '-') out += s.charAt(i++);
        let exponent = 0;
        for (; i < s.length && isDigit(s, i); i++) {
            out += s.charAt(i);
            exponent++;
        }
        if (exponent === 0) return undefined;
    }
    return i === s.length ? out : undefined;
}

/** A Double as .NET's invariant culture writes one, which `Number` reads as .NET does. */
const plainDouble = /^[+-]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;

/** `s`, already trimmed, as a double, when the column reads numbers as .NET's invariant culture writes them and
 * `s` is one; `undefined` otherwise, for {@link normalizeDouble} to read, or refuse. */
export function plainNumber(s: string, reading: NumberReading): number | undefined {
    return reading.plain && plainDouble.test(s) ? Number(s) : undefined;
}

/** NaN or an infinity, as .NET's invariant culture reads one past any column's separators, ignoring case. */
export function nonFinite(s: string): number | undefined {
    const match = /^([+-]?)(nan|infinity|∞)$/i.exec(s);
    if (match === null) return undefined;
    const [, signText, word] = match;
    if (word?.toLowerCase() === 'nan') return Number.NaN;
    return signText === '-' ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY;
}

/** Whether `s` holds a digit, which an infinity read from it then does not stand for. */
export function hasDigit(s: string): boolean {
    return /[0-9]/.test(s);
}
