// The probability distributions, their inverses and the tests made of them (C#'s Functions.Distributions.cs; ADR-0841),
// under their names since Excel 2010 and the older ones. Each answer is the mathematically exact one, of the doubles the
// arguments hold, rounded once; where a series would take more terms than one Formula should, it is refused.
import { elementAt } from '../../must';
import { BigReal, exp, ln } from '../big-real';
import type { FunctionCall } from '../function-definition';
import { Operand } from '../operand';
import * as portable from '../portable-math';
import { betaTails, exponential, gammaTails, lnBeta, lnGamma, normalDensity, normalTail, precision, search } from '../probability';
import type { ValueArray } from '../value-array';
import { arrayArgument } from './arrays';
import { addNumbers, numberArgument, numberResult } from './shared';
import { flagOr } from './whole-numbers';

const p = precision;
const one = BigReal.one;
const half = one.scaled(-1);

/** The first `count` arguments as numbers. */
function numbersOf(call: FunctionCall, count: number): readonly number[] | Operand {
    const numbers: number[] = [];
    for (let i = 0; i < count; i++) {
        const number = numberArgument(call, i);
        if (number instanceof Operand) return number;
        numbers.push(number);
    }
    return numbers;
}

/** A distribution's answer, refused where it was not computed. */
function answer(call: FunctionCall, value: BigReal | undefined): Operand {
    return value === undefined ? call.evaluator.refuse() : numberResult(value.toDouble());
}

/** Whether a shape or a count is past 2^53, where whole numbers are no longer told apart and the logarithms no longer hold the answer: it is refused. */
const beyondCounts = (...given: readonly number[]): boolean => given.some(v => v > Number.MAX_SAFE_INTEGER);

const outside = (): Operand => Operand.ofError('#NUM!');

// ---- Normal, lognormal -------------------------------------------------------------------------------------------

/** Φ(z). */
function normalBelow(z: BigReal): BigReal {
    return z.sign > 0 ? one.minus(normalTail(z)) : normalTail(z.negated());
}

/** Where the search for a tail of the normal distribution, or of Student's, begins. */
function tailStart(tail: BigReal): number {
    return tail.top < -1000 ? 36 : Math.max(0.1, Math.sqrt(-2 * portable.log(tail.toDouble())) - 1);
}

/** The z with `below` under it, for `below` between 0 and 1. */
function normalInverse(below: BigReal): BigReal | undefined {
    const side = below.compare(half);
    if (side === 0) return BigReal.zero;
    const tail = side < 0 ? below : one.minus(below);
    const z = search({ mass: normalTail, density: normalDensity, rising: false }, tail, tailStart(tail), Infinity);
    return side < 0 ? z?.negated() : z;
}

/** (x - mean) / deviation. */
function standard(x: BigReal, mean: number, deviation: number): BigReal {
    return x.minus(BigReal.of(mean)).dividedBy(BigReal.of(deviation), p);
}

/** NORM.DIST and NORMDIST: a deviation of 0 or below is `#NUM!`. */
export function normDist(call: FunctionCall): Operand {
    const given = numbersOf(call, 3);
    if (given instanceof Operand) return given;
    const [x, mean, deviation] = [elementAt(given, 0), elementAt(given, 1), elementAt(given, 2)];
    const cumulative = flagOr(call, 3, false);
    if (cumulative instanceof Operand) return cumulative;
    if (deviation <= 0) return outside();
    const z = standard(BigReal.of(x), mean, deviation);
    return answer(call, cumulative ? normalBelow(z) : normalDensity(z).dividedBy(BigReal.of(deviation), p));
}

/** NORM.S.DIST; NORMSDIST, which has no second argument, is its cumulative form. */
export function normSDist(call: FunctionCall): Operand {
    const z = numberArgument(call, 0);
    if (z instanceof Operand) return z;
    const cumulative = flagOr(call, 1, call.count < 2);
    if (cumulative instanceof Operand) return cumulative;
    return answer(call, cumulative ? normalBelow(BigReal.of(z)) : normalDensity(BigReal.of(z)));
}

/** NORM.INV and NORMINV: a probability not between 0 and 1, or a deviation of 0 or below, is `#NUM!`. */
export function normInv(call: FunctionCall): Operand {
    const given = numbersOf(call, 3);
    if (given instanceof Operand) return given;
    const [probability, mean, deviation] = [elementAt(given, 0), elementAt(given, 1), elementAt(given, 2)];
    if (probability <= 0 || probability >= 1 || deviation <= 0) return outside();
    return answer(call, normalInverse(BigReal.of(probability))?.times(BigReal.of(deviation), p).plus(BigReal.of(mean)));
}

export function normSInv(call: FunctionCall): Operand {
    const probability = numberArgument(call, 0);
    if (probability instanceof Operand) return probability;
    return probability <= 0 || probability >= 1 ? outside() : answer(call, normalInverse(BigReal.of(probability)));
}

/** LOGNORM.DIST; LOGNORMDIST, of three arguments, is its cumulative form. */
export function logNormDist(call: FunctionCall): Operand {
    const given = numbersOf(call, 3);
    if (given instanceof Operand) return given;
    const [x, mean, deviation] = [elementAt(given, 0), elementAt(given, 1), elementAt(given, 2)];
    const cumulative = flagOr(call, 3, call.count < 4);
    if (cumulative instanceof Operand) return cumulative;
    if (x <= 0 || deviation <= 0) return outside();
    const z = standard(ln(BigReal.of(x), p), mean, deviation);
    return answer(call, cumulative ? normalBelow(z) : normalDensity(z).dividedBy(BigReal.of(x).times(BigReal.of(deviation), p), p));
}

export function logNormInv(call: FunctionCall): Operand {
    const given = numbersOf(call, 3);
    if (given instanceof Operand) return given;
    const [probability, mean, deviation] = [elementAt(given, 0), elementAt(given, 1), elementAt(given, 2)];
    if (probability <= 0 || probability >= 1 || deviation <= 0) return outside();
    const power = normalInverse(BigReal.of(probability))?.times(BigReal.of(deviation), p).plus(BigReal.of(mean));
    if (power !== undefined && power.top >= 11) return power.sign > 0 ? outside() : numberResult(0);
    return answer(call, power === undefined ? undefined : exp(power, p));
}

export function phi(call: FunctionCall): Operand {
    const z = numberArgument(call, 0);
    return z instanceof Operand ? z : answer(call, normalDensity(BigReal.of(z)));
}

/** GAUSS: Φ(z) - 1/2. */
export function gauss(call: FunctionCall): Operand {
    const z = numberArgument(call, 0);
    return z instanceof Operand ? z : answer(call, middle(BigReal.of(z)));
}

/** What lies between 0 and z, below 0 for a z below 0, exact for a z near 0. */
function middle(z: BigReal): BigReal {
    const inside = gammaTails(half).lower(z.times(z, 2 * p).scaled(-1));
    const between = inside === undefined ? half.minus(normalTail(z.abs())) : inside.scaled(-1);
    return z.sign < 0 ? between.negated() : between;
}

/** ERF: from 0 to the limit, or between two. */
export function erf(call: FunctionCall): Operand {
    const lower = numberArgument(call, 0);
    if (lower instanceof Operand) return lower;
    if (!call.has(1)) return answer(call, erfOf(lower));
    const upper = numberArgument(call, 1);
    if (upper instanceof Operand) return upper;
    // Two limits on one side of 0 meet in their tails, where a difference from 1 would lose them.
    if (lower > 0 && upper > 0) return answer(call, erfcOf(lower).minus(erfcOf(upper)));
    if (lower < 0 && upper < 0) return answer(call, erfcOf(-upper).minus(erfcOf(-lower)));
    return answer(call, erfOf(upper).minus(erfOf(lower)));
}

/** erf x = 2 (Φ(x √2) - 1/2), whose z²/2 is x². */
function erfOf(x: number): BigReal {
    const at = BigReal.of(x);
    const inside = gammaTails(half).lower(at.times(at, 2 * p));
    const value = inside === undefined ? one : inside;
    return x < 0 ? value.negated() : value;
}

/** erfc x for x above 0. */
function erfcOf(x: number): BigReal {
    const at = BigReal.of(x);
    const above = gammaTails(half).upper(at.times(at, 2 * p));
    return above === undefined ? BigReal.zero : above;
}

export function erfc(call: FunctionCall): Operand {
    const x = numberArgument(call, 0);
    if (x instanceof Operand) return x;
    return answer(call, x > 0 ? erfcOf(x) : one.minus(erfOf(x)));
}

/** CONFIDENCE.NORM and CONFIDENCE: half the width of the interval that leaves out `alpha`. */
export function confidenceNorm(call: FunctionCall): Operand {
    return confidence(call, false);
}

/** CONFIDENCE.T: as CONFIDENCE.NORM, by Student's t; a size of 1 is `#DIV/0!`. */
export function confidenceT(call: FunctionCall): Operand {
    return confidence(call, true);
}

function confidence(call: FunctionCall, byStudent: boolean): Operand {
    const given = numbersOf(call, 3);
    if (given instanceof Operand) return given;
    const [alpha, deviation, size] = [elementAt(given, 0), elementAt(given, 1), Math.trunc(elementAt(given, 2))];
    if (alpha <= 0 || alpha >= 1 || deviation <= 0 || size < 1) return outside();
    if (byStudent && size === 1) return Operand.ofError('#DIV/0!');
    const tail = BigReal.of(alpha).scaled(-1);
    const z = byStudent ? studentInverse(tail, BigReal.of(size - 1)) : normalInverse(tail)?.negated();
    return answer(call, z?.times(BigReal.of(deviation), p).dividedBy(BigReal.of(size).sqrt(p), p));
}

/** Z.TEST and ZTEST: the probability of a mean above the sample's; the deviation is the sample's when left out. */
export function zTest(call: FunctionCall): Operand {
    const sample = sampleOf(call, 0);
    if (sample instanceof Operand) return sample;
    const x = numberArgument(call, 1);
    if (x instanceof Operand) return x;
    let deviation = sample.count < 2 ? BigReal.zero : sample.squares.dividedBy(BigReal.whole(sample.count - 1), p).sqrt(p);
    if (call.has(2)) {
        const sigma = numberArgument(call, 2);
        if (sigma instanceof Operand) return sigma;
        if (sigma <= 0) return outside();
        deviation = BigReal.of(sigma);
    }
    if (sample.count === 0) return Operand.ofError('#N/A');
    if (deviation.sign === 0) return Operand.ofError('#DIV/0!');
    const z = sample.mean.minus(BigReal.of(x)).times(BigReal.of(sample.count).sqrt(p), p).dividedBy(deviation, p);
    return answer(call, normalBelow(z.negated()));
}

// ---- Exponential, Weibull ----------------------------------------------------------------------------------------

/** 1 - e^-u for u at least 0, exact for a small u. */
function risen(u: BigReal): BigReal {
    return u.sign === 0 ? BigReal.zero : u.top < -40 ? u.minus(u.times(u, p).scaled(-1)).plus(u.times(u, p).times(u, p).dividedBy(BigReal.whole(6), p)) : one.minus(exponential(u.negated(), p));
}

export function exponDist(call: FunctionCall): Operand {
    const given = numbersOf(call, 2);
    if (given instanceof Operand) return given;
    const cumulative = flagOr(call, 2, false);
    if (cumulative instanceof Operand) return cumulative;
    const [x, lambda] = [elementAt(given, 0), elementAt(given, 1)];
    if (x < 0 || lambda <= 0) return outside();
    const u = BigReal.of(x).times(BigReal.of(lambda), p);
    return answer(call, cumulative ? risen(u) : exponential(u.negated(), p).times(BigReal.of(lambda), p));
}

/** WEIBULL.DIST and WEIBULL. */
export function weibullDist(call: FunctionCall): Operand {
    const given = numbersOf(call, 3);
    if (given instanceof Operand) return given;
    const cumulative = flagOr(call, 3, false);
    if (cumulative instanceof Operand) return cumulative;
    const [x, alpha, beta] = [elementAt(given, 0), elementAt(given, 1), elementAt(given, 2)];
    if (x < 0 || alpha <= 0 || beta <= 0) return outside();
    if (x === 0) return cumulative ? numberResult(0) : atZero(alpha, one.dividedBy(BigReal.of(beta), p));
    const scaled = ln(BigReal.of(x).dividedBy(BigReal.of(beta), p), p).times(BigReal.of(alpha), p);
    // (x / beta)^alpha past every double's exponent: nothing is left above it.
    if (scaled.top >= 11 && scaled.sign > 0) return numberResult(cumulative ? 1 : 0);
    const u = exponential(scaled, p);
    return answer(call, cumulative ? risen(u) : exponential(u.negated(), p).times(u, p).times(BigReal.of(alpha), p).dividedBy(BigReal.of(x), p));
}

/** A density at 0 of a distribution that rises there as x^(shape - 1): infinite, which is `#NUM!`, `level`, or 0. */
function atZero(shape: number, level: BigReal): Operand {
    return shape < 1 ? outside() : numberResult(shape === 1 ? level.toDouble() : 0);
}

// ---- Gamma, chi-squared, Poisson ---------------------------------------------------------------------------------

/** e^-x x^(a-1) / Γ(a). */
function gammaDensity(a: BigReal, x: BigReal): BigReal {
    return exponential(ln(x, p).times(a.minus(one), p).minus(x).minus(lnGamma(a, p)).kept(p), p);
}

/** The x with `probability` below it, or, not `lower`, above it, of the gamma distribution of shape `a` and scale 1. */
function gammaInverse(a: BigReal, probability: BigReal, lower: boolean): BigReal | undefined {
    if (probability.sign === 0) return BigReal.zero;
    const tails = gammaTails(a);
    const near = probability.compare(half) <= 0 ? lower : !lower;
    const target = near === lower ? probability : one.minus(probability);
    return search({ mass: near ? tails.lower : tails.upper, density: x => gammaDensity(a, x), rising: near }, target, a.toDouble(), Infinity);
}

/** GAMMA.DIST and GAMMADIST. */
export function gammaDist(call: FunctionCall): Operand {
    const given = numbersOf(call, 3);
    if (given instanceof Operand) return given;
    const cumulative = flagOr(call, 3, false);
    if (cumulative instanceof Operand) return cumulative;
    const [x, alpha, beta] = [elementAt(given, 0), elementAt(given, 1), elementAt(given, 2)];
    if (x < 0 || alpha <= 0 || beta <= 0) return outside();
    const scale = BigReal.of(beta);
    if (beyondCounts(alpha)) return call.evaluator.refuse();
    if (x === 0) return cumulative ? numberResult(0) : atZero(alpha, one.dividedBy(scale, p));
    const at = BigReal.of(x).dividedBy(scale, p);
    return answer(call, cumulative ? gammaTails(BigReal.of(alpha)).lower(at) : gammaDensity(BigReal.of(alpha), at).dividedBy(scale, p));
}

/** GAMMA.INV and GAMMAINV. A probability of 1, which no number reaches, is `#NUM!`. */
export function gammaInv(call: FunctionCall): Operand {
    const given = numbersOf(call, 3);
    if (given instanceof Operand) return given;
    const [probability, alpha, beta] = [elementAt(given, 0), elementAt(given, 1), elementAt(given, 2)];
    if (probability < 0 || probability >= 1 || alpha <= 0 || beta <= 0) return outside();
    if (beyondCounts(alpha)) return call.evaluator.refuse();
    return answer(call, gammaInverse(BigReal.of(alpha), BigReal.of(probability), true)?.times(BigReal.of(beta), p));
}

/** Degrees of freedom, truncated; below 1, or above 10^10, there are none. */
function degrees(given: number): number | undefined {
    const whole = Math.trunc(given);
    return whole < 1 || whole > 1e10 ? undefined : whole;
}

/** CHISQ.DIST: x below 0, or no degrees of freedom, is `#NUM!`. */
export function chiSqDist(call: FunctionCall): Operand {
    const given = numbersOf(call, 2);
    if (given instanceof Operand) return given;
    const cumulative = flagOr(call, 2, false);
    if (cumulative instanceof Operand) return cumulative;
    const freedom = degrees(elementAt(given, 1));
    const x = elementAt(given, 0);
    if (x < 0 || freedom === undefined) return outside();
    if (x === 0) return cumulative ? numberResult(0) : atZero(freedom / 2, half);
    const at = BigReal.of(x).scaled(-1);
    const shape = BigReal.of(freedom).scaled(-1);
    return answer(call, cumulative ? gammaTails(shape).lower(at) : gammaDensity(shape, at).scaled(-1));
}

/** CHISQ.DIST.RT and CHIDIST. */
export function chiSqDistRt(call: FunctionCall): Operand {
    const given = numbersOf(call, 2);
    if (given instanceof Operand) return given;
    const freedom = degrees(elementAt(given, 1));
    const x = elementAt(given, 0);
    return x < 0 || freedom === undefined ? outside() : answer(call, chiSquaredAbove(BigReal.of(x), freedom));
}

function chiSquaredAbove(x: BigReal, freedom: number): BigReal | undefined {
    return gammaTails(BigReal.of(freedom).scaled(-1)).upper(x.scaled(-1));
}

export function chiSqInv(call: FunctionCall): Operand {
    return chiSquaredInverse(call, true);
}

/** CHISQ.INV.RT and CHIINV. */
export function chiSqInvRt(call: FunctionCall): Operand {
    return chiSquaredInverse(call, false);
}

function chiSquaredInverse(call: FunctionCall, lower: boolean): Operand {
    const given = numbersOf(call, 2);
    if (given instanceof Operand) return given;
    const freedom = degrees(elementAt(given, 1));
    const probability = elementAt(given, 0);
    if (probability < 0 || probability > 1 || freedom === undefined || probability === (lower ? 1 : 0)) return outside();
    if (probability === (lower ? 0 : 1)) return numberResult(0);
    return answer(call, gammaInverse(BigReal.of(freedom).scaled(-1), BigReal.of(probability), lower)?.scaled(1));
}

/** CHISQ.TEST and CHITEST: arrays of other sizes, or of one number, are `#N/A`. Refused: anything but numbers in them. */
export function chiSqTest(call: FunctionCall): Operand {
    const actual = arrayArgument(call, 0);
    if (actual instanceof Operand) return actual;
    const expected = arrayArgument(call, 1);
    if (expected instanceof Operand) return expected;
    const { rows, columns } = actual;
    if (rows !== expected.rows || columns !== expected.columns || rows * columns === 1) return Operand.ofError('#N/A');
    let sum = BigReal.zero;
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < columns; c++) {
            const [a, e] = [actual.at(r, c), expected.at(r, c)];
            if (a?.isError === true) return Operand.of(a);
            if (e?.isError === true) return Operand.of(e);
            if (a?.kind !== 'number' || e?.kind !== 'number') return call.evaluator.refuse();
            if (e.number === 0) return Operand.ofError('#DIV/0!');
            if (e.number < 0) return call.evaluator.refuse();
            const difference = BigReal.of(a.number).minus(BigReal.of(e.number));
            sum = sum.plus(difference.times(difference, p).dividedBy(BigReal.of(e.number), p)).kept(p);
        }
    }
    const freedom = rows > 1 && columns > 1 ? (rows - 1) * (columns - 1) : rows * columns - 1;
    return answer(call, chiSquaredAbove(sum, freedom));
}

/** POISSON.DIST and POISSON: x truncated; x or the mean below 0 is `#NUM!`. */
export function poissonDist(call: FunctionCall): Operand {
    const given = numbersOf(call, 2);
    if (given instanceof Operand) return given;
    const cumulative = flagOr(call, 2, false);
    if (cumulative instanceof Operand) return cumulative;
    const [x, mean] = [Math.trunc(elementAt(given, 0)), elementAt(given, 1)];
    if (x < 0 || mean < 0) return outside();
    if (beyondCounts(x)) return call.evaluator.refuse();
    if (mean === 0) return numberResult(cumulative || x === 0 ? 1 : 0);
    const next = BigReal.of(x).plus(one);
    return answer(call, cumulative ? gammaTails(next).upper(BigReal.of(mean)) : gammaDensity(next, BigReal.of(mean)));
}

/** GAMMA: 0 and a whole number below it are `#NUM!`, and so is an answer past every double. */
export function gamma(call: FunctionCall): Operand {
    const x = numberArgument(call, 0);
    if (x instanceof Operand) return x;
    if (x <= 0 && Number.isInteger(x)) return outside();
    if (x > 172) return outside();
    if (x < -200) return numberResult(0);
    // Γ(x) = Γ(x + n) / (x (x+1) … (x+n-1)), with x + n at least 1.
    let product = one;
    let at = BigReal.of(x);
    while (at.compare(one) < 0) {
        product = product.times(at, p);
        at = at.plus(one);
    }
    return answer(call, exponential(lnGamma(at, p), p).dividedBy(product, p));
}

/** GAMMALN and GAMMALN.PRECISE. */
export function gammaLn(call: FunctionCall): Operand {
    const x = numberArgument(call, 0);
    if (x instanceof Operand) return x;
    if (x <= 0) return outside();
    return x === 1 || x === 2 ? numberResult(0) : answer(call, lnGamma(BigReal.of(x), 2 * p));
}

// ---- Beta, F, Student's t ----------------------------------------------------------------------------------------

/** x^(a-1) y^(b-1) / B(a, b). */
function betaDensity(a: BigReal, b: BigReal, x: BigReal, y: BigReal): BigReal {
    return exponential(ln(x, p).times(a.minus(one), p).plus(ln(y, p).times(b.minus(one), p)).minus(lnBeta(a, b, p)).kept(p), p);
}

/** The x with `probability` below it, and y = 1 - x, each exact though it be near 0. */
function betaInverse(a: BigReal, b: BigReal, probability: BigReal): { readonly x: BigReal; readonly y: BigReal } | undefined {
    const tails = betaTails(a, b);
    const middleMass = tails.lower(half, half);
    if (middleMass === undefined) return undefined;
    // The search runs over whichever of x and y is at most 1/2, so that 1 less it loses nothing.
    const left = probability.compare(middleMass) <= 0;
    const below = left ? (v: BigReal): BigReal | undefined => tails.lower(v, one.minus(v)) : (v: BigReal): BigReal | undefined => tails.upper(one.minus(v), v);
    const above = left ? (v: BigReal): BigReal | undefined => tails.upper(v, one.minus(v)) : (v: BigReal): BigReal | undefined => tails.lower(one.minus(v), v);
    const density = left ? (v: BigReal): BigReal => betaDensity(a, b, v, one.minus(v)) : (v: BigReal): BigReal => betaDensity(b, a, v, one.minus(v));
    const wanted = left ? probability : one.minus(probability);
    const rising = wanted.compare(half) <= 0;
    const mean = (left ? a : b).dividedBy(a.plus(b), p).toDouble();
    const found = search({ mass: rising ? below : above, density, rising }, rising ? wanted : one.minus(wanted), Math.min(Math.max(mean, Number.MIN_VALUE), 0.375), 1);
    if (found === undefined) return undefined;
    return left ? { x: found, y: one.minus(found) } : { x: one.minus(found), y: found };
}

/** The bounds of a beta distribution, 0 and 1 when left out. */
function bounds(call: FunctionCall, from: number): readonly [number, number] | Operand {
    const bound: [number, number] = [0, 1];
    for (const i of [0, 1] as const) {
        if (!call.has(from + i)) continue;
        const given = numberArgument(call, from + i);
        if (given instanceof Operand) return given;
        bound[i] = given;
    }
    return bound;
}

/** BETA.DIST: x outside its bounds, equal bounds, or a parameter of 0 or below is `#NUM!`. */
export function betaDist(call: FunctionCall): Operand {
    const cumulative = flagOr(call, 3, false);
    if (cumulative instanceof Operand) return cumulative;
    return betaAt(call, cumulative, 4);
}

/** BETADIST: BETA.DIST's cumulative form. */
export function betaDistLegacy(call: FunctionCall): Operand {
    return betaAt(call, true, 3);
}

function betaAt(call: FunctionCall, cumulative: boolean, from: number): Operand {
    const given = numbersOf(call, 3);
    if (given instanceof Operand) return given;
    const bound = bounds(call, from);
    if (bound instanceof Operand) return bound;
    const [x, alpha, beta] = [elementAt(given, 0), elementAt(given, 1), elementAt(given, 2)];
    const [low, high] = bound;
    if (alpha <= 0 || beta <= 0 || x < low || x > high || low === high) return outside();
    if (beyondCounts(alpha, beta)) return call.evaluator.refuse();
    const width = BigReal.of(high).minus(BigReal.of(low));
    const at = BigReal.of(x).minus(BigReal.of(low)).dividedBy(width, p);
    const rest = BigReal.of(high).minus(BigReal.of(x)).dividedBy(width, p);
    const [a, b] = [BigReal.of(alpha), BigReal.of(beta)];
    if (cumulative) return answer(call, betaTails(a, b).lower(at, rest));
    if (at.sign === 0) return atZero(alpha, b.dividedBy(width, p));
    if (rest.sign === 0) return atZero(beta, a.dividedBy(width, p));
    return answer(call, betaDensity(a, b, at, rest).dividedBy(width, p));
}

/** BETA.INV and BETAINV: a probability of 0 or below, or above 1, is `#NUM!`. */
export function betaInv(call: FunctionCall): Operand {
    const given = numbersOf(call, 3);
    if (given instanceof Operand) return given;
    const bound = bounds(call, 3);
    if (bound instanceof Operand) return bound;
    const [probability, alpha, beta] = [elementAt(given, 0), elementAt(given, 1), elementAt(given, 2)];
    const [low, high] = bound;
    if (alpha <= 0 || beta <= 0 || probability <= 0 || probability > 1 || low >= high) return outside();
    if (beyondCounts(alpha, beta)) return call.evaluator.refuse();
    if (probability === 1) return numberResult(high);
    const found = betaInverse(BigReal.of(alpha), BigReal.of(beta), BigReal.of(probability));
    return answer(call, found?.x.times(BigReal.of(high).minus(BigReal.of(low)), p).plus(BigReal.of(low)));
}

/** The arguments of F's functions: a first number, and two degrees of freedom. */
function fArguments(call: FunctionCall): { readonly first: number; readonly d1: BigReal; readonly d2: BigReal } | Operand {
    const given = numbersOf(call, 3);
    if (given instanceof Operand) return given;
    const [d1, d2] = [degrees(elementAt(given, 1)), degrees(elementAt(given, 2))];
    const first = elementAt(given, 0);
    return first < 0 || d1 === undefined || d2 === undefined ? outside() : { first, d1: BigReal.of(d1), d2: BigReal.of(d2) };
}

/** F's two tails at x: beta's, at d1 x / (d1 x + d2). */
function fTail(x: BigReal, d1: BigReal, d2: BigReal, lower: boolean): BigReal | undefined {
    const scaled = x.times(d1, p);
    const whole = scaled.plus(d2);
    const tails = betaTails(d1.scaled(-1), d2.scaled(-1));
    return (lower ? tails.lower : tails.upper)(scaled.dividedBy(whole, p), d2.dividedBy(whole, p));
}

/** F.DIST: x below 0, or no degrees of freedom, is `#NUM!`. */
export function fDist(call: FunctionCall): Operand {
    const given = fArguments(call);
    if (given instanceof Operand) return given;
    const cumulative = flagOr(call, 3, false);
    if (cumulative instanceof Operand) return cumulative;
    const { first, d1, d2 } = given;
    const x = BigReal.of(first);
    if (cumulative) return answer(call, fTail(x, d1, d2, true));
    if (first === 0) return atZero(d1.scaled(-1).toDouble(), one);
    // The density of beta at d1 x / (d1 x + d2), times that quotient's own rise, d1 d2 / (d1 x + d2)².
    const whole = x.times(d1, p).plus(d2);
    const rise = d1.times(d2, p).dividedBy(whole.times(whole, p), p);
    return answer(call, betaDensity(d1.scaled(-1), d2.scaled(-1), x.times(d1, p).dividedBy(whole, p), d2.dividedBy(whole, p)).times(rise, p));
}

/** F.DIST.RT and FDIST. */
export function fDistRt(call: FunctionCall): Operand {
    const given = fArguments(call);
    return given instanceof Operand ? given : answer(call, fTail(BigReal.of(given.first), given.d1, given.d2, false));
}

export function fInv(call: FunctionCall): Operand {
    return fInverse(call, true);
}

/** F.INV.RT and FINV. */
export function fInvRt(call: FunctionCall): Operand {
    return fInverse(call, false);
}

function fInverse(call: FunctionCall, lower: boolean): Operand {
    const given = fArguments(call);
    if (given instanceof Operand) return given;
    const { first, d1, d2 } = given;
    if (first > 1 || first === (lower ? 1 : 0)) return outside();
    if (first === (lower ? 0 : 1)) return numberResult(0);
    const [a, b] = [d1.scaled(-1), d2.scaled(-1)];
    const found = lower ? betaInverse(a, b, BigReal.of(first)) : betaInverse(b, a, BigReal.of(first));
    if (found === undefined) return call.evaluator.refuse();
    const [x, y] = lower ? [found.x, found.y] : [found.y, found.x];
    return answer(call, x.times(d2, p).dividedBy(y.times(d1, p), p));
}

/** F.TEST and FTEST: the two-tailed probability that the variances do not differ; fewer than two numbers, or a variance of 0, is `#DIV/0!`. */
export function fTest(call: FunctionCall): Operand {
    const a = sampleOf(call, 0);
    if (a instanceof Operand) return a;
    const b = sampleOf(call, 1);
    if (b instanceof Operand) return b;
    if (a.count < 2 || b.count < 2 || a.squares.sign === 0 || b.squares.sign === 0) return Operand.ofError('#DIV/0!');
    const [d1, d2] = [BigReal.whole(a.count - 1), BigReal.whole(b.count - 1)];
    const f = a.squares.times(d2, p).dividedBy(b.squares.times(d1, p), p);
    const [below, above] = [fTail(f, d1, d2, true), fTail(f, d1, d2, false)];
    if (below === undefined || above === undefined) return call.evaluator.refuse();
    return answer(call, (below.compare(above) < 0 ? below : above).scaled(1));
}

/** Student's t above `t`, for t at least 0. */
function studentAbove(t: BigReal, freedom: BigReal): BigReal | undefined {
    const square = t.times(t, 2 * p);
    const whole = freedom.plus(square);
    return betaTails(freedom.scaled(-1), half).lower(freedom.dividedBy(whole, p), square.dividedBy(whole, p))?.scaled(-1);
}

function studentDensity(t: BigReal, freedom: BigReal): BigReal {
    const base = one.plus(t.times(t, 2 * p).dividedBy(freedom, p));
    const front = ln(base, p).times(freedom.plus(one).scaled(-1), p).negated().minus(lnBeta(freedom.scaled(-1), half, p)).kept(p);
    return exponential(front, p).dividedBy(freedom.sqrt(p), p);
}

/** The t above 0 with `tail`, at most 1/2, above it. */
function studentInverse(tail: BigReal, freedom: BigReal): BigReal | undefined {
    if (tail.compare(half) === 0) return BigReal.zero;
    return search({ mass: t => studentAbove(t, freedom), density: t => studentDensity(t, freedom), rising: false }, tail, tailStart(tail), Infinity);
}

/** T.DIST: fewer than 1 degree of freedom is `#NUM!`. */
export function tDist(call: FunctionCall): Operand {
    const cumulative = flagOr(call, 2, false);
    if (cumulative instanceof Operand) return cumulative;
    return student(call, (t, freedom) => {
        if (!cumulative) return studentDensity(t, freedom);
        const above = studentAbove(t.abs(), freedom);
        return t.sign > 0 && above !== undefined ? one.minus(above) : above;
    });
}

export function tDistRt(call: FunctionCall): Operand {
    return student(call, (t, freedom) => {
        const above = studentAbove(t.abs(), freedom);
        return t.sign < 0 && above !== undefined ? one.minus(above) : above;
    });
}

/** T.DIST.2T: x below 0 is `#NUM!`. */
export function tDist2T(call: FunctionCall): Operand {
    return student(call, (t, freedom) => studentAbove(t, freedom)?.scaled(1), true);
}

function student(call: FunctionCall, at: (t: BigReal, freedom: BigReal) => BigReal | undefined, notBelow = false): Operand {
    const given = numbersOf(call, 2);
    if (given instanceof Operand) return given;
    const freedom = degrees(elementAt(given, 1));
    const t = elementAt(given, 0);
    return freedom === undefined || (notBelow && t < 0) ? outside() : answer(call, at(BigReal.of(t), BigReal.of(freedom)));
}

/** TDIST: one tail or two, the third argument, truncated; another count, or x below 0, is `#NUM!`. */
export function tDistLegacy(call: FunctionCall): Operand {
    const tails = numberArgument(call, 2);
    if (tails instanceof Operand) return tails;
    const count = Math.trunc(tails);
    if (count !== 1 && count !== 2) return outside();
    return student(call, (t, freedom) => studentAbove(t, freedom)?.scaled(count - 1), true);
}

/** T.INV: a probability of 0 or below, or of 1 or above, is `#NUM!`. */
export function tInv(call: FunctionCall): Operand {
    const given = numbersOf(call, 2);
    if (given instanceof Operand) return given;
    const freedom = degrees(elementAt(given, 1));
    const probability = elementAt(given, 0);
    if (probability <= 0 || probability >= 1 || freedom === undefined) return outside();
    const below = BigReal.of(probability);
    if (below.compare(half) > 0) return answer(call, studentInverse(one.minus(below), BigReal.of(freedom)));
    return answer(call, studentInverse(below, BigReal.of(freedom))?.negated());
}

/** T.INV.2T and TINV: a probability of 0 or below, or above 1, is `#NUM!`. */
export function tInv2T(call: FunctionCall): Operand {
    const given = numbersOf(call, 2);
    if (given instanceof Operand) return given;
    const freedom = degrees(elementAt(given, 1));
    const probability = elementAt(given, 0);
    if (probability <= 0 || probability > 1 || freedom === undefined) return outside();
    return answer(call, studentInverse(BigReal.of(probability).scaled(-1), BigReal.of(freedom)));
}

/** T.TEST and TTEST: paired (type 1), of one variance (2) or of two (3); the degrees of freedom of the last are not rounded. */
export function tTest(call: FunctionCall): Operand {
    const tails = numberArgument(call, 2);
    if (tails instanceof Operand) return tails;
    const type = numberArgument(call, 3);
    if (type instanceof Operand) return type;
    const [count, kind] = [Math.trunc(tails), Math.trunc(type)];
    if ((count !== 1 && count !== 2) || kind < 1 || kind > 3) return outside();
    const found = kind === 1 ? pairedT(call) : separateT(call, kind === 2);
    if (found instanceof Operand) return found;
    return answer(call, studentAbove(found.t.abs(), found.freedom)?.scaled(count - 1));
}

interface Student {
    readonly t: BigReal;
    readonly freedom: BigReal;
}

/** The t of the differences; arrays of other counts are `#N/A`. Refused: anything but numbers in them. */
function pairedT(call: FunctionCall): Student | Operand {
    const a = arrayArgument(call, 0);
    if (a instanceof Operand) return a;
    const b = arrayArgument(call, 1);
    if (b instanceof Operand) return b;
    const first = plainNumbers(call, a);
    if (first instanceof Operand) return first;
    const second = plainNumbers(call, b);
    if (second instanceof Operand) return second;
    if (first.length !== second.length) return Operand.ofError('#N/A');
    const sample = summary(first.map((v, i) => BigReal.of(v).minus(BigReal.of(elementAt(second, i)))));
    if (sample.count < 2 || sample.squares.sign === 0) return Operand.ofError('#DIV/0!');
    const [n, freedom] = [BigReal.whole(sample.count), BigReal.whole(sample.count - 1)];
    return { t: sample.mean.dividedBy(sample.squares.dividedBy(n.times(freedom, p), p).sqrt(p), p), freedom };
}

function plainNumbers(call: FunctionCall, array: ValueArray): readonly number[] | Operand {
    const numbers: number[] = [];
    for (const value of array.all()) {
        if (value?.isError === true) return Operand.of(value);
        if (value?.kind !== 'number') return call.evaluator.refuse();
        numbers.push(value.number);
    }
    return numbers;
}

function separateT(call: FunctionCall, pooled: boolean): Student | Operand {
    const a = sampleOf(call, 0);
    if (a instanceof Operand) return a;
    const b = sampleOf(call, 1);
    if (b instanceof Operand) return b;
    if (a.count < 2 || b.count < 2 || (a.squares.sign === 0 && b.squares.sign === 0)) return Operand.ofError('#DIV/0!');
    const [n1, n2, d1, d2] = [BigReal.whole(a.count), BigReal.whole(b.count), BigReal.whole(a.count - 1), BigReal.whole(b.count - 1)];
    const difference = a.mean.minus(b.mean);
    if (pooled) {
        const freedom = d1.plus(d2);
        const variance = a.squares.plus(b.squares).dividedBy(freedom, p);
        const spread = variance.times(n1.plus(n2), p).dividedBy(n1.times(n2, p), p);
        return { t: difference.dividedBy(spread.sqrt(p), p), freedom };
    }
    const [v1, v2] = [a.squares.dividedBy(n1.times(d1, p), p), b.squares.dividedBy(n2.times(d2, p), p)];
    const sum = v1.plus(v2);
    const freedom = sum.times(sum, p).dividedBy(v1.times(v1, p).dividedBy(d1, p).plus(v2.times(v2, p).dividedBy(d2, p)), p);
    return { t: difference.dividedBy(sum.sqrt(p), p), freedom };
}

/** A sample's count, mean, and sum of squares about the mean. */
interface Sample {
    readonly count: number;
    readonly mean: BigReal;
    readonly squares: BigReal;
}

/** The numbers of one argument, texts, booleans and blanks in a range passed over. */
function sampleOf(call: FunctionCall, index: number): Sample | Operand {
    const numbers: number[] = [];
    const error = addNumbers(call.evaluator, call.keepingBlanks(index), numbers, false);
    return error === undefined ? summary(numbers.map(v => BigReal.of(v))) : Operand.ofError(error);
}

function summary(numbers: readonly BigReal[]): Sample {
    const count = numbers.length;
    if (count === 0) return { count, mean: BigReal.zero, squares: BigReal.zero };
    let sum = BigReal.zero;
    for (const v of numbers) sum = sum.plus(v);
    let squares = BigReal.zero;
    // n Σ (x - mean)² = Σ (n x - Σ x)² / n, whose differences are exact.
    for (const v of numbers) {
        const difference = v.times(BigReal.whole(count), 4 * p).minus(sum);
        squares = squares.plus(difference.times(difference, p)).kept(p);
    }
    const n = BigReal.whole(count);
    return { count, mean: sum.dividedBy(n, p), squares: squares.dividedBy(n.times(n, p), p) };
}

/** FISHER: x of -1 or below, or 1 or above, is `#NUM!`. */
export function fisher(call: FunctionCall): Operand {
    const x = numberArgument(call, 0);
    if (x instanceof Operand) return x;
    return x <= -1 || x >= 1 ? outside() : numberResult(portable.atanh(x));
}

export function fisherInv(call: FunctionCall): Operand {
    const y = numberArgument(call, 0);
    return y instanceof Operand ? y : numberResult(portable.tanh(y));
}

// ---- Binomial, negative binomial, hypergeometric -----------------------------------------------------------------

/** ln of the combinations of `k` out of `n`. */
function lnCombinations(n: number, k: number): BigReal {
    return lnBeta(BigReal.of(k).plus(one), BigReal.of(n).minus(BigReal.of(k)).plus(one), p).plus(ln(BigReal.of(n).plus(one), p)).negated();
}

/** Exactly `k` of `n`, each with `chance`. */
function binomialAt(k: number, n: number, chance: BigReal): BigReal {
    const rest = one.minus(chance);
    if (chance.sign === 0 || rest.sign === 0) return (chance.sign === 0 ? k === 0 : k === n) ? one : BigReal.zero;
    const power = ln(chance, p).times(BigReal.of(k), p).plus(ln(rest, p).times(BigReal.of(n - k), p));
    return exponential(lnCombinations(n, k).plus(power).kept(p), p);
}

/** At most `k` of `n`. */
function binomialUpTo(k: number, n: number, chance: BigReal): BigReal | undefined {
    if (k < 0) return BigReal.zero;
    return k >= n ? one : betaTails(BigReal.of(n - k), BigReal.of(k).plus(one)).lower(one.minus(chance), chance);
}

/** BINOM.DIST and BINOMDIST: the counts truncated; a count outside 0 to `trials`, or a chance outside 0 to 1, is `#NUM!`. */
export function binomDist(call: FunctionCall): Operand {
    const given = numbersOf(call, 3);
    if (given instanceof Operand) return given;
    const cumulative = flagOr(call, 3, false);
    if (cumulative instanceof Operand) return cumulative;
    const [k, n, chance] = [Math.trunc(elementAt(given, 0)), Math.trunc(elementAt(given, 1)), elementAt(given, 2)];
    if (k < 0 || k > n || chance < 0 || chance > 1) return outside();
    if (beyondCounts(n)) return call.evaluator.refuse();
    return answer(call, (cumulative ? binomialUpTo : binomialAt)(k, n, BigReal.of(chance)));
}

/** BINOM.DIST.RANGE: exactly the number of successes, or from it to the second. */
export function binomDistRange(call: FunctionCall): Operand {
    const given = numbersOf(call, 3);
    if (given instanceof Operand) return given;
    const [n, chance, from] = [Math.trunc(elementAt(given, 0)), elementAt(given, 1), Math.trunc(elementAt(given, 2))];
    let to = from;
    if (call.has(3)) {
        const last = numberArgument(call, 3);
        if (last instanceof Operand) return last;
        to = Math.trunc(last);
    }
    if (n < 0 || chance < 0 || chance > 1 || from < 0 || from > n || to < from || to > n) return outside();
    if (beyondCounts(n)) return call.evaluator.refuse();
    const each = BigReal.of(chance);
    if (from === to) return answer(call, binomialAt(from, n, each));
    const [below, all] = [binomialUpTo(from - 1, n, each), binomialUpTo(to, n, each)];
    return answer(call, below === undefined || all === undefined ? undefined : all.minus(below));
}

/** BINOM.INV and CRITBINOM: the least count whose cumulative probability is at least `alpha`. Refused: a chance or an alpha of 0 or 1. */
export function binomInv(call: FunctionCall): Operand {
    const given = numbersOf(call, 3);
    if (given instanceof Operand) return given;
    const [n, chance, alpha] = [Math.trunc(elementAt(given, 0)), elementAt(given, 1), elementAt(given, 2)];
    if (n < 0 || chance < 0 || chance > 1 || alpha < 0 || alpha > 1) return outside();
    if (beyondCounts(n) || chance === 0 || chance === 1 || alpha === 0 || alpha === 1) return call.evaluator.refuse();
    let [low, high] = [0, n];
    while (low < high) {
        const middleCount = Math.floor((low + high) / 2);
        const below = binomialUpTo(middleCount, n, BigReal.of(chance));
        if (below === undefined) return call.evaluator.refuse();
        const over = below.minus(BigReal.of(alpha));
        // A sum that is alpha itself was computed to within a few of its last bits.
        if (over.sign >= 0 || (below.sign > 0 && over.top < below.top - 180)) high = middleCount;
        else low = middleCount + 1;
    }
    return numberResult(low);
}

/** NEGBINOM.DIST; NEGBINOMDIST, of three arguments, is not cumulative. */
export function negBinomDist(call: FunctionCall): Operand {
    const given = numbersOf(call, 3);
    if (given instanceof Operand) return given;
    const cumulative = flagOr(call, 3, false);
    if (cumulative instanceof Operand) return cumulative;
    const [failures, successes, chance] = [Math.trunc(elementAt(given, 0)), Math.trunc(elementAt(given, 1)), elementAt(given, 2)];
    if (failures < 0 || successes < 1 || chance < 0 || chance > 1) return outside();
    if (beyondCounts(failures + successes) || chance === 0 || chance === 1) return call.evaluator.refuse();
    const each = BigReal.of(chance);
    if (cumulative) return answer(call, betaTails(BigReal.of(successes), BigReal.of(failures).plus(one)).lower(each, one.minus(each)));
    // The last trial succeeds: `successes` - 1 of the others, and that one.
    return answer(call, binomialAt(successes - 1, failures + successes - 1, each).times(each, p));
}

/** HYPGEOM.DIST; HYPGEOMDIST, of four arguments, is not cumulative. Refused: a cumulative sum of more than 20,000 terms. */
export function hypGeomDist(call: FunctionCall): Operand {
    const given = numbersOf(call, 4);
    if (given instanceof Operand) return given;
    const cumulative = flagOr(call, 4, false);
    if (cumulative instanceof Operand) return cumulative;
    const [hits, drawn, marked, all] = [Math.trunc(elementAt(given, 0)), Math.trunc(elementAt(given, 1)), Math.trunc(elementAt(given, 2)), Math.trunc(elementAt(given, 3))];
    const least = Math.max(0, drawn - all + marked);
    if (drawn <= 0 || drawn > all || marked <= 0 || marked > all || hits < least || hits > Math.min(drawn, marked)) return outside();
    if (beyondCounts(all)) return call.evaluator.refuse();
    let term = exponential(lnCombinations(marked, hits).plus(lnCombinations(all - marked, drawn - hits)).minus(lnCombinations(all, drawn)).kept(p), p);
    if (!cumulative) return answer(call, term);
    if (hits - least > 20_000) return call.evaluator.refuse();
    let sum = term;
    for (let k = hits; k > least; k--) {
        // The chance of k - 1 from that of k.
        term = term.times(BigReal.whole(BigInt(k) * BigInt(all - marked - drawn + k)), p).dividedBy(BigReal.whole(BigInt(marked - k + 1) * BigInt(drawn - k + 1)), p);
        sum = sum.plus(term).kept(p);
    }
    return answer(call, sum);
}
