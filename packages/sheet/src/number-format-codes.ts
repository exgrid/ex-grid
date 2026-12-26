// The format codes the Number tab's categories write, and how a code is recognised as one of them when Format
// Cells opens (ADR-0071). Every code here is one the engine reads; a code that matches none of them opens under
// Custom, as it is. What they paint is measured: test/glyph-corpus.test.ts.

import { NumberFormat, type Culture } from '@ex-grid/sheet-engine';
import { currencyDecimalDigitsOf, currencyPositivePatternOf, currencySymbolOf, isJapaneseCulture } from './culture-facts';
import type { NumberFormatCategory } from './format-cells-offer';
import { elementAt, unreachable } from './must';

/** The most decimal places Excel's spinner offers. */
export const mostDecimalPlaces = 30;

/** How many ways a negative number shows under Number: `-1234.10`, in red, in brackets, in red brackets. */
export const numberNegativeStyles = 4;

/** How many ways a negative amount shows under Currency: with a minus, in red, in red with a minus, in brackets,
 * in red brackets. */
export const currencyNegativeStyles = 5;

/** The Date category's formats: Excel's built-in short date first, shown in the culture's own pattern. */
export const dateTypes: readonly string[] = Object.freeze(
    ['m/d/yyyy', 'd-mmm-yy', 'd-mmm', 'mmm-yy', 'mmmm d, yyyy', 'd mmmm yyyy', 'yyyy-mm-dd', 'dd/mm/yyyy']);

/** The dates the Date category lists after those under a Japanese Sheet, the era's first (ADR-0830). */
const japaneseDateTypes: readonly string[] = Object.freeze(
    ['[$-411]ggge"年"m"月"d"日"', '[$-411]ge.m.d', 'yyyy"年"m"月"d"日"', 'yyyy"年"m"月"', 'm"月"d"日"']);

/** The Time category's formats, the elapsed time and the fraction of a second after the times of day (ADR-0830). */
export const timeTypes: readonly string[] = Object.freeze(
    ['h:mm', 'h:mm AM/PM', 'h:mm:ss', 'h:mm:ss AM/PM', 'mm:ss', 'mm:ss.0', '[h]:mm:ss', 'm/d/yyyy h:mm']);

/** The Fraction category's formats, in Excel's order: up to one, two and three digits, then the denominators it names (ADR-0830). */
export const fractionTypes: readonly string[] = Object.freeze(
    ['# ?/?', '# ??/??', '# ???/???', '# ?/2', '# ?/4', '# ?/8', '# ??/16', '# ?/10', '# ??/100']);

/** The dates the Date category lists under a culture. */
export function dateTypesIn(culture: Culture): readonly string[] {
    return isJapaneseCulture(culture) ? Object.freeze([...dateTypes, ...japaneseDateTypes]) : dateTypes;
}

/** The codes Custom lists to start from. */
export const customTypes: readonly string[] = Object.freeze(
    ['General', '0', '0.00', '#,##0', '#,##0.00', '0%', '0.00%', '0.00E+00', '@', ...dateTypes, ...timeTypes, ...fractionTypes.slice(0, 2)]);

function checkPlaces(places: number): void {
    if (!Number.isInteger(places) || places < 0 || places > mostDecimalPlaces) {
        throw new RangeError(`Decimal places are 0 to ${mostDecimalPlaces}, not ${places}.`);
    }
}

/** The digits of a number: with or without the thousands separator, and the decimal places. */
function digits(places: number, separator: boolean): string {
    checkPlaces(places);
    return (separator ? '#,##0' : '0') + (places > 0 ? `.${'0'.repeat(places)}` : '');
}

/** The Number category's code. */
export function numberCode(places: number, separator: boolean, negative: number): string {
    const body = digits(places, separator);
    switch (negative) {
        case 0: return body;
        case 1: return `${body};[Red]${body}`;
        case 2: return `${body}_);(${body})`;
        case 3: return `${body}_);[Red](${body})`;
        default: throw new RangeError(`${negative} is not one of Number's negative styles.`);
    }
}

/** The Currency category's code, with the culture's symbol on the side and at the distance the culture puts it. */
export function currencyCode(places: number, negative: number, culture: Culture): string {
    const body = symbolised(digits(places, true), culture);
    switch (negative) {
        case 0: return body;
        case 1: return `${body};[Red]${body}`;
        case 2: return `${body};[Red]-${body}`;
        case 3: return `${body}_);(${body})`;
        case 4: return `${body}_);[Red](${body})`;
        default: throw new RangeError(`${negative} is not one of Currency's negative styles.`);
    }
}

/**
 * The Accounting category's code (ADR-0830): the culture's symbol at the cell's edge and the amount at the other, the
 * room of a bracket or a sign beside each, zero as a dash, as Windows' regional settings give Excel the same code.
 */
export function accountingCode(places: number, culture: Culture): string {
    return columned(places, culture, currencySign(culture));
}

/**
 * The code Excel's Comma Style sets (ADR-0100, ADR-0830): Accounting's with no symbol, and under a Japanese Sheet the
 * thousands with no decimals and a negative number in red, as Japanese Excel's sets.
 */
export function commaStyleCode(culture: Culture): string {
    return isJapaneseCulture(culture) ? '#,##0;[Red]-#,##0' : columned(2, culture, '');
}

function columned(places: number, culture: Culture, symbol: string): string {
    const body = digits(places, true);
    const zero = `"-"${'?'.repeat(places)}`;
    if (isJapaneseCulture(culture)) return `_ ${symbol}* ${body}_ ;_ ${symbol}* -${body}_ ;_ ${symbol}* ${zero}_ ;_ @_ `;
    if (currencyPositivePatternOf(culture) % 2 === 1) {
        const after = symbol === '' ? '' : ` ${symbol}`;
        return `_-* ${body}${after}_-;-* ${body}${after}_-;_-* ${zero}${after}_-;_-@_-`;
    }
    // Windows' regional default for en-US writes a negative amount in brackets, and Excel follows it (ADR-0071).
    return culture.name === 'en-US'
        ? `_(${symbol}* ${body}_);_(${symbol}* (${body});_(${symbol}* ${zero}_);_(@_)`
        : `_-${symbol}* ${body}_-;-${symbol}* ${body}_-;_-${symbol}* ${zero}_-;_-@_-`;
}

/** The Percentage category's code. */
export function percentageCode(places: number): string {
    return `${digits(places, false)}%`;
}

/** The Scientific category's code. */
export function scientificCode(places: number): string {
    return `${digits(places, false)}E+00`;
}

/**
 * The culture's currency symbol beside the digits, where the culture puts it. A symbol of currency signs alone
 * (`$`, `£`, `¥`, `€`) is written as it is, as Excel writes it; any other is quoted, so its letters are not read
 * as codes.
 */
function symbolised(body: string, culture: Culture): string {
    const symbol = currencySign(culture);
    switch (currencyPositivePatternOf(culture)) {
        case 1: return body + symbol;
        case 2: return `${symbol} ${body}`;
        case 3: return `${body} ${symbol}`;
        default: return symbol + body;
    }
}

/** The culture's currency symbol as a code writes it. */
function currencySign(culture: Culture): string {
    const symbol = currencySymbolOf(culture);
    return /^\p{Sc}*$/u.test(symbol) ? symbol : `"${symbol.replaceAll('"', '')}"`;
}

/** The culture's default decimal places for a category, as Excel offers them. */
export function defaultPlaces(category: NumberFormatCategory, culture: Culture): number {
    return category === 'currency' || category === 'accounting' ? currencyDecimalDigitsOf(culture) : 2;
}

/**
 * The code a category writes with its defaults, as Format Cells' Number tab sets it when the category is chosen and as
 * the Sheet Toolbar's Number Format list sets it (ADR-0100). Only a category chosen from a code alone: Special
 * is shown disabled and is not on the list, and Custom is the code as typed.
 */
export function defaultCodeOf(category: Exclude<NumberFormatCategory, 'special' | 'custom'>, culture: Culture): string {
    const places = defaultPlaces(category, culture);
    switch (category) {
        case 'general': return NumberFormat.general.code;
        case 'number': return numberCode(places, false, 0);
        case 'currency': return currencyCode(places, 0, culture);
        case 'accounting': return accountingCode(places, culture);
        case 'fraction': return elementAt(fractionTypes, 0);
        case 'date': return elementAt(dateTypes, 0);
        case 'time': return elementAt(timeTypes, 0);
        case 'percentage': return percentageCode(places);
        case 'scientific': return scientificCode(places);
        case 'text': return '@';
        default: return unreachable(category);
    }
}

/** What a category shows a code as when Format Cells opens on it. */
export interface RecognisedNumberFormat {
    /** The category that writes the code. */
    readonly category: NumberFormatCategory;
    /** Its decimal places, 2 where the category takes none. */
    readonly places: number;
    /** Whether Number groups thousands. */
    readonly separator: boolean;
    /** Which negative style. */
    readonly negative: number;
    /** The code as the category shows it: a Date's or a Time's as listed, a Custom code as the culture spells
     * it, any other as written. */
    readonly type: string;
}

function recognised(category: NumberFormatCategory, places: number, separator: boolean, negative: number, type: string): RecognisedNumberFormat {
    return Object.freeze({ category, places, separator, negative, type });
}

function sameIgnoringCase(a: string, b: string): boolean {
    return a.toUpperCase() === b.toUpperCase();
}

/**
 * The category, and its options, that writes the format's code exactly; Custom when none does, with the code as
 * the culture spells it (`NumberFormat.localCode`), which the Custom box reads back as the same format (the
 * fourteenth Windows run, case 11).
 */
export function recogniseNumberFormat(format: NumberFormat, culture: Culture): RecognisedNumberFormat {
    const code = format.code;
    if (format.isGeneral) return recognised('general', 2, false, 0, code);
    if (code === '@') return recognised('text', 2, false, 0, code);
    for (let places = 0; places <= mostDecimalPlaces; places++) {
        for (let negative = 0; negative < numberNegativeStyles; negative++) {
            if (code === numberCode(places, false, negative)) return recognised('number', places, false, negative, code);
            if (code === numberCode(places, true, negative)) return recognised('number', places, true, negative, code);
        }
        for (let negative = 0; negative < currencyNegativeStyles; negative++) {
            if (code === currencyCode(places, negative, culture)) return recognised('currency', places, true, negative, code);
        }
        if (code === accountingCode(places, culture)) return recognised('accounting', places, true, 0, code);
        if (code === percentageCode(places)) return recognised('percentage', places, false, 0, code);
        if (code === scientificCode(places)) return recognised('scientific', places, false, 0, code);
    }
    const date = dateTypesIn(culture).find(type => sameIgnoringCase(type, code));
    if (date !== undefined) return recognised('date', 2, false, 0, date);
    const time = timeTypes.find(type => sameIgnoringCase(type, code));
    if (time !== undefined) return recognised('time', 2, false, 0, time);
    if (fractionTypes.includes(code)) return recognised('fraction', 2, false, 0, code);
    return recognised('custom', 2, false, 0, format.localCode(culture));
}

/**
 * The codes Custom lists to start from, as the culture spells them (`NumberFormat.localCode`), each once: under
 * en-GB the built-in short date is listed as `dd/mm/yyyy`, so that the one picked from the list is the built-in,
 * as one typed is.
 */
export function customTypesIn(culture: Culture): readonly string[] {
    const listed: string[] = [];
    for (const code of customTypes) {
        const local = NumberFormat.parse(code).localCode(culture);
        if (!listed.some(other => sameIgnoringCase(other, local))) listed.push(local);
    }
    return Object.freeze(listed);
}
