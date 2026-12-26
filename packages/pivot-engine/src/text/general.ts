// Excel's General as a PivotTable's value cell shows it, and as it labels a number Item (ADR-0060; the
// readings of 2026-10-12, R3 (c)): at most eleven characters besides a minus sign. Decimals are rounded
// to what fits, and the form is scientific where the integer part has twelve or more digits, or where the
// scientific form is closer to the number than the decimal form that fits: 1.414213562, 1.23456789,
// 1.23457E+11, 1.23457E-05. The C# engine's PivotGeneral, transcribed; the minus sign is `-` in every
// culture, and only the decimal separator is the culture's.

import type { SnapshotDecimal } from '@ex-grid/data';
import { decimalForm, scientificForm } from '../../../shared/src/general-forms';
import type { PivotNumber } from '../cube/answer';
import { cultureOf, type NumberCulture } from '../culture/culture-data';
import { defined } from '../must';
import { invariantNumbers } from './invariant';
import { formatDecimal, formatDouble } from './number-text';

/** The most characters General shows, not counting a minus sign. */
export const generalCharacters = 11;

/** A double in General, under the culture's decimal separator. */
export function generalOfDouble(number: number, culture: NumberCulture): string {
    if (!Number.isFinite(number)) return formatDouble(number, undefined, culture);
    const magnitude = Math.abs(number);
    return form(number < 0, formatDouble(magnitude, 'E14', invariantNumbers),
        (asDecimal, asScientific) => Math.abs(Number(asDecimal) - magnitude) <= Math.abs(Number(asScientific) - magnitude), culture);
}

/** An exact decimal in General: its own digits are rounded, never a double's, so a sum of money is shown
 * from the sum itself (ADR-0060, "Money stays exact"). The two forms are built from its fifteen
 * significant digits, and which is closer is judged against those same digits. */
export function generalOfDecimal(number: SnapshotDecimal, culture: NumberCulture): string {
    const magnitude = { mantissa: number.mantissa < 0n ? -number.mantissa : number.mantissa, scale: number.scale };
    const e14 = formatDecimal(magnitude, 'E14', invariantNumbers);
    const fifteen = exactOf(e14);
    return form(number.mantissa < 0n, e14,
        (asDecimal, asScientific) => compareMagnitudes(distance(exactOf(asDecimal), fifteen), distance(exactOf(asScientific), fifteen)) <= 0,
        culture);
}

/** An invariant number's text, `-1.5`, `1.23457E+11`, as an exact fraction: digits over a power of ten. */
interface Exact {
    readonly digits: bigint;
    readonly scale: number;
}

function exactOf(text: string): Exact {
    const match = /^(-?)(\d+)(?:\.(\d+))?(?:E([+-]\d+))?$/.exec(text);
    if (match === null) throw new Error(`Internal: '${text}' is not a number General wrote.`);
    const [, sign = '', whole = '', fraction = '', exponent = '0'] = match;
    const scale = fraction.length - Number(exponent);
    const digits = BigInt(sign + whole + fraction);
    return scale >= 0 ? { digits, scale } : { digits: digits * 10n ** BigInt(-scale), scale: 0 };
}

function distance(a: Exact, b: Exact): Exact {
    const scale = Math.max(a.scale, b.scale);
    const difference = a.digits * 10n ** BigInt(scale - a.scale) - b.digits * 10n ** BigInt(scale - b.scale);
    return { digits: difference < 0n ? -difference : difference, scale };
}

function compareMagnitudes(a: Exact, b: Exact): number {
    const scale = Math.max(a.scale, b.scale);
    const left = a.digits * 10n ** BigInt(scale - a.scale);
    const right = b.digits * 10n ** BigInt(scale - b.scale);
    return left < right ? -1 : left > right ? 1 : 0;
}

/** The form of a magnitude written `d.ddddddddddddddE±xxx`: fifteen significant digits, rounded again
 * from there. */
function form(minus: boolean, e14: string, decimalIsCloser: (asDecimal: string, asScientific: string) => boolean,
    culture: NumberCulture): string {
    const digits = e14.charAt(0) + e14.slice(2, 16);
    if (/^0+$/.test(digits)) return '0';
    const exponent = Number(e14.slice(17));
    const asDecimal = decimalForm(digits, exponent, generalCharacters);
    // Eleven characters always hold a scientific form: the longest exponent, E-324, takes five.
    const asScientific = defined(scientificForm(digits, exponent, generalCharacters), 'the scientific form');
    let chosen = asDecimal !== undefined && decimalIsCloser(asDecimal, asScientific) ? asDecimal : asScientific;
    const separator = culture.decimal;
    if (separator !== '.') chosen = chosen.replaceAll('.', separator);
    return (minus ? '-' : '') + chosen;
}

/**
 * A figure written in a number format in `locale`, as C#'s `ToString(format, culture)` writes the decimal or the
 * double it is: a Selection Summary's figure in the Focus value's format, as the report shows that value (ADR-0130).
 * With no format it is written in General, at most eleven characters besides a minus sign, as a report writes a Value
 * Field that has none (ADR-0060). A format .NET cannot format a number with throws a `PivotFormatError`.
 */
export function formatPivotFigure(value: PivotNumber, format: string | undefined, locale: string): string {
    const culture = cultureOf(locale).data.number;
    if (format === undefined) return value.kind === 'exact' ? generalOfDecimal(value.value, culture) : generalOfDouble(value.value, culture);
    return value.kind === 'exact' ? formatDecimal(value.value, format, culture) : formatDouble(value.value, format, culture);
}
