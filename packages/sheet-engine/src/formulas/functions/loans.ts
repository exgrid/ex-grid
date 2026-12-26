// The functions of interest, loans and cash flows (C#'s Functions.Loans.cs; ADR-0844). Each answer is the
// mathematically exact one, of the doubles the arguments hold, rounded once, as the distributions' are (ADR-0841). A
// rate that is searched for is given only where it is the only one.
import { maximumSerial } from '../../date-serial';
import { elementAt } from '../../must';
import type { ErrorValue, Value } from '../../value';
import { BigReal, ln, ln1p } from '../big-real';
import { annuityRate, growthLessOne, moneyBits, rateOf, settled, type Flow, type RateFound } from '../cash-flows';
import type { FunctionCall } from '../function-definition';
import { Operand } from '../operand';
import { arrayArgument } from './arrays';
import { cellCount, cellsOf } from './financial';
import { collectNumbers, isArray, numberArgument, numberResult, optionalNumber } from './shared';
import { plainNumber } from './whole-numbers';

const p = moneyBits;
const one = BigReal.one;

const outside = (): Operand => Operand.ofError('#NUM!');

/** An answer rounded once, refused where it was not computed. */
export function money(call: FunctionCall, value: BigReal | undefined): Operand {
    return value === undefined ? call.evaluator.refuse() : numberResult(value.toDouble());
}

/** The arguments as numbers, those left out at the end as `fallbacks` say; a boolean is refused (`plainNumber`). */
export function plainNumbers(call: FunctionCall, required: number, fallbacks: readonly number[] = []): readonly number[] | Operand {
    const numbers: number[] = [];
    for (let i = 0; i < required + fallbacks.length; i++) {
        const number = i < required || call.has(i) ? plainNumber(call, i) : elementAt(fallbacks, i - required);
        if (number instanceof Operand) return number;
        numbers.push(number);
    }
    return numbers;
}

function rateAnswer(call: FunctionCall, found: RateFound): Operand {
    if (found === 'none') return outside();
    return money(call, found === 'unknown' ? undefined : found);
}

/** The failures met while the arguments are read. Excel's order among them was not seen, so two that differ are refused. */
class Failures {
    private first: ErrorValue | undefined;
    private several = false;

    add(error: ErrorValue): void {
        if (this.first !== undefined && this.first !== error) this.several = true;
        this.first = error;
    }

    answer(call: FunctionCall): Operand | undefined {
        if (this.several) return call.evaluator.refuse();
        return this.first === undefined ? undefined : Operand.ofError(this.first);
    }
}

// ---- Cash flows --------------------------------------------------------------------------------------------------

/**
 * NPV: the values, from the end of the first period on, at the rate. In a range only numbers count (NPV-003); a rate of
 * -1 is `#DIV/0!` (NPV-004). Refused: a rate below -1, an Error Value or no number among the values, and a boolean or a
 * text typed, for which the documentation and the other functions part.
 */
export function npv(call: FunctionCall): Operand {
    const discount = plainNumber(call, 0);
    if (discount instanceof Operand) return discount;
    for (let i = 1; i < call.count; i++) {
        const operand = call.operand(i);
        if (operand.kind === 'missing' || (operand.kind === 'scalar' && operand.scalar !== undefined && operand.scalar.kind !== 'number' && !operand.scalar.isError)) return call.evaluator.refuse();
    }
    const values: number[] = [];
    const error = collectNumbers(call, values, 1);
    if (error !== undefined || values.length === 0 || discount < -1) return call.evaluator.refuse();
    if (discount === -1) return Operand.ofError('#DIV/0!');
    return numberResult(presentWorth(values, one.plus(BigReal.of(discount))).toDouble());
}

/** The values, one period apart, a period before the first. */
function presentWorth(values: readonly number[], growth: BigReal): BigReal {
    const discount = one.dividedBy(growth, p);
    let worth = BigReal.zero;
    let largest = BigReal.zero;
    for (let i = values.length - 1; i >= 0; i--) {
        const value = BigReal.of(elementAt(values, i));
        worth = worth.plus(value).times(discount, p);
        largest = (value.top > largest.top ? value : largest).times(discount, p);
    }
    return settled(worth, largest);
}

/**
 * IRR: the rate at which the values, one period apart, are worth 0 (`rateOf`). Text, booleans and blanks in a range are
 * passed over and take no period (IRR-037, IRR-043); an Error Value there is `#VALUE!` (IRR-049); without both a
 * payment and a receipt it is `#NUM!` (IRR-031). The guess chooses nothing, there being one answer, but one of -1 or
 * below is `#VALUE!` as Excel's is (IRR-005, IRR-053).
 */
export function irr(call: FunctionCall): Operand {
    const guess = optionalNumber(call, 1, 0.1);
    if (guess instanceof Operand) return guess;
    if (guess <= -1) return Operand.ofError('#VALUE!');
    if (!isArray(call.operand(0))) return call.evaluator.refuse();
    const values: number[] = [];
    for (const value of call.evaluator.rangeValues(call.operand(0))) {
        if (value.isError) return Operand.ofError('#VALUE!');
        if (value.kind === 'number') values.push(value.number);
    }
    return rateAnswer(call, rateOf(values.map((value, at) => ({ amount: BigReal.of(value), at })), 1));
}

/** One cell of XIRR's ranges as a number: a blank is 0, and text is read as a number (XIRR-037, XIRR-064, XIRR-065). */
function cashNumber(call: FunctionCall, value: Value | undefined): number | ErrorValue {
    if (value === undefined) return 0;
    if (value.isError) return value.error;
    return value.kind === 'boolean' ? '#VALUE!' : call.evaluator.toNumber(value);
}

/**
 * XIRR: the yearly rate at which the values, each on its date, are worth 0, a year 365 days (`rateOf`). A guess of -1 or
 * below is `#NUM!` whatever else is wrong (XIRR-053). So are ranges of different sizes, a date before the first or
 * outside the calendar, and values without both a payment and a receipt (XIRR-061, 062, 066, 067); a boolean is
 * `#VALUE!`, and an Error Value is the result (XIRR-043, XIRR-049). Refused: more than 1,000,000 cells.
 */
export function xIrr(call: FunctionCall): Operand {
    const guess = optionalNumber(call, 2, 0.1);
    if (guess instanceof Operand) return guess;
    if (guess <= -1) return outside();
    if (cellCount(call.operand(0)) > 1_000_000 || cellCount(call.operand(1)) > 1_000_000) return call.evaluator.refuse();
    const failures = new Failures();
    if (cellCount(call.operand(0)) !== cellCount(call.operand(1))) failures.add('#NUM!');
    const amounts = cellsOf(call, 0).map(cell => cashNumber(call, cell));
    const dates = cellsOf(call, 1).map(cell => cashNumber(call, cell));
    for (const cell of [...amounts, ...dates]) if (typeof cell === 'string') failures.add(cell);
    const days = dates.map(date => typeof date === 'number' ? Math.floor(date) : 0);
    const start = elementAt(days, 0);
    if (days.some(day => day < 0 || day > maximumSerial || day < start)) failures.add('#NUM!');
    const failed = failures.answer(call);
    if (failed !== undefined) return failed;
    const flows: Flow[] = amounts.map((amount, i) => ({ amount: BigReal.of(typeof amount === 'number' ? amount : 0), at: elementAt(days, i) - start }));
    return rateAnswer(call, rateOf(flows, 365));
}

/**
 * MIRR: the receipts carried to the last period at `reinvest_rate`, over the payments brought to the first at
 * `finance_rate`, as a rate per period. Text, booleans and blanks in a range are passed over; without both a payment
 * and a receipt it is `#DIV/0!`. Refused: a rate of -1 or below.
 */
export function mirr(call: FunctionCall): Operand {
    const array = arrayArgument(call, 0);
    if (array instanceof Operand) return array;
    const finance = plainNumber(call, 1);
    if (finance instanceof Operand) return finance;
    const reinvest = plainNumber(call, 2);
    if (reinvest instanceof Operand) return reinvest;
    const values: number[] = [];
    for (const value of array.nonBlank()) {
        if (value.isError) return Operand.of(value);
        if (value.kind === 'number') values.push(value.number);
    }
    if (!values.some(value => value > 0) || !values.some(value => value < 0)) return Operand.ofError('#DIV/0!');
    if (finance <= -1 || reinvest <= -1) return call.evaluator.refuse();
    const [paying, earning] = [one.plus(BigReal.of(finance)), one.plus(BigReal.of(reinvest))];
    let paid = BigReal.zero;
    for (let i = values.length - 1; i >= 0; i--) paid = paid.dividedBy(paying, p).minus(BigReal.of(Math.min(0, elementAt(values, i)))).kept(p);
    let earned = BigReal.zero;
    for (const value of values) earned = earned.times(earning, p).plus(BigReal.of(Math.max(0, value))).kept(p);
    return money(call, growthLessOne(earned.dividedBy(paid, p).minus(one), one.dividedBy(BigReal.whole(values.length - 1), p)));
}

/** FVSCHEDULE: the principal after each rate in turn, a blank a rate of 0; anything else that is no number is `#VALUE!`. */
export function fvSchedule(call: FunctionCall): Operand {
    const principal = plainNumber(call, 0);
    if (principal instanceof Operand) return principal;
    const schedule = arrayArgument(call, 1);
    if (schedule instanceof Operand) return schedule;
    let worth = BigReal.of(principal);
    for (const value of schedule.nonBlank()) {
        if (value.isError) return Operand.of(value);
        if (value.kind !== 'number') return Operand.ofError('#VALUE!');
        worth = worth.times(one.plus(BigReal.of(value.number)), p);
    }
    return numberResult(worth.toDouble());
}

// ---- Annuities ---------------------------------------------------------------------------------------------------

/**
 * RATE: the rate per period of an annuity (`annuityRate`). `nper` of 0 or below is `#NUM!` (RATE-007), as is an annuity
 * that no rate fits (RATE-010); the guess chooses nothing, but one of -1 or below is `#VALUE!` (RATE-011).
 */
export function rate(call: FunctionCall): Operand {
    const numbers: number[] = [];
    for (let i = 0; i < 6; i++) {
        const number = i < 3 ? numberArgument(call, i) : optionalNumber(call, i, i === 5 ? 0.1 : 0);
        if (number instanceof Operand) return number;
        numbers.push(number);
    }
    const [periods, payment, present, future, type, guess] = [0, 1, 2, 3, 4, 5].map(i => elementAt(numbers, i)) as [number, number, number, number, number, number]; // oxlint-disable-line typescript/no-unsafe-type-assertion -- six indices, six numbers
    const failures = new Failures();
    if (guess <= -1) failures.add('#VALUE!');
    if (periods <= 0) failures.add('#NUM!');
    return failures.answer(call) ?? rateAnswer(call, annuityRate({ periods, payment, present, future, atStart: type !== 0 }));
}

/** A loan: its rate above -1, its whole number of periods, its worth at the start and the end, and its payment. */
class Loan {
    readonly rate: BigReal;
    readonly present: BigReal;
    readonly future: BigReal;
    readonly atStart: boolean;
    readonly payment: BigReal | undefined;

    constructor(rateGiven: number, periods: number, present: number, future: number, atStart: boolean) {
        const [pv, fv, n] = [BigReal.of(present), BigReal.of(future), BigReal.of(periods)];
        this.rate = BigReal.of(rateGiven);
        this.present = pv;
        this.future = fv;
        this.atStart = atStart;
        if (rateGiven === 0) {
            this.payment = pv.plus(fv).dividedBy(n, p).negated();
            return;
        }
        const growth = growthLessOne(this.rate, n);
        if (growth === undefined) return;
        const due = atStart ? one.plus(this.rate) : one;
        // pv g + fv = pv (g - 1) + (pv + fv)
        const owed = pv.times(growth, p).plus(pv.plus(fv));
        this.payment = settled(owed, pv.times(growth, p).abs().plus(pv.abs())).times(this.rate, p).dividedBy(growth.times(due, p), p).negated();
    }

    /** What is owed after `count` payments; before the first, the present value. */
    balance(count: number): BigReal | undefined {
        const { rate: r, payment, present: pv } = this;
        if (payment === undefined || count === 0) return payment === undefined ? undefined : pv;
        if (r.sign === 0) return pv.plus(payment.times(BigReal.whole(count), p));
        const paid = growthLessOne(r, BigReal.whole(count));
        const lent = growthLessOne(r, BigReal.whole(this.atStart ? count - 1 : count));
        if (paid === undefined || lent === undefined) return undefined;
        return pv.times(lent.plus(one), p).plus(payment.times(paid, p).dividedBy(r, p));
    }

    /** What the payments from `from` to `to` pay back: the change of what is owed. */
    principal(from: number, to: number): BigReal | undefined {
        const before = this.balance(from - 1);
        const after = this.balance(to);
        return before === undefined || after === undefined ? undefined : settled(after.minus(before), this.present.plus(this.future));
    }

    /** What the payments from `from` to `to` pay for the money lent: what they do not pay back. */
    interest(from: number, to: number): BigReal | undefined {
        const paidBack = this.principal(from, to);
        if (this.payment === undefined || paidBack === undefined) return undefined;
        const paid = this.payment.times(BigReal.whole(to - from + 1), p);
        return settled(paid.minus(paidBack), paid);
    }
}

/** The arguments of IPMT and PPMT: `per` from 1 to `nper`, else `#NUM!`. Refused: a rate of -1 or below, and a part of a period. */
function loanPeriod(call: FunctionCall): { loan: Loan; period: number } | Operand {
    const numbers = plainNumbers(call, 4, [0, 0]);
    if (numbers instanceof Operand) return numbers;
    const [rateGiven, period, periods] = [elementAt(numbers, 0), elementAt(numbers, 1), elementAt(numbers, 2)];
    if (rateGiven <= -1 || !Number.isSafeInteger(period) || !Number.isSafeInteger(periods)) return call.evaluator.refuse();
    if (period < 1 || period > periods) return outside();
    return { loan: new Loan(rateGiven, periods, elementAt(numbers, 3), elementAt(numbers, 4), elementAt(numbers, 5) !== 0), period };
}

/** IPMT: the interest in one payment. */
export function ipmt(call: FunctionCall): Operand {
    const given = loanPeriod(call);
    return given instanceof Operand ? given : money(call, given.loan.interest(given.period, given.period));
}

/** PPMT: what one payment pays back. */
export function ppmt(call: FunctionCall): Operand {
    const given = loanPeriod(call);
    return given instanceof Operand ? given : money(call, given.loan.principal(given.period, given.period));
}

/** The arguments of CUMIPMT and CUMPRINC. Refused: a part of a period. */
function loanPeriods(call: FunctionCall): { loan: Loan; from: number; to: number } | Operand {
    const numbers = plainNumbers(call, 6);
    if (numbers instanceof Operand) return numbers;
    const [rateGiven, periods, present] = [elementAt(numbers, 0), elementAt(numbers, 1), elementAt(numbers, 2)];
    const [from, to, type] = [elementAt(numbers, 3), elementAt(numbers, 4), elementAt(numbers, 5)];
    if (rateGiven <= 0 || periods <= 0 || present <= 0 || from < 1 || to < 1 || from > to || (type !== 0 && type !== 1)) return outside();
    if (!Number.isSafeInteger(periods) || !Number.isSafeInteger(from) || !Number.isSafeInteger(to)) return call.evaluator.refuse();
    if (to > periods) return outside();
    return { loan: new Loan(rateGiven, periods, present, 0, type === 1), from, to };
}

/** CUMIPMT: the interest in the payments from one to another. */
export function cumIpmt(call: FunctionCall): Operand {
    const given = loanPeriods(call);
    return given instanceof Operand ? given : money(call, given.loan.interest(given.from, given.to));
}

/** CUMPRINC: what the payments from one to another pay back. */
export function cumPrinc(call: FunctionCall): Operand {
    const given = loanPeriods(call);
    return given instanceof Operand ? given : money(call, given.loan.principal(given.from, given.to));
}

/** ISPMT: the interest of a loan paid back in even parts, pv rate (per / nper - 1), the periods counted from 0. */
export function isPmt(call: FunctionCall): Operand {
    const numbers = plainNumbers(call, 4);
    if (numbers instanceof Operand) return numbers;
    const [rateGiven, period, periods, present] = [0, 1, 2, 3].map(i => BigReal.of(elementAt(numbers, i))) as [BigReal, BigReal, BigReal, BigReal]; // oxlint-disable-line typescript/no-unsafe-type-assertion -- four indices, four numbers
    if (periods.sign === 0) return Operand.ofError('#DIV/0!');
    return numberResult(present.times(rateGiven, p).times(period.minus(periods), p).dividedBy(periods, p).toDouble());
}

/**
 * NPER: the periods an annuity takes, ln((pmt (1 + r type) - fv r) / (pmt (1 + r type) + pv r)) / ln(1+r). `#NUM!` where
 * it is never paid. Refused: a rate of -1 or below, and payments that change nothing.
 */
export function nPer(call: FunctionCall): Operand {
    const numbers = plainNumbers(call, 3, [0, 0]);
    if (numbers instanceof Operand) return numbers;
    const [r, payment, present, future] = [0, 1, 2, 3].map(i => BigReal.of(elementAt(numbers, i))) as [BigReal, BigReal, BigReal, BigReal]; // oxlint-disable-line typescript/no-unsafe-type-assertion -- four indices, four numbers
    const growth = one.plus(r);
    if (growth.sign <= 0) return call.evaluator.refuse();
    const total = present.plus(future);
    if (r.sign === 0) return payment.sign === 0 ? call.evaluator.refuse() : numberResult(total.dividedBy(payment, p).negated().toDouble());
    const paid = elementAt(numbers, 4) === 0 ? payment : payment.times(growth, 2 * p);
    const divisor = paid.plus(present.times(r, 2 * p));
    if (divisor.sign === 0) return call.evaluator.refuse();
    const ratioLessOne = total.times(r, p).dividedBy(divisor, p).negated();
    if (one.plus(ratioLessOne).sign <= 0) return outside();
    return numberResult(ln1p(ratioLessOne, p).dividedBy(ln1p(r, p), p).toDouble());
}

// ---- Rates of growth ---------------------------------------------------------------------------------------------

/** PDURATION: the periods a value takes to grow to another; an argument of 0 or below is `#NUM!`. */
export function pDuration(call: FunctionCall): Operand {
    const numbers = plainNumbers(call, 3);
    if (numbers instanceof Operand) return numbers;
    const [r, present, future] = [elementAt(numbers, 0), elementAt(numbers, 1), elementAt(numbers, 2)];
    if (r <= 0 || present <= 0 || future <= 0) return outside();
    return numberResult(ln(BigReal.of(future).dividedBy(BigReal.of(present), p), p).dividedBy(ln1p(BigReal.of(r), p), p).toDouble());
}

/** RRI: the rate per period at which a value grows to another. Refused: values not above 0. */
export function rri(call: FunctionCall): Operand {
    const numbers = plainNumbers(call, 3);
    if (numbers instanceof Operand) return numbers;
    const [periods, present, future] = [elementAt(numbers, 0), elementAt(numbers, 1), elementAt(numbers, 2)];
    if (periods <= 0) return outside();
    if (present <= 0 || future <= 0) return call.evaluator.refuse();
    const grown = BigReal.of(future).minus(BigReal.of(present)).dividedBy(BigReal.of(present), p);
    return money(call, growthLessOne(grown, one.dividedBy(BigReal.of(periods), p)));
}

/** The rate and the periods a year of EFFECT and NOMINAL, the periods cut down to a whole number. */
function yearly(call: FunctionCall): { given: BigReal; periods: BigReal } | Operand {
    const numbers = plainNumbers(call, 2);
    if (numbers instanceof Operand) return numbers;
    const periods = Math.trunc(elementAt(numbers, 1));
    if (elementAt(numbers, 0) <= 0 || periods < 1) return outside();
    return { given: BigReal.of(elementAt(numbers, 0)), periods: BigReal.of(periods) };
}

/** EFFECT: (1 + rate / n)^n - 1. */
export function effect(call: FunctionCall): Operand {
    const read = yearly(call);
    return read instanceof Operand ? read : money(call, growthLessOne(read.given.dividedBy(read.periods, p), read.periods));
}

/** NOMINAL: n ((1 + rate)^(1/n) - 1). */
export function nominal(call: FunctionCall): Operand {
    const read = yearly(call);
    return read instanceof Operand ? read : money(call, growthLessOne(read.given, one.dividedBy(read.periods, p))?.times(read.periods, p));
}

// ---- Prices in fractions -----------------------------------------------------------------------------------------

/** A decimal's shortest digits as an exact number: 1.02 is 102/100, not the double nearest it. */
function asWritten(number: number): BigReal {
    const [digits = '', exponent = '0'] = Math.abs(number).toExponential().split('e');
    const [whole = '', part = ''] = digits.split('.');
    const scale = Number(exponent) - part.length;
    const value = BigReal.whole(BigInt(whole + part));
    const power = BigReal.whole(10n ** BigInt(Math.abs(scale)));
    return scale < 0 ? value.dividedBy(power, p) : value.times(power, p);
}

/** The whole part of a price, the rest as it is written, and the denominator with the power of ten its digits take. */
function fractional(call: FunctionCall): { sign: number; whole: BigReal; rest: BigReal; fraction: BigReal; places: BigReal } | Operand {
    const numbers = plainNumbers(call, 2);
    if (numbers instanceof Operand) return numbers;
    const price = elementAt(numbers, 0);
    const fraction = Math.trunc(elementAt(numbers, 1));
    if (elementAt(numbers, 1) < 0) return outside();
    if (fraction === 0) return Operand.ofError('#DIV/0!');
    if (Math.abs(price) > Number.MAX_SAFE_INTEGER || fraction > Number.MAX_SAFE_INTEGER) return call.evaluator.refuse();
    const whole = BigReal.of(Math.trunc(Math.abs(price)));
    const places = BigReal.whole(10n ** BigInt(fraction === 1 ? 0 : String(fraction - 1).length));
    return { sign: Math.sign(price), whole, rest: asWritten(price).minus(whole), fraction: BigReal.of(fraction), places };
}

function signed(sign: number, value: BigReal): Operand {
    return numberResult(sign < 0 ? -value.toDouble() : value.toDouble());
}

/** DOLLARDE: 1.02 in sixteenths, 1 and 2/16, as 1.125. A denominator below 0 is `#NUM!`, and one below 1 `#DIV/0!`. */
export function dollarDe(call: FunctionCall): Operand {
    const read = fractional(call);
    return read instanceof Operand ? read : signed(read.sign, read.whole.plus(read.rest.times(read.places, p).dividedBy(read.fraction, p)));
}

/** DOLLARFR: 1.125 in sixteenths as 1.02. */
export function dollarFr(call: FunctionCall): Operand {
    const read = fractional(call);
    return read instanceof Operand ? read : signed(read.sign, read.whole.plus(read.rest.times(read.fraction, p).dividedBy(read.places, p)));
}
