// The statistical functions of ADR-0840 (C#'s Functions.Statistics.cs): AVERAGEA and the others that count text and
// booleans, RANK.AVG, the percentiles, quartiles and percent ranks, MODE and its kin, the means, the deviations and
// moments, the functions of two arrays taken in pairs, FREQUENCY, the sums of squares, STANDARDIZE and PROB. The
// legacy names STDEV, STDEVP, VAR, VARP and RANK are declared on the bodies of STDEV.S, STDEV.P, VAR.S, VAR.P and
// RANK.EQ. Each is computed in doubles as Microsoft's documentation writes it; where the documentation leaves a
// case open, the Formula is refused.
import { elementAt } from '../../must';
import { Value, type ErrorValue } from '../../value';
import { atFifteenDigits } from '../arithmetic';
import { decompose } from '../correctly-rounded';
import type { FunctionCall } from '../function-definition';
import { Operand } from '../operand';
import * as portable from '../portable-math';
import { roundAt } from '../rounding';
import { ValueArray } from '../value-array';
import { Wide } from '../wide';
import { averageOf, maxOf, minOf } from './core';
import { spreadOf } from './math';
import { addNumbers, collectNumbers, numberArgument, numberResult, sortNumbers } from './shared';

// ---- AVERAGEA, MAXA, MINA, STDEVA, STDEVPA, VARA, VARPA ----------------------------------------------------------

/**
 * The numbers AVERAGEA and its kin take: inside a range or an array a number is itself, TRUE is 1, and FALSE and any
 * text, empty text included, 0; a blank is passed over. Typed directly, a Value is read as SUM reads it. The first
 * Error Value is the result.
 */
function collectAll(call: FunctionCall, numbers: number[]): ErrorValue | undefined {
    for (let i = 0; i < call.count; i++) {
        const operand = call.keepingBlanks(i);
        if (!operand.isRange) {
            const error = addNumbers(call.evaluator, operand, numbers, false);
            if (error !== undefined) return error;
            continue;
        }
        for (const value of call.evaluator.rangeValues(operand)) {
            if (value.isError) return value.error;
            numbers.push(value.kind === 'number' ? value.number : value.kind === 'boolean' && value.boolean ? 1 : 0);
        }
    }
    return undefined;
}

function overAll(call: FunctionCall, reduce: (numbers: number[]) => Operand): Operand {
    const numbers: number[] = [];
    const error = collectAll(call, numbers);
    return error !== undefined ? Operand.ofError(error) : reduce(numbers);
}

export function averageA(call: FunctionCall): Operand {
    return overAll(call, averageOf);
}

export function maxA(call: FunctionCall): Operand {
    return overAll(call, maxOf);
}

export function minA(call: FunctionCall): Operand {
    return overAll(call, minOf);
}

export function stdevA(call: FunctionCall): Operand {
    return overAll(call, numbers => spreadOf(numbers, true, true));
}

export function stdevPA(call: FunctionCall): Operand {
    return overAll(call, numbers => spreadOf(numbers, false, true));
}

export function varA(call: FunctionCall): Operand {
    return overAll(call, numbers => spreadOf(numbers, true, false));
}

export function varPA(call: FunctionCall): Operand {
    return overAll(call, numbers => spreadOf(numbers, false, false));
}

// ---- RANK.AVG ----------------------------------------------------------------------------------------------------

/** RANK.AVG: RANK.EQ's rank, but equal numbers take the mean of the ranks they fill. */
export function rankAvg(call: FunctionCall): Operand {
    const number = numberArgument(call, 0);
    if (number instanceof Operand) return number;
    const reference = call.operand(1);
    if (!reference.isRange) return reference.isError ? reference : Operand.ofError('#VALUE!');
    let order = 0;
    if (call.has(2)) {
        const given = numberArgument(call, 2);
        if (given instanceof Operand) return given;
        order = given;
    }
    let equal = 0;
    let ahead = 0;
    for (const value of call.evaluator.rangeValues(reference)) {
        if (value.isError) return Operand.of(value);
        if (value.kind !== 'number') continue;
        if (value.number === number) equal++;
        else if (order === 0 ? value.number > number : value.number < number) ahead++;
    }
    return equal === 0 ? Operand.ofError('#N/A') : numberResult(ahead + (equal + 1) / 2);
}

// ---- PERCENTILE, QUARTILE, PERCENTRANK -----------------------------------------------------------------------------

/** The numbers of argument `index` read as an array: a range's or an array's numbers alone, or one typed Value coerced; sorted ascending. */
function sortedNumbers(call: FunctionCall, index: number): number[] | Operand {
    const numbers: number[] = [];
    const error = addNumbers(call.evaluator, call.keepingBlanks(index), numbers, false);
    if (error !== undefined) return Operand.ofError(error);
    sortNumbers(numbers);
    return numbers;
}

/** The number at `position` from 0 of the sorted numbers, a position between two of them read on the line between them. */
function interpolated(sorted: readonly number[], position: number): Operand {
    const at = Math.floor(position);
    const low = elementAt(sorted, at);
    const part = position - at;
    return numberResult(part === 0 ? low : low + part * (elementAt(sorted, at + 1) - low));
}

/** PERCENTILE.INC of the sorted numbers: none, or a k outside 0 to 1, is `#NUM!`. */
export function percentileIncOf(sorted: readonly number[], k: number): Operand {
    if (sorted.length === 0 || k < 0 || k > 1) return Operand.ofError('#NUM!');
    return interpolated(sorted, atFifteenDigits((sorted.length - 1) * k));
}

/** PERCENTILE.EXC of the sorted numbers: a k that falls before the first of them or after the last, 1/(n+1) to n/(n+1), is `#NUM!`. */
export function percentileExcOf(sorted: readonly number[], k: number): Operand {
    const position = atFifteenDigits((sorted.length + 1) * k);
    if (sorted.length === 0 || k <= 0 || k >= 1 || position < 1 || position > sorted.length) return Operand.ofError('#NUM!');
    return interpolated(sorted, position - 1);
}

/** QUARTILE.INC of the sorted numbers: the quart truncated; outside 0 to 4, `#NUM!`. */
export function quartileIncOf(sorted: readonly number[], quart: number): Operand {
    const whole = Math.trunc(quart);
    return whole < 0 || whole > 4 ? Operand.ofError('#NUM!') : percentileIncOf(sorted, whole / 4);
}

/** QUARTILE.EXC of the sorted numbers: the quart truncated; outside 1 to 3, `#NUM!`. */
export function quartileExcOf(sorted: readonly number[], quart: number): Operand {
    const whole = Math.trunc(quart);
    return whole <= 0 || whole >= 4 ? Operand.ofError('#NUM!') : percentileExcOf(sorted, whole / 4);
}

function overSorted(call: FunctionCall, reduce: (sorted: readonly number[], k: number) => Operand): Operand {
    const sorted = sortedNumbers(call, 0);
    if (sorted instanceof Operand) return sorted;
    const k = numberArgument(call, 1);
    return k instanceof Operand ? k : reduce(sorted, k);
}

export function percentileInc(call: FunctionCall): Operand {
    return overSorted(call, percentileIncOf);
}

export function percentileExc(call: FunctionCall): Operand {
    return overSorted(call, percentileExcOf);
}

export function quartileInc(call: FunctionCall): Operand {
    return overSorted(call, quartileIncOf);
}

export function quartileExc(call: FunctionCall): Operand {
    return overSorted(call, quartileExcOf);
}

export function percentRankInc(call: FunctionCall): Operand {
    return percentRank(call, false);
}

export function percentRankExc(call: FunctionCall): Operand {
    return percentRank(call, true);
}

/**
 * PERCENTRANK.INC and PERCENTRANK.EXC: how many of the numbers lie below `x`, over one less than their count, or, with
 * itself counted, over one more; cut, not rounded, to `significance` digits, 3 when left out. An `x` between two
 * numbers is read on the line between their ranks, and one outside them all is `#N/A`. No numbers, or a significance
 * below 1, is `#NUM!`. Refused: an `x` above a number that appears more than once and below the next, since the
 * documentation does not say which of that number's places the line starts from; and a single number, whose rank
 * would be 0 over 0, under PERCENTRANK.INC.
 */
function percentRank(call: FunctionCall, exclusive: boolean): Operand {
    const sorted = sortedNumbers(call, 0);
    if (sorted instanceof Operand) return sorted;
    const x = numberArgument(call, 1);
    if (x instanceof Operand) return x;
    let significance = 3;
    if (call.has(2)) {
        const given = numberArgument(call, 2);
        if (given instanceof Operand) return given;
        significance = Math.trunc(given);
    }
    const n = sorted.length;
    if (n === 0 || significance < 1) return Operand.ofError('#NUM!');
    if (x < elementAt(sorted, 0) || x > elementAt(sorted, n - 1)) return Operand.ofError('#N/A');
    if (n === 1 && !exclusive) return call.evaluator.refuse();
    let place = sorted.findIndex(value => value >= x);
    const above = elementAt(sorted, place);
    if (above !== x) {
        const below = elementAt(sorted, place - 1);
        if (place >= 2 && elementAt(sorted, place - 2) === below) return call.evaluator.refuse();
        place = place - 1 + (x - below) / (above - below);
    }
    const rank = exclusive ? (place + 1) / (n + 1) : place / (n - 1);
    return numberResult(roundAt(rank, significance, 'towardZero'));
}

// ---- MODE --------------------------------------------------------------------------------------------------------

/** The numbers that appear most often, in the order they first appear; none when each appears once. */
function modesOf(numbers: readonly number[]): number[] {
    const counts = new Map<number, number>();
    let most = 1;
    for (const n of numbers) {
        const seen = counts.get(n);
        const now = seen === undefined ? 1 : seen + 1;
        counts.set(n, now);
        most = Math.max(most, now);
    }
    if (most === 1) return [];
    return [...counts].filter(([, times]) => times === most).map(([n]) => n);
}

/** MODE.SNGL of the numbers taken: the one that appears most often, the first of them met where several do; `#N/A` when none appears twice. */
export function modeOf(numbers: readonly number[]): Operand {
    const modes = modesOf(numbers);
    return modes.length === 0 ? Operand.ofError('#N/A') : Operand.of(Value.fromNumber(elementAt(modes, 0)));
}

function overNumbers(call: FunctionCall, reduce: (numbers: number[]) => Operand): Operand {
    const numbers: number[] = [];
    const error = collectNumbers(call, numbers);
    return error !== undefined ? Operand.ofError(error) : reduce(numbers);
}

export function modeSngl(call: FunctionCall): Operand {
    return overNumbers(call, modeOf);
}

/** MODE.MULT: every number that appears most often, in the order they first appear, down a column that spills; `#N/A` when none appears twice. */
export function modeMult(call: FunctionCall): Operand {
    return overNumbers(call, numbers => {
        const modes = modesOf(numbers);
        return modes.length === 0 ? Operand.ofError('#N/A') : columnOf(modes);
    });
}

function columnOf(numbers: readonly number[]): Operand {
    const result = new ValueArray(numbers.length, 1);
    numbers.forEach((n, r) => { result.set(r, 0, Value.fromNumber(n)); });
    return Operand.ofArray(result);
}

// ---- GEOMEAN, HARMEAN, TRIMMEAN -----------------------------------------------------------------------------------

/**
 * GEOMEAN: the root, of the count's degree, of the numbers' product; a number not above 0, or none, is `#NUM!`. The
 * product is held to twice a double's bits with its power of two apart, so that it neither overflows nor loses digits,
 * and the root e^x and ln x give is corrected once against it: `GEOMEAN(4,9)` is 6 and `GEOMEAN(2,4,8)` is 4.
 */
export function geoMean(call: FunctionCall): Operand {
    return overNumbers(call, numbers => {
        const n = numbers.length;
        if (n === 0 || numbers.some(x => x <= 0)) return Operand.ofError('#NUM!');
        const product = scaledProduct(numbers);
        let logarithm = 0;
        for (const x of numbers) logarithm += portable.log(x);
        const root = portable.exp(logarithm / n);
        const raised = scaledProduct(numbers.map(() => root));
        const ratio = product.part.dividedBy(raised.part).times(2 ** (product.exponent - raised.exponent));
        return numberResult(Wide.quickSum(root, root * (ratio.minus(1).high / n)).high);
    });
}

/** The product of numbers above 0 as a part from 0.5 up to 1 and a power of two. */
function scaledProduct(numbers: readonly number[]): { part: Wide; exponent: number } {
    let part = new Wide(1);
    let exponent = 0;
    for (const x of numbers) {
        const { significand, exponent: power } = decompose(x);
        part = part.times(Number(significand) / 2 ** 53);
        exponent += power + 53;
        while (part.high < 0.5) {
            part = part.times(2);
            exponent--;
        }
    }
    return { part, exponent };
}

/** HARMEAN: the count over the sum of the numbers' reciprocals; a number not above 0, or none, is `#NUM!`. */
export function harMean(call: FunctionCall): Operand {
    return overNumbers(call, numbers => {
        if (numbers.length === 0 || numbers.some(x => x <= 0)) return Operand.ofError('#NUM!');
        let total = 0;
        for (const x of numbers) total += 1 / x;
        return numberResult(numbers.length / total);
    });
}

/**
 * TRIMMEAN: the mean of what is left of the array when `percent` of its numbers are left out, half of them from each
 * end, their count rounded down to an even one. A percent below 0, or of 1 and above, or no numbers, is `#NUM!`.
 */
export function trimMean(call: FunctionCall): Operand {
    return overSorted(call, (sorted, percent) => {
        if (sorted.length === 0 || percent < 0 || percent >= 1) return Operand.ofError('#NUM!');
        const each = Math.floor(atFifteenDigits(sorted.length * percent) / 2);
        return averageOf(sorted.slice(each, sorted.length - each));
    });
}

// ---- AVEDEV, DEVSQ, SKEW, SKEW.P, KURT ---------------------------------------------------------------------------

function meanOf(numbers: readonly number[]): number {
    let total = 0;
    for (const n of numbers) total += n;
    return total / numbers.length;
}

/** AVEDEV: the mean distance of the numbers from their mean; with none, `#NUM!`. */
export function aveDev(call: FunctionCall): Operand {
    return overNumbers(call, numbers => {
        if (numbers.length === 0) return Operand.ofError('#NUM!');
        const mean = meanOf(numbers);
        let total = 0;
        for (const n of numbers) total += Math.abs(n - mean);
        return numberResult(total / numbers.length);
    });
}

/** The squares of the numbers' distances from their mean, summed. */
function squaredDeviations(numbers: readonly number[]): number {
    const mean = meanOf(numbers);
    let squares = 0;
    for (const n of numbers) squares += (n - mean) * (n - mean);
    return squares;
}

/** DEVSQ: the squares of the numbers' distances from their mean, summed; with none, `#NUM!`. */
export function devSq(call: FunctionCall): Operand {
    return overNumbers(call, numbers => numbers.length === 0 ? Operand.ofError('#NUM!') : numberResult(squaredDeviations(numbers)));
}

/** The numbers' distances from their mean over the standard deviation, each raised to `power` and summed. */
function standardMoment(numbers: readonly number[], deviation: number, power: 3 | 4): number {
    const mean = meanOf(numbers);
    let total = 0;
    for (const n of numbers) {
        const z = (n - mean) / deviation;
        total += power === 3 ? z * z * z : z * z * z * z;
    }
    return total;
}

/** SKEW: the sample's; fewer than three numbers, or no spread, is `#DIV/0!`. */
export function skew(call: FunctionCall): Operand {
    return overNumbers(call, numbers => {
        const n = numbers.length;
        const deviation = Math.sqrt(squaredDeviations(numbers) / (n - 1));
        if (n < 3 || deviation === 0) return Operand.ofError('#DIV/0!');
        return numberResult(standardMoment(numbers, deviation, 3) * n / ((n - 1) * (n - 2)));
    });
}

/** SKEW.P: the population's; fewer than three numbers, or no spread, is `#DIV/0!`. */
export function skewP(call: FunctionCall): Operand {
    return overNumbers(call, numbers => {
        const n = numbers.length;
        const deviation = Math.sqrt(squaredDeviations(numbers) / n);
        if (n < 3 || deviation === 0) return Operand.ofError('#DIV/0!');
        return numberResult(standardMoment(numbers, deviation, 3) / n);
    });
}

/** KURT: the sample's excess; fewer than four numbers, or no spread, is `#DIV/0!`. */
export function kurt(call: FunctionCall): Operand {
    return overNumbers(call, numbers => {
        const n = numbers.length;
        const deviation = Math.sqrt(squaredDeviations(numbers) / (n - 1));
        if (n < 4 || deviation === 0) return Operand.ofError('#DIV/0!');
        return numberResult(standardMoment(numbers, deviation, 4) * (n * (n + 1) / ((n - 1) * (n - 2) * (n - 3)))
            - 3 * (n - 1) * (n - 1) / ((n - 2) * (n - 3)));
    });
}

// ---- Two arrays taken in pairs -------------------------------------------------------------------------------------

/** The numbers of two arrays paired place by place, and the sums every function of them rests on. */
class Pairs {
    readonly x: readonly number[];
    readonly y: readonly number[];
    readonly meanX: number;
    readonly meanY: number;
    /** The squares of x's distances from its mean, y's, and the products of the two, summed. */
    readonly xx: number;
    readonly yy: number;
    readonly xy: number;

    constructor(x: readonly number[], y: readonly number[]) {
        this.x = x;
        this.y = y;
        this.meanX = meanOf(x);
        this.meanY = meanOf(y);
        let [xx, yy, xy] = [0, 0, 0];
        for (let i = 0; i < x.length; i++) {
            const dx = elementAt(x, i) - this.meanX;
            const dy = elementAt(y, i) - this.meanY;
            xx += dx * dx;
            yy += dy * dy;
            xy += dx * dy;
        }
        this.xx = xx;
        this.yy = yy;
        this.xy = xy;
    }

    get count(): number {
        return this.x.length;
    }
}

/**
 * Arguments `xAt` and `yAt` read as arrays of one count of Values, or `#N/A`, and paired row by row: a pair is passed
 * over whole where either side is text, a boolean or a blank. The first Error Value is the result.
 */
function pairsOf(call: FunctionCall, xAt: number, yAt: number): Pairs | Operand {
    const [first, second] = xAt < yAt ? [xAt, yAt] : [yAt, xAt];
    const a = valuesOf(call, first);
    if (a instanceof Operand) return a;
    const b = valuesOf(call, second);
    if (b instanceof Operand) return b;
    if (a.length !== b.length) return Operand.ofError('#N/A');
    const x: number[] = [];
    const y: number[] = [];
    for (let i = 0; i < a.length; i++) {
        const left = a[i];
        const right = b[i];
        if (left?.isError === true) return Operand.of(left);
        if (right?.isError === true) return Operand.of(right);
        if (left?.kind !== 'number' || right?.kind !== 'number') continue;
        x.push(first === xAt ? left.number : right.number);
        y.push(first === xAt ? right.number : left.number);
    }
    return new Pairs(x, y);
}

/** Argument `index` read whole, row by row, a blank as `undefined`; or its Error Value. */
function valuesOf(call: FunctionCall, index: number): readonly (Value | undefined)[] | Operand {
    const operand = call.operand(index);
    if (operand.isError) return operand;
    return call.evaluator.toArray(operand).all();
}

function overPairs(call: FunctionCall, xAt: number, yAt: number, reduce: (pairs: Pairs) => Operand): Operand {
    const pairs = pairsOf(call, xAt, yAt);
    return pairs instanceof Operand ? pairs : reduce(pairs);
}

/** The products' sum over the root of the two sums of squares; no spread in either is `#DIV/0!`. */
function correlationOf(pairs: Pairs): number | undefined {
    return pairs.count === 0 || pairs.xx === 0 || pairs.yy === 0 ? undefined : pairs.xy / Math.sqrt(pairs.xx * pairs.yy);
}

/** CORREL and PEARSON. */
export function correl(call: FunctionCall): Operand {
    return overPairs(call, 0, 1, pairs => {
        const r = correlationOf(pairs);
        return r === undefined ? Operand.ofError('#DIV/0!') : numberResult(r);
    });
}

/** RSQ: PEARSON's square. */
export function rSq(call: FunctionCall): Operand {
    return overPairs(call, 1, 0, pairs => {
        const r = correlationOf(pairs);
        return r === undefined ? Operand.ofError('#DIV/0!') : numberResult(r * r);
    });
}

/** COVARIANCE.P and COVAR: with no pairs, `#DIV/0!`. */
export function covarianceP(call: FunctionCall): Operand {
    return overPairs(call, 0, 1, pairs => pairs.count === 0 ? Operand.ofError('#DIV/0!') : numberResult(pairs.xy / pairs.count));
}

/** COVARIANCE.S: with fewer than two pairs, `#DIV/0!`. */
export function covarianceS(call: FunctionCall): Operand {
    return overPairs(call, 0, 1, pairs => pairs.count < 2 ? Operand.ofError('#DIV/0!') : numberResult(pairs.xy / (pairs.count - 1)));
}

/** SLOPE: of the line of least squares through `known_y's` over `known_x's`; no spread in x is `#DIV/0!`. */
export function slope(call: FunctionCall): Operand {
    return overPairs(call, 1, 0, pairs => pairs.count === 0 || pairs.xx === 0 ? Operand.ofError('#DIV/0!') : numberResult(pairs.xy / pairs.xx));
}

/** INTERCEPT: where that line meets x = 0. */
export function intercept(call: FunctionCall): Operand {
    return overPairs(call, 1, 0, pairs => pairs.count === 0 || pairs.xx === 0 ? Operand.ofError('#DIV/0!')
        : numberResult(pairs.meanY - pairs.xy / pairs.xx * pairs.meanX));
}

/** STEYX: the standard error of the line's y; fewer than three pairs, or no spread in x, is `#DIV/0!`. */
export function steYX(call: FunctionCall): Operand {
    return overPairs(call, 1, 0, pairs => {
        if (pairs.count < 3 || pairs.xx === 0) return Operand.ofError('#DIV/0!');
        // An exact line leaves 0, or a rounding below it.
        return numberResult(Math.sqrt(Math.max(0, pairs.yy - pairs.xy * pairs.xy / pairs.xx) / (pairs.count - 2)));
    });
}

/** FORECAST.LINEAR and FORECAST: the line's y at `x`. */
export function forecastLinear(call: FunctionCall): Operand {
    const x = numberArgument(call, 0);
    if (x instanceof Operand) return x;
    return overPairs(call, 2, 1, pairs => pairs.count === 0 || pairs.xx === 0 ? Operand.ofError('#DIV/0!')
        : numberResult(pairs.meanY + pairs.xy / pairs.xx * (x - pairs.meanX)));
}

// ---- SUMSQ, SUMX2MY2, SUMX2PY2, SUMXMY2 ----------------------------------------------------------------------------

/** SUMSQ: the squares of the numbers SUM takes, summed. */
export function sumSq(call: FunctionCall): Operand {
    return overNumbers(call, numbers => {
        let total = 0;
        for (const n of numbers) total += n * n;
        return numberResult(total);
    });
}

/** SUMX2MY2, SUMX2PY2 and SUMXMY2: `each` of the pairs, summed. Refused with no pair of numbers, where the documentation says nothing. */
function sumOverPairs(call: FunctionCall, each: (x: number, y: number) => number): Operand {
    return overPairs(call, 0, 1, pairs => {
        if (pairs.count === 0) return call.evaluator.refuse();
        let total = 0;
        for (let i = 0; i < pairs.count; i++) total += each(elementAt(pairs.x, i), elementAt(pairs.y, i));
        return numberResult(total);
    });
}

export function sumX2MY2(call: FunctionCall): Operand {
    return sumOverPairs(call, (x, y) => x * x - y * y);
}

export function sumX2PY2(call: FunctionCall): Operand {
    return sumOverPairs(call, (x, y) => x * x + y * y);
}

export function sumXMY2(call: FunctionCall): Operand {
    return sumOverPairs(call, (x, y) => (x - y) * (x - y));
}

// ---- FREQUENCY, STANDARDIZE, PROB ----------------------------------------------------------------------------------

/**
 * FREQUENCY: how many of the data's numbers fall at or below each bin and above the one before it, and last how many
 * lie above them all, down a column that spills; text, booleans and blanks in the data are passed over. Refused: bins
 * that are not numbers in ascending order, for which the documentation gives no answer.
 */
export function frequency(call: FunctionCall): Operand {
    const data = sortedNumbers(call, 0);
    if (data instanceof Operand) return data;
    const given = valuesOf(call, 1);
    if (given instanceof Operand) return given;
    const bins: number[] = [];
    for (const value of given) {
        if (value?.isError === true) return Operand.of(value);
        if (value?.kind !== 'number') return call.evaluator.refuse();
        const last = bins.at(-1);
        if (last !== undefined && value.number <= last) return call.evaluator.refuse();
        bins.push(value.number);
    }
    const counts: number[] = [];
    let at = 0;
    for (const bin of bins) {
        const from = at;
        while (at < data.length && elementAt(data, at) <= bin) at++;
        counts.push(at - from);
    }
    counts.push(data.length - at);
    return columnOf(counts);
}

/** STANDARDIZE: how many standard deviations `x` lies from the mean; a deviation not above 0 is `#NUM!`. */
export function standardize(call: FunctionCall): Operand {
    const x = numberArgument(call, 0);
    if (x instanceof Operand) return x;
    const mean = numberArgument(call, 1);
    if (mean instanceof Operand) return mean;
    const deviation = numberArgument(call, 2);
    if (deviation instanceof Operand) return deviation;
    return deviation <= 0 ? Operand.ofError('#NUM!') : numberResult((x - mean) / deviation);
}

/**
 * PROB: the probabilities of the values from `lower_limit` to `upper_limit`, or equal to the lower where the upper is
 * left out, summed. A probability below 0 or above 1, or probabilities that do not add up to 1, is `#NUM!`, and arrays
 * of different counts `#N/A`. Refused: a probability of 0, which the documentation calls an error.
 */
export function prob(call: FunctionCall): Operand {
    const pairs = pairsOf(call, 0, 1);
    if (pairs instanceof Operand) return pairs;
    const lower = numberArgument(call, 2);
    if (lower instanceof Operand) return lower;
    let upper = lower;
    if (call.has(3)) {
        const given = numberArgument(call, 3);
        if (given instanceof Operand) return given;
        upper = given;
    }
    let all = 0;
    let within = 0;
    for (let i = 0; i < pairs.count; i++) {
        const p = elementAt(pairs.y, i);
        if (p < 0 || p > 1) return Operand.ofError('#NUM!');
        if (p === 0) return call.evaluator.refuse();
        all += p;
        const x = elementAt(pairs.x, i);
        if (x >= lower && x <= upper) within += p;
    }
    return atFifteenDigits(all) === 1 ? numberResult(within) : Operand.ofError('#NUM!');
}
