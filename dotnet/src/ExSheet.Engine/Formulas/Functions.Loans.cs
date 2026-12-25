using System.Globalization;
using System.Numerics;

namespace ExSheet.Engine.Formulas;

/// <summary>
/// The functions of interest, loans and cash flows (the Script Core's <c>loans.ts</c>; ADR-0844). Each answer is the
/// mathematically exact one, of the doubles the arguments hold, rounded once, as the distributions' are (ADR-0841). A
/// rate that is searched for is given only where it is the only one.
/// </summary>
internal static partial class FunctionLibrary
{
    /// <summary>The largest whole number told apart from its neighbours.</summary>
    private const double MostWhole = 9_007_199_254_740_991;

    private static bool IsWhole(double number) => Math.Abs(number) <= MostWhole && number == Math.Truncate(number);

    /// <summary>The arguments as numbers, those left out at the end as <paramref name="fallbacks"/> say; a boolean is refused (<see cref="TryPlainNumber"/>).</summary>
    private static bool TryPlainArguments(FunctionCall call, int required, double[] fallbacks, out double[] numbers, out Operand failure)
    {
        numbers = new double[required + fallbacks.Length];
        failure = default;
        for (var i = 0; i < numbers.Length; i++)
        {
            if (i >= required && !call.Has(i)) numbers[i] = fallbacks[i - required];
            else if (!TryPlainNumber(call, i, out numbers[i], out failure)) return false;
        }
        return true;
    }

    private static Operand RateAnswer(FunctionCall call, CashFlows.RateFound found) => found.None ? Outside : Answer(call, found.Rate);

    /// <summary>The failures met while the arguments are read. Excel's order among them was not seen, so two that differ are refused.</summary>
    private sealed class Failures
    {
        private ErrorValue? _first;
        private bool _several;

        public void Add(ErrorValue error)
        {
            if (_first is { } first && first != error) _several = true;
            _first = error;
        }

        public Operand? Answer(FunctionCall call) => _several ? call.Evaluator.Refuse() : _first is { } error ? Operand.Of(error) : null;
    }

    // ---- Cash flows ----------------------------------------------------------------------------------------------

    /// <summary>
    /// NPV: the values, from the end of the first period on, at the rate. In a range only numbers count (NPV-003); a rate
    /// of -1 is <c>#DIV/0!</c> (NPV-004). Refused: a rate below -1, an Error Value or no number among the values, and a
    /// boolean or a text typed, for which the documentation and the other functions part.
    /// </summary>
    private static Operand Npv(FunctionCall call)
    {
        if (!TryPlainNumber(call, 0, out var rate, out var failure)) return failure;
        for (var i = 1; i < call.Count; i++)
        {
            var operand = call.Operand(i);
            if (operand.Kind == OperandKind.Missing
                || (operand.Kind == OperandKind.Scalar && operand.Scalar is { Kind: not ValueKind.Number, IsError: false })) return call.Evaluator.Refuse();
        }
        var values = new List<double>();
        if (CollectNumbers(call, values, 1) is not null || values.Count == 0 || rate < -1) return call.Evaluator.Refuse();
        if (rate == -1) return Operand.Of(ErrorValue.Div0);
        return Number(PresentWorth(values, BigReal.One.Plus(BigReal.Of(rate))).ToDouble());
    }

    /// <summary>The values, one period apart, a period before the first.</summary>
    private static BigReal PresentWorth(List<double> values, BigReal growth)
    {
        var discount = BigReal.One.DividedBy(growth, Bits);
        var worth = BigReal.Zero;
        var largest = BigReal.Zero;
        for (var i = values.Count - 1; i >= 0; i--)
        {
            var value = BigReal.Of(values[i]);
            worth = worth.Plus(value).Times(discount, Bits);
            largest = (value.Top > largest.Top ? value : largest).Times(discount, Bits);
        }
        return CashFlows.Settled(worth, largest);
    }

    /// <summary>
    /// IRR: the rate at which the values, one period apart, are worth 0 (<see cref="CashFlows.RateOf"/>). Text, booleans
    /// and blanks in a range are passed over and take no period (IRR-037, IRR-043); an Error Value there is
    /// <c>#VALUE!</c> (IRR-049); without both a payment and a receipt it is <c>#NUM!</c> (IRR-031). The guess chooses
    /// nothing, there being one answer, but one of -1 or below is <c>#VALUE!</c> as Excel's is (IRR-005, IRR-053).
    /// </summary>
    private static Operand Irr(FunctionCall call)
    {
        var guess = 0.1;
        if (call.Has(1) && !TryNumber(call, 1, out guess, out var failure)) return failure;
        if (guess <= -1) return Operand.Of(ErrorValue.Value);
        if (!IsArray(call.Operand(0))) return call.Evaluator.Refuse();
        var values = new List<CashFlows.Flow>();
        foreach (var value in call.Evaluator.RangeValues(call.Operand(0)))
        {
            if (value.IsError) return Operand.Of(ErrorValue.Value);
            if (value.Kind == ValueKind.Number) values.Add(new(BigReal.Of(value.Number), values.Count));
        }
        return RateAnswer(call, CashFlows.RateOf(values, 1));
    }

    /// <summary>One cell of XIRR's ranges as a number: a blank is 0, and text is read as a number (XIRR-037, XIRR-064, XIRR-065).</summary>
    private static double CashNumber(FunctionCall call, Value? cell, Failures failures)
    {
        if (cell is not { } value) return 0;
        if (value.IsError)
        {
            failures.Add(value.Error);
            return 0;
        }
        if (value.Kind == ValueKind.Boolean)
        {
            failures.Add(ErrorValue.Value);
            return 0;
        }
        var number = call.Evaluator.ToNumber(value, out var error);
        if (error is not { } e) return number;
        failures.Add(e);
        return 0;
    }

    /// <summary>
    /// XIRR: the yearly rate at which the values, each on its date, are worth 0, a year 365 days
    /// (<see cref="CashFlows.RateOf"/>). A guess of -1 or below is <c>#NUM!</c> whatever else is wrong (XIRR-053). So are
    /// ranges of different sizes, a date before the first or outside the calendar, and values without both a payment and a
    /// receipt (XIRR-061, 062, 066, 067); a boolean is <c>#VALUE!</c>, and an Error Value is the result (XIRR-043,
    /// XIRR-049). Refused: more than 1,000,000 cells.
    /// </summary>
    private static Operand XIrr(FunctionCall call)
    {
        var guess = 0.1;
        if (call.Has(2) && !TryNumber(call, 2, out guess, out var failure)) return failure;
        if (guess <= -1) return Outside;
        if (CellCount(call.Operand(0)) > 1_000_000 || CellCount(call.Operand(1)) > 1_000_000) return call.Evaluator.Refuse();
        var failures = new Failures();
        if (CellCount(call.Operand(0)) != CellCount(call.Operand(1))) failures.Add(ErrorValue.Num);
        var amounts = CellsOf(call, 0).ConvertAll(cell => CashNumber(call, cell, failures));
        var days = CellsOf(call, 1).ConvertAll(cell => Math.Floor(CashNumber(call, cell, failures)));
        if (days.Exists(day => day < 0 || day > DateSerial.Maximum || day < days[0])) failures.Add(ErrorValue.Num);
        if (failures.Answer(call) is { } failed) return failed;
        return RateAnswer(call, CashFlows.RateOf(amounts.Select((amount, i) => new CashFlows.Flow(BigReal.Of(amount), days[i] - days[0])), 365));
    }

    /// <summary>
    /// MIRR: the receipts carried to the last period at <c>reinvest_rate</c>, over the payments brought to the first at
    /// <c>finance_rate</c>, as a rate per period. Text, booleans and blanks in a range are passed over; without both a
    /// payment and a receipt it is <c>#DIV/0!</c>. Refused: a rate of -1 or below.
    /// </summary>
    private static Operand Mirr(FunctionCall call)
    {
        if (!TryArray(call, 0, out var array, out var failure)) return failure;
        if (!TryPlainNumber(call, 1, out var finance, out failure) || !TryPlainNumber(call, 2, out var reinvest, out failure)) return failure;
        var values = new List<double>();
        foreach (var value in array.NonBlank())
        {
            if (value.IsError) return Operand.Of(value);
            if (value.Kind == ValueKind.Number) values.Add(value.Number);
        }
        if (!values.Exists(value => value > 0) || !values.Exists(value => value < 0)) return Operand.Of(ErrorValue.Div0);
        if (finance <= -1 || reinvest <= -1) return call.Evaluator.Refuse();
        var (paying, earning) = (BigReal.One.Plus(BigReal.Of(finance)), BigReal.One.Plus(BigReal.Of(reinvest)));
        var paid = BigReal.Zero;
        for (var i = values.Count - 1; i >= 0; i--) paid = paid.DividedBy(paying, Bits).Minus(BigReal.Of(Math.Min(0, values[i]))).Kept(Bits);
        var earned = BigReal.Zero;
        foreach (var value in values) earned = earned.Times(earning, Bits).Plus(BigReal.Of(Math.Max(0, value))).Kept(Bits);
        return Answer(call, CashFlows.GrowthLessOne(earned.DividedBy(paid, Bits).Minus(BigReal.One), BigReal.One.DividedBy(BigReal.Whole(values.Count - 1), Bits)));
    }

    /// <summary>FVSCHEDULE: the principal after each rate in turn, a blank a rate of 0; anything else that is no number is <c>#VALUE!</c>.</summary>
    private static Operand FvSchedule(FunctionCall call)
    {
        if (!TryPlainNumber(call, 0, out var principal, out var failure)) return failure;
        if (!TryArray(call, 1, out var schedule, out failure)) return failure;
        var worth = BigReal.Of(principal);
        foreach (var value in schedule.NonBlank())
        {
            if (value.IsError) return Operand.Of(value);
            if (value.Kind != ValueKind.Number) return Operand.Of(ErrorValue.Value);
            worth = worth.Times(BigReal.One.Plus(BigReal.Of(value.Number)), Bits);
        }
        return Number(worth.ToDouble());
    }

    // ---- Annuities -----------------------------------------------------------------------------------------------

    /// <summary>
    /// RATE: the rate per period of an annuity (<see cref="CashFlows.AnnuityRate"/>). <c>nper</c> of 0 or below is
    /// <c>#NUM!</c> (RATE-007), as is an annuity that no rate fits (RATE-010); the guess chooses nothing, but one of -1 or
    /// below is <c>#VALUE!</c> (RATE-011).
    /// </summary>
    private static Operand Rate(FunctionCall call)
    {
        double[] numbers = [0, 0, 0, 0, 0, 0.1];
        for (var i = 0; i < 6; i++)
        {
            if ((i < 3 || call.Has(i)) && !TryNumber(call, i, out numbers[i], out var failure)) return failure;
        }
        var failures = new Failures();
        if (numbers[5] <= -1) failures.Add(ErrorValue.Value);
        if (numbers[0] <= 0) failures.Add(ErrorValue.Num);
        return failures.Answer(call) ?? RateAnswer(call, CashFlows.AnnuityRate(numbers[0], numbers[1], numbers[2], numbers[3], numbers[4] != 0));
    }

    /// <summary>A loan: its rate above -1, its whole number of periods, its worth at the start and the end, and its payment.</summary>
    private sealed class Loan
    {
        private readonly BigReal _rate, _present, _future;
        private readonly BigReal? _payment;
        private readonly bool _atStart;

        public Loan(double rate, double periods, double present, double future, bool atStart)
        {
            (_rate, _present, _future, _atStart) = (BigReal.Of(rate), BigReal.Of(present), BigReal.Of(future), atStart);
            var n = BigReal.Of(periods);
            if (rate == 0)
            {
                _payment = _present.Plus(_future).DividedBy(n, Bits).Negated();
                return;
            }
            if (CashFlows.GrowthLessOne(_rate, n) is not { } growth) return;
            var due = atStart ? BigReal.One.Plus(_rate) : BigReal.One;
            // pv g + fv = pv (g - 1) + (pv + fv)
            var owed = _present.Times(growth, Bits).Plus(_present.Plus(_future));
            _payment = CashFlows.Settled(owed, _present.Times(growth, Bits).Abs().Plus(_present.Abs())).Times(_rate, Bits).DividedBy(growth.Times(due, Bits), Bits).Negated();
        }

        /// <summary>What is owed after <paramref name="count"/> payments; before the first, the present value.</summary>
        private BigReal? Balance(double count)
        {
            if (_payment is not { } payment) return null;
            if (count == 0) return _present;
            if (_rate.Sign == 0) return _present.Plus(payment.Times(BigReal.Of(count), Bits));
            if (CashFlows.GrowthLessOne(_rate, BigReal.Of(count)) is not { } paid) return null;
            if (CashFlows.GrowthLessOne(_rate, BigReal.Of(_atStart ? count - 1 : count)) is not { } lent) return null;
            return _present.Times(lent.Plus(BigReal.One), Bits).Plus(payment.Times(paid, Bits).DividedBy(_rate, Bits));
        }

        /// <summary>What the payments from <paramref name="from"/> to <paramref name="to"/> pay back: the change of what is owed.</summary>
        public BigReal? Principal(double from, double to) =>
            Balance(from - 1) is { } before && Balance(to) is { } after ? CashFlows.Settled(after.Minus(before), _present.Plus(_future)) : null;

        /// <summary>What the payments from <paramref name="from"/> to <paramref name="to"/> pay for the money lent: what they do not pay back.</summary>
        public BigReal? Interest(double from, double to)
        {
            if (Principal(from, to) is not { } paidBack || _payment is not { } payment) return null;
            var paid = payment.Times(BigReal.Of(to - from + 1), Bits);
            return CashFlows.Settled(paid.Minus(paidBack), paid);
        }
    }

    /// <summary>IPMT and PPMT: <c>per</c> from 1 to <c>nper</c>, else <c>#NUM!</c>. Refused: a rate of -1 or below, and a part of a period.</summary>
    private static Operand OfPeriod(FunctionCall call, Func<Loan, double, BigReal?> part)
    {
        if (!TryPlainArguments(call, 4, [0, 0], out var numbers, out var failure)) return failure;
        if (numbers[0] <= -1 || !IsWhole(numbers[1]) || !IsWhole(numbers[2])) return call.Evaluator.Refuse();
        if (numbers[1] < 1 || numbers[1] > numbers[2]) return Outside;
        return Answer(call, part(new Loan(numbers[0], numbers[2], numbers[3], numbers[4], numbers[5] != 0), numbers[1]));
    }

    /// <summary>IPMT: the interest in one payment.</summary>
    private static Operand Ipmt(FunctionCall call) => OfPeriod(call, (loan, period) => loan.Interest(period, period));

    /// <summary>PPMT: what one payment pays back.</summary>
    private static Operand Ppmt(FunctionCall call) => OfPeriod(call, (loan, period) => loan.Principal(period, period));

    /// <summary>CUMIPMT and CUMPRINC. Refused: a part of a period.</summary>
    private static Operand OfPeriods(FunctionCall call, Func<Loan, double, double, BigReal?> part)
    {
        if (!TryPlainArguments(call, 6, [], out var numbers, out var failure)) return failure;
        var (periods, from, to) = (numbers[1], numbers[3], numbers[4]);
        if (numbers[0] <= 0 || periods <= 0 || numbers[2] <= 0 || from < 1 || to < 1 || from > to || numbers[5] is not (0 or 1)) return Outside;
        if (!IsWhole(periods) || !IsWhole(from) || !IsWhole(to)) return call.Evaluator.Refuse();
        if (to > periods) return Outside;
        return Answer(call, part(new Loan(numbers[0], periods, numbers[2], 0, numbers[5] == 1), from, to));
    }

    /// <summary>CUMIPMT: the interest in the payments from one to another.</summary>
    private static Operand CumIpmt(FunctionCall call) => OfPeriods(call, (loan, from, to) => loan.Interest(from, to));

    /// <summary>CUMPRINC: what the payments from one to another pay back.</summary>
    private static Operand CumPrinc(FunctionCall call) => OfPeriods(call, (loan, from, to) => loan.Principal(from, to));

    /// <summary>ISPMT: the interest of a loan paid back in even parts, pv rate (per / nper - 1), the periods counted from 0.</summary>
    private static Operand IsPmt(FunctionCall call)
    {
        if (!TryPlainArguments(call, 4, [], out var numbers, out var failure)) return failure;
        if (numbers[2] == 0) return Operand.Of(ErrorValue.Div0);
        var periods = BigReal.Of(numbers[2]);
        return Number(BigReal.Of(numbers[3]).Times(BigReal.Of(numbers[0]), Bits).Times(BigReal.Of(numbers[1]).Minus(periods), Bits).DividedBy(periods, Bits).ToDouble());
    }

    /// <summary>
    /// NPER: the periods an annuity takes, ln((pmt (1 + r type) - fv r) / (pmt (1 + r type) + pv r)) / ln(1+r).
    /// <c>#NUM!</c> where it is never paid. Refused: a rate of -1 or below, and payments that change nothing.
    /// </summary>
    private static Operand NPer(FunctionCall call)
    {
        if (!TryPlainArguments(call, 3, [0, 0], out var numbers, out var failure)) return failure;
        var (r, payment, present, future) = (BigReal.Of(numbers[0]), BigReal.Of(numbers[1]), BigReal.Of(numbers[2]), BigReal.Of(numbers[3]));
        var growth = BigReal.One.Plus(r);
        if (growth.Sign <= 0) return call.Evaluator.Refuse();
        var total = present.Plus(future);
        if (r.Sign == 0) return payment.Sign == 0 ? call.Evaluator.Refuse() : Number(total.DividedBy(payment, Bits).Negated().ToDouble());
        var paid = numbers[4] == 0 ? payment : payment.Times(growth, 2 * Bits);
        var divisor = paid.Plus(present.Times(r, 2 * Bits));
        if (divisor.Sign == 0) return call.Evaluator.Refuse();
        var ratioLessOne = total.Times(r, Bits).DividedBy(divisor, Bits).Negated();
        if (BigReal.One.Plus(ratioLessOne).Sign <= 0) return Outside;
        return Number(BigReal.Ln1p(ratioLessOne, Bits).DividedBy(BigReal.Ln1p(r, Bits), Bits).ToDouble());
    }

    // ---- Rates of growth -----------------------------------------------------------------------------------------

    /// <summary>PDURATION: the periods a value takes to grow to another; an argument of 0 or below is <c>#NUM!</c>.</summary>
    private static Operand PDuration(FunctionCall call)
    {
        if (!TryPlainArguments(call, 3, [], out var numbers, out var failure)) return failure;
        if (numbers[0] <= 0 || numbers[1] <= 0 || numbers[2] <= 0) return Outside;
        var grown = BigReal.Of(numbers[2]).DividedBy(BigReal.Of(numbers[1]), Bits);
        return Number(BigReal.Ln(grown, Bits).DividedBy(BigReal.Ln1p(BigReal.Of(numbers[0]), Bits), Bits).ToDouble());
    }

    /// <summary>RRI: the rate per period at which a value grows to another. Refused: values not above 0.</summary>
    private static Operand Rri(FunctionCall call)
    {
        if (!TryPlainArguments(call, 3, [], out var numbers, out var failure)) return failure;
        if (numbers[0] <= 0) return Outside;
        if (numbers[1] <= 0 || numbers[2] <= 0) return call.Evaluator.Refuse();
        var present = BigReal.Of(numbers[1]);
        var grown = BigReal.Of(numbers[2]).Minus(present).DividedBy(present, Bits);
        return Answer(call, CashFlows.GrowthLessOne(grown, BigReal.One.DividedBy(BigReal.Of(numbers[0]), Bits)));
    }

    /// <summary>The rate and the periods a year of EFFECT and NOMINAL, the periods cut down to a whole number.</summary>
    private static bool TryYearly(FunctionCall call, out BigReal given, out BigReal periods, out Operand failure)
    {
        given = periods = default;
        if (!TryPlainArguments(call, 2, [], out var numbers, out failure)) return false;
        var whole = Math.Truncate(numbers[1]);
        failure = Outside;
        if (numbers[0] <= 0 || whole < 1) return false;
        (given, periods) = (BigReal.Of(numbers[0]), BigReal.Of(whole));
        return true;
    }

    /// <summary>EFFECT: (1 + rate / n)^n - 1.</summary>
    private static Operand Effect(FunctionCall call) =>
        TryYearly(call, out var given, out var periods, out var failure) ? Answer(call, CashFlows.GrowthLessOne(given.DividedBy(periods, Bits), periods)) : failure;

    /// <summary>NOMINAL: n ((1 + rate)^(1/n) - 1).</summary>
    private static Operand Nominal(FunctionCall call) =>
        TryYearly(call, out var given, out var periods, out var failure)
            ? Answer(call, CashFlows.GrowthLessOne(given, BigReal.One.DividedBy(periods, Bits))?.Times(periods, Bits)) : failure;

    // ---- Prices in fractions -------------------------------------------------------------------------------------

    /// <summary>A decimal's shortest digits as an exact number: 1.02 is 102/100, not the double nearest it.</summary>
    private static BigReal AsWritten(double number)
    {
        // The runtime's own shortest text, with an exponent only where it is far from 0.
        var split = Math.Abs(number).ToString("R", CultureInfo.InvariantCulture).Split('E');
        var mantissa = split[0].Split('.');
        var part = mantissa.Length > 1 ? mantissa[1] : "";
        var scale = (split.Length > 1 ? int.Parse(split[1], CultureInfo.InvariantCulture) : 0) - part.Length;
        var value = BigReal.Whole(BigInteger.Parse(mantissa[0] + part, CultureInfo.InvariantCulture));
        var power = BigReal.Whole(BigInteger.Pow(10, Math.Abs(scale)));
        return scale < 0 ? value.DividedBy(power, Bits) : value.Times(power, Bits);
    }

    /// <summary>The whole part of a price and the rest as it is written, turned by <paramref name="turned"/> of the rest, the denominator and the power of ten its digits take.</summary>
    private static Operand Fractional(FunctionCall call, Func<BigReal, BigReal, BigReal, BigReal> turned)
    {
        if (!TryPlainArguments(call, 2, [], out var numbers, out var failure)) return failure;
        var (price, fraction) = (numbers[0], Math.Truncate(numbers[1]));
        if (numbers[1] < 0) return Outside;
        if (fraction == 0) return Operand.Of(ErrorValue.Div0);
        if (Math.Abs(price) > MostWhole || fraction > MostWhole) return call.Evaluator.Refuse();
        var whole = BigReal.Of(Math.Truncate(Math.Abs(price)));
        var places = BigReal.Whole(BigInteger.Pow(10, fraction == 1 ? 0 : (fraction - 1).ToString("F0", CultureInfo.InvariantCulture).Length));
        var result = whole.Plus(turned(AsWritten(price).Minus(whole), BigReal.Of(fraction), places)).ToDouble();
        return Number(price < 0 ? -result : result);
    }

    /// <summary>DOLLARDE: 1.02 in sixteenths, 1 and 2/16, as 1.125. A denominator below 0 is <c>#NUM!</c>, and one below 1 <c>#DIV/0!</c>.</summary>
    private static Operand DollarDe(FunctionCall call) => Fractional(call, (rest, fraction, places) => rest.Times(places, Bits).DividedBy(fraction, Bits));

    /// <summary>DOLLARFR: 1.125 in sixteenths as 1.02.</summary>
    private static Operand DollarFr(FunctionCall call) => Fractional(call, (rest, fraction, places) => rest.Times(fraction, Bits).DividedBy(places, Bits));
}
