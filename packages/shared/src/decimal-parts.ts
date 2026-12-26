// The decimal the family reads a double as (ADR-0560), as C#'s DecimalReading reads it: what a grid's number, a filter, a sum
// and a cell of a worksheet (ADR-1002) all mean by one.

/**
 * The decimal C# reads a `number` as, `digits` × 10^-`power` with the sign apart: .NET's VarDecFromR8,
 * fifteen significant digits at most and at most 28 decimal places. `undefined` where no decimal holds the
 * value: not finite, beyond a decimal's range, or so small in magnitude that it would read as 0 (a non-zero
 * value that read as 0 would pass equals 0 and tie with true zeros: quietly flattened, on a grid that
 * displays risk numbers).
 */
export function decimalPartsOf(value: number): { readonly digits: number; readonly power: number; readonly negative: boolean } | undefined {
    if (!Number.isFinite(value)) return undefined;
    const exponent = binaryExponent(value);
    if (exponent > 96) return undefined;
    if (value === 0) return { digits: 0, power: 0, negative: false };
    if (exponent < -94) return undefined;
    // The steps of .NET's VarDecFromR8. The power of ten that brings the value to fifteen digits is
    // estimated from the binary exponent (19728 / 2^16 is log10 2), and corrected by one if it fell short.
    let power = 14 - ((exponent * 19728) >> 16);
    let scaled = Math.abs(value);
    if (power >= 0) {
        power = Math.min(power, 28);
        scaled *= tenTo(power);
    } else if (power !== -1 || scaled >= 1e15) {
        scaled /= tenTo(-power);
    } else {
        power = 0;
    }
    if (scaled < 1e14 && power < 28) {
        scaled *= 10;
        power += 1;
    }
    const digits = roundHalfToEven(scaled);
    if (digits === 0) return undefined;
    return { digits, power, negative: Math.sign(value) === -1 };
}

let bitsView: DataView | undefined;

/** The binary exponent .NET reads a double's magnitude by: one more than the power of two below it. */
export function binaryExponent(value: number): number {
    bitsView ??= new DataView(new ArrayBuffer(8));
    bitsView.setFloat64(0, value);
    return ((bitsView.getUint16(0) >> 4) & 0x7ff) - 1022;
}

let powersOfTen: readonly number[] | undefined;

/** 10^n as the double the literal 1En is, for n to 28, which `10 ** n` does not promise beyond 10^22. */
export function tenTo(power: number): number {
    powersOfTen ??= Object.freeze(Array.from({ length: 29 }, (_, n) => Number(`1e${n.toString()}`)));
    const ten = powersOfTen[power];
    if (ten === undefined) throw new Error(`Internal: 10^${power.toString()} is outside the table.`);
    return ten;
}

function roundHalfToEven(value: number): number {
    const whole = Math.floor(value);
    const fraction = value - whole;
    return fraction > 0.5 || (fraction === 0.5 && whole % 2 === 1) ? whole + 1 : whole;
}
