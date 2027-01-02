// The one form an exact decimal is held in, so that two of one value are the same whole number at the same scale.

/** The decimal `mantissa` × 10^-`scale` is, its trailing zeros taken off, frozen. The caller has checked that a decimal holds
 * it. */
export function canonicalDecimal(mantissa: bigint, scale: number): { readonly mantissa: bigint; readonly scale: number } {
    let digits = mantissa;
    let places = scale;
    while (places > 0 && digits % 10n === 0n) {
        digits /= 10n;
        places -= 1;
    }
    return Object.freeze({ mantissa: digits, scale: digits === 0n ? 0 : places });
}
