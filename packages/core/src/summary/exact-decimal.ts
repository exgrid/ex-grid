// C#'s decimal, as far as a Selection Summary reads one (ADR-0130, ADR-0350 §16): a whole number of at most
// 96 bits and a scale of 0 to 28 decimal places. The arithmetic a Summary's figures are computed in, a sum, a
// quotient, an order and a double, is @ex-grid/data's, the one ExPivot computes in too (DA-18); what is the
// Script Core's own is here: a `number` read as C# reads a double into a decimal, and a figure rounded and
// written as a format shows it.

import { type SnapshotDecimal } from '@ex-grid/data';
import { decimalPartsOf } from '../query/numbers';

export { decimalAdd, decimalCanonical, decimalCompare, decimalDivide, decimalToNumber } from '@ex-grid/data';

/** A decimal value, `mantissa` × 10^-`scale`: the Snapshot's Decimal. A sum keeps the larger scale of its two
 * terms, trailing zeros and all, as C#'s does, since the double C# converts it to depends on the scale;
 * everything else is canonical: no trailing zero after the point, and 0 is `0n` at scale 0. */
export type ExactDecimal = SnapshotDecimal;

const limit = 1n << 96n;
const maxScale = 28;

/** How a tie is rounded: to the even digit, as `Math.Round` does, or away from zero, as .NET's format
 * strings write a decimal. */
export type Midpoint = 'toEven' | 'awayFromZero';

/** The decimal C# reads a value as, or `undefined` where no decimal holds it: a `number` as .NET converts a
 * double (fifteen significant digits), a `bigint` exactly while a decimal can hold it. */
export function decimalOf(value: number | bigint): ExactDecimal | undefined {
    if (typeof value === 'bigint') return value >= limit || value <= -limit ? undefined : canonical(value, 0);
    const parts = decimalPartsOf(value);
    if (parts === undefined) return undefined;
    // Trailing zeros come off while the digits are still a safe integer, as .NET's VarDecFromR8 takes them
    // off, which spares a bigint division per zero on a path a whole column of numbers takes.
    let { digits, power } = parts;
    while (power > 0 && digits % 10 === 0) {
        digits /= 10;
        power -= 1;
    }
    const magnitude = power >= 0 ? BigInt(digits) : BigInt(digits) * tenToThe(-power);
    return Object.freeze({ mantissa: parts.negative ? -magnitude : magnitude, scale: digits === 0 ? 0 : Math.max(power, 0) });
}

/** `value` rounded to `places` decimal places, half to even, as C#'s `Math.Round(decimal, places)`, or away
 * from zero, as a .NET format string rounds one. A value already within `places` is returned as it is. */
export function decimalRound(value: ExactDecimal, places: number, midpoint: Midpoint = 'toEven'): ExactDecimal {
    if (!Number.isInteger(places) || places < 0 || places > maxScale) throw new RangeError(`A decimal rounds to 0 to 28 places, not ${places}.`);
    if (value.scale <= places) return value;
    return canonical(roundedQuotient(value.mantissa, tenToThe(value.scale - places), midpoint), places);
}

/** The decimal's text as C# writes it in the invariant culture: its digits, a point and its places. */
export function decimalText(value: ExactDecimal): string {
    const digits = abs(value.mantissa).toString().padStart(value.scale + 1, '0');
    const sign = value.mantissa < 0n ? '-' : '';
    if (value.scale === 0) return sign + digits;
    return `${sign}${digits.slice(0, -value.scale)}.${digits.slice(-value.scale)}`;
}

function canonical(mantissa: bigint, scale: number): ExactDecimal {
    let digits = mantissa;
    let places = scale;
    while (places > 0 && digits % 10n === 0n) {
        digits /= 10n;
        places -= 1;
    }
    return Object.freeze({ mantissa: digits, scale: digits === 0n ? 0 : places });
}

let bigPowersOfTen: readonly bigint[] | undefined;

/** 10^n as a bigint, for n to 28, from a table: every scale a decimal has, and every difference of two. */
function tenToThe(power: number): bigint {
    bigPowersOfTen ??= Object.freeze(Array.from({ length: maxScale + 1 }, (_, n) => 10n ** BigInt(n)));
    const ten = bigPowersOfTen[power];
    if (ten === undefined) throw new Error(`Internal: 10^${power.toString()} is outside the table.`);
    return ten;
}

/** `numerator` ÷ `divisor` (positive), a tie rounded to the even quotient or away from zero. */
export function roundedQuotient(numerator: bigint, divisor: bigint, midpoint: Midpoint = 'toEven'): bigint {
    const quotient = numerator / divisor;
    const twice = abs(numerator % divisor) * 2n;
    if (twice < divisor || (twice === divisor && midpoint === 'toEven' && quotient % 2n === 0n)) return quotient;
    return numerator < 0n ? quotient - 1n : quotient + 1n;
}

function abs(value: bigint): bigint {
    return value < 0n ? -value : value;
}
