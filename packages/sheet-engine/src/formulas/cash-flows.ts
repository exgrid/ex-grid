// The rate at which a row of payments is worth nothing (C#'s CashFlows.cs; ADR-0844): the one question behind IRR,
// XIRR, RATE, YIELD and ODDFYIELD. The rate is the exact root, found in `BigReal`, and it is given only where the
// payments leave no second one: each caller refuses the rest.
import { defined, elementAt } from '../must';
import { BigReal, exp, expm1, ln1p } from './big-real';

/** The bits a payment or a rate is computed to before it is rounded to a double's 53. */
export const moneyBits = 256;

const p = moneyBits;
const one = BigReal.one;

/** An amount paid at a time, counted in whole units: periods, days, or parts of a coupon's period. */
export interface Flow {
    readonly amount: BigReal;
    readonly at: number;
}

/** `none`: no rate above -1 does it. `unknown`: more than one may, or the one could not be computed. */
export type RateFound = BigReal | 'none' | 'unknown';

/** `sum`, or 0 where it is what rounding left of terms as large as `largest` that cancel. */
export function settled(sum: BigReal, largest: BigReal): BigReal {
    return sum.top < largest.top - 180 ? BigReal.zero : sum;
}

/** x to the whole power n, n not below 0. */
export function raised(x: BigReal, n: number): BigReal {
    let result = one;
    let square = x;
    for (let k = n; k > 0;) {
        if (k % 2 === 1) result = result.times(square, p);
        k = Math.floor(k / 2);
        if (k > 0) square = square.times(square, p);
    }
    return result;
}

/** The changes of sign along the numbers, those of 0 passed over. */
export function signChanges(numbers: readonly BigReal[]): number {
    let changes = 0;
    let last = 0;
    for (const { sign } of numbers) {
        if (sign === 0) continue;
        if (last !== 0 && sign !== last) changes++;
        last = sign;
    }
    return changes;
}

interface Slope {
    readonly value: BigReal;
    readonly slope: BigReal;
}

/**
 * The z above 0 where `f`, whose sign near 0 is `near`, changes its sign: Newton's method inside a bracket that each
 * step narrows. The last step is taken in `BigReal`, so the root has about 96 bits. `undefined` where `f` is not
 * computed, or no change of sign is met.
 */
function crossing(f: (z: BigReal) => Slope | undefined, near: number, start: number): BigReal | undefined {
    let low = 0;
    let high = Infinity;
    let z = start;
    for (let i = 0; i < 400; i++) {
        const at = BigReal.of(z);
        const found = f(at);
        if (found === undefined) return undefined;
        const { value, slope } = found;
        if (value.sign === 0) return at;
        if (value.sign === near) low = z;
        else high = z;
        let next = NaN;
        if (slope.sign !== 0) {
            const step = value.dividedBy(slope, p);
            const exact = at.minus(step);
            if (step.top < at.top - 48) return exact;
            next = exact.toDouble();
        }
        if (!(next > low && next < high)) next = high === Infinity ? z * 4 : low === 0 ? z / 4 : low + (high - low) / 2;
        if (next === z || next === 0 || next === Infinity) return undefined;
        z = next;
    }
    return undefined;
}

/** The flows in the order of their times, those of one time added up and those of 0 left out. */
function inOrder(flows: readonly Flow[]): readonly Flow[] {
    const totals = new Map<number, BigReal>();
    for (const { amount, at } of flows) totals.set(at, (totals.get(at) ?? BigReal.zero).plus(amount));
    return [...totals].map(([at, amount]) => ({ at, amount })).filter(({ amount }) => amount.sign !== 0).toSorted((a, b) => a.at - b.at);
}

/** What the flows are worth at the first one's time, each unit of time worth `x` of the next, and the slope by ln x. */
function worth(flows: readonly Flow[], x: BigReal): Slope {
    let value = BigReal.zero;
    let slope = BigReal.zero;
    for (let i = flows.length - 1; i >= 0; i--) {
        const { amount, at } = elementAt(flows, i);
        if (i < flows.length - 1) {
            const gap = elementAt(flows, i + 1).at - at;
            const factor = raised(x, gap);
            slope = slope.plus(value.times(BigReal.whole(gap), p)).times(factor, p);
            value = value.times(factor, p);
        }
        value = value.plus(amount).kept(2 * p);
    }
    return { value, slope };
}

/**
 * Whether what is left invested, the flows so far with their interest at `x`, is never on the other side of 0 than at
 * the start. Then no other rate can do: with the balances S0, S1, … all of one sign, the worth at another rate is the
 * sum of Sk times (d(k) - d(k+1)), d the discounts by the difference of the rates, and every term has one sign.
 */
function staysInvested(flows: readonly Flow[], x: BigReal): boolean {
    const side = defined(flows[0], 'a payment').amount.sign;
    let balance = BigReal.zero;
    let largest = BigReal.zero;
    let factor = one;
    for (let i = 0; i < flows.length - 1; i++) {
        const { amount, at } = elementAt(flows, i);
        if (i > 0) factor = factor.times(raised(x, at - elementAt(flows, i - 1).at), p);
        const term = amount.times(factor, p);
        balance = balance.plus(term).kept(2 * p);
        if (term.top > largest.top) largest = term;
        if (balance.sign === -side && balance.top > largest.top - 80) return false;
    }
    return true;
}

/**
 * The rate above -1, over `unit` units of time, at which the flows are worth 0. Where they change sign once there is
 * exactly one (Descartes). An even number of changes leaves none or several. An odd number above 1 leaves one or
 * several, and the one found is given where the balance proves it alone (`staysInvested`).
 */
export function rateOf(given: readonly Flow[], unit: number): RateFound {
    const flows = inOrder(given);
    const changes = signChanges(flows.map(flow => flow.amount));
    if (changes === 0) return 'none';
    if (changes % 2 === 0) return 'unknown';
    const first = elementAt(flows, 0);
    const span = elementAt(flows, flows.length - 1).at - first.at;
    const undiscounted = flows.reduce((sum, flow) => sum.plus(flow.amount), BigReal.zero);
    // ln(1+r) over one unit of time.
    let logarithm = BigReal.zero;
    if (undiscounted.sign !== 0) {
        // At a high rate the first flow outweighs the others: where the undiscounted sum has its sign, the rate is below 0.
        const below = undiscounted.sign === first.amount.sign;
        const z = crossing(at => {
            if (at.top > 18) return undefined;
            const { value, slope } = worth(flows, exp(below ? at : at.negated(), p));
            return { value, slope: below ? slope : slope.negated() };
        }, undiscounted.sign, 1 / span);
        if (z === undefined) return 'unknown';
        logarithm = below ? z.negated() : z;
    }
    if (changes > 1 && !staysInvested(flows, exp(logarithm.negated(), p))) return 'unknown';
    const over = logarithm.times(BigReal.whole(unit), p);
    return over.top > 18 ? 'unknown' : expm1(over, p);
}

/** What an annuity's terms give at a rate other than 0. */
export interface AnnuityTerms {
    readonly periods: number;
    readonly payment: number;
    readonly present: number;
    readonly future: number;
    readonly atStart: boolean;
}

/**
 * RATE's root: pv + pmt (1 + r type) (1 - (1+r)^-n) / r + fv (1+r)^-n = 0, `periods` above 0. Times r, it is a sum of
 * four powers of 1+r, 1, 0, 1-n and -n, which has a root at a rate of 0 whatever the amounts. By Descartes' rule for
 * such sums, two changes of sign leave exactly one other, one leaves none, and three leave none or two.
 */
export function annuityRate({ periods, payment, present, future, atStart }: AnnuityTerms): RateFound {
    const n = BigReal.of(periods);
    const [pmt, pv, fv] = [BigReal.of(payment), BigReal.of(present), BigReal.of(future)];
    const powers: readonly Flow[] = atStart
        ? [{ at: 1, amount: pv.plus(pmt) }, { at: 0, amount: pv.negated() }, { at: 1 - periods, amount: fv.minus(pmt) }, { at: -periods, amount: fv.negated() }]
        : [{ at: 1, amount: pv }, { at: 0, amount: pmt.minus(pv) }, { at: 1 - periods, amount: fv }, { at: -periods, amount: pmt.plus(fv).negated() }];
    const amounts = inOrder(powers).map(power => power.amount);
    const changes = signChanges(amounts);
    if (changes === 1) return 'none';
    if (changes !== 2 || periods > Number.MAX_SAFE_INTEGER) return 'unknown';
    const atZero = pv.plus(pmt.times(n, p)).plus(fv);
    if (atZero.sign === 0) return BigReal.zero;
    // The highest power decides at a high rate.
    const below = elementAt(amounts, amounts.length - 1).sign === atZero.sign;
    const z = crossing(at => {
        if (at.top > 18 || at.times(n, p).top > 18) return undefined;
        const logarithm = below ? at.negated() : at;
        const r = expm1(logarithm, p);
        const shrunk = expm1(logarithm.times(n, p).negated(), p);
        const growth = r.plus(one);
        const discount = shrunk.plus(one);
        const series = shrunk.negated().dividedBy(r, p);
        const due = atStart ? growth : one;
        const value = pv.plus(pmt.times(due, p).times(series, p)).plus(fv.times(discount, p));
        // By r: discount' = -n discount / (1+r), and series' = (-discount' - series) / r.
        const discountSlope = n.times(discount, p).dividedBy(growth, p).negated();
        const seriesSlope = discountSlope.negated().minus(series).dividedBy(r, p);
        const byRate = pmt.times(due.times(seriesSlope, p).plus(atStart ? series : BigReal.zero), p).plus(fv.times(discountSlope, p));
        const slope = byRate.times(growth, p);
        return { value, slope: below ? slope.negated() : slope };
    }, atZero.sign, 1 / Math.max(1, periods));
    return z === undefined ? 'unknown' : expm1(below ? z.negated() : z, p);
}

/** (1+r)^n - 1 for r above -1, or `undefined` past what the logarithm holds. */
export function growthLessOne(r: BigReal, n: BigReal): BigReal | undefined {
    const logarithm = ln1p(r, p).times(n, p);
    return logarithm.top > 18 ? undefined : expm1(logarithm, p);
}
