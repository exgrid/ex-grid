// A float32 as the double a Snapshot holds, which Arrow's and Parquet's readers both make of one.

const narrow = new DataView(new ArrayBuffer(4));

/** Writes a float32's `bits`, widened to a float64's as a processor widens one, at `at` of `out`, lowest byte first:
 * exactly, and a NaN's payload carried into the wider mantissa, quieted, as C#'s widening does. */
export function widenFloat(bits: number, out: DataView, at: number): void {
    const mantissa = bits & 0x7fffff;
    if (((bits >>> 23) & 0xff) === 0xff && mantissa !== 0) {
        const quiet = mantissa | 0x400000;
        out.setUint32(at + 4, ((bits >>> 31) << 31) | (0x7ff << 20) | (quiet >>> 3), true);
        out.setUint32(at, (quiet & 0x7) << 29, true);
        return;
    }
    narrow.setUint32(0, bits, true);
    out.setFloat64(at, narrow.getFloat32(0, true), true);
}
