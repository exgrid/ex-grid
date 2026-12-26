// The arithmetic the Aggregations and a Board Input's Computed Columns compute in (ADR-0060, ADR-0130, ADR-0350 §16,
// ADR-0802): C#'s decimal, the Snapshot's Decimal, a whole number of at most 96 bits and a scale of 0 to 28 decimal
// places. Money is summed in it exactly, by counting decimal places, never by adding doubles, which would show a total
// a money grid cannot stand behind. Each operation is .NET's: a result too wide for 96 bits, or of more than 28 places,
// gives up decimal places, rounded once, half to even, and one whose whole part is too wide overflows, which an
// Aggregation turns into Excel's double and a Computed Column refuses. ExGrid's Selection Summary and ExPivot both
// compute through this one module (DA-18). Its product, quotient and sum are held to .NET's own answers by
// tests/cases/data/decimal-arithmetic.json.
//
// A value's own trailing zeros never move an answer: a result is the exact one at the most places it fits in.

import { decimalLimit, maxDecimalScale, type SnapshotDecimal } from '../decimal';
import { elementAt } from '../must';

/** Zero, canonical. */
export const decimalZero: SnapshotDecimal = Object.freeze({ mantissa: 0n, scale: 0 });

// 10^k for k = 0 to 28 as doubles, the table .NET's VarR8FromDec divides by; every one to 1e22 is exact.
const doublePowers: readonly number[] = Object.freeze([
    1e0, 1e1, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14,
    1e15, 1e16, 1e17, 1e18, 1e19, 1e20, 1e21, 1e22, 1e23, 1e24, 1e25, 1e26, 1e27, 1e28,
]);

// A product of two decimals has 56 places before it is rounded, and a quotient of two is worked at 28 more than its
// divisor's.
const mostPlaces = 2 * maxDecimalScale;

let bigPowers: readonly bigint[] | undefined;

/** 10^`power` as a bigint, for a power from 0 to 56, from a table. */
function tenToThe(power: number): bigint {
    bigPowers ??= Object.freeze(Array.from({ length: mostPlaces + 1 }, (_, n) => 10n ** BigInt(n)));
    return elementAt(bigPowers, power);
}

const lowestBeyond = -decimalLimit;

function fits(mantissa: bigint): boolean {
    return mantissa < decimalLimit && mantissa > lowestBeyond;
}

/** A decimal being worked out, its owner's to write over, so that a column of a million rows makes no object for each
 * of them. An operation may write over one of its own operands. */
export interface DecimalRegister {
    mantissa: bigint;
    scale: number;
}

/**
 * A whole number as a decimal.
 * @throws Error The number is wider than a decimal's 96 bits: the caller had it from a count, which never is.
 */
export function decimalOfWhole(value: bigint): SnapshotDecimal {
    if (!fits(value)) throw new Error(`Internal: ${value.toString()} is wider than a decimal.`);
    return Object.freeze({ mantissa: value, scale: 0 });
}

/** Writes `a` + `b` into `out` as C#'s decimal adds them, at the larger of their scales, trailing zeros kept; `false`,
 * with `out` as it was, where C# overflows. */
export function addInto(out: DecimalRegister, a: SnapshotDecimal, b: SnapshotDecimal): boolean {
    const scale = Math.max(a.scale, b.scale);
    return fitInto(out, scaledTo(a, scale) + scaledTo(b, scale), scale);
}

/** Writes `a` - `b` into `out`, as {@link addInto} writes a sum. */
export function subtractInto(out: DecimalRegister, a: SnapshotDecimal, b: SnapshotDecimal): boolean {
    const scale = Math.max(a.scale, b.scale);
    return fitInto(out, scaledTo(a, scale) - scaledTo(b, scale), scale);
}

/** Writes `a` × `b` into `out` as C#'s decimal multiplies them, trailing zeros kept; `false`, with `out` as it was,
 * where C# overflows. */
export function multiplyInto(out: DecimalRegister, a: SnapshotDecimal, b: SnapshotDecimal): boolean {
    return fitInto(out, a.mantissa * b.mantissa, a.scale + b.scale);
}

/** Writes `a` ÷ `b` into `out` as C#'s decimal divides them, trailing zeros kept; `false`, with `out` as it was, where
 * C# overflows. The caller has checked that `b` is not 0. */
export function divideInto(out: DecimalRegister, a: SnapshotDecimal, b: SnapshotDecimal): boolean {
    return a.scale >= b.scale
        ? ratioInto(out, a.mantissa, b.mantissa * tenToThe(a.scale - b.scale))
        : ratioInto(out, a.mantissa * tenToThe(b.scale - a.scale), b.mantissa);
}

/**
 * Writes `numerator` ÷ `divisor`, whole numbers of any width, into `out` as C#'s decimal divides: at the most decimal
 * places 96 bits hold, to 28, the last rounded once, half to even. `false`, with `out` as it was, where even the whole
 * part is too wide. The caller has checked that `divisor` is not 0.
 */
export function ratioInto(out: DecimalRegister, numerator: bigint, divisor: bigint): boolean {
    const by = abs(divisor);
    const scaled = abs(numerator) * tenToThe(maxDecimalScale);
    const quotient = scaled / by;
    const remainder = scaled % by;
    const negative = (numerator < 0n) !== (divisor < 0n);
    for (let dropped = 0; dropped <= maxDecimalScale; dropped++) {
        let kept = quotient;
        let up: boolean;
        if (dropped === 0) {
            const twice = remainder * 2n;
            up = twice > by || (twice === by && kept % 2n === 1n);
        } else {
            // The digits given up, and what was left below them, are rounded together: never one after the other.
            const power = tenToThe(dropped);
            kept = quotient / power;
            const twice = (quotient % power) * 2n;
            up = twice > power || (twice === power && (remainder !== 0n || kept % 2n === 1n));
        }
        if (up) kept += 1n;
        if (kept < decimalLimit) {
            out.mantissa = negative ? -kept : kept;
            out.scale = maxDecimalScale - dropped;
            return true;
        }
    }
    return false;
}

/** Takes a register's trailing zeros off, as C#'s canonical form writes a value: 0 is `0n` at scale 0. */
export function stripZeros(out: DecimalRegister): void {
    if (out.mantissa === 0n) {
        out.scale = 0;
        return;
    }
    // An exact quotient ends in most of its 28 zeros, so they go by halves rather than one by one.
    for (let run = 16; run >= 1; run /= 2) {
        const power = tenToThe(run);
        while (out.scale >= run && out.mantissa % power === 0n) {
            out.mantissa /= power;
            out.scale -= run;
        }
    }
}

/** `a` + `b` as C#'s decimal adds them, at the larger of their scales, trailing zeros kept, or `undefined` where
 * C# overflows. */
export function decimalAdd(a: SnapshotDecimal, b: SnapshotDecimal): SnapshotDecimal | undefined {
    const out = { mantissa: 0n, scale: 0 };
    return addInto(out, a, b) ? Object.freeze(out) : undefined;
}

/** `a` × `b` as C#'s decimal multiplies them, trailing zeros kept, or `undefined` where C# overflows. */
export function decimalMultiply(a: SnapshotDecimal, b: SnapshotDecimal): SnapshotDecimal | undefined {
    const out = { mantissa: 0n, scale: 0 };
    return multiplyInto(out, a, b) ? Object.freeze(out) : undefined;
}

/**
 * `a` ÷ `b` as C#'s decimal divides them: as many decimal places as 96 bits hold, to 28, the last rounded half to even,
 * canonical, or `undefined` where C# overflows.
 * @throws RangeError `b` is 0.
 */
export function decimalQuotient(a: SnapshotDecimal, b: SnapshotDecimal): SnapshotDecimal | undefined {
    if (b.mantissa === 0n) throw new RangeError('A decimal is divided by a number other than 0.');
    const out = { mantissa: 0n, scale: 0 };
    if (!divideInto(out, a, b)) return undefined;
    stripZeros(out);
    return Object.freeze(out);
}

/**
 * `a` ÷ `count`, a whole count, as {@link decimalQuotient} divides.
 * @throws RangeError `count` is not a whole number from 1.
 */
export function decimalDivide(a: SnapshotDecimal, count: number): SnapshotDecimal {
    if (!Number.isSafeInteger(count) || count <= 0) throw new RangeError(`A decimal is divided by a count from 1, not ${count.toString()}.`);
    const quotient = decimalQuotient(a, decimalOfWhole(BigInt(count)));
    // A quotient by a count is no larger than what it divides, which fits.
    if (quotient === undefined) throw new Error(`Internal: a decimal ÷ ${count.toString()} fits at no scale.`);
    return quotient;
}

const fifteenPast = 10n ** 15n;

/**
 * `value` to the fifteen significant digits a grid's number holds, half to even, and never before its point, as C#'s
 * FifteenDigits rounds one (ADR-0802, ADR-0894): a quotient's digits do not end. One of fifteen or fewer is itself.
 */
export function toFifteenDigits(value: SnapshotDecimal): SnapshotDecimal {
    const magnitude = value.mantissa < 0n ? -value.mantissa : value.mantissa;
    if (value.scale === 0 || magnitude < fifteenPast) return value;
    const dropped = Math.min(magnitude.toString().length - 15, value.scale);
    const unit = tenToThe(dropped);
    const kept = magnitude / unit;
    const twice = (magnitude % unit) * 2n;
    const rounded = twice > unit || (twice === unit && kept % 2n === 1n) ? kept + 1n : kept;
    return decimalCanonical({ mantissa: value.mantissa < 0n ? -rounded : rounded, scale: value.scale - dropped });
}

/** -1, 0 or 1 as `a` is below, equal to or above `b`, whatever their scales. */
export function decimalCompare(a: SnapshotDecimal, b: SnapshotDecimal): number {
    const scale = Math.max(a.scale, b.scale);
    const left = scaledTo(a, scale);
    const right = scaledTo(b, scale);
    if (left < right) return -1;
    return left > right ? 1 : 0;
}

/** The double C# converts a decimal to: .NET's VarR8FromDec, which adds the two halves of the mantissa and
 * divides by the power of ten in double arithmetic, so the last bit can differ from the nearest double. */
export function decimalToNumber(value: SnapshotDecimal): number {
    const magnitude = abs(value.mantissa);
    const low = Number(magnitude & ((1n << 64n) - 1n));
    const high = Number(magnitude >> 64n);
    const result = (low + high * 18446744073709551616) / elementAt(doublePowers, value.scale);
    return value.mantissa < 0n ? -result : result;
}

/** The value without trailing zeros, as C#'s canonical form writes it; a value already canonical and frozen is
 * returned as it is. */
export function decimalCanonical(value: SnapshotDecimal): SnapshotDecimal {
    let digits = value.mantissa;
    let places = value.scale;
    while (places > 0 && digits % 10n === 0n) {
        digits /= 10n;
        places -= 1;
    }
    if (digits === value.mantissa && places === value.scale && Object.isFrozen(value)) return value;
    return Object.freeze({ mantissa: digits, scale: digits === 0n ? 0 : places });
}

function scaledTo(value: SnapshotDecimal, scale: number): bigint {
    return scale === value.scale ? value.mantissa : value.mantissa * tenToThe(scale - value.scale);
}

// An exact result held in 96 bits and 28 places: decimal places given up, rounded once, half to even, until it fits, or
// `false` where even the whole part does not. Trailing zeros are kept, as C# keeps them.
function fitInto(out: DecimalRegister, mantissa: bigint, scale: number): boolean {
    for (let dropped = Math.max(0, scale - maxDecimalScale); dropped <= scale; dropped++) {
        const kept = dropped === 0 ? mantissa : roundedQuotient(mantissa, tenToThe(dropped));
        if (fits(kept)) {
            out.mantissa = kept;
            out.scale = scale - dropped;
            return true;
        }
    }
    return false;
}

// `numerator` ÷ `divisor` (positive), a tie rounded to the even quotient.
function roundedQuotient(numerator: bigint, divisor: bigint): bigint {
    const quotient = numerator / divisor;
    const twice = abs(numerator % divisor) * 2n;
    if (twice < divisor || (twice === divisor && quotient % 2n === 0n)) return quotient;
    return numerator < 0n ? quotient - 1n : quotient + 1n;
}

function abs(value: bigint): bigint {
    return value < 0n ? -value : value;
}
