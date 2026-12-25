// The functions of whole numbers admitted from Microsoft's documentation (C#'s Functions.WholeNumbers.cs; ADR-0840):
// CEILING and FLOOR under their older names, EVEN, ODD, QUOTIENT, GCD, LCM, the factorials and counts, ROMAN and
// ARABIC, BASE and DECIMAL, the conversions between binary, octal, decimal and hexadecimal, the BIT functions, DELTA,
// GESTEP, SQRTPI and SERIESSUM.
import { roundHalfToEven } from '../../dotnet';
import { elementAt } from '../../must';
import { Value } from '../../value';
import { approximatelyEqual, power as powerOf } from '../arithmetic';
import { roundToDouble } from '../correctly-rounded';
import type { FunctionCall } from '../function-definition';
import { Operand } from '../operand';
import { numberArgument, numberResult, optionalNumber, scalarArgument, textArgument, truthOf } from './shared';

/** 2^53: from here on not every whole number is a double, and GCD, LCM and BASE take none. */
const beyondWhole = 2 ** 53;

function textResult(text: string): Operand {
    return Operand.of(Value.fromText(text));
}

/** A number argument as the older engineering functions take it: a boolean is refused, as no page says how it is read. */
export function plainNumber(call: FunctionCall, index: number): number | Operand {
    const value = scalarArgument(call, index);
    if (value instanceof Operand) return value;
    return value?.kind === 'boolean' ? call.evaluator.refuse() : numberArgument(call, index);
}

/**
 * CEILING and FLOOR: `number` at the multiple of `significance` above or below it, both of one sign, or the number
 * negative and the significance positive; a positive number with a negative significance is `#NUM!`. Refused: a
 * significance of 0, and a quotient that is a whole number but for its last digits, as under CEILING.MATH.
 */
function multiple(call: FunctionCall, up: boolean): Operand {
    const number = numberArgument(call, 0);
    if (number instanceof Operand) return number;
    const significance = numberArgument(call, 1);
    if (significance instanceof Operand) return significance;
    if (significance === 0) return call.evaluator.refuse();
    if (number === 0) return numberResult(0);
    if (number > 0 && significance < 0) return Operand.ofError('#NUM!');
    const times = wholeQuotient(number, significance);
    if (times === undefined) return call.evaluator.refuse();
    const result = (up ? Math.ceil(times) : Math.floor(times)) * significance;
    return numberResult(result === 0 ? 0 : result);
}

/** `number` / `divisor`, or `undefined` where it is a whole number at fifteen digits and not in full: which side Excel takes there is not known. */
function wholeQuotient(number: number, divisor: number): number | undefined {
    const exact = number / divisor;
    const nearest = roundHalfToEven(exact);
    return exact !== nearest && approximatelyEqual(exact, nearest) ? undefined : exact;
}

export function ceiling(call: FunctionCall): Operand {
    return multiple(call, true);
}

export function floor(call: FunctionCall): Operand {
    return multiple(call, false);
}

/** EVEN: away from zero to an even whole number. */
export function even(call: FunctionCall): Operand {
    const number = plainNumber(call, 0);
    if (number instanceof Operand) return number;
    const result = Math.ceil(Math.abs(number) / 2) * 2;
    return numberResult(number < 0 ? -result : result);
}

/** ODD: away from zero to an odd whole number; 0 is 1. */
export function odd(call: FunctionCall): Operand {
    const number = plainNumber(call, 0);
    if (number instanceof Operand) return number;
    const whole = Math.ceil(Math.abs(number));
    const result = whole % 2 === 0 ? whole + 1 : whole;
    return numberResult(number < 0 ? -result : result);
}

/** QUOTIENT: the division's whole part, toward zero; by 0 `#DIV/0!`. Refused as CEILING is, near a whole number. */
export function quotient(call: FunctionCall): Operand {
    const number = plainNumber(call, 0);
    if (number instanceof Operand) return number;
    const divisor = plainNumber(call, 1);
    if (divisor instanceof Operand) return divisor;
    if (divisor === 0) return Operand.ofError('#DIV/0!');
    const result = wholeQuotient(number, divisor);
    if (result === undefined) return call.evaluator.refuse();
    const whole = Math.trunc(result);
    return numberResult(whole === 0 ? 0 : whole);
}

/**
 * The numbers GCD, LCM and MULTINOMIAL take, each truncated: one below 0, or of 2^53 or more, is `#NUM!`, a text
 * that is no number `#VALUE!`, and a blank in a range is passed over. Refused: a text or a boolean in a range, a
 * boolean typed, and no number at all.
 */
function wholeNumbers(call: FunctionCall): number[] | Operand {
    const numbers: number[] = [];
    for (let i = 0; i < call.count; i++) {
        const operand = call.operand(i);
        if (operand.isError) return operand;
        if (operand.isRange) {
            for (const value of call.evaluator.rangeValues(operand)) {
                if (value.isError) return Operand.of(value);
                if (value.kind !== 'number') return call.evaluator.refuse();
                numbers.push(Math.trunc(value.number));
            }
            continue;
        }
        const number = plainNumber(call, i);
        if (number instanceof Operand) return number;
        numbers.push(Math.trunc(number));
    }
    if (numbers.length === 0) return call.evaluator.refuse();
    return numbers.some(n => n < 0 || n >= beyondWhole) ? Operand.ofError('#NUM!') : numbers;
}

function commonDivisor(a: number, b: number): number {
    let [x, y] = [a, b];
    while (y !== 0) [x, y] = [y, x % y];
    return x;
}

export function gcd(call: FunctionCall): Operand {
    const numbers = wholeNumbers(call);
    return numbers instanceof Operand ? numbers : numberResult(numbers.reduce(commonDivisor, 0));
}

/** LCM: `#NUM!` at 2^53; 0 where a number is 0. */
export function lcm(call: FunctionCall): Operand {
    const numbers = wholeNumbers(call);
    if (numbers instanceof Operand) return numbers;
    if (numbers.includes(0)) return numberResult(0);
    let result = 1;
    for (const number of numbers) {
        result = result / commonDivisor(result, number) * number;
        if (result >= beyondWhole) return Operand.ofError('#NUM!');
    }
    return numberResult(result);
}

/** A whole number computed exactly, as the double nearest it; past the largest one, `#NUM!`. */
function wholeResult(whole: bigint): Operand {
    return numberResult(roundToDouble(whole, 0));
}

/** `from` × (`from` + `step`) × … up to `to`, exactly. */
function productBy(from: number, to: number, step: number): bigint {
    let result = 1n;
    for (let k = from; k <= to; k += step) result *= BigInt(k);
    return result;
}

/** FACT: of the number truncated; below 0, or past 170, `#NUM!`. */
export function fact(call: FunctionCall): Operand {
    const given = numberArgument(call, 0);
    if (given instanceof Operand) return given;
    const n = Math.trunc(given);
    return n < 0 || n > 170 ? Operand.ofError('#NUM!') : wholeResult(productBy(2, n, 1));
}

/** FACTDOUBLE: n (n-2) (n-4) …; below 0, or past 300, `#NUM!`. Refused: -1, for which the page and the usual definition part. */
export function factDouble(call: FunctionCall): Operand {
    const given = plainNumber(call, 0);
    if (given instanceof Operand) return given;
    const n = Math.trunc(given);
    if (n === -1) return call.evaluator.refuse();
    return n < 0 || n > 300 ? Operand.ofError('#NUM!') : wholeResult(productBy(n % 2 === 0 ? 2 : 1, n, 2));
}

/** The combinations of `k` out of `n`, exactly; `undefined` past what a double holds. */
function combinations(n: number, k: number): bigint | undefined {
    const least = Math.min(k, n - k);
    let result = 1n;
    const top = BigInt(n);
    for (let i = 1; i <= least; i++) {
        result = result * (top - BigInt(i) + 1n) / BigInt(i);
        // Each factor from here on is above 1, so the count only grows.
        if (i > 1000 && roundToDouble(result, 0) === Infinity) return undefined;
    }
    return result;
}

/** The two whole numbers of COMBIN and its kin, truncated. */
function twoWhole(call: FunctionCall): readonly [number, number] | Operand {
    const n = plainNumber(call, 0);
    if (n instanceof Operand) return n;
    const k = plainNumber(call, 1);
    if (k instanceof Operand) return k;
    return [Math.trunc(n), Math.trunc(k)];
}

function countResult(count: bigint | undefined): Operand {
    return count === undefined ? Operand.ofError('#NUM!') : wholeResult(count);
}

/** COMBIN: a negative number, or fewer than chosen, is `#NUM!`. */
export function combin(call: FunctionCall): Operand {
    const given = twoWhole(call);
    if (given instanceof Operand) return given;
    const [n, k] = given;
    return n < 0 || k < 0 || n < k ? Operand.ofError('#NUM!') : countResult(combinations(n, k));
}

/** COMBINA: the combinations with repetitions; a negative number is `#NUM!`. Refused: fewer than chosen, which the page rules out and its formula answers, and 0 items. */
export function combinA(call: FunctionCall): Operand {
    const given = twoWhole(call);
    if (given instanceof Operand) return given;
    const [n, k] = given;
    if (n < 0 || k < 0) return Operand.ofError('#NUM!');
    return n < k || n === 0 ? call.evaluator.refuse() : countResult(combinations(n + k - 1, k));
}

/** PERMUT: n below 1, k below 0, or fewer than chosen, is `#NUM!`. */
export function permut(call: FunctionCall): Operand {
    const given = twoWhole(call);
    if (given instanceof Operand) return given;
    const [n, k] = given;
    if (n <= 0 || k < 0 || n < k) return Operand.ofError('#NUM!');
    let result = 1n;
    for (let i = 0; i < k; i++) {
        result *= BigInt(n) - BigInt(i);
        if (i > 0 && i % 100 === 0 && roundToDouble(result, 0) === Infinity) return Operand.ofError('#NUM!');
    }
    return wholeResult(result);
}

/** PERMUTATIONA: n to the k; a negative number is `#NUM!`. Refused: 0 items. */
export function permutationA(call: FunctionCall): Operand {
    const given = twoWhole(call);
    if (given instanceof Operand) return given;
    const [n, k] = given;
    if (n < 0 || k < 0) return Operand.ofError('#NUM!');
    if (n === 0) return call.evaluator.refuse();
    if (n === 1) return numberResult(1);
    return k > 1024 ? Operand.ofError('#NUM!') : wholeResult(BigInt(n) ** BigInt(k));
}

/** MULTINOMIAL: the factorial of the sum over the product of the factorials. Refused: a sum past 170, whose factorial no double holds. */
export function multinomial(call: FunctionCall): Operand {
    const numbers = wholeNumbers(call);
    if (numbers instanceof Operand) return numbers;
    let sum = 0;
    let result = 1n;
    for (const number of numbers) {
        sum += number;
        if (sum > 170) return call.evaluator.refuse();
        const count = combinations(sum, number);
        if (count === undefined) throw new Error('Internal: a count of at most 170 items is a double.');
        result *= count;
    }
    return wholeResult(result);
}

const numerals = 'MDCLXVI';
const numeralValues = [1000, 500, 100, 50, 10, 5, 1] as const;

function valueAt(i: number): number {
    return elementAt(numeralValues, i);
}

/** A whole number from 0 to 3999 in Roman numerals, `form` 0 the classic one and each above it shorter. */
function romanOf(number: number, form: number): string {
    let rest = number;
    let text = '';
    for (let i = 0; i < 4; i++) {
        let at = 2 * i;
        const digit = Math.trunc(rest / valueAt(at));
        if (digit % 5 === 4) {
            const over = digit === 4 ? at - 1 : at - 2;
            for (let step = 0; step < form && at < 6 && valueAt(over) - valueAt(at + 1) <= rest; step++) at++;
            text += numerals.charAt(at) + numerals.charAt(over);
            rest += valueAt(at) - valueAt(over);
        } else {
            if (digit > 4) text += numerals.charAt(at - 1);
            text += numerals.charAt(at).repeat(digit % 5);
            rest %= valueAt(at);
        }
    }
    return text;
}

/** ROMAN: `form` 0 to 4, TRUE the classic form and FALSE the simplest; a number below 0 or above 3999, or another form, is `#VALUE!`. */
export function roman(call: FunctionCall): Operand {
    const given = numberArgument(call, 0);
    if (given instanceof Operand) return given;
    let form = 0;
    if (call.has(1)) {
        const value = scalarArgument(call, 1);
        if (value instanceof Operand) return value;
        if (value?.kind === 'boolean') form = value.boolean ? 0 : 4;
        else {
            const number = numberArgument(call, 1);
            if (number instanceof Operand) return number;
            form = Math.trunc(number);
        }
    }
    const number = Math.trunc(given);
    return number < 0 || number > 3999 || form < 0 || form > 4 ? Operand.ofError('#VALUE!') : textResult(romanOf(number, form));
}

/**
 * ARABIC: the number a Roman numeral writes, in either case, spaces around it passed over, negative behind a minus
 * sign; empty text is 0, and a text with any other character, or longer than 255, `#VALUE!`. Refused: numerals that
 * ROMAN writes in none of its forms.
 */
export function arabic(call: FunctionCall): Operand {
    const value = scalarArgument(call, 0);
    if (value instanceof Operand) return value;
    if (value !== undefined && value.kind !== 'text') return Operand.ofError('#VALUE!');
    const given = value === undefined ? '' : value.text;
    if (given.length > 255) return Operand.ofError('#VALUE!');
    let text = given.replaceAll(/^ +| +$/g, '');
    if (text === '') return numberResult(0);
    const negative = text.startsWith('-');
    if (negative) text = text.slice(1);
    if (!/^[MDCLXVImdclxvi]*$/.test(text)) return Operand.ofError('#VALUE!');
    const upper = text.replaceAll(/[a-z]/g, c => c.toUpperCase());
    let number = 0;
    for (let i = 0; i < upper.length; i++) {
        const own = elementAt(numeralValues, numerals.indexOf(upper.charAt(i)));
        const next = i + 1 < upper.length ? elementAt(numeralValues, numerals.indexOf(upper.charAt(i + 1))) : 0;
        number += own < next ? -own : own;
    }
    const written = number > 0 && number <= 3999 && [0, 1, 2, 3, 4].some(form => romanOf(number, form) === upper);
    return written ? numberResult(negative ? -number : number) : call.evaluator.refuse();
}

/** A whole number of at most 2^53 written in a base, upper-case letters after 9. */
function digitsIn(number: number, radix: number): string {
    return number.toString(radix).replaceAll(/[a-z]/g, c => c.toUpperCase());
}

/** BASE: the number in `radix` 2 to 36, zeros in front up to `min_length`; a number outside 0 to 2^53, or another radix or length past 255, is `#NUM!`. */
export function base(call: FunctionCall): Operand {
    const number = numberArgument(call, 0);
    if (number instanceof Operand) return number;
    const radixGiven = numberArgument(call, 1);
    if (radixGiven instanceof Operand) return radixGiven;
    const lengthGiven = optionalNumber(call, 2, 0);
    if (lengthGiven instanceof Operand) return lengthGiven;
    const whole = Math.trunc(number);
    const radix = Math.trunc(radixGiven);
    const length = Math.trunc(lengthGiven);
    if (whole < 0 || whole >= beyondWhole || radix < 2 || radix > 36 || length < 0 || length > 255) return Operand.ofError('#NUM!');
    return textResult(digitsIn(whole, radix).padStart(length, '0'));
}

/** The number `text` writes in `radix`; `undefined` where a character is no digit of it. */
function numberIn(text: string, radix: number): number | undefined {
    let number = 0;
    for (const c of text) {
        const code = c.charCodeAt(0);
        const digit = code >= 48 && code <= 57 ? code - 48 : code >= 65 && code <= 90 ? code - 55 : code >= 97 && code <= 122 ? code - 87 : 36;
        if (digit >= radix) return undefined;
        number = number * radix + digit;
    }
    return number;
}

/**
 * DECIMAL: the number a text writes in `radix`, in either case. Refused: what the page answers "#NUM! or #VALUE!"
 * to, a radix outside 2 to 36 or a character that is no digit of it, and an empty text or a number of 2^53 or more.
 */
export function decimal(call: FunctionCall): Operand {
    const text = textArgument(call, 0);
    if (text instanceof Operand) return text;
    const radixGiven = numberArgument(call, 1);
    if (radixGiven instanceof Operand) return radixGiven;
    const radix = Math.trunc(radixGiven);
    if (radix < 2 || radix > 36 || text.length > 255 || text === '') return call.evaluator.refuse();
    const number = numberIn(text, radix);
    return number === undefined || number >= beyondWhole ? call.evaluator.refuse() : numberResult(number);
}

/** Two's complement in ten digits: 10 bits of binary, 30 of octal, 40 of hexadecimal. */
const spans = { 2: 2 ** 10, 8: 2 ** 30, 16: 2 ** 40 } as const;
type Radix = keyof typeof spans;

/**
 * What the ten digits of BIN2DEC and its kin write, the first bit its sign: more than ten characters, or one that
 * is no digit, is `#NUM!`. Refused: a boolean, a blank and an empty text.
 */
function complement(call: FunctionCall, radix: Radix): number | Operand {
    const value = scalarArgument(call, 0);
    if (value instanceof Operand) return value;
    if (value === undefined || value.kind === 'boolean') return call.evaluator.refuse();
    const text = call.evaluator.toText(value);
    if (text === '') return call.evaluator.refuse();
    const number = text.length > 10 ? undefined : numberIn(text, radix);
    if (number === undefined) return Operand.ofError('#NUM!');
    return number >= spans[radix] / 2 ? number - spans[radix] : number;
}

/**
 * A whole number in the ten digits of a base: outside what they hold, `#NUM!`; one below 0 in two's complement,
 * whatever `places` says; else with zeros in front up to `places`, `#NUM!` where they are too few or below 0.
 * Refused: `places` of 0 or past 10.
 */
function inDigits(call: FunctionCall, number: number, radix: Radix): Operand {
    let places = 0;
    if (call.has(1)) {
        const given = plainNumber(call, 1);
        if (given instanceof Operand) return given;
        places = Math.trunc(given);
        if (places < 0) return Operand.ofError('#NUM!');
        if (places === 0 || places > 10) return call.evaluator.refuse();
    }
    if (number < -spans[radix] / 2 || number >= spans[radix] / 2) return Operand.ofError('#NUM!');
    if (number < 0) return textResult(digitsIn(number + spans[radix], radix));
    const digits = digitsIn(number, radix);
    return places > 0 && digits.length > places ? Operand.ofError('#NUM!') : textResult(digits.padStart(places, '0'));
}

function fromDecimal(radix: Radix): (call: FunctionCall) => Operand {
    return call => {
        const number = plainNumber(call, 0);
        return number instanceof Operand ? number : inDigits(call, Math.trunc(number), radix);
    };
}

function toDecimal(radix: Radix): (call: FunctionCall) => Operand {
    return call => {
        const number = complement(call, radix);
        return number instanceof Operand ? number : numberResult(number);
    };
}

function between(from: Radix, to: Radix): (call: FunctionCall) => Operand {
    return call => {
        const number = complement(call, from);
        return number instanceof Operand ? number : inDigits(call, number, to);
    };
}

export const bin2Dec = toDecimal(2);
export const bin2Hex = between(2, 16);
export const bin2Oct = between(2, 8);
export const dec2Bin = fromDecimal(2);
export const dec2Hex = fromDecimal(16);
export const dec2Oct = fromDecimal(8);
export const hex2Bin = between(16, 2);
export const hex2Dec = toDecimal(16);
export const hex2Oct = between(16, 8);
export const oct2Bin = between(8, 2);
export const oct2Dec = toDecimal(8);
export const oct2Hex = between(8, 16);

/** The largest number the BIT functions take. */
const mostBits = 2 ** 48 - 1;

/** A number of the BIT functions: one below 0, above 2^48-1 or not whole is `#NUM!`. */
function bitsArgument(call: FunctionCall, index: number): number | Operand {
    const number = plainNumber(call, index);
    if (number instanceof Operand) return number;
    return number < 0 || number > mostBits || !Number.isInteger(number) ? Operand.ofError('#NUM!') : number;
}

function bitwise(call: FunctionCall, combine: (a: bigint, b: bigint) => bigint): Operand {
    const a = bitsArgument(call, 0);
    if (a instanceof Operand) return a;
    const b = bitsArgument(call, 1);
    if (b instanceof Operand) return b;
    return numberResult(Number(combine(BigInt(a), BigInt(b))));
}

export function bitAnd(call: FunctionCall): Operand {
    return bitwise(call, (a, b) => a & b);
}

export function bitOr(call: FunctionCall): Operand {
    return bitwise(call, (a, b) => a | b);
}

export function bitXor(call: FunctionCall): Operand {
    return bitwise(call, (a, b) => a ^ b);
}

/** BITLSHIFT and BITRSHIFT: a shift below 0 goes the other way; one past 53 either way, or a result above 2^48-1, is `#NUM!`. Refused: a shift that is not whole. */
function shift(call: FunctionCall, direction: 1 | -1): Operand {
    const number = bitsArgument(call, 0);
    if (number instanceof Operand) return number;
    const by = plainNumber(call, 1);
    if (by instanceof Operand) return by;
    if (Math.abs(by) > 53) return Operand.ofError('#NUM!');
    if (!Number.isInteger(by)) return call.evaluator.refuse();
    const left = by * direction;
    const result = left >= 0 ? BigInt(number) << BigInt(left) : BigInt(number) >> BigInt(-left);
    return result > BigInt(mostBits) ? Operand.ofError('#NUM!') : numberResult(Number(result));
}

export function bitLShift(call: FunctionCall): Operand {
    return shift(call, 1);
}

export function bitRShift(call: FunctionCall): Operand {
    return shift(call, -1);
}

/** The two numbers of DELTA and GESTEP, the second 0 when left out. */
function twoNumbers(call: FunctionCall): readonly [number, number] | Operand {
    const first = plainNumber(call, 0);
    if (first instanceof Operand) return first;
    const second = call.has(1) ? plainNumber(call, 1) : 0;
    return second instanceof Operand ? second : [first, second];
}

/** DELTA: 1 where the two numbers are equal, 0 otherwise. */
export function delta(call: FunctionCall): Operand {
    const given = twoNumbers(call);
    return given instanceof Operand ? given : numberResult(given[0] === given[1] ? 1 : 0);
}

/** GESTEP: 1 where the number is at least the step, 0 otherwise. */
export function geStep(call: FunctionCall): Operand {
    const given = twoNumbers(call);
    return given instanceof Operand ? given : numberResult(given[0] >= given[1] ? 1 : 0);
}

/** SQRTPI: the square root of the number times pi; below 0 `#NUM!`. */
export function sqrtPi(call: FunctionCall): Operand {
    const number = plainNumber(call, 0);
    if (number instanceof Operand) return number;
    return number < 0 ? Operand.ofError('#NUM!') : numberResult(Math.sqrt(number * Math.PI));
}

/**
 * SERIESSUM: a1 x^n + a2 x^(n+m) + a3 x^(n+2m) + …, a term at a time; a coefficient that is no number is
 * `#VALUE!`, and a power with no answer `#NUM!`. Refused: an `x` of 0, and a blank coefficient.
 */
export function seriesSum(call: FunctionCall): Operand {
    const x = plainNumber(call, 0);
    if (x instanceof Operand) return x;
    const first = plainNumber(call, 1);
    if (first instanceof Operand) return first;
    const step = plainNumber(call, 2);
    if (step instanceof Operand) return step;
    const operand = call.operand(3);
    if (operand.isError) return operand;
    const coefficients = call.evaluator.toArray(operand).all();
    for (const value of coefficients) {
        if (value?.isError === true) return Operand.of(value);
        if (value === undefined) return call.evaluator.refuse();
        if (value.kind !== 'number') return Operand.ofError('#VALUE!');
    }
    if (x === 0) return call.evaluator.refuse();
    let sum = 0;
    for (const [i, value] of coefficients.entries()) {
        const power = powerOf(x, first + i * step);
        if (power === undefined || value === undefined) return Operand.ofError('#NUM!');
        sum += value.number * power;
    }
    return numberResult(sum);
}

/** Whether a text or a number reads as TRUE, for a flag left out as FALSE. */
export function flagOr(call: FunctionCall, index: number, fallback: boolean): boolean | Operand {
    if (!call.has(index)) return fallback;
    const value = scalarArgument(call, index);
    if (value instanceof Operand) return value;
    if (value === undefined) return false;
    return truthOf(value) ?? Operand.ofError('#VALUE!');
}
