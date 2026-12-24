// The functions the probability distributions are made of (C#'s Probability.cs; ADR-0841): the logarithm of the gamma
// function, the regularised incomplete gamma and beta functions with both their tails, and the search that turns them
// round. Each is computed in `BigReal` to far more bits than a double holds, by series whose terms are all positive,
// so that a tail of 1E-300 is as exact as a half, and a distribution's answer is the true one rounded once.
import { defined, elementAt } from '../must';
import { BigReal, exp, ln, pi } from './big-real';
import * as portable from './portable-math';

/** The bits a function is computed to: 53 for the double, and the rest for what the sums lose. */
export const precision = 256;

/** The most terms a series takes. Past it, at parameters in the millions and beyond, the function is not computed. */
const mostTerms = 20_000;

/** Below this power of two every double is 0. */
const underflow = -1100;

/** The bits that keep enough of a tail as small as the smallest double when it is taken from 1. */
const highest = 1280;

const half = new BigReal(1n, -1);

// ---- ln Γ --------------------------------------------------------------------------------------------------------

/** The terms of Stirling's series at hand: at y = q / 4 they give `q` bits, up to `highest`. */
const stirlingTerms = 160;

let tangents: readonly bigint[] | undefined;

/** The tangent numbers T1, T2, …, from which B2k = ±2k Tk / (4^k (4^k - 1)). */
function tangentNumbers(): readonly bigint[] {
    if (tangents !== undefined) return tangents;
    const t: bigint[] = [0n, 1n];
    for (let k = 2; k <= stirlingTerms; k++) t.push(BigInt(k - 1) * elementAt(t, k - 1));
    for (let k = 2; k <= stirlingTerms; k++) {
        for (let j = k; j <= stirlingTerms; j++) t[j] = BigInt(j - k) * elementAt(t, j - 1) + BigInt(j - k + 2) * elementAt(t, j);
    }
    tangents = t;
    return t;
}

/** ln Γ(x) for x above 0, to an absolute error far below 2^-`q` times the largest of its parts. */
export function lnGamma(x: BigReal, q: number): BigReal {
    // Γ(x) = Γ(x + n) / (x (x+1) … (x+n-1))
    const far = BigReal.whole(q / 4);
    let product = BigReal.one;
    let y = x;
    while (y.compare(far) < 0) {
        product = product.times(y, q);
        y = y.plus(BigReal.one);
    }
    const inverse = BigReal.one.dividedBy(y, q);
    const square = inverse.times(inverse, q);
    let sum = y.minus(half).times(ln(y, q), q).minus(y).plus(ln(pi(q).scaled(1), q).scaled(-1));
    let power = inverse;
    const t = tangentNumbers();
    for (let k = 1; k < t.length; k++) {
        const four = 1n << BigInt(2 * k);
        // B2k / (2k (2k-1)) = ±Tk / ((2k-1) 4^k (4^k - 1))
        const term = power.times(BigReal.whole(elementAt(t, k)), q).dividedBy(BigReal.whole(BigInt(2 * k - 1) * four * (four - 1n)), q);
        sum = k % 2 === 1 ? sum.plus(term) : sum.minus(term);
        if (term.top < -q - 8) break;
        power = power.times(square, q);
    }
    return sum.minus(ln(product, q)).kept(q);
}

/** ln B(a, b) = ln Γ(a) + ln Γ(b) - ln Γ(a + b). */
export function lnBeta(a: BigReal, b: BigReal, q: number): BigReal {
    return lnGamma(a, q).plus(lnGamma(b, q)).minus(lnGamma(a.plus(b), q)).kept(q);
}

/** e^x, 0 where it lies below every double by far. */
export function exponential(x: BigReal, q: number): BigReal {
    return x.top >= 20 && x.sign < 0 ? BigReal.zero : exp(x, q);
}

/** What `compute` gives of a difference from 1, computed to more bits until the difference has kept enough of them. */
function complement(compute: (q: number) => BigReal | undefined): BigReal | undefined {
    for (let q = precision; ; q = Math.min(2 * q, highest)) {
        const part = compute(q);
        if (part === undefined) return undefined;
        const rest = BigReal.one.minus(part);
        // 40 bits for the error of the part itself.
        if (rest.sign > 0 && rest.top > 140 - q) return rest;
        if (q === highest) return BigReal.zero;
    }
}

/** A value kept for each precision it is asked for. */
function remembered(compute: (q: number) => BigReal): (q: number) => BigReal {
    const known = new Map<number, BigReal>();
    return q => {
        const held = known.get(q);
        if (held !== undefined) return held;
        const value = compute(q);
        known.set(q, value);
        return value;
    };
}

/** A distribution's two tails at a point: what lies below it and what lies above, `undefined` where the series takes too many terms. */
export interface Tails {
    readonly lower: (x: BigReal) => BigReal | undefined;
    readonly upper: (x: BigReal) => BigReal | undefined;
}

/** The regularised incomplete gamma functions P(a, x) and Q(a, x), for x at least 0. */
export function gammaTails(a: BigReal): Tails {
    const constant = remembered(q => lnGamma(a.plus(BigReal.one), q));
    const series = (x: BigReal, q: number): BigReal | undefined => {
        // P(a, x) = x^a e^-x / Γ(a+1) × (1 + x/(a+1) + x²/((a+1)(a+2)) + …)
        let term = BigReal.one;
        let sum = BigReal.one;
        let below = a;
        for (let n = 0; term.top > sum.top - q; n++) {
            if (n > mostTerms) return undefined;
            below = below.plus(BigReal.one);
            term = term.times(x, q).dividedBy(below, q);
            sum = sum.plus(term).kept(q);
        }
        return exponential(a.times(ln(x, q), q).minus(x).minus(constant(q)).kept(q), q).times(sum, q);
    };
    // Far above the shape, Q(a, x) is at most twice x^a e^-x / Γ(a): where that is no double, neither is Q.
    const twice = a.plus(BigReal.one).scaled(1);
    const beyond = (x: BigReal): boolean => x.compare(twice) > 0
        && a.times(ln(x, precision), precision).minus(x).minus(constant(precision)).plus(ln(twice, precision)).compare(BigReal.whole(underflow)) < 0;
    return {
        lower: x => (x.sign === 0 ? BigReal.zero : beyond(x) ? BigReal.one : series(x, precision)),
        upper: x => (x.sign === 0 ? BigReal.one : beyond(x) ? BigReal.zero : complement(q => series(x, q))),
    };
}

/** The regularised incomplete beta function I_x(a, b), given x and y = 1 - x, both, so that neither loses what is near 1; and 1 less it. */
export interface BetaTails {
    readonly lower: (x: BigReal, y: BigReal) => BigReal | undefined;
    readonly upper: (x: BigReal, y: BigReal) => BigReal | undefined;
}

export function betaTails(a: BigReal, b: BigReal): BetaTails {
    const constant = remembered(q => lnBeta(a, b, q));
    const series = (first: BigReal, second: BigReal, x: BigReal, y: BigReal, q: number): BigReal | undefined => {
        // I_x(a, b) = x^a y^b / (a B(a, b)) × (1 + (a+b)/(a+1) x + (a+b)(a+b+1)/((a+1)(a+2)) x² + …)
        let term = BigReal.one;
        let sum = BigReal.one;
        let above = first.plus(second);
        let below = first;
        for (let n = 0; term.top > sum.top - q; n++) {
            if (n > mostTerms) return undefined;
            below = below.plus(BigReal.one);
            term = term.times(above, q).times(x, q).dividedBy(below, q);
            above = above.plus(BigReal.one);
            sum = sum.plus(term).kept(q);
        }
        const front = first.times(ln(x, q), q).plus(second.times(ln(y, q), q)).minus(constant(q)).kept(q);
        return exponential(front, q).times(sum, q).dividedBy(first, q);
    };
    const tail = (first: BigReal, second: BigReal, x: BigReal, y: BigReal): BigReal | undefined => {
        if (x.sign === 0) return BigReal.zero;
        if (y.sign === 0) return BigReal.one;
        // Each tail has its series: the one with fewer terms, by how long they grow and then how fast they fall.
        const [f, g, u, v] = [first.toDouble(), second.toDouble(), x.toDouble(), y.toDouble()];
        const direct = Math.max(0, (f + g) * u - f) / v + precision / v <= Math.max(0, (f + g) * v - g) / u + precision / u;
        return direct ? series(first, second, x, y, precision) : complement(q => series(second, first, y, x, q));
    };
    return { lower: (x, y) => tail(a, b, x, y), upper: (x, y) => tail(b, a, y, x) };
}

const halfGamma = gammaTails(half);

/** The standard normal distribution's tail above `z`, for z at least 0. */
export function normalTail(z: BigReal): BigReal {
    return defined(halfGamma.upper(z.times(z, 2 * precision).scaled(-1)), 'the normal tail').scaled(-1);
}

/** The standard normal density. */
export function normalDensity(z: BigReal): BigReal {
    return exponential(z.times(z, 2 * precision).scaled(-1).negated(), precision).dividedBy(pi(precision).scaled(1).sqrt(precision), precision);
}

// ---- The search ---------------------------------------------------------------------------------------------------

/** A distribution on the numbers above 0 seen through one of its tails, for the search. */
export interface Tail {
    readonly mass: (x: BigReal) => BigReal | undefined;
    readonly density: (x: BigReal) => BigReal;
    /** Whether the mass grows with x: the tail below it. */
    readonly rising: boolean;
}

/**
 * The x above 0, and below `end`, whose tail holds `target`: Newton's method, on the logarithms while far away, inside
 * a bracket that each step narrows. The last step is taken in `BigReal`, so its result has far more bits than a double.
 * `undefined` where the tail is not computed, or x lies below every double.
 */
export function search(tail: Tail, target: BigReal, start: number, end: number): BigReal | undefined {
    let low = 0;
    let high = end;
    let x = start;
    for (let i = 0; i < 400; i++) {
        const at = BigReal.of(x);
        const mass = tail.mass(at);
        if (mass === undefined) return undefined;
        const over = mass.minus(target);
        if (over.sign === 0) return at;
        if ((over.sign > 0) === tail.rising) high = x;
        else low = x;
        const density = tail.density(at);
        let next = NaN;
        if (mass.sign !== 0 && density.sign !== 0) {
            const ratio = mass.dividedBy(target, precision).toDouble();
            if (Math.abs(ratio - 1) < 0.125) {
                const step = over.dividedBy(density, precision);
                const exact = tail.rising ? at.minus(step) : at.plus(step);
                if (step.top < at.top - 48) return exact;
                next = exact.toDouble();
            } else if (ratio > 0 && Number.isFinite(ratio)) {
                const change = portable.log(ratio) * mass.dividedBy(at.times(density, precision), precision).toDouble();
                next = x * portable.exp(tail.rising ? -change : change);
            }
        }
        if (!(next > low && next < high)) next = high === Infinity ? x * 16 : low === 0 ? x / 16 : high / low > 4 ? Math.sqrt(low) * Math.sqrt(high) : low + (high - low) / 2;
        if (next === Infinity) {
            // Past the largest double.
            if (x === Number.MAX_VALUE) return BigReal.one.scaled(1100);
            next = Number.MAX_VALUE;
        }
        // Below the smallest double, where what it is multiplied by next would find a 0.
        if (next === 0 && x === Number.MIN_VALUE) return undefined;
        if (next === 0) next = Number.MIN_VALUE;
        if (next === x || next === low || next === high) return at;
        x = next;
    }
    return undefined;
}
