// The two forms Excel's General chooses between for a number's fifteen significant digits (ADR-0047, ADR-0060), each
// rounded to the characters it may take, with the invariant culture's point. Which of the two is shown is the caller's:
// ExSheet fits a cell to its column, and a pivot's value takes at most eleven characters whatever the column's width.
// The C# engines' GeneralForms (dotnet/src/Shared/Numbers), transcribed.

/** The decimal form, invariant, in at most `limit` characters; `undefined` where the integer part takes more. */
export function decimalForm(digits: string, exponent: number, limit: number): string | undefined {
    const integerDigits = exponent >= 0 ? exponent + 1 : 1;
    if (integerDigits > limit) return undefined;
    const fraction = Math.max(0, limit - integerDigits - 1);
    const { digits: rounded, at } = round(digits, exponent, exponent + 1 + fraction);
    if (rounded.length === 0) return '0';

    // rounded holds the significant digits, the first at 10^at.
    const digitAt = (power: number): string => {
        const i = at - power;
        return i >= 0 && i < rounded.length ? rounded.charAt(i) : '0';
    };

    let text = at < 0 ? '0' : '';
    for (let p = at; p >= 0; p--) text += digitAt(p);
    let fractionText = '';
    for (let p = -1; p >= -fraction; p--) fractionText += digitAt(p);
    const trimmed = fractionText.replace(/0+$/, '');
    if (trimmed.length > 0) text += `.${trimmed}`;
    return text.length <= limit ? text : undefined;
}

/** The scientific form, invariant, in at most `limit` characters; `undefined` where one digit and its exponent take more. */
export function scientificForm(digits: string, exponent: number, limit: number): string | undefined {
    for (let mantissaFraction = Math.max(0, limit - 6); mantissaFraction >= 0; mantissaFraction--) {
        const { digits: rounded, at } = round(digits, exponent, 1 + mantissaFraction);
        const mantissa = rounded.replace(/0+$/, '');
        let text = mantissa.charAt(0);
        if (mantissa.length > 1) text += `.${mantissa.slice(1)}`;
        const power = Math.abs(at);
        text += (at < 0 ? 'E-' : 'E+') + String(power).padStart(power >= 100 ? 3 : 2, '0');
        if (text.length <= limit) return text;
    }
    return undefined;
}

/**
 * `digits` (the first at 10^`exponent`) rounded half away from zero to `keep` significant digits: the digits
 * kept, and the power of ten of the first. Empty when the number rounds to zero.
 */
function round(digits: string, exponent: number, keep: number): { digits: string; at: number } {
    if (keep >= digits.length) return { digits, at: exponent };
    if (keep < 0) return { digits: '', at: exponent };
    if (keep === 0) return digits.charAt(0) >= '5' ? { digits: '1', at: exponent + 1 } : { digits: '', at: exponent };
    let kept = digits.slice(0, keep);
    if (digits.charAt(keep) >= '5') {
        let i = keep - 1;
        while (i >= 0 && kept.charAt(i) === '9') i--;
        if (i < 0) return { digits: `1${'0'.repeat(keep)}`, at: exponent + 1 };
        kept = kept.slice(0, i) + String.fromCharCode(kept.charCodeAt(i) + 1) + '0'.repeat(keep - 1 - i);
    }
    return { digits: kept, at: exponent };
}
