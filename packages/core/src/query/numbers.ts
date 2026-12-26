// A Number column's values on one number line (ADR-0023). C#'s reference implementation holds every number
// as a decimal, so a double is read as .NET's conversion to decimal read it up to .NET 10, and as C#'s
// DecimalReading reads it on every .NET since (ADR-0560): scaled by a power of ten to
// fifteen significant digits, at most 28 decimal places, the scaling done in double arithmetic and the last
// digit rounded half to even. The Script Core reads a `number` by the same steps, so 0.1 + 0.2 equals 0.3
// here as it does there, and a value lands on the digit C# lands it on. A `bigint` is kept exact, as C#
// keeps a long.

import { binaryExponent, decimalPartsOf, tenTo } from '../../../shared/src/decimal-parts';

export { decimalPartsOf } from '../../../shared/src/decimal-parts';

/** The largest magnitude a decimal holds, which C# refuses beyond. */
const decimalMax = 79228162514264337593543950335n;

/** A Number value as it is compared: a `number` holding a decimal of at most fifteen significant digits
 * below 2^53, or a `bigint` for a whole value beyond, where a double no longer holds the decimal exactly
 * (the key of 68554523619150056 is 68554523619150000, which no double is). */
export type NumberKey = number | bigint;

/** The value as it is compared, or `undefined` when it cannot be a Number; `numberRefusal` says why. */
export function numberKey(value: number | bigint): NumberKey | undefined {
    if (typeof value === 'bigint') return value > decimalMax || value < -decimalMax ? undefined : value;
    const parts = decimalPartsOf(value);
    if (parts === undefined) return undefined;
    if (parts.digits === 0) return 0;
    const key = decimalOf(parts.digits, parts.power);
    return parts.negative ? negated(key) : key;
}

/** Why a value cannot be a Number, or `undefined` when it can; the caller names the column. */
export function numberRefusal(value: number | bigint): string | undefined {
    if (numberKey(value) !== undefined) return undefined;
    if (typeof value === 'number' && !Number.isFinite(value)) return 'is not a finite number';
    if (typeof value === 'number' && binaryExponent(value) <= 96) return 'is too small in magnitude for a Number to represent';
    return 'is outside the range a Number can represent';
}

/** Orders two Number keys on one line, a bigint against a number exactly. */
export function compareNumbers(a: NumberKey, b: NumberKey): number {
    if (a < b) return -1;
    return a > b ? 1 : 0;
}

/** A text that is the same for two keys exactly when they are equal, for a set of them. */
export function numberIdentity(key: NumberKey): string {
    return typeof key === 'number' && Number.isInteger(key) ? BigInt(key).toString() : key.toString();
}

/** fifteen digits at a decimal scale, as the double that holds them, or as a bigint from 2^53. */
function decimalOf(digits: number, power: number): NumberKey {
    // Dividing by an exact power of ten (to 10^22) is the one correctly rounded double of the quotient, as
    // parsing the decimal would be; a scale beyond it is parsed.
    if (power > 22) return Number(`${digits.toString()}e-${power.toString()}`);
    if (power >= 0) return digits / tenTo(power);
    const whole = digits * tenTo(-power);
    return whole < 2 ** 53 ? whole : BigInt(digits) * 10n ** BigInt(-power);
}

function negated(key: NumberKey): NumberKey {
    return -key;
}
