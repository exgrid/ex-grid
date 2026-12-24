// The functions of depreciation (C#'s Functions.Depreciation.cs; ADR-0844), each answer the exact one rounded once.
import { dateFromSerial } from '../../date-serial';
import { elementAt } from '../../must';
import { BigReal, exp, ln } from '../big-real';
import { moneyBits, raised } from '../cash-flows';
import type { FunctionCall } from '../function-definition';
import { Operand } from '../operand';
import { workdayDate, yearFraction } from './dates';
import { money, plainNumbers } from './loans';
import { numberResult } from './shared';
import { flagOr } from './whole-numbers';

const p = moneyBits;
const one = BigReal.one;
const outside = (): Operand => Operand.ofError('#NUM!');

/** The most periods VDB steps through before it turns to straight-line depreciation; past it, it is refused. */
const mostPeriods = 20_000;

/** SLN: (cost - salvage) / life. */
export function sln(call: FunctionCall): Operand {
    const numbers = plainNumbers(call, 3);
    if (numbers instanceof Operand) return numbers;
    const [cost, salvage, life] = [elementAt(numbers, 0), elementAt(numbers, 1), elementAt(numbers, 2)];
    if (life === 0) return Operand.ofError('#DIV/0!');
    return numberResult(BigReal.of(cost).minus(BigReal.of(salvage)).dividedBy(BigReal.of(life), p).toDouble());
}

/** SYD: (cost - salvage) (life - per + 1) 2 / (life (life + 1)). `per` past `life` is `#NUM!`. Refused: a cost or salvage below 0, and a `per` below 1. */
export function syd(call: FunctionCall): Operand {
    const numbers = plainNumbers(call, 4);
    if (numbers instanceof Operand) return numbers;
    const [cost, salvage, life, period] = [elementAt(numbers, 0), elementAt(numbers, 1), elementAt(numbers, 2), elementAt(numbers, 3)];
    if (life <= 0 || period <= 0 || period > life) return outside();
    if (cost < 0 || salvage < 0 || period < 1) return call.evaluator.refuse();
    const years = BigReal.of(life);
    const left = years.minus(BigReal.of(period)).plus(one);
    return numberResult(BigReal.of(cost).minus(BigReal.of(salvage)).times(left, 2 * p).scaled(1).dividedBy(years.times(years.plus(one), 2 * p), p).toDouble());
}

/**
 * DB: a fixed share of what is left, 1 - (salvage / cost)^(1 / life) to three decimals, the first year for `month`
 * months and a year after the last for the rest of its twelve. Refused: parts of a period, a cost of 0, and a salvage
 * above the cost.
 */
export function db(call: FunctionCall): Operand {
    const numbers = plainNumbers(call, 4, [12]);
    if (numbers instanceof Operand) return numbers;
    const [cost, salvage, life, period] = [elementAt(numbers, 0), elementAt(numbers, 1), elementAt(numbers, 2), elementAt(numbers, 3)];
    const month = elementAt(numbers, 4);
    if (cost < 0 || salvage < 0 || life <= 0 || period <= 0 || month < 1 || month > 12) return outside();
    if (cost === 0 || salvage > cost || !Number.isSafeInteger(life) || !Number.isSafeInteger(period) || !Number.isInteger(month)) return call.evaluator.refuse();
    if (period > (month === 12 ? life : life + 1)) return outside();
    const value = BigReal.of(cost);
    const keeps = salvage === 0 ? BigReal.zero : exp(ln(BigReal.of(salvage).dividedBy(value, p), p).dividedBy(BigReal.whole(life), p), p);
    // Rounded half up to thousandths.
    const share = BigReal.whole(Math.floor(one.minus(keeps).times(BigReal.whole(1000), p).toDouble() + 0.5)).dividedBy(BigReal.whole(1000), p);
    const firstYear = BigReal.whole(month).dividedBy(BigReal.whole(12), p);
    const first = value.times(share, p).times(firstYear, p);
    if (period === 1) return numberResult(first.toDouble());
    const left = value.minus(first).times(raised(one.minus(share), period - 2), p);
    const taken = left.times(share, p);
    return numberResult((period > life ? taken.times(one.minus(firstYear), p) : taken).toDouble());
}

/** What a declining balance is worth after `periods` whole periods, and never below the salvage. */
function declined(cost: BigReal, salvage: BigReal, share: BigReal, periods: number): BigReal {
    const left = cost.times(raised(one.minus(share), periods), p);
    return left.compare(salvage) < 0 ? salvage : left;
}

/** `factor / life`, at most 1. */
function declining(factor: number, life: number): BigReal {
    return factor >= life ? one : BigReal.of(factor).dividedBy(BigReal.of(life), p);
}

/** DDB: `factor / life` of what is left, never below the salvage. Refused: a part of a period, and a salvage above the cost. */
export function ddb(call: FunctionCall): Operand {
    const numbers = plainNumbers(call, 4, [2]);
    if (numbers instanceof Operand) return numbers;
    const [cost, salvage, life, period] = [elementAt(numbers, 0), elementAt(numbers, 1), elementAt(numbers, 2), elementAt(numbers, 3)];
    const factor = elementAt(numbers, 4);
    if (cost < 0 || salvage < 0 || life <= 0 || period <= 0 || period > life || factor <= 0) return outside();
    if (salvage > cost || !Number.isSafeInteger(period)) return call.evaluator.refuse();
    const share = declining(factor, life);
    const [value, floor] = [BigReal.of(cost), BigReal.of(salvage)];
    return numberResult(declined(value, floor, share, period - 1).minus(declined(value, floor, share, period)).toDouble());
}

/**
 * VDB: the depreciation from one time to another by a declining balance, which turns to a straight line from the first
 * period where that is more, unless `no_switch`; the last period counts by its part. Refused: a start within a period,
 * a life that is no whole number, and a salvage above the cost.
 */
export function vdb(call: FunctionCall): Operand {
    const numbers = plainNumbers(call, 5, [2]);
    if (numbers instanceof Operand) return numbers;
    const straight = flagOr(call, 6, false);
    if (straight instanceof Operand) return straight;
    const [cost, salvage, life, start, end] = [0, 1, 2, 3, 4].map(i => elementAt(numbers, i)) as [number, number, number, number, number]; // oxlint-disable-line typescript/no-unsafe-type-assertion -- five indices, five numbers
    const factor = elementAt(numbers, 5);
    if (cost < 0 || salvage < 0 || life <= 0 || start < 0 || end < start || end > life || factor <= 0) return outside();
    if (salvage > cost || !Number.isSafeInteger(life) || !Number.isSafeInteger(start)) return call.evaluator.refuse();
    const share = declining(factor, life);
    const [value, floor] = [BigReal.of(cost), BigReal.of(salvage)];
    let turn = Infinity;
    if (!straight) {
        let left = value;
        for (let period = 0; period < end; period++) {
            const rest = left.minus(floor);
            if (rest.sign <= 0) break;
            const taken = left.times(share, p);
            // More by a straight line over the periods left.
            if (rest.compare(taken.times(BigReal.whole(life - period), p)) > 0) {
                turn = period;
                break;
            }
            if (period === mostPeriods) return call.evaluator.refuse();
            left = left.minus(taken).kept(p);
        }
    }
    const worthAfter = (periods: number): BigReal => {
        if (periods <= turn) return declined(value, floor, share, periods);
        const left = declined(value, floor, share, turn);
        return left.minus(left.minus(floor).times(BigReal.whole(periods - turn), p).dividedBy(BigReal.whole(life - turn), p));
    };
    const last = Math.floor(end);
    let taken = worthAfter(start).minus(worthAfter(last));
    if (end > last) taken = taken.plus(worthAfter(last).minus(worthAfter(last + 1)).times(BigReal.of(end).minus(BigReal.whole(last)), p));
    return numberResult(taken.toDouble());
}

interface French {
    readonly cost: BigReal;
    readonly salvage: BigReal;
    readonly period: number;
    readonly rate: number;
    /** The part of a year in the first period. */
    readonly part: BigReal;
}

/**
 * The arguments of AMORLINC and AMORDEGRC. A basis other than 0, 1, 3 and 4 is `#NUM!`. The page names no other failure,
 * so the rest is refused: amounts, periods or a rate out of their sense, a first period that is empty or longer than a
 * year, and under the actual basis one in two calendar years.
 */
function french(call: FunctionCall): French | Operand {
    const purchased = workdayDate(call, 1);
    if (purchased instanceof Operand) return purchased;
    const first = workdayDate(call, 2);
    if (first instanceof Operand) return first;
    const numbers = plainNumbers(call, 6, [0]);
    if (numbers instanceof Operand) return numbers;
    const [cost, salvage, period, rate] = [elementAt(numbers, 0), elementAt(numbers, 3), elementAt(numbers, 4), elementAt(numbers, 5)];
    const basis = Math.trunc(elementAt(numbers, 6));
    if (basis < 0 || basis > 4 || basis === 2) return outside();
    if (cost <= 0 || salvage < 0 || salvage > cost || rate <= 0 || !Number.isSafeInteger(period) || period < 0 || purchased >= first) return call.evaluator.refuse();
    if (basis === 1 && dateFromSerial(purchased).year !== dateFromSerial(first).year) return call.evaluator.refuse();
    const { days, year } = yearFraction(purchased, first, basis);
    if (days <= 0 || days > year) return call.evaluator.refuse();
    return { cost: BigReal.of(cost), salvage: BigReal.of(salvage), period, rate, part: BigReal.of(days).dividedBy(BigReal.of(year), p) };
}

/** AMORLINC: `rate` of the cost each period, the first by its part of a year, until the cost less the salvage is taken. */
export function amorLinc(call: FunctionCall): Operand {
    const given = french(call);
    if (given instanceof Operand) return given;
    const whole = given.cost.times(BigReal.of(given.rate), p);
    const total = given.cost.minus(given.salvage);
    const takenAfter = (count: number): BigReal => {
        if (count === 0) return BigReal.zero;
        const taken = whole.times(given.part.plus(BigReal.whole(count - 1)), p);
        return taken.compare(total) > 0 ? total : taken;
    };
    return numberResult(takenAfter(given.period + 1).minus(takenAfter(given.period)).toDouble());
}

/**
 * AMORDEGRC: as AMORLINC of what is left, the rate multiplied by a coefficient for the asset's life (1 / rate), each
 * period rounded to a whole number. A life below 3, or between 4 and 5, is `#NUM!`. The last periods, whose rate the
 * page raises to 50 and 100 percent without saying which they are, are refused.
 */
export function amorDegrc(call: FunctionCall): Operand {
    const given = french(call);
    if (given instanceof Operand) return given;
    const life = 1 / given.rate;
    if (life < 3 || (life > 4 && life < 5)) return outside();
    if (given.period > life - 3) return call.evaluator.refuse();
    const share = BigReal.of(given.rate).times(BigReal.of(life <= 4 ? 1.5 : life <= 6 ? 2 : 2.5), p);
    let left = given.cost;
    let taken = BigReal.zero;
    for (let period = 0; period <= given.period; period++) {
        const exact = left.times(share, p);
        taken = BigReal.of(Math.floor((period === 0 ? exact.times(given.part, p) : exact).toDouble() + 0.5));
        left = left.minus(taken);
        if (left.compare(given.salvage) < 0) return call.evaluator.refuse();
    }
    return money(call, taken);
}
