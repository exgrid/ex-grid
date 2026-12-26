// The functions of bonds, bills and other securities (C#'s Functions.Securities.cs; ADR-0844), each answer the exact one
// of Microsoft's formula, rounded once. `basis` counts days as YEARFRAC's does. Where a page's words and its formula
// count a coupon's period differently, the function answers only where the counts agree.
import { dateFromSerial, daysInMonth, serialFromDate } from '../../date-serial';
import { elementAt } from '../../must';
import { BigReal, exp, ln1p } from '../big-real';
import { moneyBits, rateOf, type Flow } from '../cash-flows';
import type { FunctionCall } from '../function-definition';
import { Operand } from '../operand';
import { workdayDate, yearFraction } from './dates';
import { money, plainNumbers } from './loans';
import { numberResult, scalarArgument } from './shared';
import { flagOr } from './whole-numbers';

const p = moneyBits;
const one = BigReal.one;
const hundred = BigReal.whole(100);
const outside = (): Operand => Operand.ofError('#NUM!');

/** The most coupons a price is summed over; past it, a thousand years of quarters, it is refused. */
const mostCoupons = 4000;

/** 1 March 1900: before it a serial is not the day it names (day 60 never was), and no coupon is counted. */
const firstTrueDay = 61;

const ratio = (a: BigReal, b: BigReal): BigReal => a.dividedBy(b, p);
const times = (a: BigReal, b: BigReal): BigReal => a.times(b, p);

// ---- Arguments ---------------------------------------------------------------------------------------------------

/**
 * The first `dates` arguments as whole days and the rest as numbers, those left out as `fallbacks` say. A date below 0
 * or past the year 9999 is refused: the pages call it `#VALUE!`, and Excel's other functions of dates `#NUM!`.
 */
function terms(call: FunctionCall, dates: number, required: number, fallbacks: readonly number[]): readonly number[] | Operand {
    const days: number[] = [];
    for (let i = 0; i < dates; i++) {
        const value = scalarArgument(call, i);
        if (value instanceof Operand) return value;
        const day = workdayDate(call, i);
        if (typeof day === 'number') days.push(day);
        else return day.scalar?.isError === true && day.scalar.error === '#NUM!' ? call.evaluator.refuse() : day;
    }
    const numbers = plainNumbers(call, required, fallbacks);
    return numbers instanceof Operand ? numbers : [...days, ...numbers.slice(dates)];
}

const isBasis = (basis: number): boolean => basis >= 0 && basis <= 4;
const isFrequency = (frequency: number): boolean => frequency === 1 || frequency === 2 || frequency === 4;

/** The days from one day to a later one, as `basis` counts them. */
const count = (start: number, end: number, basis: number): number => yearFraction(start, end, basis).days;

// ---- Coupons -----------------------------------------------------------------------------------------------------

function isMonthEnd(serial: number): boolean {
    const { year, month, day } = dateFromSerial(serial);
    return day === daysInMonth(year, month);
}

/** The day `months` after `serial`, a last of the month where `atEnd`, or `undefined` outside the calendar. */
function monthsFrom(serial: number, months: number, atEnd: boolean): number | undefined {
    const { year, month, day } = dateFromSerial(serial);
    const index = year * 12 + month - 1 + months;
    const [to, at] = [Math.floor(index / 12), index % 12 + 1];
    const last = daysInMonth(to, at);
    const found = serialFromDate(to, at, atEnd ? last : Math.min(day, last));
    return found !== undefined && found >= firstTrueDay ? found : undefined;
}

interface Coupons {
    /** The coupons after the settlement, the one at the maturity among them. */
    readonly left: number;
    readonly previous: number;
    readonly next: number;
}

/** The coupons around the settlement, counted back from the maturity; a maturity at a month's end has them at month ends. */
function coupons(settlement: number, maturity: number, frequency: number): Coupons | undefined {
    const atEnd = isMonthEnd(maturity);
    const step = 12 / frequency;
    const [from, to] = [dateFromSerial(settlement), dateFromSerial(maturity)];
    let left = Math.max(1, Math.floor(((to.year - from.year) * 12 + to.month - from.month) / step) - 1);
    let next = monthsFrom(maturity, -step * (left - 1), atEnd);
    for (;;) {
        const previous = monthsFrom(maturity, -step * left, atEnd);
        if (previous === undefined || next === undefined) return undefined;
        if (previous <= settlement) return { left, previous, next };
        next = previous;
        left++;
    }
}

/** The days a coupon's period holds: its own under basis 1, and otherwise a year's part. */
function periodLength(previous: number, next: number, frequency: number, basis: number): number {
    return basis === 1 ? next - previous : (basis === 3 ? 365 : 360) / frequency;
}

/** The settlement, the maturity, the frequency and the basis of a COUP function, and its coupons. */
function couponTerms(call: FunctionCall): { readonly settlement: number; readonly frequency: number; readonly basis: number; readonly found: Coupons } | Operand {
    const given = terms(call, 2, 3, [0]);
    if (given instanceof Operand) return given;
    const [settlement, maturity] = [elementAt(given, 0), elementAt(given, 1)];
    const [frequency, basis] = [Math.trunc(elementAt(given, 2)), Math.trunc(elementAt(given, 3))];
    if (!isFrequency(frequency) || !isBasis(basis) || settlement >= maturity) return outside();
    const found = coupons(settlement, maturity, frequency);
    return found === undefined ? call.evaluator.refuse() : { settlement, frequency, basis, found };
}

/** COUPNUM: the coupons from the settlement to the maturity. */
export function coupNum(call: FunctionCall): Operand {
    const given = couponTerms(call);
    return given instanceof Operand ? given : numberResult(given.found.left);
}

/** COUPPCD: the last coupon's day up to the settlement. */
export function coupPcd(call: FunctionCall): Operand {
    const given = couponTerms(call);
    return given instanceof Operand ? given : numberResult(given.found.previous);
}

/** COUPNCD: the first coupon's day after the settlement. */
export function coupNcd(call: FunctionCall): Operand {
    const given = couponTerms(call);
    return given instanceof Operand ? given : numberResult(given.found.next);
}

/** COUPDAYS: the days of the coupon's period that holds the settlement. */
export function coupDays(call: FunctionCall): Operand {
    const given = couponTerms(call);
    return given instanceof Operand ? given : numberResult(periodLength(given.found.previous, given.found.next, given.frequency, given.basis));
}

/** COUPDAYBS: the days from the start of the coupon's period to the settlement. */
export function coupDayBs(call: FunctionCall): Operand {
    const given = couponTerms(call);
    return given instanceof Operand ? given : numberResult(count(given.found.previous, given.settlement, given.basis));
}

/**
 * COUPDAYSNC: the days from the settlement to the next coupon. Where months have 30 days, the count to it and what is
 * left of the period can part at a month's end, and then it is refused.
 */
export function coupDaysNc(call: FunctionCall): Operand {
    const given = couponTerms(call);
    if (given instanceof Operand) return given;
    const { settlement, frequency, basis, found } = given;
    const days = count(settlement, found.next, basis);
    if ((basis === 0 || basis === 4) && days !== periodLength(found.previous, found.next, frequency, basis) - count(found.previous, settlement, basis)) return call.evaluator.refuse();
    return numberResult(days);
}

// ---- Bonds with even periods -------------------------------------------------------------------------------------

/** Where a settlement stands in its coupon's period of `length` days: `gone` before it and `ahead` after it. */
interface Standing {
    readonly left: number;
    readonly gone: number;
    readonly ahead: number;
    readonly length: number;
}

/** The standing, or `undefined` where the days to the next coupon are not what the period leaves. */
function standing(settlement: number, maturity: number, frequency: number, basis: number): Standing | undefined {
    const found = coupons(settlement, maturity, frequency);
    if (found === undefined || found.left > mostCoupons) return undefined;
    const length = periodLength(found.previous, found.next, frequency, basis);
    const gone = count(found.previous, settlement, basis);
    const ahead = count(settlement, found.next, basis);
    return ahead > 0 && gone + ahead === length ? { left: found.left, gone, ahead, length } : undefined;
}

interface Bond {
    /** What each coupon pays per 100 of face value. */
    readonly coupon: BigReal;
    /** The yield or the price. */
    readonly quoted: number;
    readonly redemption: BigReal;
    readonly frequency: number;
    readonly basis: number;
}

function bondOf(rate: number, quoted: number, redemption: number, frequency: number, basis: number): Bond {
    return { coupon: ratio(times(BigReal.of(rate), hundred), BigReal.whole(frequency)), quoted, redemption: BigReal.of(redemption), frequency, basis };
}

/** What a payment `at` coupon periods ahead is worth now, with `growth` less one a period. */
function discount(growthLessOne: BigReal, at: BigReal): BigReal | undefined {
    const logarithm = times(ln1p(growthLessOne, p), at);
    return logarithm.top > 18 ? undefined : exp(logarithm.negated(), p);
}

/** The coupons and the redemption, `n` periods from the first to the last, worth `first` at the first. */
function worthOfCoupons(bond: Bond, perPeriod: BigReal, first: BigReal, n: number): BigReal {
    const step = ratio(one, one.plus(perPeriod));
    let factor = first;
    let sum = BigReal.zero;
    for (let k = 0; k < n; k++) {
        if (k > 0) factor = times(factor, step);
        sum = sum.plus(factor);
    }
    return times(bond.coupon, sum).plus(times(bond.redemption, factor));
}

/** The seven arguments PRICE and YIELD share, or what they answer without a price. */
function evenBond(call: FunctionCall, lowest: (quoted: number) => boolean): { readonly bond: Bond; readonly at: Standing } | Operand {
    const given = terms(call, 2, 6, [0]);
    if (given instanceof Operand) return given;
    const [settlement, maturity, rate, quoted, redemption] = [elementAt(given, 0), elementAt(given, 1), elementAt(given, 2), elementAt(given, 3), elementAt(given, 4)];
    const [frequency, basis] = [Math.trunc(elementAt(given, 5)), Math.trunc(elementAt(given, 6))];
    if (rate < 0 || !lowest(quoted) || redemption <= 0 || !isFrequency(frequency) || !isBasis(basis) || settlement >= maturity) return outside();
    const at = standing(settlement, maturity, frequency, basis);
    return at === undefined ? call.evaluator.refuse() : { bond: bondOf(rate, quoted, redemption, frequency, basis), at };
}

/** PRICE: what the coupons and the redemption are worth at the yield, less the interest accrued. The last period bears simple interest. */
export function price(call: FunctionCall): Operand {
    const given = evenBond(call, quoted => quoted >= 0);
    if (given instanceof Operand) return given;
    const { bond, at } = given;
    const perPeriod = ratio(BigReal.of(bond.quoted), BigReal.whole(bond.frequency));
    const ahead = ratio(BigReal.whole(at.ahead), BigReal.of(at.length));
    const accrued = ratio(times(bond.coupon, BigReal.whole(at.gone)), BigReal.of(at.length));
    if (at.left === 1) return money(call, ratio(bond.redemption.plus(bond.coupon), one.plus(times(perPeriod, ahead))).minus(accrued));
    const first = discount(perPeriod, ahead);
    return money(call, first === undefined ? undefined : worthOfCoupons(bond, perPeriod, first, at.left).minus(accrued));
}

/** YIELD: the yield at which PRICE is the price. The payments change sign once, so there is one, and it may be below 0. */
export function yieldOf(call: FunctionCall): Operand {
    const given = evenBond(call, quoted => quoted > 0);
    if (given instanceof Operand) return given;
    const { bond, at } = given;
    const paid = BigReal.of(bond.quoted).plus(ratio(times(bond.coupon, BigReal.whole(at.gone)), BigReal.of(at.length)));
    const frequency = BigReal.whole(bond.frequency);
    if (at.left === 1) {
        const gain = ratio(bond.redemption.plus(bond.coupon).minus(paid), paid);
        return money(call, ratio(times(times(gain, frequency), BigReal.of(at.length)), BigReal.whole(at.ahead)));
    }
    // Quarters of a day, since a quarter of 365 days ends in one.
    const flows: Flow[] = [{ amount: paid.negated(), at: 0 }];
    for (let k = 0; k < at.left; k++) flows.push({ amount: k === at.left - 1 ? bond.coupon.plus(bond.redemption) : bond.coupon, at: 4 * (k * at.length + at.ahead) });
    const found = rateOf(flows, 4 * at.length);
    return money(call, found instanceof BigReal ? times(found, frequency) : undefined);
}

/** DURATION's Macaulay duration in years, and what a period's yield multiplies it by for MDURATION. */
function macaulay(call: FunctionCall, modified: boolean): Operand {
    const given = terms(call, 2, 5, [0]);
    if (given instanceof Operand) return given;
    const [settlement, maturity, rate, quoted] = [elementAt(given, 0), elementAt(given, 1), elementAt(given, 2), elementAt(given, 3)];
    const [frequency, basis] = [Math.trunc(elementAt(given, 4)), Math.trunc(elementAt(given, 5))];
    if (rate < 0 || quoted < 0 || !isFrequency(frequency) || !isBasis(basis) || settlement >= maturity) return outside();
    const at = standing(settlement, maturity, frequency, basis);
    if (at === undefined) return call.evaluator.refuse();
    const { coupon } = bondOf(rate, quoted, 100, frequency, basis);
    const perPeriod = ratio(BigReal.of(quoted), BigReal.whole(frequency));
    const step = ratio(one, one.plus(perPeriod));
    const ahead = ratio(BigReal.whole(at.ahead), BigReal.of(at.length));
    let worth = BigReal.zero;
    let weighed = BigReal.zero;
    // From the first coupon's day, whose own discount divides out.
    let factor = one;
    for (let k = 0; k < at.left; k++) {
        if (k > 0) factor = times(factor, step);
        const paid = times(factor, k === at.left - 1 ? coupon.plus(hundred) : coupon);
        worth = worth.plus(paid);
        weighed = weighed.plus(times(paid, ahead.plus(BigReal.whole(k))));
    }
    if (worth.sign === 0) return call.evaluator.refuse();
    const years = ratio(ratio(weighed, worth), BigReal.whole(frequency));
    return money(call, modified ? times(years, step) : years);
}

/** DURATION: the years to the payments, each weighed by what it is worth. */
export const duration = (call: FunctionCall): Operand => macaulay(call, false);

/** MDURATION: DURATION over 1 and the yield of a period. */
export const mDuration = (call: FunctionCall): Operand => macaulay(call, true);

// ---- Bonds with an odd first or last period ----------------------------------------------------------------------

/** An odd period in even ones: its days, those gone at the settlement and those ahead, each over its even period's. */
interface OddPeriod {
    readonly days: BigReal;
    readonly gone: BigReal;
    readonly ahead: BigReal;
    /** The whole even periods from the settlement's to the end. */
    readonly whole: number;
    /** The settlement's own even period, and the days of it that are ahead. */
    readonly length: number;
    readonly rest: number;
}

/**
 * The odd period from `start` to `end`, cut into even ones at the days `edge` gives, which run from `end` back or from
 * `start` on. `undefined` where a whole period's days are not an even period's, where the settlement's two parts do not
 * make up its period, or where the calendar ends.
 */
function oddPeriod(start: number, end: number, settlement: number, frequency: number, basis: number, back: boolean, atEnd: boolean): OddPeriod | undefined {
    const step = 12 / frequency;
    let [days, gone, ahead] = [BigReal.zero, BigReal.zero, BigReal.zero];
    let [whole, length, rest] = [0, 0, 0];
    for (let k = 0; k < mostCoupons; k++) {
        const near = back ? monthsFrom(end, -step * k, atEnd && k > 0) : monthsFrom(start, step * k, atEnd && k > 0);
        const far = back ? monthsFrom(end, -step * (k + 1), atEnd) : monthsFrom(start, step * (k + 1), atEnd);
        if (near === undefined || far === undefined) return undefined;
        const [previous, next] = back ? [far, near] : [near, far];
        const even = periodLength(previous, next, frequency, basis);
        const [from, to] = [Math.max(previous, start), Math.min(next, end)];
        const all = count(from, to, basis);
        if (from === previous && to === next && all !== even) return undefined;
        const share = (part: number): BigReal => ratio(BigReal.whole(part), BigReal.of(even));
        days = days.plus(share(all));
        if (settlement >= to) gone = gone.plus(share(all));
        else if (settlement < from) ahead = ahead.plus(share(all));
        else {
            const [before, after] = [count(from, settlement, basis), count(settlement, to, basis)];
            if (before + after !== all || after <= 0) return undefined;
            gone = gone.plus(share(before));
            ahead = ahead.plus(share(after));
            [whole, length, rest] = [k, even, after];
        }
        if (back ? previous <= start : next >= end) return { days, gone, ahead, whole, length, rest };
    }
    return undefined;
}

/** The odd period, refused where an anchor at a month's end leaves two readings of the even periods that part. */
function agreedOddPeriod(start: number, end: number, settlement: number, frequency: number, basis: number, back: boolean): OddPeriod | undefined {
    const plain = oddPeriod(start, end, settlement, frequency, basis, back, false);
    if (plain === undefined || !isMonthEnd(back ? end : start)) return plain;
    const atEnds = oddPeriod(start, end, settlement, frequency, basis, back, true);
    const agree = atEnds !== undefined && plain.days.compare(atEnds.days) === 0 && plain.gone.compare(atEnds.gone) === 0 && plain.ahead.compare(atEnds.ahead) === 0
        && plain.whole === atEnds.whole && plain.length === atEnds.length && plain.rest === atEnds.rest;
    return agree ? plain : undefined;
}

/** A bond whose first period is odd: the first period, and the even ones from its coupon to the maturity. */
function oddFirst(call: FunctionCall, lowest: (quoted: number) => boolean): { readonly bond: Bond; readonly first: OddPeriod; readonly after: number } | Operand {
    const given = terms(call, 4, 8, [0]);
    if (given instanceof Operand) return given;
    const [settlement, maturity, issue, firstCoupon] = [elementAt(given, 0), elementAt(given, 1), elementAt(given, 2), elementAt(given, 3)];
    const [rate, quoted, redemption] = [elementAt(given, 4), elementAt(given, 5), elementAt(given, 6)];
    const [frequency, basis] = [Math.trunc(elementAt(given, 7)), Math.trunc(elementAt(given, 8))];
    if (rate < 0 || !lowest(quoted) || !isFrequency(frequency) || !isBasis(basis) || maturity <= firstCoupon || firstCoupon <= settlement || settlement <= issue) return outside();
    if (redemption <= 0) return call.evaluator.refuse();
    // The first coupon is one of the maturity's.
    const later = coupons(firstCoupon, maturity, frequency);
    if (later === undefined || later.previous !== firstCoupon || later.left > mostCoupons) return call.evaluator.refuse();
    const first = agreedOddPeriod(issue, firstCoupon, settlement, frequency, basis, true);
    return first === undefined ? call.evaluator.refuse() : { bond: bondOf(rate, quoted, redemption, frequency, basis), first, after: later.left };
}

/** ODDFPRICE: PRICE with a first coupon for the odd period's days. */
export function oddFPrice(call: FunctionCall): Operand {
    const given = oddFirst(call, quoted => quoted >= 0);
    if (given instanceof Operand) return given;
    const { bond, first, after } = given;
    const perPeriod = ratio(BigReal.of(bond.quoted), BigReal.whole(bond.frequency));
    const factor = discount(perPeriod, BigReal.whole(first.whole).plus(ratio(BigReal.whole(first.rest), BigReal.of(first.length))));
    if (factor === undefined) return call.evaluator.refuse();
    const later = worthOfCoupons(bond, perPeriod, ratio(factor, one.plus(perPeriod)), after);
    return money(call, times(times(bond.coupon, first.days), factor).plus(later).minus(times(bond.coupon, first.gone)));
}

/** ODDFYIELD: the yield at which ODDFPRICE is the price. */
export function oddFYield(call: FunctionCall): Operand {
    const given = oddFirst(call, quoted => quoted > 0);
    if (given instanceof Operand) return given;
    const { bond, first, after } = given;
    const paid = BigReal.of(bond.quoted).plus(times(bond.coupon, first.gone));
    const start = first.whole * first.length + first.rest;
    const flows: Flow[] = [{ amount: paid.negated(), at: 0 }, { amount: times(bond.coupon, first.days), at: 4 * start }];
    for (let k = 1; k <= after; k++) flows.push({ amount: k === after ? bond.coupon.plus(bond.redemption) : bond.coupon, at: 4 * (start + k * first.length) });
    const found = rateOf(flows, 4 * first.length);
    return money(call, found instanceof BigReal ? times(found, BigReal.whole(bond.frequency)) : undefined);
}

/** A bond whose last period is odd. */
function oddLast(call: FunctionCall, lowest: (quoted: number) => boolean): { readonly bond: Bond; readonly last: OddPeriod } | Operand {
    const given = terms(call, 3, 7, [0]);
    if (given instanceof Operand) return given;
    const [settlement, maturity, lastInterest] = [elementAt(given, 0), elementAt(given, 1), elementAt(given, 2)];
    const [rate, quoted, redemption] = [elementAt(given, 3), elementAt(given, 4), elementAt(given, 5)];
    const [frequency, basis] = [Math.trunc(elementAt(given, 6)), Math.trunc(elementAt(given, 7))];
    if (rate < 0 || !lowest(quoted) || !isFrequency(frequency) || !isBasis(basis) || maturity <= settlement || settlement <= lastInterest) return outside();
    if (redemption <= 0) return call.evaluator.refuse();
    const last = agreedOddPeriod(lastInterest, maturity, settlement, frequency, basis, false);
    return last === undefined ? call.evaluator.refuse() : { bond: bondOf(rate, quoted, redemption, frequency, basis), last };
}

/** ODDLPRICE: the redemption and the odd period's interest, discounted by simple interest, less the interest accrued. */
export function oddLPrice(call: FunctionCall): Operand {
    const given = oddLast(call, quoted => quoted >= 0);
    if (given instanceof Operand) return given;
    const { bond, last } = given;
    const growth = one.plus(ratio(times(last.ahead, BigReal.of(bond.quoted)), BigReal.whole(bond.frequency)));
    return money(call, ratio(bond.redemption.plus(times(last.days, bond.coupon)), growth).minus(times(last.gone, bond.coupon)));
}

/** ODDLYIELD: the yield at which ODDLPRICE is the price. */
export function oddLYield(call: FunctionCall): Operand {
    const given = oddLast(call, quoted => quoted > 0);
    if (given instanceof Operand) return given;
    const { bond, last } = given;
    const paid = BigReal.of(bond.quoted).plus(times(last.gone, bond.coupon));
    const gain = ratio(bond.redemption.plus(times(last.days, bond.coupon)).minus(paid), paid);
    return money(call, ratio(times(gain, BigReal.whole(bond.frequency)), last.ahead));
}

// ---- Interest accrued --------------------------------------------------------------------------------------------

/**
 * ACCRINT: the interest from the issue to a settlement not after the first interest date, over the coupon's periods the
 * time touches. Refused: a settlement after the first interest date, and `calc_method` FALSE where the issue is before
 * the settlement's own period, for which the page's words name no days.
 */
export function accrInt(call: FunctionCall): Operand {
    const given = terms(call, 3, 6, [0]);
    if (given instanceof Operand) return given;
    const fromIssue = flagOr(call, 7, true);
    if (fromIssue instanceof Operand) return fromIssue;
    const [issue, firstInterest, settlement, rate] = [elementAt(given, 0), elementAt(given, 1), elementAt(given, 2), elementAt(given, 3)];
    const par = call.operand(4).kind === 'missing' ? 1000 : elementAt(given, 4);
    const [frequency, basis] = [Math.trunc(elementAt(given, 5)), Math.trunc(elementAt(given, 6))];
    if (rate <= 0 || par <= 0 || !isFrequency(frequency) || !isBasis(basis) || issue >= settlement) return outside();
    if (settlement > firstInterest) return call.evaluator.refuse();
    const period = agreedOddPeriod(issue, firstInterest, settlement, frequency, basis, true);
    if (period === undefined) return call.evaluator.refuse();
    if (!fromIssue) {
        const own = monthsFrom(firstInterest, -12 / frequency * (period.whole + 1), isMonthEnd(firstInterest));
        if (own === undefined || issue < own) return call.evaluator.refuse();
    }
    return money(call, ratio(times(times(BigReal.of(par), BigReal.of(rate)), period.gone), BigReal.whole(frequency)));
}

/** The part of a year between two days under a basis, or `undefined` where it has no days. */
function partOfYear(start: number, end: number, basis: number): BigReal | undefined {
    const { days, year } = yearFraction(start, end, basis);
    return days > 0 ? ratio(BigReal.whole(days), BigReal.of(year)) : undefined;
}

/** ACCRINTM: the interest from the issue to the settlement, all paid at the maturity. */
export function accrIntM(call: FunctionCall): Operand {
    const given = terms(call, 2, 4, [0]);
    if (given instanceof Operand) return given;
    const [issue, settlement, rate, par, basis] = [elementAt(given, 0), elementAt(given, 1), elementAt(given, 2), elementAt(given, 3), Math.trunc(elementAt(given, 4))];
    if (rate <= 0 || par <= 0 || !isBasis(basis) || issue >= settlement) return outside();
    const { days, year } = yearFraction(issue, settlement, basis);
    return money(call, ratio(times(times(BigReal.of(par), BigReal.of(rate)), BigReal.whole(days)), BigReal.of(year)));
}

// ---- Securities at a discount ------------------------------------------------------------------------------------

/** DISC, INTRATE, PRICEDISC, RECEIVED and YIELDDISC: two amounts and the part of a year from settlement to maturity. */
function discounted(call: FunctionCall, answer: (first: BigReal, second: BigReal, part: BigReal) => BigReal | undefined): Operand {
    const given = terms(call, 2, 4, [0]);
    if (given instanceof Operand) return given;
    const [settlement, maturity, first, second, basis] = [elementAt(given, 0), elementAt(given, 1), elementAt(given, 2), elementAt(given, 3), Math.trunc(elementAt(given, 4))];
    if (first <= 0 || second <= 0 || !isBasis(basis) || settlement >= maturity) return outside();
    const part = partOfYear(settlement, maturity, basis);
    return money(call, part === undefined ? undefined : answer(BigReal.of(first), BigReal.of(second), part));
}

/** DISC: the discount rate, (redemption - pr) / redemption over the part of a year. */
export const disc = (call: FunctionCall): Operand => discounted(call, (pr, redemption, part) => ratio(ratio(redemption.minus(pr), redemption), part));

/** INTRATE: (redemption - investment) / investment over the part of a year. */
export const intRate = (call: FunctionCall): Operand => discounted(call, (investment, redemption, part) => ratio(ratio(redemption.minus(investment), investment), part));

/** YIELDDISC: INTRATE of the price. */
export const yieldDisc = intRate;

/** PRICEDISC: the redemption less its discount. */
export const priceDisc = (call: FunctionCall): Operand => discounted(call, (rate, redemption, part) => redemption.minus(times(times(rate, redemption), part)));

/** RECEIVED: the investment over 1 less the discount, refused where nothing is left of the 1. */
export const received = (call: FunctionCall): Operand => discounted(call, (investment, rate, part) => {
    const left = one.minus(times(rate, part));
    return left.sign > 0 ? ratio(investment, left) : undefined;
});

/**
 * PRICEMAT and YIELDMAT: a security that pays its interest at the maturity. The page counts the days from issue to
 * maturity, from issue to settlement and from settlement to maturity over one year; where the basis gives them years of
 * different lengths, or days that do not add up, they are refused.
 */
function atMaturity(call: FunctionCall, isPrice: boolean): Operand {
    const given = terms(call, 3, 5, [0]);
    if (given instanceof Operand) return given;
    const [settlement, maturity, issue] = [elementAt(given, 0), elementAt(given, 1), elementAt(given, 2)];
    const [rate, quoted, basis] = [elementAt(given, 3), elementAt(given, 4), Math.trunc(elementAt(given, 5))];
    if (rate < 0 || quoted < 0 || (!isPrice && quoted === 0) || !isBasis(basis) || settlement >= maturity) return outside();
    if (issue >= settlement) return call.evaluator.refuse();
    const [all, before, after] = [yearFraction(issue, maturity, basis), yearFraction(issue, settlement, basis), yearFraction(settlement, maturity, basis)];
    if (all.year !== before.year || all.year !== after.year || before.days + after.days !== all.days || after.days <= 0) return call.evaluator.refuse();
    const year = BigReal.of(all.year);
    const interest = times(BigReal.of(rate), hundred);
    const [paid, accrued, ahead] = [times(interest, ratio(BigReal.whole(all.days), year)), times(interest, ratio(BigReal.whole(before.days), year)), ratio(BigReal.whole(after.days), year)];
    const end = hundred.plus(paid);
    if (isPrice) return money(call, ratio(end, one.plus(times(ahead, BigReal.of(quoted)))).minus(accrued));
    const cost = BigReal.of(quoted).plus(accrued);
    return money(call, ratio(ratio(end.minus(cost), cost), ahead));
}

export const priceMat = (call: FunctionCall): Operand => atMaturity(call, true);
export const yieldMat = (call: FunctionCall): Operand => atMaturity(call, false);

// ---- Treasury bills ----------------------------------------------------------------------------------------------

/** The days of a Treasury bill and its number, `#NUM!` past a calendar year; a bill of no days is refused. */
function bill(call: FunctionCall, answer: (quoted: BigReal, days: number) => BigReal | undefined, noDaysIsOutside = false): Operand {
    const given = terms(call, 2, 3, []);
    if (given instanceof Operand) return given;
    const [settlement, maturity, quoted] = [elementAt(given, 0), elementAt(given, 1), elementAt(given, 2)];
    if (quoted <= 0 || settlement > maturity || (noDaysIsOutside && settlement === maturity)) return outside();
    if (settlement < firstTrueDay || settlement === maturity) return call.evaluator.refuse();
    const yearOn = monthsFrom(settlement, 12, false);
    if (yearOn !== undefined && maturity > yearOn) return outside();
    return money(call, answer(BigReal.of(quoted), maturity - settlement));
}

const bankYear = BigReal.whole(360);

/**
 * TBILLEQ: 365 rate / (360 - rate days), the page's formula. A bond's yield compounds after half a year, which the
 * formula does not, so more than 182 days are refused until Excel is asked.
 */
export const tBillEq = (call: FunctionCall): Operand => bill(call, (rate, days) => {
    const left = bankYear.minus(times(rate, BigReal.whole(days)));
    return days > 182 || left.sign <= 0 ? undefined : ratio(times(BigReal.whole(365), rate), left);
});

/** TBILLPRICE: 100 (1 - discount days / 360), refused where nothing is left. */
export const tBillPrice = (call: FunctionCall): Operand => bill(call, (rate, days) => {
    const left = one.minus(ratio(times(rate, BigReal.whole(days)), bankYear));
    return left.sign > 0 ? times(hundred, left) : undefined;
});

/** TBILLYIELD: (100 - pr) / pr times 360 / days. */
export const tBillYield = (call: FunctionCall): Operand => bill(call, (paid, days) => ratio(times(ratio(hundred.minus(paid), paid), bankYear), BigReal.whole(days)), true);
