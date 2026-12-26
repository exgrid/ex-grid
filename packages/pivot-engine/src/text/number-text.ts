// .NET's number formatting, as `double.ToString(format, culture)` and `decimal.ToString(format, culture)`
// write a number (ADR-0060: a Value Field's number format and a field's format are .NET format strings,
// and a report written in TypeScript must show what the C# engine shows). It is .NET's own algorithm,
// transcribed: the digits of the number in a buffer, rounded where the format says, then laid out by the
// standard format's pattern or the custom format's sections, which the grid's format codes are written by too
// (packages/shared). dotnet/tools/pivot-oracle holds it to .NET.
//
// A double's digits are its exact binary value's: correctly rounded where a standard format names its
// precision, the shortest that reads back where it names none, and fifteen significant digits, rounded
// again half up, under a custom format, as .NET does. A decimal's are its own, rounded half away from zero.

import type { SnapshotDecimal } from '@ex-grid/data';
import { cultureOf, type NumberCulture } from '../culture/culture-data';
import { PivotFormatError } from '../errors';
import {
    customDecimal, customDouble, decimalDigits, exponentText, fixedDigits, roundNumber, significantDigits, type NumberBuffer,
} from '../../../shared/src/custom-number-format';

const badFormat = 'Format specifier was invalid.';

/** `value.ToString(format, culture)` for a C# double. */
export function formatDouble(value: number, format: string | undefined = '', culture: NumberCulture): string {
    if (!Number.isFinite(value)) {
        if (Number.isNaN(value)) return culture.nan;
        return value < 0 ? culture.negativeInfinity : culture.positiveInfinity;
    }
    const specifier = parseSpecifier(format);
    if (specifier.letter === undefined) return customDouble(value, format, culture);
    const negative = value < 0 || Object.is(value, -0);
    let precision = specifier.precision;
    let significant: boolean;
    const letter = specifier.letter.toUpperCase();
    switch (letter) {
        case 'C':
            if (precision === -1) precision = culture.currencyDigits;
            significant = false;
            break;
        case 'E':
            if (precision === -1) precision = 6;
            precision++;
            significant = true;
            break;
        case 'F':
        case 'N':
            if (precision === -1) precision = culture.digits;
            significant = false;
            break;
        case 'G':
            if (precision === 0) precision = -1;
            significant = true;
            break;
        case 'P':
            if (precision === -1) precision = culture.percentDigits;
            precision += 2;
            significant = false;
            break;
        case 'R':
            precision = -1;
            significant = true;
            break;
        default:
            throw new PivotFormatError(badFormat);
    }
    let maxDigits = specifier.precision;
    const magnitude = Math.abs(value);
    let buffer: NumberBuffer;
    if (precision === -1) {
        buffer = shortestDigits(magnitude, negative);
        maxDigits = Math.max(buffer.digits.length, 17);
    } else if (significant) {
        buffer = significantDigits(magnitude, precision, negative);
    } else {
        buffer = fixedDigits(magnitude, precision, negative);
    }
    return standardFormat(buffer, specifier.letter, maxDigits, culture);
}

/** `value.ToString(format, culture)` for a C# decimal, `mantissa` × 10^-`scale`, trailing zeros and all. */
export function formatDecimal(value: SnapshotDecimal, format: string | undefined = '', culture: NumberCulture): string {
    const specifier = parseSpecifier(format);
    if (specifier.letter === undefined) return customDecimal(value, format, culture);
    return standardFormat(decimalDigits(value), specifier.letter, specifier.precision, culture);
}

// ---- The specifier ----------------------------------------------------------------------------------

interface Specifier {
    /** The standard format's letter, or undefined for a custom format. */
    readonly letter: string | undefined;
    /** Its precision, or -1 where it names none. */
    readonly precision: number;
}

/** .NET's ParseFormatSpecifier: a letter and up to nine digits is a standard format; an empty one is G. */
function parseSpecifier(format: string): Specifier {
    if (format.length === 0) return { letter: 'G', precision: -1 };
    const first = format.charCodeAt(0);
    if (first === 0) return { letter: 'G', precision: -1 };
    if (isAsciiLetter(first)) {
        if (format.length === 1) return { letter: format.charAt(0), precision: -1 };
        let n = 0;
        let i = 1;
        while (i < format.length && isAsciiDigit(format.charCodeAt(i))) {
            if (n >= 100_000_000) throw new PivotFormatError(badFormat);
            n = n * 10 + format.charCodeAt(i) - 48;
            i++;
        }
        if (i >= format.length || format.charCodeAt(i) === 0) return { letter: format.charAt(0), precision: n };
    }
    return { letter: undefined, precision: -1 };
}

function isAsciiLetter(code: number): boolean {
    return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isAsciiDigit(code: number): boolean {
    return code >= 48 && code <= 57;
}

// ---- A double's digits ------------------------------------------------------------------------------

/** The shortest digits that read back as the double, as its round-trip text writes them. */
function shortestDigits(magnitude: number, negative: boolean): NumberBuffer {
    if (magnitude === 0) return { digits: '', scale: 0, negative, floating: true };
    const [mantissa = '', exponent = ''] = magnitude.toExponential().split('e');
    const digits = mantissa.replace('.', '').replace(/0+$/, '');
    return { digits, scale: Number(exponent) + 1, negative, floating: true };
}

// ---- Standard formats ---------------------------------------------------------------------------------

const negativeNumberPatterns = ['(#)', '-#', '- #', '#-', '# -'];
const positiveCurrencyPatterns = ['$#', '#$', '$ #', '# $'];
const negativeCurrencyPatterns = [
    '($#)', '-$#', '$-#', '$#-', '(#$)', '-#$', '#-$', '#$-', '-# $', '-$ #', '# $-', '$ #-', '$ -#', '#- $',
    '($ #)', '(# $)', '$- #',
];
const positivePercentPatterns = ['# %', '#%', '%#', '% #'];
const negativePercentPatterns = ['-# %', '-#%', '-%#', '%-#', '%#-', '#-%', '#%-', '-% #', '# %-', '% #-', '% -#', '#- %'];

function pattern(list: readonly string[], index: number): string {
    const chosen = list[index];
    if (chosen === undefined) throw new Error(`Internal: the culture names pattern ${index}, which .NET does not have.`);
    return chosen;
}

/** .NET's NumberToString for a double's or a decimal's buffer. */
function standardFormat(buffer: NumberBuffer, letter: string, precision: number, culture: NumberCulture): string {
    const correctlyRounded = buffer.floating;
    let maxDigits = precision;
    switch (letter) {
        case 'C':
        case 'c': {
            if (maxDigits < 0) maxDigits = culture.currencyDigits;
            roundNumber(buffer, buffer.scale + maxDigits, correctlyRounded);
            const layout = buffer.negative
                ? pattern(negativeCurrencyPatterns, culture.currencyNegativePattern)
                : pattern(positiveCurrencyPatterns, culture.currencyPositivePattern);
            return laidOut(layout, buffer, maxDigits, culture.currencyGroupSizes, culture.currencyDecimal,
                culture.currencyGroup, culture);
        }
        case 'F':
        case 'f':
            if (maxDigits < 0) maxDigits = culture.digits;
            roundNumber(buffer, buffer.scale + maxDigits, correctlyRounded);
            return (buffer.negative ? culture.negativeSign : '')
                + fixed(buffer, maxDigits, undefined, culture.decimal, '');
        case 'N':
        case 'n': {
            if (maxDigits < 0) maxDigits = culture.digits;
            roundNumber(buffer, buffer.scale + maxDigits, correctlyRounded);
            const layout = buffer.negative ? pattern(negativeNumberPatterns, culture.negativePattern) : '#';
            return laidOut(layout, buffer, maxDigits, culture.groupSizes, culture.decimal, culture.group, culture);
        }
        case 'E':
        case 'e':
            if (maxDigits < 0) maxDigits = 6;
            maxDigits++;
            roundNumber(buffer, maxDigits, correctlyRounded);
            return (buffer.negative ? culture.negativeSign : '') + scientific(buffer, maxDigits, culture, letter);
        case 'G':
        case 'g':
        case 'R':
        case 'r': {
            const exponent = letter === 'G' || letter === 'R' ? 'E' : 'e';
            if (maxDigits < 1) {
                if (!buffer.floating && maxDigits === -1) {
                    // A decimal in G keeps its trailing zeros, as significant, and its own digits.
                    const sign = buffer.negative && buffer.digits.length > 0 ? culture.negativeSign : '';
                    return sign + general(buffer, maxDigits, culture, exponent, true);
                }
                maxDigits = buffer.digits.length;
            }
            roundNumber(buffer, maxDigits, correctlyRounded);
            return (buffer.negative ? culture.negativeSign : '') + general(buffer, maxDigits, culture, exponent, false);
        }
        case 'P':
        case 'p': {
            if (maxDigits < 0) maxDigits = culture.percentDigits;
            buffer.scale += 2;
            roundNumber(buffer, buffer.scale + maxDigits, correctlyRounded);
            const layout = buffer.negative
                ? pattern(negativePercentPatterns, culture.percentNegativePattern)
                : pattern(positivePercentPatterns, culture.percentPositivePattern);
            return laidOut(layout, buffer, maxDigits, culture.percentGroupSizes, culture.percentDecimal,
                culture.percentGroup, culture);
        }
        default:
            throw new PivotFormatError(badFormat);
    }
}

/** A standard pattern: `#` the grouped number, `-` the culture's negative sign, `$` its currency symbol and
 * `%` its percent symbol; anything else as it stands. */
function laidOut(layout: string, buffer: NumberBuffer, maxDigits: number, groupSizes: readonly number[], decimal: string,
    group: string, culture: NumberCulture): string {
    let text = '';
    for (const ch of layout) {
        switch (ch) {
            case '#': text += fixed(buffer, maxDigits, groupSizes, decimal, group); break;
            case '-': text += culture.negativeSign; break;
            case '$': text += culture.currencySymbol; break;
            case '%': text += culture.percentSymbol; break;
            default: text += ch; break;
        }
    }
    return text;
}

/** .NET's FormatFixed: the integer digits, grouped from the right when sizes are given, then `maxDigits`
 * places. */
function fixed(buffer: NumberBuffer, maxDigits: number, groupSizes: readonly number[] | undefined, decimal: string,
    group: string): string {
    const digits = buffer.digits;
    let digPos = buffer.scale;
    let next = 0;
    let text = '';
    if (digPos > 0) {
        let whole = '';
        for (let i = 0; i < digPos; i++) whole += i < digits.length ? digits.charAt(i) : '0';
        next = Math.min(digPos, digits.length);
        text = groupSizes === undefined ? whole : grouped(whole, groupSizes, group);
    } else {
        text = '0';
    }
    if (maxDigits > 0) {
        text += decimal;
        let places = maxDigits;
        if (digPos < 0) {
            const zeroes = Math.min(-digPos, places);
            text += '0'.repeat(zeroes);
            digPos += zeroes;
            places -= zeroes;
        }
        for (; places > 0; places--) {
            text += next < digits.length ? digits.charAt(next) : '0';
            next++;
        }
    }
    return text;
}

/** Whole digits with the group separator put in from the right: the first size, then each next, the last
 * repeating; a size of 0 ends the grouping. */
function grouped(whole: string, sizes: readonly number[], separator: string): string {
    const first = sizes[0];
    if (first === undefined || first === 0) return whole;
    const parts: string[] = [];
    let end = whole.length;
    let index = 0;
    let size = first;
    while (size > 0 && end > size) {
        parts.unshift(whole.slice(end - size, end));
        end -= size;
        if (index < sizes.length - 1) {
            index++;
            size = sizes[index] ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- the index was checked against the length above
        }
    }
    parts.unshift(whole.slice(0, end));
    return parts.join(separator);
}

/** .NET's FormatScientific: one digit, the point unless only one is asked for, the rest, and an exponent
 * of at least three digits with its sign. */
function scientific(buffer: NumberBuffer, maxDigits: number, culture: NumberCulture, letter: string): string {
    const digits = buffer.digits;
    let text = digits.length > 0 ? digits.charAt(0) : '0';
    if (maxDigits !== 1) text += culture.decimal;
    for (let i = 1; i < maxDigits; i++) text += i < digits.length ? digits.charAt(i) : '0';
    const exponent = digits.length === 0 ? 0 : buffer.scale - 1;
    return text + exponentText(exponent, letter, 3, true, culture);
}

/** .NET's FormatGeneral: fixed while the scale lies within the digits asked for, and from -3, else
 * scientific with an exponent of at least two digits. */
function general(buffer: NumberBuffer, maxDigits: number, culture: NumberCulture, letter: string,
    suppressScientific: boolean): string {
    const digits = buffer.digits;
    let digPos = buffer.scale;
    let isScientific = false;
    if (!suppressScientific && (digPos > maxDigits || digPos < -3)) {
        digPos = 1;
        isScientific = true;
    }
    let next = 0;
    let text = '';
    if (digPos > 0) {
        for (; digPos > 0; digPos--) {
            text += next < digits.length ? digits.charAt(next) : '0';
            next++;
        }
    } else {
        text = '0';
    }
    if (next < digits.length || digPos < 0) {
        text += culture.decimal;
        for (; digPos < 0; digPos++) text += '0';
        text += digits.slice(next);
    }
    if (isScientific) text += exponentText(buffer.scale - 1, letter, 2, true, culture);
    return text;
}

/**
 * A count written as the report writes a whole number in `locale`, a BCP 47 tag or `invariant`, with its
 * group separators: `1,020,000` in en-US, `1.020.000` in de-DE, as C#'s `count.ToString("N0", culture)`
 * writes it. The Field List writes a field's count of Items with it, and the leaf cap's refusal its figures
 * (ADR-0370 section 3). A count that is not a whole number of at least 0 is refused.
 */
export function formatPivotCount(count: number, locale: string): string {
    if (!Number.isSafeInteger(count) || count < 0) throw new RangeError(`A count is a whole number of at least 0, not ${count}.`);
    return formatDouble(count, 'N0', cultureOf(locale).data.number);
}

/**
 * A number written in a number format in `locale`, as C#'s `value.ToString(format, culture)` writes it: what a
 * Value Field's number format makes of a figure, which Value Field Settings… shows as its sample (ADR-0061).
 * A format .NET cannot format a number with throws a `PivotFormatError`; `pivotNumberFormatProblem` says so
 * first.
 */
export function formatPivotNumber(value: number, format: string, locale: string): string {
    return formatDouble(value, format, cultureOf(locale).data.number);
}
