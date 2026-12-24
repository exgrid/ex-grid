namespace ExSheet.Engine.Formulas;

/// <summary>
/// The functions of bonds, bills and other securities (the Script Core's <c>securities.ts</c>; ADR-0844), each answer the
/// exact one of Microsoft's formula, rounded once. <c>basis</c> counts days as YEARFRAC's does. Where a page's words and
/// its formula count a coupon's period differently, the function answers only where the counts agree.
/// </summary>
internal static partial class FunctionLibrary
{
    /// <summary>The most coupons a price is summed over; past it, a thousand years of quarters, it is refused.</summary>
    private const int MostCoupons = 4000;

    /// <summary>1 March 1900: before it a serial is not the day it names (day 60 never was), and no coupon is counted.</summary>
    private const int FirstTrueDay = 61;

    private static readonly BigReal Hundred = BigReal.Whole(100);
    private static readonly BigReal BankYear = BigReal.Whole(360);

    private static BigReal Ratio(BigReal a, BigReal b) => a.DividedBy(b, Bits);

    private static BigReal Product(BigReal a, BigReal b) => a.Times(b, Bits);

    // ---- Arguments -----------------------------------------------------------------------------------------------

    /// <summary>
    /// The first <paramref name="dates"/> arguments as whole days and the rest as numbers, those left out as
    /// <paramref name="fallbacks"/> say. A date below 0 or past the year 9999 is refused: the pages call it
    /// <c>#VALUE!</c>, and Excel's other functions of dates <c>#NUM!</c>.
    /// </summary>
    private static bool TryTerms(FunctionCall call, int dates, int required, double[] fallbacks, out double[] terms, out Operand failure)
    {
        terms = [];
        var days = new int[dates];
        for (var i = 0; i < dates; i++)
        {
            if (!TryScalar(call, i, out _, out failure)) return false;
            if (TryWorkdayDate(call, i, out days[i], out failure)) continue;
            if (failure.Scalar is { IsError: true } error && error.Error == ErrorValue.Num) failure = call.Evaluator.Refuse();
            return false;
        }
        if (!TryPlainArguments(call, required, fallbacks, out terms, out failure)) return false;
        for (var i = 0; i < dates; i++) terms[i] = days[i];
        return true;
    }

    private static bool IsBasis(double basis) => basis is >= 0 and <= 4;

    private static bool IsFrequency(double frequency) => frequency is 1 or 2 or 4;

    /// <summary>The days from one day to a later one, as <paramref name="basis"/> counts them.</summary>
    private static int DayCount(int start, int end, int basis) => YearFraction(start, end, basis).Days;

    // ---- Coupons -------------------------------------------------------------------------------------------------

    private static bool IsMonthEnd(int serial)
    {
        var (year, month, day) = DateSerial.ToDate(serial);
        return day == DateTime.DaysInMonth(year, month);
    }

    /// <summary>The day <paramref name="months"/> after <paramref name="serial"/>, a last of the month where <paramref name="atEnd"/>, or null outside the calendar.</summary>
    private static int? MonthsFrom(int serial, int months, bool atEnd)
    {
        var (year, month, day) = DateSerial.ToDate(serial);
        var index = year * 12 + month - 1 + months;
        var (to, at) = (index / 12, index % 12 + 1);
        if (to is < 1900 or > 9999) return null;
        var last = DateTime.DaysInMonth(to, at);
        return DateSerial.FromDate(to, at, atEnd ? last : Math.Min(day, last)) is { } found and >= FirstTrueDay ? found : null;
    }

    /// <param name="Left">The coupons after the settlement, the one at the maturity among them.</param>
    /// <param name="Previous">The last coupon's day up to the settlement.</param>
    /// <param name="Next">The first coupon's day after the settlement.</param>
    private readonly record struct CouponDays(int Left, int Previous, int Next);

    /// <summary>The coupons around the settlement, counted back from the maturity; a maturity at a month's end has them at month ends.</summary>
    private static CouponDays? CouponsAround(int settlement, int maturity, int frequency)
    {
        var atEnd = IsMonthEnd(maturity);
        var step = 12 / frequency;
        var (from, to) = (DateSerial.ToDate(settlement), DateSerial.ToDate(maturity));
        var left = Math.Max(1, ((to.Year - from.Year) * 12 + to.Month - from.Month) / step - 1);
        var next = MonthsFrom(maturity, -step * (left - 1), atEnd);
        while (true)
        {
            if (MonthsFrom(maturity, -step * left, atEnd) is not { } previous || next is not { } after) return null;
            if (previous <= settlement) return new(left, previous, after);
            next = previous;
            left++;
        }
    }

    /// <summary>The days a coupon's period holds: its own under basis 1, and otherwise a year's part.</summary>
    private static double PeriodLength(int previous, int next, int frequency, int basis) =>
        basis == 1 ? next - previous : (basis == 3 ? 365.0 : 360.0) / frequency;

    /// <summary>A COUP function: its settlement, frequency, basis and coupons, and what it reads from them.</summary>
    private static Operand Coupon(FunctionCall call, Func<int, int, int, CouponDays, double?> answer)
    {
        if (!TryTerms(call, 2, 3, [0], out var given, out var failure)) return failure;
        var (settlement, maturity) = ((int)given[0], (int)given[1]);
        var (frequency, basis) = (Math.Truncate(given[2]), Math.Truncate(given[3]));
        if (!IsFrequency(frequency) || !IsBasis(basis) || settlement >= maturity) return Outside;
        return CouponsAround(settlement, maturity, (int)frequency) is { } found && answer(settlement, (int)frequency, (int)basis, found) is { } number
            ? Number(number)
            : call.Evaluator.Refuse();
    }

    /// <summary>COUPNUM: the coupons from the settlement to the maturity.</summary>
    private static Operand CoupNum(FunctionCall call) => Coupon(call, (_, _, _, found) => found.Left);

    /// <summary>COUPPCD: the last coupon's day up to the settlement.</summary>
    private static Operand CoupPcd(FunctionCall call) => Coupon(call, (_, _, _, found) => found.Previous);

    /// <summary>COUPNCD: the first coupon's day after the settlement.</summary>
    private static Operand CoupNcd(FunctionCall call) => Coupon(call, (_, _, _, found) => found.Next);

    /// <summary>COUPDAYS: the days of the coupon's period that holds the settlement.</summary>
    private static Operand CoupDays(FunctionCall call) => Coupon(call, (_, frequency, basis, found) => PeriodLength(found.Previous, found.Next, frequency, basis));

    /// <summary>COUPDAYBS: the days from the start of the coupon's period to the settlement.</summary>
    private static Operand CoupDayBs(FunctionCall call) => Coupon(call, (settlement, _, basis, found) => DayCount(found.Previous, settlement, basis));

    /// <summary>
    /// COUPDAYSNC: the days from the settlement to the next coupon. Where months have 30 days, the count to it and what is
    /// left of the period can part at a month's end, and then it is refused.
    /// </summary>
    private static Operand CoupDaysNc(FunctionCall call) => Coupon(call, (settlement, frequency, basis, found) =>
    {
        var days = DayCount(settlement, found.Next, basis);
        return basis is 0 or 4 && days != PeriodLength(found.Previous, found.Next, frequency, basis) - DayCount(found.Previous, settlement, basis) ? null : days;
    });

    // ---- Bonds with even periods ---------------------------------------------------------------------------------

    /// <summary>Where a settlement stands in its coupon's period.</summary>
    /// <param name="Left">The coupons left.</param>
    /// <param name="Gone">The days of the period before the settlement.</param>
    /// <param name="Ahead">Those after it.</param>
    /// <param name="Length">Those of the period.</param>
    private readonly record struct Standing(int Left, int Gone, int Ahead, double Length);

    /// <summary>The standing, or null where the days to the next coupon are not what the period leaves.</summary>
    private static Standing? StandingOf(int settlement, int maturity, int frequency, int basis)
    {
        if (CouponsAround(settlement, maturity, frequency) is not { Left: <= MostCoupons } found) return null;
        var length = PeriodLength(found.Previous, found.Next, frequency, basis);
        var gone = DayCount(found.Previous, settlement, basis);
        var ahead = DayCount(settlement, found.Next, basis);
        return ahead > 0 && gone + ahead == length ? new(found.Left, gone, ahead, length) : null;
    }

    /// <param name="Coupon">What each coupon pays per 100 of face value.</param>
    /// <param name="Quoted">The yield or the price.</param>
    /// <param name="Redemption">What the maturity pays per 100 of face value.</param>
    /// <param name="Frequency">The coupons a year.</param>
    private readonly record struct Bond(BigReal Coupon, BigReal Quoted, BigReal Redemption, BigReal Frequency);

    private static Bond BondOf(double rate, double quoted, double redemption, double frequency) =>
        new(Ratio(Product(BigReal.Of(rate), Hundred), BigReal.Of(frequency)), BigReal.Of(quoted), BigReal.Of(redemption), BigReal.Of(frequency));

    /// <summary>What a payment <paramref name="at"/> coupon periods ahead is worth now, with <paramref name="growthLessOne"/> a period.</summary>
    private static BigReal? Discount(BigReal growthLessOne, BigReal at)
    {
        var logarithm = Product(BigReal.Ln1p(growthLessOne, Bits), at);
        return logarithm.Top > 18 ? null : BigReal.Exp(logarithm.Negated(), Bits);
    }

    /// <summary>The coupons and the redemption, <paramref name="n"/> of them a period apart, worth <paramref name="first"/> at the first.</summary>
    private static BigReal WorthOfCoupons(Bond bond, BigReal perPeriod, BigReal first, int n)
    {
        var step = Ratio(BigReal.One, BigReal.One.Plus(perPeriod));
        var factor = first;
        var sum = BigReal.Zero;
        for (var k = 0; k < n; k++)
        {
            if (k > 0) factor = Product(factor, step);
            sum = sum.Plus(factor);
        }
        return Product(bond.Coupon, sum).Plus(Product(bond.Redemption, factor));
    }

    /// <summary>The seven arguments PRICE and YIELD share, or what they answer without a price.</summary>
    private static bool TryEvenBond(FunctionCall call, bool isPrice, out Bond bond, out Standing at, out Operand failure)
    {
        (bond, at) = (default, default);
        if (!TryTerms(call, 2, 6, [0], out var given, out failure)) return false;
        var (settlement, maturity, rate, quoted, redemption) = ((int)given[0], (int)given[1], given[2], given[3], given[4]);
        var (frequency, basis) = (Math.Truncate(given[5]), Math.Truncate(given[6]));
        failure = Outside;
        if (rate < 0 || quoted < 0 || (!isPrice && quoted == 0) || redemption <= 0 || !IsFrequency(frequency) || !IsBasis(basis) || settlement >= maturity) return false;
        if (StandingOf(settlement, maturity, (int)frequency, (int)basis) is not { } standing)
        {
            failure = call.Evaluator.Refuse();
            return false;
        }
        (bond, at) = (BondOf(rate, quoted, redemption, frequency), standing);
        return true;
    }

    /// <summary>PRICE: what the coupons and the redemption are worth at the yield, less the interest accrued. The last period bears simple interest.</summary>
    private static Operand Price(FunctionCall call)
    {
        if (!TryEvenBond(call, isPrice: true, out var bond, out var at, out var failure)) return failure;
        var perPeriod = Ratio(bond.Quoted, bond.Frequency);
        var ahead = Ratio(BigReal.Whole(at.Ahead), BigReal.Of(at.Length));
        var accrued = Ratio(Product(bond.Coupon, BigReal.Whole(at.Gone)), BigReal.Of(at.Length));
        if (at.Left == 1) return Answer(call, Ratio(bond.Redemption.Plus(bond.Coupon), BigReal.One.Plus(Product(perPeriod, ahead))).Minus(accrued));
        return Answer(call, Discount(perPeriod, ahead) is { } first ? WorthOfCoupons(bond, perPeriod, first, at.Left).Minus(accrued) : null);
    }

    /// <summary>YIELD: the yield at which PRICE is the price. The payments change sign once, so there is one, and it may be below 0.</summary>
    private static Operand Yield(FunctionCall call)
    {
        if (!TryEvenBond(call, isPrice: false, out var bond, out var at, out var failure)) return failure;
        var paid = bond.Quoted.Plus(Ratio(Product(bond.Coupon, BigReal.Whole(at.Gone)), BigReal.Of(at.Length)));
        if (at.Left == 1)
        {
            var gain = Ratio(bond.Redemption.Plus(bond.Coupon).Minus(paid), paid);
            return Answer(call, Ratio(Product(Product(gain, bond.Frequency), BigReal.Of(at.Length)), BigReal.Whole(at.Ahead)));
        }
        // Quarters of a day, since a quarter of 365 days ends in one.
        var flows = new List<CashFlows.Flow> { new(paid.Negated(), 0) };
        for (var k = 0; k < at.Left; k++) flows.Add(new(k == at.Left - 1 ? bond.Coupon.Plus(bond.Redemption) : bond.Coupon, 4 * (k * at.Length + at.Ahead)));
        return YieldAnswer(call, CashFlows.RateOf(flows, 4 * at.Length), bond);
    }

    /// <summary>A period's rate as a year's.</summary>
    private static Operand YieldAnswer(FunctionCall call, CashFlows.RateFound found, Bond bond) =>
        Answer(call, found.Rate is { } rate ? Product(rate, bond.Frequency) : null);

    /// <summary>DURATION's Macaulay duration in years, over 1 and a period's yield for MDURATION.</summary>
    private static Operand Macaulay(FunctionCall call, bool modified)
    {
        if (!TryTerms(call, 2, 5, [0], out var given, out var failure)) return failure;
        var (settlement, maturity, rate, quoted) = ((int)given[0], (int)given[1], given[2], given[3]);
        var (frequency, basis) = (Math.Truncate(given[4]), Math.Truncate(given[5]));
        if (rate < 0 || quoted < 0 || !IsFrequency(frequency) || !IsBasis(basis) || settlement >= maturity) return Outside;
        if (StandingOf(settlement, maturity, (int)frequency, (int)basis) is not { } at) return call.Evaluator.Refuse();
        var bond = BondOf(rate, quoted, 100, frequency);
        var step = Ratio(BigReal.One, BigReal.One.Plus(Ratio(bond.Quoted, bond.Frequency)));
        var ahead = Ratio(BigReal.Whole(at.Ahead), BigReal.Of(at.Length));
        var worth = BigReal.Zero;
        var weighed = BigReal.Zero;
        // From the first coupon's day, whose own discount divides out.
        var factor = BigReal.One;
        for (var k = 0; k < at.Left; k++)
        {
            if (k > 0) factor = Product(factor, step);
            var paid = Product(factor, k == at.Left - 1 ? bond.Coupon.Plus(Hundred) : bond.Coupon);
            worth = worth.Plus(paid);
            weighed = weighed.Plus(Product(paid, ahead.Plus(BigReal.Whole(k))));
        }
        if (worth.Sign == 0) return call.Evaluator.Refuse();
        var years = Ratio(Ratio(weighed, worth), bond.Frequency);
        return Answer(call, modified ? Product(years, step) : years);
    }

    /// <summary>DURATION: the years to the payments, each weighed by what it is worth.</summary>
    private static Operand Duration(FunctionCall call) => Macaulay(call, modified: false);

    /// <summary>MDURATION: DURATION over 1 and the yield of a period.</summary>
    private static Operand MDuration(FunctionCall call) => Macaulay(call, modified: true);

    // ---- Bonds with an odd first or last period ------------------------------------------------------------------

    /// <summary>An odd period in even ones: its days, those gone at the settlement and those ahead, each over its even period's.</summary>
    /// <param name="Days">All of its days.</param>
    /// <param name="Gone">Those before the settlement.</param>
    /// <param name="Ahead">Those after it.</param>
    /// <param name="Whole">The whole even periods from the settlement's to the end.</param>
    /// <param name="Length">The days of the settlement's own even period.</param>
    /// <param name="Rest">Those of it that are ahead.</param>
    private readonly record struct OddPeriod(BigReal Days, BigReal Gone, BigReal Ahead, int Whole, double Length, int Rest);

    /// <summary>
    /// The odd period cut into even ones, which run from <paramref name="end"/> back or from <paramref name="start"/> on.
    /// Null where a whole period's days are not an even period's, where the settlement's two parts do not make up its
    /// period, or where the calendar ends.
    /// </summary>
    private static OddPeriod? OddPeriodOf(int start, int end, int settlement, int frequency, int basis, bool back, bool atEnd)
    {
        var step = 12 / frequency;
        var (days, gone, ahead) = (BigReal.Zero, BigReal.Zero, BigReal.Zero);
        var (whole, length, rest) = (0, 0.0, 0);
        for (var k = 0; k < MostCoupons; k++)
        {
            var near = back ? MonthsFrom(end, -step * k, atEnd && k > 0) : MonthsFrom(start, step * k, atEnd && k > 0);
            var far = back ? MonthsFrom(end, -step * (k + 1), atEnd) : MonthsFrom(start, step * (k + 1), atEnd);
            if (near is not { } nearer || far is not { } farther) return null;
            var (previous, next) = back ? (farther, nearer) : (nearer, farther);
            var even = PeriodLength(previous, next, frequency, basis);
            var (from, to) = (Math.Max(previous, start), Math.Min(next, end));
            var all = DayCount(from, to, basis);
            if (from == previous && to == next && all != even) return null;
            if (settlement >= to) gone = gone.Plus(Share(all));
            else if (settlement < from) ahead = ahead.Plus(Share(all));
            else
            {
                var (before, after) = (DayCount(from, settlement, basis), DayCount(settlement, to, basis));
                if (before + after != all || after <= 0) return null;
                gone = gone.Plus(Share(before));
                ahead = ahead.Plus(Share(after));
                (whole, length, rest) = (k, even, after);
            }
            days = days.Plus(Share(all));
            if (back ? previous <= start : next >= end) return new(days, gone, ahead, whole, length, rest);

            BigReal Share(int part) => Ratio(BigReal.Whole(part), BigReal.Of(even));
        }
        return null;
    }

    /// <summary>The odd period, null where an anchor at a month's end leaves two readings of the even periods that part.</summary>
    private static OddPeriod? AgreedOddPeriod(int start, int end, int settlement, int frequency, int basis, bool back)
    {
        if (OddPeriodOf(start, end, settlement, frequency, basis, back, atEnd: false) is not { } plain) return null;
        if (!IsMonthEnd(back ? end : start)) return plain;
        return OddPeriodOf(start, end, settlement, frequency, basis, back, atEnd: true) is { } atEnds
            && plain.Days.CompareTo(atEnds.Days) == 0 && plain.Gone.CompareTo(atEnds.Gone) == 0 && plain.Ahead.CompareTo(atEnds.Ahead) == 0
            && plain.Whole == atEnds.Whole && plain.Length == atEnds.Length && plain.Rest == atEnds.Rest
            ? plain
            : null;
    }

    /// <summary>A bond whose first period is odd: the first period, and the even ones from its coupon to the maturity.</summary>
    private static bool TryOddFirst(FunctionCall call, bool isPrice, out Bond bond, out OddPeriod first, out int after, out Operand failure)
    {
        (bond, first, after) = (default, default, 0);
        if (!TryTerms(call, 4, 8, [0], out var given, out failure)) return false;
        var (settlement, maturity, issue, firstCoupon) = ((int)given[0], (int)given[1], (int)given[2], (int)given[3]);
        var (rate, quoted, redemption, frequency, basis) = (given[4], given[5], given[6], Math.Truncate(given[7]), Math.Truncate(given[8]));
        failure = Outside;
        if (rate < 0 || quoted < 0 || (!isPrice && quoted == 0) || !IsFrequency(frequency) || !IsBasis(basis)
            || maturity <= firstCoupon || firstCoupon <= settlement || settlement <= issue) return false;
        // The first coupon is one of the maturity's.
        if (redemption <= 0 || CouponsAround(firstCoupon, maturity, (int)frequency) is not { Left: <= MostCoupons } later || later.Previous != firstCoupon
            || AgreedOddPeriod(issue, firstCoupon, settlement, (int)frequency, (int)basis, back: true) is not { } period)
        {
            failure = call.Evaluator.Refuse();
            return false;
        }
        (bond, first, after) = (BondOf(rate, quoted, redemption, frequency), period, later.Left);
        return true;
    }

    /// <summary>ODDFPRICE: PRICE with a first coupon for the odd period's days.</summary>
    private static Operand OddFPrice(FunctionCall call)
    {
        if (!TryOddFirst(call, isPrice: true, out var bond, out var first, out var after, out var failure)) return failure;
        var perPeriod = Ratio(bond.Quoted, bond.Frequency);
        if (Discount(perPeriod, BigReal.Whole(first.Whole).Plus(Ratio(BigReal.Whole(first.Rest), BigReal.Of(first.Length)))) is not { } factor) return call.Evaluator.Refuse();
        var later = WorthOfCoupons(bond, perPeriod, Ratio(factor, BigReal.One.Plus(perPeriod)), after);
        return Answer(call, Product(Product(bond.Coupon, first.Days), factor).Plus(later).Minus(Product(bond.Coupon, first.Gone)));
    }

    /// <summary>ODDFYIELD: the yield at which ODDFPRICE is the price.</summary>
    private static Operand OddFYield(FunctionCall call)
    {
        if (!TryOddFirst(call, isPrice: false, out var bond, out var first, out var after, out var failure)) return failure;
        var paid = bond.Quoted.Plus(Product(bond.Coupon, first.Gone));
        var start = first.Whole * first.Length + first.Rest;
        var flows = new List<CashFlows.Flow> { new(paid.Negated(), 0), new(Product(bond.Coupon, first.Days), 4 * start) };
        for (var k = 1; k <= after; k++) flows.Add(new(k == after ? bond.Coupon.Plus(bond.Redemption) : bond.Coupon, 4 * (start + k * first.Length)));
        return YieldAnswer(call, CashFlows.RateOf(flows, 4 * first.Length), bond);
    }

    /// <summary>A bond whose last period is odd.</summary>
    private static bool TryOddLast(FunctionCall call, bool isPrice, out Bond bond, out OddPeriod last, out Operand failure)
    {
        (bond, last) = (default, default);
        if (!TryTerms(call, 3, 7, [0], out var given, out failure)) return false;
        var (settlement, maturity, lastInterest) = ((int)given[0], (int)given[1], (int)given[2]);
        var (rate, quoted, redemption, frequency, basis) = (given[3], given[4], given[5], Math.Truncate(given[6]), Math.Truncate(given[7]));
        failure = Outside;
        if (rate < 0 || quoted < 0 || (!isPrice && quoted == 0) || !IsFrequency(frequency) || !IsBasis(basis) || maturity <= settlement || settlement <= lastInterest) return false;
        if (redemption <= 0 || AgreedOddPeriod(lastInterest, maturity, settlement, (int)frequency, (int)basis, back: false) is not { } period)
        {
            failure = call.Evaluator.Refuse();
            return false;
        }
        (bond, last) = (BondOf(rate, quoted, redemption, frequency), period);
        return true;
    }

    /// <summary>ODDLPRICE: the redemption and the odd period's interest, discounted by simple interest, less the interest accrued.</summary>
    private static Operand OddLPrice(FunctionCall call)
    {
        if (!TryOddLast(call, isPrice: true, out var bond, out var last, out var failure)) return failure;
        var growth = BigReal.One.Plus(Ratio(Product(last.Ahead, bond.Quoted), bond.Frequency));
        return Answer(call, Ratio(bond.Redemption.Plus(Product(last.Days, bond.Coupon)), growth).Minus(Product(last.Gone, bond.Coupon)));
    }

    /// <summary>ODDLYIELD: the yield at which ODDLPRICE is the price.</summary>
    private static Operand OddLYield(FunctionCall call)
    {
        if (!TryOddLast(call, isPrice: false, out var bond, out var last, out var failure)) return failure;
        var paid = bond.Quoted.Plus(Product(last.Gone, bond.Coupon));
        var gain = Ratio(bond.Redemption.Plus(Product(last.Days, bond.Coupon)).Minus(paid), paid);
        return Answer(call, Ratio(Product(gain, bond.Frequency), last.Ahead));
    }

    // ---- Interest accrued ----------------------------------------------------------------------------------------

    /// <summary>
    /// ACCRINT: the interest from the issue to a settlement not after the first interest date, over the coupon's periods
    /// the time touches. Refused: a settlement after the first interest date, and <c>calc_method</c> FALSE where the issue
    /// is before the settlement's own period, for which the page's words name no days.
    /// </summary>
    private static Operand AccrInt(FunctionCall call)
    {
        if (!TryTerms(call, 3, 6, [0], out var given, out var failure)) return failure;
        var fromIssue = true;
        if (call.Has(7) && !TryFlag(call, 7, out fromIssue, out failure)) return failure;
        var (issue, firstInterest, settlement, rate) = ((int)given[0], (int)given[1], (int)given[2], given[3]);
        var par = call.Operand(4).Kind == OperandKind.Missing ? 1000 : given[4];
        var (frequency, basis) = (Math.Truncate(given[5]), Math.Truncate(given[6]));
        if (rate <= 0 || par <= 0 || !IsFrequency(frequency) || !IsBasis(basis) || issue >= settlement) return Outside;
        if (settlement > firstInterest || AgreedOddPeriod(issue, firstInterest, settlement, (int)frequency, (int)basis, back: true) is not { } period) return call.Evaluator.Refuse();
        if (!fromIssue && !(MonthsFrom(firstInterest, -12 / (int)frequency * (period.Whole + 1), IsMonthEnd(firstInterest)) <= issue)) return call.Evaluator.Refuse();
        return Answer(call, Ratio(Product(Product(BigReal.Of(par), BigReal.Of(rate)), period.Gone), BigReal.Of(frequency)));
    }

    /// <summary>ACCRINTM: the interest from the issue to the settlement, all paid at the maturity.</summary>
    private static Operand AccrIntM(FunctionCall call)
    {
        if (!TryTerms(call, 2, 4, [0], out var given, out var failure)) return failure;
        var (issue, settlement, rate, par, basis) = ((int)given[0], (int)given[1], given[2], given[3], Math.Truncate(given[4]));
        if (rate <= 0 || par <= 0 || !IsBasis(basis) || issue >= settlement) return Outside;
        var (days, year) = YearFraction(issue, settlement, (int)basis);
        return Answer(call, Ratio(Product(Product(BigReal.Of(par), BigReal.Of(rate)), BigReal.Whole(days)), BigReal.Of(year)));
    }

    // ---- Securities at a discount --------------------------------------------------------------------------------

    /// <summary>DISC, INTRATE, PRICEDISC, RECEIVED and YIELDDISC: two amounts and the part of a year from settlement to maturity.</summary>
    private static Operand Discounted(FunctionCall call, Func<BigReal, BigReal, BigReal, BigReal?> answer)
    {
        if (!TryTerms(call, 2, 4, [0], out var given, out var failure)) return failure;
        var (settlement, maturity, first, second, basis) = ((int)given[0], (int)given[1], given[2], given[3], Math.Truncate(given[4]));
        if (first <= 0 || second <= 0 || !IsBasis(basis) || settlement >= maturity) return Outside;
        var (days, year) = YearFraction(settlement, maturity, (int)basis);
        return Answer(call, days > 0 ? answer(BigReal.Of(first), BigReal.Of(second), Ratio(BigReal.Whole(days), BigReal.Of(year))) : null);
    }

    /// <summary>DISC: the discount rate, (redemption - pr) / redemption over the part of a year.</summary>
    private static Operand Disc(FunctionCall call) => Discounted(call, (pr, redemption, part) => Ratio(Ratio(redemption.Minus(pr), redemption), part));

    /// <summary>INTRATE, and YIELDDISC of the price: (redemption - investment) / investment over the part of a year.</summary>
    private static Operand IntRate(FunctionCall call) => Discounted(call, (investment, redemption, part) => Ratio(Ratio(redemption.Minus(investment), investment), part));

    /// <summary>PRICEDISC: the redemption less its discount.</summary>
    private static Operand PriceDisc(FunctionCall call) => Discounted(call, (rate, redemption, part) => redemption.Minus(Product(Product(rate, redemption), part)));

    /// <summary>RECEIVED: the investment over 1 less the discount, refused where nothing is left of the 1.</summary>
    private static Operand Received(FunctionCall call) => Discounted(call, (investment, rate, part) =>
    {
        var left = BigReal.One.Minus(Product(rate, part));
        return left.Sign > 0 ? Ratio(investment, left) : null;
    });

    /// <summary>
    /// PRICEMAT and YIELDMAT: a security that pays its interest at the maturity. The page counts the days from issue to
    /// maturity, from issue to settlement and from settlement to maturity over one year; where the basis gives them years
    /// of different lengths, or days that do not add up, they are refused.
    /// </summary>
    private static Operand AtMaturity(FunctionCall call, bool isPrice)
    {
        if (!TryTerms(call, 3, 5, [0], out var given, out var failure)) return failure;
        var (settlement, maturity, issue, rate, quoted, basis) = ((int)given[0], (int)given[1], (int)given[2], given[3], given[4], Math.Truncate(given[5]));
        if (rate < 0 || quoted < 0 || (!isPrice && quoted == 0) || !IsBasis(basis) || settlement >= maturity) return Outside;
        if (issue >= settlement) return call.Evaluator.Refuse();
        var all = YearFraction(issue, maturity, (int)basis);
        var before = YearFraction(issue, settlement, (int)basis);
        var after = YearFraction(settlement, maturity, (int)basis);
        if (all.Year != before.Year || all.Year != after.Year || before.Days + after.Days != all.Days || after.Days <= 0) return call.Evaluator.Refuse();
        var year = BigReal.Of(all.Year);
        var interest = Product(BigReal.Of(rate), Hundred);
        var end = Hundred.Plus(Product(interest, Ratio(BigReal.Whole(all.Days), year)));
        var accrued = Product(interest, Ratio(BigReal.Whole(before.Days), year));
        var ahead = Ratio(BigReal.Whole(after.Days), year);
        if (isPrice) return Answer(call, Ratio(end, BigReal.One.Plus(Product(ahead, BigReal.Of(quoted)))).Minus(accrued));
        var cost = BigReal.Of(quoted).Plus(accrued);
        return Answer(call, Ratio(Ratio(end.Minus(cost), cost), ahead));
    }

    private static Operand PriceMat(FunctionCall call) => AtMaturity(call, isPrice: true);

    private static Operand YieldMat(FunctionCall call) => AtMaturity(call, isPrice: false);

    // ---- Treasury bills ------------------------------------------------------------------------------------------

    /// <summary>The days of a Treasury bill and its number, <c>#NUM!</c> past a calendar year; a bill of no days is refused.</summary>
    private static Operand Bill(FunctionCall call, Func<BigReal, int, BigReal?> answer, bool noDaysIsOutside = false)
    {
        if (!TryTerms(call, 2, 3, [], out var given, out var failure)) return failure;
        var (settlement, maturity, quoted) = ((int)given[0], (int)given[1], given[2]);
        if (quoted <= 0 || settlement > maturity || (noDaysIsOutside && settlement == maturity)) return Outside;
        if (settlement < FirstTrueDay || settlement == maturity) return call.Evaluator.Refuse();
        if (maturity > MonthsFrom(settlement, 12, atEnd: false)) return Outside;
        return Answer(call, answer(BigReal.Of(quoted), maturity - settlement));
    }

    /// <summary>
    /// TBILLEQ: 365 rate / (360 - rate days), the page's formula. A bond's yield compounds after half a year, which the
    /// formula does not, so more than 182 days are refused until Excel is asked.
    /// </summary>
    private static Operand TBillEq(FunctionCall call) => Bill(call, (rate, days) =>
    {
        var left = BankYear.Minus(Product(rate, BigReal.Whole(days)));
        return days > 182 || left.Sign <= 0 ? null : Ratio(Product(BigReal.Whole(365), rate), left);
    });

    /// <summary>TBILLPRICE: 100 (1 - discount days / 360), refused where nothing is left.</summary>
    private static Operand TBillPrice(FunctionCall call) => Bill(call, (rate, days) =>
    {
        var left = BigReal.One.Minus(Ratio(Product(rate, BigReal.Whole(days)), BankYear));
        return left.Sign > 0 ? Product(Hundred, left) : null;
    });

    /// <summary>TBILLYIELD: (100 - pr) / pr times 360 / days.</summary>
    private static Operand TBillYield(FunctionCall call) => Bill(call, (paid, days) => Ratio(Product(Ratio(Hundred.Minus(paid), paid), BankYear), BigReal.Whole(days)), noDaysIsOutside: true);
}
