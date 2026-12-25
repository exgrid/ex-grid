namespace ExSheet.Engine.Formulas;

/// <summary>
/// The rate at which a row of payments is worth nothing (the Script Core's <c>cash-flows.ts</c>; ADR-0844): the one
/// question behind IRR, XIRR, RATE, YIELD and ODDFYIELD. The rate is the exact root, found in <see cref="BigReal"/>, and
/// it is given only where the payments leave no second one: each caller refuses the rest.
/// </summary>
internal static class CashFlows
{
    /// <summary>The bits a payment or a rate is computed to before it is rounded to a double's 53.</summary>
    public const int Bits = 256;

    /// <summary>An amount paid at a time, counted in whole units: periods, days, or parts of a coupon's period.</summary>
    public readonly record struct Flow(BigReal Amount, double At);

    /// <summary>What a search found: the rate, no rate above -1 (<see cref="None"/>), or, where both are unset, more than one perhaps, or one that could not be computed.</summary>
    public readonly record struct RateFound(BigReal? Rate, bool None)
    {
        public static readonly RateFound NoRate = new(null, true);
        public static readonly RateFound Unknown = new(null, false);
    }

    private readonly record struct Slope(BigReal Value, BigReal By);

    /// <summary><paramref name="sum"/>, or 0 where it is what rounding left of terms as large as <paramref name="largest"/> that cancel.</summary>
    public static BigReal Settled(BigReal sum, BigReal largest) => sum.Top < largest.Top - 180L ? BigReal.Zero : sum;

    /// <summary>x to the whole power n, n not below 0.</summary>
    public static BigReal Raised(BigReal x, double n)
    {
        var result = BigReal.One;
        var square = x;
        for (var k = (long)n; k > 0;)
        {
            if (k % 2 == 1) result = result.Times(square, Bits);
            k /= 2;
            if (k > 0) square = square.Times(square, Bits);
        }
        return result;
    }

    /// <summary>The changes of sign along the numbers, those of 0 passed over.</summary>
    public static int SignChanges(IEnumerable<BigReal> numbers)
    {
        var changes = 0;
        var last = 0;
        foreach (var number in numbers)
        {
            if (number.Sign == 0) continue;
            if (last != 0 && number.Sign != last) changes++;
            last = number.Sign;
        }
        return changes;
    }

    /// <summary>
    /// The z above 0 where <paramref name="f"/>, whose sign near 0 is <paramref name="near"/>, changes its sign: Newton's
    /// method inside a bracket that each step narrows. The last step is taken in <see cref="BigReal"/>, so the root has
    /// about 96 bits. Null where <paramref name="f"/> is not computed, or no change of sign is met.
    /// </summary>
    private static BigReal? Crossing(Func<BigReal, Slope?> f, int near, double start)
    {
        var low = 0.0;
        var high = double.PositiveInfinity;
        var z = start;
        for (var i = 0; i < 400; i++)
        {
            var at = BigReal.Of(z);
            if (f(at) is not { } found) return null;
            var (value, slope) = found;
            if (value.Sign == 0) return at;
            if (value.Sign == near) low = z;
            else high = z;
            var next = double.NaN;
            if (slope.Sign != 0)
            {
                var step = value.DividedBy(slope, Bits);
                var exact = at.Minus(step);
                if (step.Top < at.Top - 48) return exact;
                next = exact.ToDouble();
            }
            if (!(next > low && next < high)) next = double.IsPositiveInfinity(high) ? z * 4 : low == 0 ? z / 4 : low + (high - low) / 2;
            if (next == z || next == 0 || double.IsPositiveInfinity(next)) return null;
            z = next;
        }
        return null;
    }

    /// <summary>The flows in the order of their times, those of one time added up and those of 0 left out.</summary>
    private static List<Flow> InOrder(IEnumerable<Flow> flows)
    {
        var totals = new Dictionary<double, BigReal>();
        foreach (var (amount, at) in flows) totals[at] = totals.TryGetValue(at, out var known) ? known.Plus(amount) : amount;
        return [.. totals.Where(t => t.Value.Sign != 0).OrderBy(t => t.Key).Select(t => new Flow(t.Value, t.Key))];
    }

    /// <summary>What the flows are worth at the first one's time, each unit of time worth <paramref name="x"/> of the next, and the slope by ln x.</summary>
    private static Slope Worth(List<Flow> flows, BigReal x)
    {
        var value = BigReal.Zero;
        var slope = BigReal.Zero;
        for (var i = flows.Count - 1; i >= 0; i--)
        {
            if (i < flows.Count - 1)
            {
                var gap = flows[i + 1].At - flows[i].At;
                var factor = Raised(x, gap);
                slope = slope.Plus(value.Times(BigReal.Of(gap), Bits)).Times(factor, Bits);
                value = value.Times(factor, Bits);
            }
            value = value.Plus(flows[i].Amount).Kept(2 * Bits);
        }
        return new(value, slope);
    }

    /// <summary>
    /// Whether what is left invested, the flows so far with their interest at <paramref name="x"/>, is never on the other
    /// side of 0 than at the start. Then no other rate can do: with the balances S0, S1, … all of one sign, the worth at
    /// another rate is the sum of Sk times (d(k) - d(k+1)), d the discounts by the difference of the rates, and every term
    /// has one sign.
    /// </summary>
    private static bool StaysInvested(List<Flow> flows, BigReal x)
    {
        var side = flows[0].Amount.Sign;
        var balance = BigReal.Zero;
        var largest = BigReal.Zero;
        var factor = BigReal.One;
        for (var i = 0; i < flows.Count - 1; i++)
        {
            if (i > 0) factor = factor.Times(Raised(x, flows[i].At - flows[i - 1].At), Bits);
            var term = flows[i].Amount.Times(factor, Bits);
            balance = balance.Plus(term).Kept(2 * Bits);
            if (term.Top > largest.Top) largest = term;
            if (balance.Sign == -side && balance.Top > largest.Top - 80L) return false;
        }
        return true;
    }

    /// <summary>
    /// The rate above -1, over <paramref name="unit"/> units of time, at which the flows are worth 0. Where they change
    /// sign once there is exactly one (Descartes). An even number of changes leaves none or several. An odd number above 1
    /// leaves one or several, and the one found is given where the balance proves it alone (<see cref="StaysInvested"/>).
    /// </summary>
    public static RateFound RateOf(IEnumerable<Flow> given, double unit)
    {
        var flows = InOrder(given);
        var changes = SignChanges(flows.Select(flow => flow.Amount));
        if (changes == 0) return RateFound.NoRate;
        if (changes % 2 == 0) return RateFound.Unknown;
        var span = flows[^1].At - flows[0].At;
        var undiscounted = flows.Aggregate(BigReal.Zero, (sum, flow) => sum.Plus(flow.Amount));
        // ln(1+r) over one unit of time.
        var logarithm = BigReal.Zero;
        if (undiscounted.Sign != 0)
        {
            // At a high rate the first flow outweighs the others: where the undiscounted sum has its sign, the rate is below 0.
            var below = undiscounted.Sign == flows[0].Amount.Sign;
            var root = Crossing(at =>
            {
                if (at.Top > 18) return null;
                var (value, slope) = Worth(flows, BigReal.Exp(below ? at : at.Negated(), Bits));
                return new Slope(value, below ? slope : slope.Negated());
            }, undiscounted.Sign, 1 / span);
            if (root is not { } z) return RateFound.Unknown;
            logarithm = below ? z.Negated() : z;
        }
        if (changes > 1 && !StaysInvested(flows, BigReal.Exp(logarithm.Negated(), Bits))) return RateFound.Unknown;
        var over = logarithm.Times(BigReal.Of(unit), Bits);
        return over.Top > 18 ? RateFound.Unknown : new(BigReal.Expm1(over, Bits), false);
    }

    /// <summary>
    /// RATE's root: pv + pmt (1 + r type) (1 - (1+r)^-n) / r + fv (1+r)^-n = 0, <paramref name="periods"/> above 0. Times
    /// r, it is a sum of four powers of 1+r, 1, 0, 1-n and -n, which has a root at a rate of 0 whatever the amounts. By
    /// Descartes' rule for such sums, two changes of sign leave exactly one other, one leaves none, and three leave none
    /// or two.
    /// </summary>
    public static RateFound AnnuityRate(double periods, double payment, double present, double future, bool atStart)
    {
        var n = BigReal.Of(periods);
        var (pmt, pv, fv) = (BigReal.Of(payment), BigReal.Of(present), BigReal.Of(future));
        Flow[] powers = atStart
            ? [new(pv.Plus(pmt), 1), new(pv.Negated(), 0), new(fv.Minus(pmt), 1 - periods), new(fv.Negated(), -periods)]
            : [new(pv, 1), new(pmt.Minus(pv), 0), new(fv, 1 - periods), new(pmt.Plus(fv).Negated(), -periods)];
        var ordered = InOrder(powers);
        var changes = SignChanges(ordered.Select(power => power.Amount));
        if (changes == 1) return RateFound.NoRate;
        if (changes != 2 || periods > 9007199254740991) return RateFound.Unknown;
        var atZero = pv.Plus(pmt.Times(n, Bits)).Plus(fv);
        if (atZero.Sign == 0) return new(BigReal.Zero, false);
        // The highest power decides at a high rate.
        var below = ordered[^1].Amount.Sign == atZero.Sign;
        var root = Crossing(at =>
        {
            if (at.Top > 18 || at.Times(n, Bits).Top > 18) return null;
            var logarithm = below ? at.Negated() : at;
            var r = BigReal.Expm1(logarithm, Bits);
            var shrunk = BigReal.Expm1(logarithm.Times(n, Bits).Negated(), Bits);
            var growth = r.Plus(BigReal.One);
            var discount = shrunk.Plus(BigReal.One);
            var series = shrunk.Negated().DividedBy(r, Bits);
            var due = atStart ? growth : BigReal.One;
            var value = pv.Plus(pmt.Times(due, Bits).Times(series, Bits)).Plus(fv.Times(discount, Bits));
            // By r: discount' = -n discount / (1+r), and series' = (-discount' - series) / r.
            var discountSlope = n.Times(discount, Bits).DividedBy(growth, Bits).Negated();
            var seriesSlope = discountSlope.Negated().Minus(series).DividedBy(r, Bits);
            var byRate = pmt.Times(due.Times(seriesSlope, Bits).Plus(atStart ? series : BigReal.Zero), Bits).Plus(fv.Times(discountSlope, Bits));
            var slope = byRate.Times(growth, Bits);
            return new Slope(value, below ? slope.Negated() : slope);
        }, atZero.Sign, 1 / Math.Max(1, periods));
        return root is { } z ? new(BigReal.Expm1(below ? z.Negated() : z, Bits), false) : RateFound.Unknown;
    }

    /// <summary>(1+r)^n - 1 for r above -1, or null past what the logarithm holds.</summary>
    public static BigReal? GrowthLessOne(BigReal r, BigReal n)
    {
        var logarithm = BigReal.Ln1p(r, Bits).Times(n, Bits);
        return logarithm.Top > 18 ? null : BigReal.Expm1(logarithm, Bits);
    }
}
