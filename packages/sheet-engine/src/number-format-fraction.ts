// The fraction a Number Format such as `# ?/?` shows a number as (ADR-0830).

/** A fraction beside its whole number. */
export interface MixedFraction {
    readonly whole: number;
    readonly numerator: number;
    readonly denominator: number;
}

/** The remainder under which the continued fraction has said the number: a float's own noise is below it. */
const settled = 0.00000005;

/**
 * The fraction Excel shows a magnitude as with a denominator of at most `largest`: the last convergent of its
 * continued fraction whose denominator fits. It is not always the nearest fraction that fits: 0.456 in one digit is
 * `1/2`, where `4/9` is nearer, as Excel shows it.
 */
export function mixedFraction(magnitude: number, largest: number): MixedFraction {
    const whole = Math.floor(magnitude);
    let rest = magnitude - whole;
    // The convergents of the part after the whole number: the one before the last, and the last.
    let [numeratorBefore, numerator] = [1, 0];
    let [denominatorBefore, denominator] = [0, 1];
    while (rest >= settled) {
        const inverse = 1 / rest;
        const term = Math.floor(inverse);
        const next = term * denominator + denominatorBefore;
        if (next > largest) break;
        [numeratorBefore, numerator] = [numerator, term * numerator + numeratorBefore];
        [denominatorBefore, denominator] = [denominator, next];
        rest = inverse - term;
    }
    return numerator === denominator ? { whole: whole + 1, numerator: 0, denominator: 1 } : { whole, numerator, denominator };
}
