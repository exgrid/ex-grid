namespace ExSheet.Engine.Formulas;

/// <summary>
/// The statistical functions of ADR-0840: AVERAGEA and the others that count text and booleans,
/// RANK.AVG, the percentiles, quartiles and percent ranks, MODE and its kin, the means, the deviations
/// and moments, the functions of two arrays taken in pairs, FREQUENCY, the sums of squares,
/// STANDARDIZE and PROB. The legacy names STDEV, STDEVP, VAR, VARP and RANK are declared on the bodies
/// of STDEV.S, STDEV.P, VAR.S, VAR.P and RANK.EQ. Each is computed in doubles as Microsoft's
/// documentation writes it; where the documentation leaves a case open, the Formula is refused.
/// </summary>
internal static partial class FunctionLibrary
{
    // ---- AVERAGEA, MAXA, MINA, STDEVA, STDEVPA, VARA, VARPA -----------------------------------------

    /// <summary>
    /// The numbers AVERAGEA and its kin take: inside a range or an array a number is itself, TRUE is 1,
    /// and FALSE and any text, empty text included, 0; a blank is passed over. Typed directly, a Value
    /// is read as SUM reads it. The first Error Value is the result.
    /// </summary>
    private static Operand OverAll(FunctionCall call, Func<List<double>, Operand> reduce)
    {
        var numbers = new List<double>();
        for (var i = 0; i < call.Count; i++)
        {
            var operand = call.KeepingBlanks(i);
            if (!operand.IsRange)
            {
                if (AddNumbers(call.Evaluator, operand, numbers, keptBlankAsZero: false) is { } error) return Operand.Of(error);
                continue;
            }
            foreach (var value in call.Evaluator.RangeValues(operand))
            {
                if (value.IsError) return Operand.Of(value.Error);
                numbers.Add(value.Kind == ValueKind.Number ? value.Number : value.Kind == ValueKind.Boolean && value.Boolean ? 1 : 0);
            }
        }
        return reduce(numbers);
    }

    private static Operand AverageA(FunctionCall call) => OverAll(call, AverageOf);

    private static Operand MaxA(FunctionCall call) => OverAll(call, MaxOf);

    private static Operand MinA(FunctionCall call) => OverAll(call, MinOf);

    private static Operand StdevA(FunctionCall call) => OverAll(call, numbers => SpreadOf(numbers, sample: true, root: true));

    private static Operand StdevPA(FunctionCall call) => OverAll(call, numbers => SpreadOf(numbers, sample: false, root: true));

    private static Operand VarA(FunctionCall call) => OverAll(call, numbers => SpreadOf(numbers, sample: true, root: false));

    private static Operand VarPA(FunctionCall call) => OverAll(call, numbers => SpreadOf(numbers, sample: false, root: false));

    // ---- RANK.AVG -----------------------------------------------------------------------------------

    /// <summary>RANK.AVG: RANK.EQ's rank, but equal numbers take the mean of the ranks they fill.</summary>
    private static Operand RankAvg(FunctionCall call)
    {
        if (!TryNumber(call, 0, out var number, out var failure)) return failure;
        var reference = call.Operand(1);
        if (!reference.IsRange) return reference.IsError ? reference : Operand.Of(ErrorValue.Value);
        var order = 0.0;
        if (call.Has(2) && !TryNumber(call, 2, out order, out failure)) return failure;
        var equal = 0;
        var ahead = 0;
        foreach (var value in call.Evaluator.RangeValues(reference))
        {
            if (value.IsError) return Operand.Of(value);
            if (value.Kind != ValueKind.Number) continue;
            if (value.Number == number) equal++;
            else if (order == 0 ? value.Number > number : value.Number < number) ahead++;
        }
        return equal == 0 ? Operand.Of(ErrorValue.NA) : Operand.Of(Evaluator.Number(ahead + ((equal + 1) / 2.0)));
    }

    // ---- PERCENTILE, QUARTILE, PERCENTRANK ------------------------------------------------------------

    /// <summary>The numbers of argument <paramref name="index"/> read as an array: a range's or an array's numbers alone, or one typed Value coerced; sorted ascending.</summary>
    private static bool TrySortedNumbers(FunctionCall call, int index, out List<double> sorted, out Operand failure)
    {
        sorted = [];
        failure = default;
        if (AddNumbers(call.Evaluator, call.KeepingBlanks(index), sorted, keptBlankAsZero: false) is { } error)
        {
            failure = Operand.Of(error);
            return false;
        }
        sorted.Sort();
        return true;
    }

    /// <summary>The number at <paramref name="position"/> from 0 of the sorted numbers, a position between two of them read on the line between them.</summary>
    private static Operand Interpolated(List<double> sorted, double position)
    {
        var at = (int)Math.Floor(position);
        var low = sorted[at];
        var part = position - at;
        return Operand.Of(Evaluator.Number(part == 0 ? low : low + (part * (sorted[at + 1] - low))));
    }

    /// <summary>PERCENTILE.INC of the sorted numbers: none, or a k outside 0 to 1, is <c>#NUM!</c>.</summary>
    private static Operand PercentileIncOf(List<double> sorted, double k)
    {
        if (sorted.Count == 0 || k < 0 || k > 1) return Operand.Of(ErrorValue.Num);
        return Interpolated(sorted, Arithmetic.AtFifteenDigits((sorted.Count - 1) * k));
    }

    /// <summary>PERCENTILE.EXC of the sorted numbers: a k that falls before the first of them or after the last, 1/(n+1) to n/(n+1), is <c>#NUM!</c>.</summary>
    private static Operand PercentileExcOf(List<double> sorted, double k)
    {
        var position = Arithmetic.AtFifteenDigits((sorted.Count + 1) * k);
        if (sorted.Count == 0 || k <= 0 || k >= 1 || position < 1 || position > sorted.Count) return Operand.Of(ErrorValue.Num);
        return Interpolated(sorted, position - 1);
    }

    /// <summary>QUARTILE.INC of the sorted numbers: the quart truncated; outside 0 to 4, <c>#NUM!</c>.</summary>
    private static Operand QuartileIncOf(List<double> sorted, double quart)
    {
        var whole = Math.Truncate(quart);
        return whole < 0 || whole > 4 ? Operand.Of(ErrorValue.Num) : PercentileIncOf(sorted, whole / 4);
    }

    /// <summary>QUARTILE.EXC of the sorted numbers: the quart truncated; outside 1 to 3, <c>#NUM!</c>.</summary>
    private static Operand QuartileExcOf(List<double> sorted, double quart)
    {
        var whole = Math.Truncate(quart);
        return whole <= 0 || whole >= 4 ? Operand.Of(ErrorValue.Num) : PercentileExcOf(sorted, whole / 4);
    }

    private static Operand OverSorted(FunctionCall call, Func<List<double>, double, Operand> reduce)
    {
        if (!TrySortedNumbers(call, 0, out var sorted, out var failure)) return failure;
        return TryNumber(call, 1, out var k, out failure) ? reduce(sorted, k) : failure;
    }

    private static Operand PercentileInc(FunctionCall call) => OverSorted(call, PercentileIncOf);

    private static Operand PercentileExc(FunctionCall call) => OverSorted(call, PercentileExcOf);

    private static Operand QuartileInc(FunctionCall call) => OverSorted(call, QuartileIncOf);

    private static Operand QuartileExc(FunctionCall call) => OverSorted(call, QuartileExcOf);

    private static Operand PercentRankInc(FunctionCall call) => PercentRank(call, exclusive: false);

    private static Operand PercentRankExc(FunctionCall call) => PercentRank(call, exclusive: true);

    /// <summary>
    /// PERCENTRANK.INC and PERCENTRANK.EXC: how many of the numbers lie below <c>x</c>, over one less than
    /// their count, or, with itself counted, over one more; cut, not rounded, to <c>significance</c> digits,
    /// 3 when left out. An <c>x</c> between two numbers is read on the line between their ranks, and one
    /// outside them all is <c>#N/A</c>. No numbers, or a significance below 1, is <c>#NUM!</c>. Refused: an
    /// <c>x</c> above a number that appears more than once and below the next, since the documentation does
    /// not say which of that number's places the line starts from; and a single number, whose rank would be
    /// 0 over 0, under PERCENTRANK.INC.
    /// </summary>
    private static Operand PercentRank(FunctionCall call, bool exclusive)
    {
        if (!TrySortedNumbers(call, 0, out var sorted, out var failure)) return failure;
        if (!TryNumber(call, 1, out var x, out failure)) return failure;
        var significance = 3.0;
        if (call.Has(2) && !TryNumber(call, 2, out significance, out failure)) return failure;
        significance = Math.Truncate(significance);
        var n = sorted.Count;
        if (n == 0 || significance < 1) return Operand.Of(ErrorValue.Num);
        if (x < sorted[0] || x > sorted[^1]) return Operand.Of(ErrorValue.NA);
        if (n == 1 && !exclusive) return call.Evaluator.Refuse();
        var at = sorted.FindIndex(value => value >= x);
        var place = (double)at;
        var above = sorted[at];
        if (above != x)
        {
            var below = sorted[at - 1];
            if (at >= 2 && sorted[at - 2] == below) return call.Evaluator.Refuse();
            place = at - 1 + ((x - below) / (above - below));
        }
        var rank = exclusive ? (place + 1) / (n + 1) : place / (n - 1);
        return Operand.Of(Evaluator.Number(RoundAt(rank, significance, Rounding.TowardZero)));
    }

    // ---- MODE -----------------------------------------------------------------------------------------

    /// <summary>The numbers that appear most often, in the order they first appear; none when each appears once.</summary>
    private static List<double> ModesOf(List<double> numbers)
    {
        var counts = new Dictionary<double, int>();
        var order = new List<double>();
        var most = 1;
        foreach (var n in numbers)
        {
            if (!counts.TryGetValue(n, out var seen)) order.Add(n);
            counts[n] = seen + 1;
            most = Math.Max(most, seen + 1);
        }
        return most == 1 ? [] : order.FindAll(n => counts[n] == most);
    }

    /// <summary>MODE.SNGL of the numbers taken: the one that appears most often, the first of them met where several do; <c>#N/A</c> when none appears twice.</summary>
    private static Operand ModeOf(List<double> numbers) =>
        ModesOf(numbers) is [var first, ..] ? Operand.Of(Value.FromNumber(first)) : Operand.Of(ErrorValue.NA);

    private static Operand OverNumbers(FunctionCall call, Func<List<double>, Operand> reduce)
    {
        var numbers = new List<double>();
        return CollectNumbers(call, numbers) is { } error ? Operand.Of(error) : reduce(numbers);
    }

    private static Operand ModeSngl(FunctionCall call) => OverNumbers(call, ModeOf);

    /// <summary>MODE.MULT: every number that appears most often, in the order they first appear, down a column that spills; <c>#N/A</c> when none appears twice.</summary>
    private static Operand ModeMult(FunctionCall call) =>
        OverNumbers(call, numbers => ModesOf(numbers) is { Count: > 0 } modes ? ColumnOf(modes) : Operand.Of(ErrorValue.NA));

    private static Operand ColumnOf(List<double> numbers)
    {
        var result = new ValueArray(numbers.Count, 1);
        for (var r = 0; r < numbers.Count; r++) result[r, 0] = Value.FromNumber(numbers[r]);
        return Operand.Of(result);
    }

    // ---- GEOMEAN, HARMEAN, TRIMMEAN --------------------------------------------------------------------

    /// <summary>
    /// GEOMEAN: the root, of the count's degree, of the numbers' product; a number not above 0, or none, is
    /// <c>#NUM!</c>. The product is held to twice a double's bits with its power of two apart, so that it
    /// neither overflows nor loses digits, and the root e^x and ln x give is corrected once against it:
    /// <c>GEOMEAN(4,9)</c> is 6 and <c>GEOMEAN(2,4,8)</c> is 4.
    /// </summary>
    private static Operand GeoMean(FunctionCall call) => OverNumbers(call, numbers =>
    {
        var n = numbers.Count;
        if (n == 0 || numbers.Exists(x => x <= 0)) return Operand.Of(ErrorValue.Num);
        var (part, exponent) = ScaledProduct(numbers);
        var logarithm = 0.0;
        foreach (var x in numbers) logarithm += PortableMath.Log(x);
        var root = PortableMath.Exp(logarithm / n);
        var (raised, raisedExponent) = ScaledProduct(numbers.ConvertAll(_ => root));
        var ratio = part / raised * Math.ScaleB(1, exponent - raisedExponent);
        return Operand.Of(Evaluator.Number(Wide.QuickSum(root, root * ((ratio - 1).High / n)).High));
    });

    /// <summary>The product of numbers above 0 as a part from 0.5 up to 1 and a power of two.</summary>
    private static (Wide Part, int Exponent) ScaledProduct(List<double> numbers)
    {
        Wide part = 1;
        var exponent = 0;
        foreach (var x in numbers)
        {
            var (significand, power) = CorrectlyRounded.Decompose(x);
            part *= (double)(long)significand / 9007199254740992.0;
            exponent += power + 53;
            while (part.High < 0.5)
            {
                part *= 2;
                exponent--;
            }
        }
        return (part, exponent);
    }

    /// <summary>HARMEAN: the count over the sum of the numbers' reciprocals; a number not above 0, or none, is <c>#NUM!</c>.</summary>
    private static Operand HarMean(FunctionCall call) => OverNumbers(call, numbers =>
    {
        if (numbers.Count == 0 || numbers.Exists(x => x <= 0)) return Operand.Of(ErrorValue.Num);
        var total = 0.0;
        foreach (var x in numbers) total += 1 / x;
        return Operand.Of(Evaluator.Number(numbers.Count / total));
    });

    /// <summary>
    /// TRIMMEAN: the mean of what is left of the array when <c>percent</c> of its numbers are left out, half
    /// of them from each end, their count rounded down to an even one. A percent below 0, or of 1 and above,
    /// or no numbers, is <c>#NUM!</c>.
    /// </summary>
    private static Operand TrimMean(FunctionCall call) => OverSorted(call, (sorted, percent) =>
    {
        if (sorted.Count == 0 || percent < 0 || percent >= 1) return Operand.Of(ErrorValue.Num);
        var each = (int)Math.Floor(Arithmetic.AtFifteenDigits(sorted.Count * percent) / 2);
        return AverageOf(sorted.GetRange(each, sorted.Count - (2 * each)));
    });

    // ---- AVEDEV, DEVSQ, SKEW, SKEW.P, KURT --------------------------------------------------------------

    private static double MeanOf(List<double> numbers)
    {
        var total = 0.0;
        foreach (var n in numbers) total += n;
        return total / numbers.Count;
    }

    /// <summary>AVEDEV: the mean distance of the numbers from their mean; with none, <c>#NUM!</c>.</summary>
    private static Operand AveDev(FunctionCall call) => OverNumbers(call, numbers =>
    {
        if (numbers.Count == 0) return Operand.Of(ErrorValue.Num);
        var mean = MeanOf(numbers);
        var total = 0.0;
        foreach (var n in numbers) total += Math.Abs(n - mean);
        return Operand.Of(Evaluator.Number(total / numbers.Count));
    });

    /// <summary>The squares of the numbers' distances from their mean, summed.</summary>
    private static double SquaredDeviations(List<double> numbers)
    {
        var mean = MeanOf(numbers);
        var squares = 0.0;
        foreach (var n in numbers) squares += (n - mean) * (n - mean);
        return squares;
    }

    /// <summary>DEVSQ: the squares of the numbers' distances from their mean, summed; with none, <c>#NUM!</c>.</summary>
    private static Operand DevSq(FunctionCall call) =>
        OverNumbers(call, numbers => numbers.Count == 0 ? Operand.Of(ErrorValue.Num) : Operand.Of(Evaluator.Number(SquaredDeviations(numbers))));

    /// <summary>The numbers' distances from their mean over the standard deviation, each raised to <paramref name="power"/>, 3 or 4, and summed.</summary>
    private static double StandardMoment(List<double> numbers, double deviation, int power)
    {
        var mean = MeanOf(numbers);
        var total = 0.0;
        foreach (var n in numbers)
        {
            var z = (n - mean) / deviation;
            total += power == 3 ? z * z * z : z * z * z * z;
        }
        return total;
    }

    /// <summary>SKEW: the sample's; fewer than three numbers, or no spread, is <c>#DIV/0!</c>.</summary>
    private static Operand Skew(FunctionCall call) => OverNumbers(call, numbers =>
    {
        double n = numbers.Count;
        var deviation = Math.Sqrt(SquaredDeviations(numbers) / (n - 1));
        if (n < 3 || deviation == 0) return Operand.Of(ErrorValue.Div0);
        return Operand.Of(Evaluator.Number(StandardMoment(numbers, deviation, 3) * n / ((n - 1) * (n - 2))));
    });

    /// <summary>SKEW.P: the population's; fewer than three numbers, or no spread, is <c>#DIV/0!</c>.</summary>
    private static Operand SkewP(FunctionCall call) => OverNumbers(call, numbers =>
    {
        double n = numbers.Count;
        var deviation = Math.Sqrt(SquaredDeviations(numbers) / n);
        if (n < 3 || deviation == 0) return Operand.Of(ErrorValue.Div0);
        return Operand.Of(Evaluator.Number(StandardMoment(numbers, deviation, 3) / n));
    });

    /// <summary>KURT: the sample's excess; fewer than four numbers, or no spread, is <c>#DIV/0!</c>.</summary>
    private static Operand Kurt(FunctionCall call) => OverNumbers(call, numbers =>
    {
        double n = numbers.Count;
        var deviation = Math.Sqrt(SquaredDeviations(numbers) / (n - 1));
        if (n < 4 || deviation == 0) return Operand.Of(ErrorValue.Div0);
        return Operand.Of(Evaluator.Number((StandardMoment(numbers, deviation, 4) * (n * (n + 1) / ((n - 1) * (n - 2) * (n - 3))))
            - (3 * (n - 1) * (n - 1) / ((n - 2) * (n - 3)))));
    });

    // ---- Two arrays taken in pairs ------------------------------------------------------------------------

    /// <summary>The numbers of two arrays paired place by place, and the sums every function of them rests on.</summary>
    private sealed class Pairs
    {
        public Pairs(List<double> x, List<double> y)
        {
            X = x;
            Y = y;
            MeanX = MeanOf(x);
            MeanY = MeanOf(y);
            for (var i = 0; i < x.Count; i++)
            {
                var dx = x[i] - MeanX;
                var dy = y[i] - MeanY;
                XX += dx * dx;
                YY += dy * dy;
                XY += dx * dy;
            }
        }

        public List<double> X { get; }

        public List<double> Y { get; }

        public int Count => X.Count;

        public double MeanX { get; }

        public double MeanY { get; }

        /// <summary>The squares of x's distances from its mean, summed.</summary>
        public double XX { get; }

        /// <summary>The squares of y's distances from its mean, summed.</summary>
        public double YY { get; }

        /// <summary>The products of x's and y's distances from their means, summed.</summary>
        public double XY { get; }
    }

    /// <summary>
    /// Arguments <paramref name="xAt"/> and <paramref name="yAt"/> read as arrays of one count of Values, or
    /// <c>#N/A</c>, and paired row by row: a pair is passed over whole where either side is text, a boolean or
    /// a blank. The first Error Value is the result.
    /// </summary>
    private static bool TryPairs(FunctionCall call, int xAt, int yAt, out Pairs pairs, out Operand failure)
    {
        pairs = null!;
        if (!TryValues(call, Math.Min(xAt, yAt), out var a, out failure)) return false;
        if (!TryValues(call, Math.Max(xAt, yAt), out var b, out failure)) return false;
        if (a.Count != b.Count)
        {
            failure = Operand.Of(ErrorValue.NA);
            return false;
        }
        var x = new List<double>();
        var y = new List<double>();
        for (var i = 0; i < a.Count; i++)
        {
            if (a[i] is { IsError: true } || b[i] is { IsError: true })
            {
                failure = Operand.Of(a[i] is { IsError: true } first ? first : b[i]!.Value);
                return false;
            }
            if (a[i] is not { Kind: ValueKind.Number } left || b[i] is not { Kind: ValueKind.Number } right) continue;
            x.Add(xAt < yAt ? left.Number : right.Number);
            y.Add(xAt < yAt ? right.Number : left.Number);
        }
        pairs = new Pairs(x, y);
        return true;
    }

    /// <summary>Argument <paramref name="index"/> read whole, row by row, a blank as <see langword="null"/>; or its Error Value.</summary>
    private static bool TryValues(FunctionCall call, int index, out IReadOnlyList<Value?> values, out Operand failure)
    {
        var operand = call.Operand(index);
        failure = operand.IsError ? operand : default;
        values = operand.IsError ? [] : [.. call.Evaluator.ToArray(operand).All()];
        return !operand.IsError;
    }

    private static Operand OverPairs(FunctionCall call, int xAt, int yAt, Func<Pairs, Operand> reduce) =>
        TryPairs(call, xAt, yAt, out var pairs, out var failure) ? reduce(pairs) : failure;

    /// <summary>The products' sum over the root of the two sums of squares; no spread in either is <c>#DIV/0!</c>.</summary>
    private static double? CorrelationOf(Pairs pairs) =>
        pairs.Count == 0 || pairs.XX == 0 || pairs.YY == 0 ? null : pairs.XY / Math.Sqrt(pairs.XX * pairs.YY);

    /// <summary>CORREL and PEARSON.</summary>
    private static Operand Correl(FunctionCall call) => OverPairs(call, 0, 1, pairs =>
        CorrelationOf(pairs) is { } r ? Operand.Of(Evaluator.Number(r)) : Operand.Of(ErrorValue.Div0));

    /// <summary>RSQ: PEARSON's square.</summary>
    private static Operand RSq(FunctionCall call) => OverPairs(call, 1, 0, pairs =>
        CorrelationOf(pairs) is { } r ? Operand.Of(Evaluator.Number(r * r)) : Operand.Of(ErrorValue.Div0));

    /// <summary>COVARIANCE.P and COVAR: with no pairs, <c>#DIV/0!</c>.</summary>
    private static Operand CovarianceP(FunctionCall call) => OverPairs(call, 0, 1, pairs =>
        pairs.Count == 0 ? Operand.Of(ErrorValue.Div0) : Operand.Of(Evaluator.Number(pairs.XY / pairs.Count)));

    /// <summary>COVARIANCE.S: with fewer than two pairs, <c>#DIV/0!</c>.</summary>
    private static Operand CovarianceS(FunctionCall call) => OverPairs(call, 0, 1, pairs =>
        pairs.Count < 2 ? Operand.Of(ErrorValue.Div0) : Operand.Of(Evaluator.Number(pairs.XY / (pairs.Count - 1))));

    /// <summary>SLOPE: of the line of least squares through <c>known_y's</c> over <c>known_x's</c>; no spread in x is <c>#DIV/0!</c>.</summary>
    private static Operand Slope(FunctionCall call) => OverPairs(call, 1, 0, pairs =>
        pairs.Count == 0 || pairs.XX == 0 ? Operand.Of(ErrorValue.Div0) : Operand.Of(Evaluator.Number(pairs.XY / pairs.XX)));

    /// <summary>INTERCEPT: where that line meets x = 0.</summary>
    private static Operand Intercept(FunctionCall call) => OverPairs(call, 1, 0, pairs =>
        pairs.Count == 0 || pairs.XX == 0
            ? Operand.Of(ErrorValue.Div0)
            : Operand.Of(Evaluator.Number(pairs.MeanY - (pairs.XY / pairs.XX * pairs.MeanX))));

    /// <summary>STEYX: the standard error of the line's y; fewer than three pairs, or no spread in x, is <c>#DIV/0!</c>.</summary>
    private static Operand SteYX(FunctionCall call) => OverPairs(call, 1, 0, pairs =>
    {
        if (pairs.Count < 3 || pairs.XX == 0) return Operand.Of(ErrorValue.Div0);
        // An exact line leaves 0, or a rounding below it.
        return Operand.Of(Evaluator.Number(Math.Sqrt(Math.Max(0, pairs.YY - (pairs.XY * pairs.XY / pairs.XX)) / (pairs.Count - 2))));
    });

    /// <summary>FORECAST.LINEAR and FORECAST: the line's y at <c>x</c>.</summary>
    private static Operand ForecastLinear(FunctionCall call)
    {
        if (!TryNumber(call, 0, out var x, out var failure)) return failure;
        return OverPairs(call, 2, 1, pairs =>
            pairs.Count == 0 || pairs.XX == 0
                ? Operand.Of(ErrorValue.Div0)
                : Operand.Of(Evaluator.Number(pairs.MeanY + (pairs.XY / pairs.XX * (x - pairs.MeanX)))));
    }

    // ---- SUMSQ, SUMX2MY2, SUMX2PY2, SUMXMY2 -----------------------------------------------------------------

    /// <summary>SUMSQ: the squares of the numbers SUM takes, summed.</summary>
    private static Operand SumSq(FunctionCall call) => OverNumbers(call, numbers =>
    {
        var total = 0.0;
        foreach (var n in numbers) total += n * n;
        return Operand.Of(Evaluator.Number(total));
    });

    /// <summary>SUMX2MY2, SUMX2PY2 and SUMXMY2: <paramref name="each"/> of the pairs, summed. Refused with no pair of numbers, where the documentation says nothing.</summary>
    private static Operand SumOverPairs(FunctionCall call, Func<double, double, double> each) => OverPairs(call, 0, 1, pairs =>
    {
        if (pairs.Count == 0) return call.Evaluator.Refuse();
        var total = 0.0;
        for (var i = 0; i < pairs.Count; i++) total += each(pairs.X[i], pairs.Y[i]);
        return Operand.Of(Evaluator.Number(total));
    });

    private static Operand SumX2MY2(FunctionCall call) => SumOverPairs(call, (x, y) => (x * x) - (y * y));

    private static Operand SumX2PY2(FunctionCall call) => SumOverPairs(call, (x, y) => (x * x) + (y * y));

    private static Operand SumXMY2(FunctionCall call) => SumOverPairs(call, (x, y) => (x - y) * (x - y));

    // ---- FREQUENCY, STANDARDIZE, PROB -----------------------------------------------------------------------

    /// <summary>
    /// FREQUENCY: how many of the data's numbers fall at or below each bin and above the one before it, and
    /// last how many lie above them all, down a column that spills; text, booleans and blanks in the data are
    /// passed over. Refused: bins that are not numbers in ascending order, for which the documentation gives
    /// no answer.
    /// </summary>
    private static Operand Frequency(FunctionCall call)
    {
        if (!TrySortedNumbers(call, 0, out var data, out var failure)) return failure;
        if (!TryValues(call, 1, out var given, out failure)) return failure;
        var bins = new List<double>();
        foreach (var value in given)
        {
            if (value is { IsError: true } error) return Operand.Of(error);
            if (value is not { Kind: ValueKind.Number } bin || (bins.Count > 0 && bin.Number <= bins[^1])) return call.Evaluator.Refuse();
            bins.Add(bin.Number);
        }
        var counts = new List<double>();
        var at = 0;
        foreach (var bin in bins)
        {
            var from = at;
            while (at < data.Count && data[at] <= bin) at++;
            counts.Add(at - from);
        }
        counts.Add(data.Count - at);
        return ColumnOf(counts);
    }

    /// <summary>STANDARDIZE: how many standard deviations <c>x</c> lies from the mean; a deviation not above 0 is <c>#NUM!</c>.</summary>
    private static Operand Standardize(FunctionCall call)
    {
        if (!TryNumber(call, 0, out var x, out var failure)) return failure;
        if (!TryNumber(call, 1, out var mean, out failure)) return failure;
        if (!TryNumber(call, 2, out var deviation, out failure)) return failure;
        return deviation <= 0 ? Operand.Of(ErrorValue.Num) : Operand.Of(Evaluator.Number((x - mean) / deviation));
    }

    /// <summary>
    /// PROB: the probabilities of the values from <c>lower_limit</c> to <c>upper_limit</c>, or equal to the
    /// lower where the upper is left out, summed. A probability below 0 or above 1, or probabilities that do
    /// not add up to 1, is <c>#NUM!</c>, and arrays of different counts <c>#N/A</c>. Refused: a probability of
    /// 0, which the documentation calls an error.
    /// </summary>
    private static Operand Prob(FunctionCall call)
    {
        if (!TryPairs(call, 0, 1, out var pairs, out var failure)) return failure;
        if (!TryNumber(call, 2, out var lower, out failure)) return failure;
        var upper = lower;
        if (call.Has(3) && !TryNumber(call, 3, out upper, out failure)) return failure;
        var all = 0.0;
        var within = 0.0;
        for (var i = 0; i < pairs.Count; i++)
        {
            var p = pairs.Y[i];
            if (p < 0 || p > 1) return Operand.Of(ErrorValue.Num);
            if (p == 0) return call.Evaluator.Refuse();
            all += p;
            if (pairs.X[i] >= lower && pairs.X[i] <= upper) within += p;
        }
        return Arithmetic.AtFifteenDigits(all) == 1 ? Operand.Of(Evaluator.Number(within)) : Operand.Of(ErrorValue.Num);
    }
}
