namespace ExSheet.Engine.Formulas;

/// <summary>The functions of depreciation (the Script Core's <c>depreciation.ts</c>; ADR-0844), each answer the exact one rounded once.</summary>
internal static partial class FunctionLibrary
{
    /// <summary>The most periods VDB steps through before it turns to straight-line depreciation; past it, it is refused.</summary>
    private const int MostPeriods = 20_000;

    /// <summary>SLN: (cost - salvage) / life.</summary>
    private static Operand Sln(FunctionCall call)
    {
        if (!TryPlainArguments(call, 3, [], out var numbers, out var failure)) return failure;
        if (numbers[2] == 0) return Operand.Of(ErrorValue.Div0);
        return Number(BigReal.Of(numbers[0]).Minus(BigReal.Of(numbers[1])).DividedBy(BigReal.Of(numbers[2]), Bits).ToDouble());
    }

    /// <summary>SYD: (cost - salvage) (life - per + 1) 2 / (life (life + 1)). <c>per</c> past <c>life</c> is <c>#NUM!</c>. Refused: a cost or salvage below 0, and a <c>per</c> below 1.</summary>
    private static Operand Syd(FunctionCall call)
    {
        if (!TryPlainArguments(call, 4, [], out var numbers, out var failure)) return failure;
        var (cost, salvage, life, period) = (numbers[0], numbers[1], numbers[2], numbers[3]);
        if (life <= 0 || period <= 0 || period > life) return Outside;
        if (cost < 0 || salvage < 0 || period < 1) return call.Evaluator.Refuse();
        var years = BigReal.Of(life);
        var left = years.Minus(BigReal.Of(period)).Plus(BigReal.One);
        return Number(BigReal.Of(cost).Minus(BigReal.Of(salvage)).Times(left, 2 * Bits).Scaled(1).DividedBy(years.Times(years.Plus(BigReal.One), 2 * Bits), Bits).ToDouble());
    }

    /// <summary>
    /// DB: a fixed share of what is left, 1 - (salvage / cost)^(1 / life) to three decimals, the first year for
    /// <c>month</c> months and a year after the last for the rest of its twelve. Refused: parts of a period, a cost of 0,
    /// and a salvage above the cost.
    /// </summary>
    private static Operand Db(FunctionCall call)
    {
        if (!TryPlainArguments(call, 4, [12], out var numbers, out var failure)) return failure;
        var (cost, salvage, life, period, month) = (numbers[0], numbers[1], numbers[2], numbers[3], numbers[4]);
        if (cost < 0 || salvage < 0 || life <= 0 || period <= 0 || month < 1 || month > 12) return Outside;
        if (cost == 0 || salvage > cost || !IsWhole(life) || !IsWhole(period) || !IsWhole(month)) return call.Evaluator.Refuse();
        if (period > (month == 12 ? life : life + 1)) return Outside;
        var value = BigReal.Of(cost);
        var keeps = salvage == 0 ? BigReal.Zero : BigReal.Exp(BigReal.Ln(BigReal.Of(salvage).DividedBy(value, Bits), Bits).DividedBy(BigReal.Of(life), Bits), Bits);
        // Rounded half up to thousandths.
        var thousand = BigReal.Whole(1000);
        var share = BigReal.Of(Math.Floor(BigReal.One.Minus(keeps).Times(thousand, Bits).ToDouble() + 0.5)).DividedBy(thousand, Bits);
        var firstYear = BigReal.Of(month).DividedBy(BigReal.Whole(12), Bits);
        var first = value.Times(share, Bits).Times(firstYear, Bits);
        if (period == 1) return Number(first.ToDouble());
        var left = value.Minus(first).Times(CashFlows.Raised(BigReal.One.Minus(share), period - 2), Bits);
        var taken = left.Times(share, Bits);
        return Number((period > life ? taken.Times(BigReal.One.Minus(firstYear), Bits) : taken).ToDouble());
    }

    /// <summary>What a declining balance is worth after <paramref name="periods"/> whole periods, and never below the salvage.</summary>
    private static BigReal Declined(BigReal cost, BigReal salvage, BigReal share, double periods)
    {
        var left = cost.Times(CashFlows.Raised(BigReal.One.Minus(share), periods), Bits);
        return left.CompareTo(salvage) < 0 ? salvage : left;
    }

    /// <summary><c>factor / life</c>, at most 1.</summary>
    private static BigReal Declining(double factor, double life) => factor >= life ? BigReal.One : BigReal.Of(factor).DividedBy(BigReal.Of(life), Bits);

    /// <summary>DDB: <c>factor / life</c> of what is left, never below the salvage. Refused: a part of a period, and a salvage above the cost.</summary>
    private static Operand Ddb(FunctionCall call)
    {
        if (!TryPlainArguments(call, 4, [2], out var numbers, out var failure)) return failure;
        var (cost, salvage, life, period, factor) = (numbers[0], numbers[1], numbers[2], numbers[3], numbers[4]);
        if (cost < 0 || salvage < 0 || life <= 0 || period <= 0 || period > life || factor <= 0) return Outside;
        if (salvage > cost || !IsWhole(period)) return call.Evaluator.Refuse();
        var share = Declining(factor, life);
        var (value, floor) = (BigReal.Of(cost), BigReal.Of(salvage));
        return Number(Declined(value, floor, share, period - 1).Minus(Declined(value, floor, share, period)).ToDouble());
    }

    /// <summary>
    /// VDB: the depreciation from one time to another by a declining balance, which turns to a straight line from the first
    /// period where that is more, unless <c>no_switch</c>; the last period counts by its part. Refused: a start within a
    /// period, a life that is no whole number, and a salvage above the cost.
    /// </summary>
    private static Operand Vdb(FunctionCall call)
    {
        if (!TryPlainArguments(call, 5, [2], out var numbers, out var failure)) return failure;
        if (!TryFlag(call, 6, out var straight, out failure)) return failure;
        var (cost, salvage, life, start, end, factor) = (numbers[0], numbers[1], numbers[2], numbers[3], numbers[4], numbers[5]);
        if (cost < 0 || salvage < 0 || life <= 0 || start < 0 || end < start || end > life || factor <= 0) return Outside;
        if (salvage > cost || !IsWhole(life) || !IsWhole(start)) return call.Evaluator.Refuse();
        var share = Declining(factor, life);
        var (value, floor) = (BigReal.Of(cost), BigReal.Of(salvage));
        var turn = double.PositiveInfinity;
        if (!straight)
        {
            var left = value;
            for (var period = 0; period < end; period++)
            {
                var rest = left.Minus(floor);
                if (rest.Sign <= 0) break;
                var part = left.Times(share, Bits);
                // More by a straight line over the periods left.
                if (rest.CompareTo(part.Times(BigReal.Of(life - period), Bits)) > 0)
                {
                    turn = period;
                    break;
                }
                if (period == MostPeriods) return call.Evaluator.Refuse();
                left = left.Minus(part).Kept(Bits);
            }
        }
        var last = Math.Floor(end);
        var taken = WorthAfter(start).Minus(WorthAfter(last));
        if (end > last) taken = taken.Plus(WorthAfter(last).Minus(WorthAfter(last + 1)).Times(BigReal.Of(end).Minus(BigReal.Of(last)), Bits));
        return Number(taken.ToDouble());

        BigReal WorthAfter(double periods)
        {
            if (periods <= turn) return Declined(value, floor, share, periods);
            var left = Declined(value, floor, share, turn);
            return left.Minus(left.Minus(floor).Times(BigReal.Of(periods - turn), Bits).DividedBy(BigReal.Of(life - turn), Bits));
        }
    }

    /// <param name="Cost">The cost of the asset.</param>
    /// <param name="Salvage">What it is worth at the end.</param>
    /// <param name="Period">The period asked for, from 0.</param>
    /// <param name="Rate">The rate of depreciation.</param>
    /// <param name="Part">The part of a year in the first period.</param>
    private readonly record struct FrenchAsset(BigReal Cost, BigReal Salvage, double Period, double Rate, BigReal Part);

    /// <summary>
    /// The arguments of AMORLINC and AMORDEGRC. A basis other than 0, 1, 3 and 4 is <c>#NUM!</c>. The page names no other
    /// failure, so the rest is refused: amounts, periods or a rate out of their sense, a first period that is empty or
    /// longer than a year, and under the actual basis one in two calendar years.
    /// </summary>
    private static bool TryFrench(FunctionCall call, out FrenchAsset asset, out Operand failure)
    {
        asset = default;
        if (!TryWorkdayDate(call, 1, out var purchased, out failure) || !TryWorkdayDate(call, 2, out var first, out failure)) return false;
        if (!TryPlainArguments(call, 6, [0], out var numbers, out failure)) return false;
        var (cost, salvage, period, rate, basis) = (numbers[0], numbers[3], numbers[4], numbers[5], Math.Truncate(numbers[6]));
        failure = Outside;
        if (basis is not (0 or 1 or 3 or 4)) return false;
        if (cost <= 0 || salvage < 0 || salvage > cost || rate <= 0 || !IsWhole(period) || period < 0 || purchased >= first
            || (basis == 1 && DateSerial.ToDate(purchased).Year != DateSerial.ToDate(first).Year))
        {
            failure = call.Evaluator.Refuse();
            return false;
        }
        var (days, year) = YearFraction(purchased, first, (int)basis);
        if (days <= 0 || days > year)
        {
            failure = call.Evaluator.Refuse();
            return false;
        }
        asset = new(BigReal.Of(cost), BigReal.Of(salvage), period, rate, BigReal.Of(days).DividedBy(BigReal.Of(year), Bits));
        return true;
    }

    /// <summary>AMORLINC: <c>rate</c> of the cost each period, the first by its part of a year, until the cost less the salvage is taken.</summary>
    private static Operand AmorLinc(FunctionCall call)
    {
        if (!TryFrench(call, out var given, out var failure)) return failure;
        var whole = given.Cost.Times(BigReal.Of(given.Rate), Bits);
        var total = given.Cost.Minus(given.Salvage);
        return Number(TakenAfter(given.Period + 1).Minus(TakenAfter(given.Period)).ToDouble());

        BigReal TakenAfter(double count)
        {
            if (count == 0) return BigReal.Zero;
            var taken = whole.Times(given.Part.Plus(BigReal.Of(count - 1)), Bits);
            return taken.CompareTo(total) > 0 ? total : taken;
        }
    }

    /// <summary>
    /// AMORDEGRC: as AMORLINC of what is left, the rate multiplied by a coefficient for the asset's life (1 / rate), each
    /// period rounded to a whole number. A life below 3, or between 4 and 5, is <c>#NUM!</c>. The last periods, whose rate
    /// the page raises to 50 and 100 percent without saying which they are, are refused.
    /// </summary>
    private static Operand AmorDegrc(FunctionCall call)
    {
        if (!TryFrench(call, out var given, out var failure)) return failure;
        var life = 1 / given.Rate;
        if (life < 3 || (life > 4 && life < 5)) return Outside;
        if (given.Period > life - 3) return call.Evaluator.Refuse();
        var share = BigReal.Of(given.Rate).Times(BigReal.Of(life <= 4 ? 1.5 : life <= 6 ? 2 : 2.5), Bits);
        var left = given.Cost;
        var taken = 0.0;
        for (var period = 0; period <= given.Period; period++)
        {
            var exact = left.Times(share, Bits);
            taken = Math.Floor((period == 0 ? exact.Times(given.Part, Bits) : exact).ToDouble() + 0.5);
            left = left.Minus(BigReal.Of(taken));
            if (left.CompareTo(given.Salvage) < 0) return call.Evaluator.Refuse();
        }
        return Number(taken);
    }
}
