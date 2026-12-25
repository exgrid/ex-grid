// Numbers written as text, as Excel writes them.
import { decimalForm, scientificForm } from '../../shared/src/general-forms';
import type { Culture } from './culture';
import { formatExponential, formatGeneral, parseInvariantDouble } from './dotnet';

/**
 * The most characters General shows, whatever the width, not counting a minus sign: a wide column shows
 * `=1/3` as `0.333333333` and `123456789012` as `1.23457E+11` (GW-004, GW-009, GW-010; ADR-0120).
 */
export const generalLimit = 11;

/** The most characters, not counting a minus sign, that a number written into text takes in full (`written`). */
export const writtenLongest = 20;

/** The most characters a number constant in a Formula takes in full (`written`). */
export const formulaConstantLongest = 21;

/** A number's fifteen significant digits and the power of ten of the first: `x.ToString("E14")` read apart. */
export function fifteenDigits(magnitude: number): { digits: string; exponent: number } {
    const e14 = formatExponential(magnitude, 14);
    return { digits: e14.charAt(0) + e14.slice(2, 16), exponent: Number(e14.slice(17)) };
}

/**
 * Excel's General form in full: at most 15 significant digits (ADR-0047), the culture's decimal separator,
 * and scientific notation for very large and very small magnitudes (`number.ToString("G15", culture)`).
 */
export function generalText(number: number, culture: Culture): string {
    return formatGeneral(number, 15, culture.data.numberDecimalSeparator, culture.data.negativeSign);
}

/**
 * A number as Excel writes it into text — `=A1&""`, and the Cell Editor's text of a typed number: at most
 * 15 significant digits (ADR-0047) and the culture's decimal separator, written out in full where that
 * takes at most `longest` characters (a minus sign not counted), and in General's scientific spelling
 * (`1E+20`, `1.23456789012345E-05`) where it would take more (ADR-0047, second run).
 */
export function writtenText(number: number, culture: Culture, longest = writtenLongest): string {
    if (number === 0) return '0';
    const { digits: all, exponent } = fifteenDigits(Math.abs(number));
    const digits = all.replace(/0+$/, '');
    const fullLength = exponent < 0
        ? 2 + (-exponent - 1) + digits.length
        : Math.max(digits.length, exponent + 1) + (digits.length > exponent + 1 ? 1 : 0);
    if (fullLength > longest) return generalText(number, culture);
    const separator = culture.data.numberDecimalSeparator;
    const sign = number < 0 ? '-' : '';
    if (exponent < 0) return `${sign}0${separator}${'0'.repeat(-exponent - 1)}${digits}`;
    if (digits.length <= exponent + 1) return `${sign}${digits}${'0'.repeat(exponent + 1 - digits.length)}`;
    return `${sign}${digits.slice(0, exponent + 1)}${separator}${digits.slice(exponent + 1)}`;
}

/**
 * Excel's General form fitted to a column `characters` wide, each character charged one digit width
 * (ADR-0047): decimals are rounded to what fits, and the form is scientific where the integer part does
 * not fit, where it has twelve or more digits, or where the scientific form that fits is closer to the
 * number than the decimal form that fits. A negative number rounded to a bare 0 keeps its minus sign, and a
 * column with no room for the sign shows `####` (GW-026, GW-027). `undefined` when neither form fits.
 */
export function generalFitted(number: number, characters: number, culture: Culture): string | undefined {
    return generalForm(number, characters, culture.data.numberDecimalSeparator)?.text;
}

/** Whether General, fitted to `characters`, writes the number in scientific notation; `undefined` when it cannot be shown at that width. */
export function isGeneralScientific(number: number, characters: number): boolean | undefined {
    return generalForm(number, characters, '.')?.scientific;
}

function generalForm(number: number, characters: number, separator: string): { text: string; scientific: boolean } | undefined {
    const minus = number < 0;
    const limit = Math.min(characters - (minus ? 1 : 0), generalLimit);
    if (limit < 1) return undefined;
    if (number === 0) return { text: '0', scientific: false };

    // Fifteen significant digits (ADR-0047), rounded again from there.
    const magnitude = Math.abs(number);
    const { digits, exponent } = fifteenDigits(magnitude);
    const asDecimal = decimalForm(digits, exponent, limit);
    const asScientific = scientificForm(digits, exponent, limit);

    let chosen: string;
    let isScientific: boolean;
    if (asDecimal !== undefined && (asScientific === undefined || error(asDecimal, magnitude) <= error(asScientific, magnitude))) {
        chosen = asDecimal;
        isScientific = false;
    } else if (asScientific !== undefined) {
        chosen = asScientific;
        isScientific = true;
    } else {
        return undefined;
    }
    if (separator !== '.') chosen = chosen.replaceAll('.', separator);
    return { text: (minus ? '-' : '') + chosen, scientific: isScientific };
}

function error(invariant: string, magnitude: number): number {
    return Math.abs(parseInvariantDouble(invariant) - magnitude);
}
