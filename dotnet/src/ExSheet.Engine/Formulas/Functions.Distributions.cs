using System.Numerics;

namespace ExSheet.Engine.Formulas;

/// <summary>
/// The probability distributions, their inverses and the tests made of them (the Script Core's <c>distributions.ts</c>;
/// ADR-0841), under their names since Excel 2010 and the older ones. Each answer is the mathematically exact one, of
/// the doubles the arguments hold, rounded once; where a series would take more terms than one Formula should, it is refused.
/// </summary>
internal static partial class FunctionLibrary
{
    /// <summary>The bits a distribution is computed to before its answer is rounded to a double's 53.</summary>
    private const int Bits = Probability.Precision;

    private static Operand Number(double number) => Operand.Of(Evaluator.Number(number));

    /// <summary>The first <paramref name="count"/> arguments as numbers.</summary>
    private static bool TryNumbers(FunctionCall call, int count, out double[] numbers, out Operand failure)
    {
        numbers = new double[count];
        failure = default;
        for (var i = 0; i < count; i++)
        {
            if (!TryNumber(call, i, out numbers[i], out failure)) return false;
        }
        return true;
    }

    /// <summary>The <c>cumulative</c> argument; TRUE for the older function that has none.</summary>
    private static bool TryCumulative(FunctionCall call, int index, out bool cumulative, out Operand failure)
    {
        if (call.Count > index) return TryFlag(call, index, out cumulative, out failure);
        cumulative = true;
        failure = default;
        return true;
    }

    /// <summary>A distribution's answer, refused where it was not computed.</summary>
    private static Operand Answer(FunctionCall call, BigReal? value) =>
        value is { } known ? Number(known.ToDouble()) : call.Evaluator.Refuse();

    /// <summary>Whether a shape or a count is past 2^53, where whole numbers are no longer told apart and the logarithms no longer hold the answer: it is refused.</summary>
    private static bool BeyondCounts(params ReadOnlySpan<double> given)
    {
        foreach (var v in given)
        {
            if (v > 9007199254740991) return true;
        }
        return false;
    }

    private static readonly Operand Outside = Operand.Of(ErrorValue.Num);

    // ---- Normal, lognormal ---------------------------------------------------------------------------------------

    /// <summary>Φ(z).</summary>
    private static BigReal NormalBelow(BigReal z) => z.Sign > 0 ? BigReal.One.Minus(Probability.NormalTail(z)) : Probability.NormalTail(z.Negated());

    /// <summary>Where the search for a tail of the normal distribution, or of Student's, begins.</summary>
    private static double TailStart(BigReal tail) => tail.Top < -1000 ? 36 : Math.Max(0.1, Math.Sqrt(-2 * PortableMath.Log(tail.ToDouble())) - 1);

    /// <summary>The z with <paramref name="below"/> under it, for a probability between 0 and 1.</summary>
    private static BigReal? NormalInverse(BigReal below)
    {
        var side = below.CompareTo(Probability.Half);
        if (side == 0) return BigReal.Zero;
        var tail = side < 0 ? below : BigReal.One.Minus(below);
        var z = Probability.Search(x => Probability.NormalTail(x), Probability.NormalDensity, false, tail, TailStart(tail), double.PositiveInfinity);
        return side < 0 ? z?.Negated() : z;
    }

    /// <summary>(x - mean) / deviation.</summary>
    private static BigReal Standard(BigReal x, double mean, double deviation) =>
        x.Minus(BigReal.Of(mean)).DividedBy(BigReal.Of(deviation), Bits);

    /// <summary>NORM.DIST and NORMDIST: a deviation of 0 or below is <c>#NUM!</c>.</summary>
    private static Operand NormDist(FunctionCall call)
    {
        if (!TryNumbers(call, 3, out var given, out var failure)) return failure;
        if (!TryFlag(call, 3, out var cumulative, out failure)) return failure;
        if (given[2] <= 0) return Outside;
        var z = Standard(BigReal.Of(given[0]), given[1], given[2]);
        return Answer(call, cumulative ? NormalBelow(z) : Probability.NormalDensity(z).DividedBy(BigReal.Of(given[2]), Bits));
    }

    /// <summary>NORM.S.DIST; NORMSDIST, which has no second argument, is its cumulative form.</summary>
    private static Operand NormSDist(FunctionCall call)
    {
        if (!TryNumber(call, 0, out var z, out var failure)) return failure;
        if (!TryCumulative(call, 1, out var cumulative, out failure)) return failure;
        return Answer(call, cumulative ? NormalBelow(BigReal.Of(z)) : Probability.NormalDensity(BigReal.Of(z)));
    }

    /// <summary>NORM.INV and NORMINV: a probability not between 0 and 1, or a deviation of 0 or below, is <c>#NUM!</c>.</summary>
    private static Operand NormInv(FunctionCall call)
    {
        if (!TryNumbers(call, 3, out var given, out var failure)) return failure;
        if (given[0] <= 0 || given[0] >= 1 || given[2] <= 0) return Outside;
        return Answer(call, NormalInverse(BigReal.Of(given[0]))?.Times(BigReal.Of(given[2]), Bits).Plus(BigReal.Of(given[1])));
    }

    private static Operand NormSInv(FunctionCall call)
    {
        if (!TryNumber(call, 0, out var probability, out var failure)) return failure;
        return probability <= 0 || probability >= 1 ? Outside : Answer(call, NormalInverse(BigReal.Of(probability)));
    }

    /// <summary>LOGNORM.DIST; LOGNORMDIST, of three arguments, is its cumulative form.</summary>
    private static Operand LogNormDist(FunctionCall call)
    {
        if (!TryNumbers(call, 3, out var given, out var failure)) return failure;
        if (!TryCumulative(call, 3, out var cumulative, out failure)) return failure;
        if (given[0] <= 0 || given[2] <= 0) return Outside;
        var x = BigReal.Of(given[0]);
        var z = Standard(BigReal.Ln(x, Bits), given[1], given[2]);
        return Answer(call, cumulative ? NormalBelow(z) : Probability.NormalDensity(z).DividedBy(x.Times(BigReal.Of(given[2]), Bits), Bits));
    }

    private static Operand LogNormInv(FunctionCall call)
    {
        if (!TryNumbers(call, 3, out var given, out var failure)) return failure;
        if (given[0] <= 0 || given[0] >= 1 || given[2] <= 0) return Outside;
        if (NormalInverse(BigReal.Of(given[0]))?.Times(BigReal.Of(given[2]), Bits).Plus(BigReal.Of(given[1])) is not { } power) return call.Evaluator.Refuse();
        if (power.Top >= 11) return power.Sign > 0 ? Outside : Number(0);
        return Answer(call, BigReal.Exp(power, Bits));
    }

    private static Operand Phi(FunctionCall call) =>
        TryNumber(call, 0, out var z, out var failure) ? Answer(call, Probability.NormalDensity(BigReal.Of(z))) : failure;

    /// <summary>GAUSS: Φ(z) - 1/2.</summary>
    private static Operand Gauss(FunctionCall call) =>
        TryNumber(call, 0, out var z, out var failure) ? Answer(call, Middle(BigReal.Of(z))) : failure;

    /// <summary>What lies between 0 and z, below 0 for a z below 0, exact for a z near 0.</summary>
    private static BigReal Middle(BigReal z)
    {
        var between = new Probability.GammaTails(Probability.Half).Lower(z.Times(z, 2 * Bits).Scaled(-1)) is { } inside ? inside.Scaled(-1) : Probability.Half.Minus(Probability.NormalTail(z.Abs()));
        return z.Sign < 0 ? between.Negated() : between;
    }

    /// <summary>ERF: from 0 to the limit, or between two.</summary>
    private static Operand Erf(FunctionCall call)
    {
        if (!TryNumber(call, 0, out var lower, out var failure)) return failure;
        if (!call.Has(1)) return Answer(call, ErfOf(lower));
        if (!TryNumber(call, 1, out var upper, out failure)) return failure;
        // Two limits on one side of 0 meet in their tails, where a difference from 1 would lose them.
        if (lower > 0 && upper > 0) return Answer(call, ErfcOf(lower).Minus(ErfcOf(upper)));
        if (lower < 0 && upper < 0) return Answer(call, ErfcOf(-upper).Minus(ErfcOf(-lower)));
        return Answer(call, ErfOf(upper).Minus(ErfOf(lower)));
    }

    /// <summary>erf x = 2 (Φ(x √2) - 1/2), whose z²/2 is x².</summary>
    private static BigReal ErfOf(double x)
    {
        var at = BigReal.Of(x);
        var value = new Probability.GammaTails(Probability.Half).Lower(at.Times(at, 2 * Bits)) ?? BigReal.One;
        return x < 0 ? value.Negated() : value;
    }

    /// <summary>erfc x for x above 0.</summary>
    private static BigReal ErfcOf(double x)
    {
        var at = BigReal.Of(x);
        return new Probability.GammaTails(Probability.Half).Upper(at.Times(at, 2 * Bits)) ?? BigReal.Zero;
    }

    private static Operand Erfc(FunctionCall call)
    {
        if (!TryNumber(call, 0, out var x, out var failure)) return failure;
        return Answer(call, x > 0 ? ErfcOf(x) : BigReal.One.Minus(ErfOf(x)));
    }

    /// <summary>CONFIDENCE.NORM and CONFIDENCE: half the width of the interval that leaves out <c>alpha</c>.</summary>
    private static Operand ConfidenceNorm(FunctionCall call) => Confidence(call, byStudent: false);

    /// <summary>CONFIDENCE.T: as CONFIDENCE.NORM, by Student's t; a size of 1 is <c>#DIV/0!</c>.</summary>
    private static Operand ConfidenceT(FunctionCall call) => Confidence(call, byStudent: true);

    private static Operand Confidence(FunctionCall call, bool byStudent)
    {
        if (!TryNumbers(call, 3, out var given, out var failure)) return failure;
        var (alpha, deviation, size) = (given[0], given[1], Math.Truncate(given[2]));
        if (alpha <= 0 || alpha >= 1 || deviation <= 0 || size < 1) return Outside;
        if (byStudent && size == 1) return Operand.Of(ErrorValue.Div0);
        var tail = BigReal.Of(alpha).Scaled(-1);
        var z = byStudent ? StudentInverse(tail, BigReal.Of(size - 1)) : NormalInverse(tail)?.Negated();
        return Answer(call, z?.Times(BigReal.Of(deviation), Bits).DividedBy(BigReal.Of(size).Sqrt(Bits), Bits));
    }

    /// <summary>Z.TEST and ZTEST: the probability of a mean above the sample's; the deviation is the sample's when left out.</summary>
    private static Operand ZTest(FunctionCall call)
    {
        if (!TrySample(call, 0, out var sample, out var failure)) return failure;
        if (!TryNumber(call, 1, out var x, out failure)) return failure;
        var deviation = sample.Count < 2 ? BigReal.Zero : sample.Squares.DividedBy(BigReal.Whole(sample.Count - 1), Bits).Sqrt(Bits);
        if (call.Has(2))
        {
            if (!TryNumber(call, 2, out var sigma, out failure)) return failure;
            if (sigma <= 0) return Outside;
            deviation = BigReal.Of(sigma);
        }
        if (sample.Count == 0) return Operand.Of(ErrorValue.NA);
        if (deviation.Sign == 0) return Operand.Of(ErrorValue.Div0);
        var z = sample.Mean.Minus(BigReal.Of(x)).Times(BigReal.Whole(sample.Count).Sqrt(Bits), Bits).DividedBy(deviation, Bits);
        return Answer(call, NormalBelow(z.Negated()));
    }

    // ---- Probability.Exponential, Weibull ------------------------------------------------------------------------------------

    /// <summary>1 - e^-u for u at least 0, exact for a small u.</summary>
    private static BigReal Risen(BigReal u)
    {
        if (u.Sign == 0) return BigReal.Zero;
        if (u.Top >= -40) return BigReal.One.Minus(Probability.Exponential(u.Negated(), Bits));
        var square = u.Times(u, Bits);
        return u.Minus(square.Scaled(-1)).Plus(square.Times(u, Bits).DividedBy(BigReal.Whole(6), Bits));
    }

    private static Operand ExponDist(FunctionCall call)
    {
        if (!TryNumbers(call, 2, out var given, out var failure)) return failure;
        if (!TryFlag(call, 2, out var cumulative, out failure)) return failure;
        if (given[0] < 0 || given[1] <= 0) return Outside;
        var lambda = BigReal.Of(given[1]);
        var u = BigReal.Of(given[0]).Times(lambda, Bits);
        return Answer(call, cumulative ? Risen(u) : Probability.Exponential(u.Negated(), Bits).Times(lambda, Bits));
    }

    /// <summary>WEIBULL.DIST and WEIBULL.</summary>
    private static Operand WeibullDist(FunctionCall call)
    {
        if (!TryNumbers(call, 3, out var given, out var failure)) return failure;
        if (!TryFlag(call, 3, out var cumulative, out failure)) return failure;
        if (given[0] < 0 || given[1] <= 0 || given[2] <= 0) return Outside;
        var (x, alpha, beta) = (BigReal.Of(given[0]), BigReal.Of(given[1]), BigReal.Of(given[2]));
        if (x.Sign == 0) return cumulative ? Number(0) : AtZero(given[1], BigReal.One.DividedBy(beta, Bits));
        var scaled = BigReal.Ln(x.DividedBy(beta, Bits), Bits).Times(alpha, Bits);
        // (x / beta)^alpha past every double's exponent: nothing is left above it.
        if (scaled.Top >= 11 && scaled.Sign > 0) return Number(cumulative ? 1 : 0);
        var u = Probability.Exponential(scaled, Bits);
        return Answer(call, cumulative ? Risen(u) : Probability.Exponential(u.Negated(), Bits).Times(u, Bits).Times(alpha, Bits).DividedBy(x, Bits));
    }

    /// <summary>A density at 0 of a distribution that rises there as x^(shape - 1): infinite, which is <c>#NUM!</c>, <paramref name="level"/>, or 0.</summary>
    private static Operand AtZero(double shape, BigReal level) => shape < 1 ? Outside : Number(shape == 1 ? level.ToDouble() : 0);

    // ---- Gamma, chi-squared, Poisson -----------------------------------------------------------------------------

    /// <summary>e^-x x^(a-1) / Γ(a).</summary>
    private static BigReal GammaDensity(BigReal a, BigReal x) =>
        Probability.Exponential(BigReal.Ln(x, Bits).Times(a.Minus(BigReal.One), Bits).Minus(x).Minus(Probability.LnGamma(a, Bits)).Kept(Bits), Bits);

    /// <summary>The x with <paramref name="probability"/> below it, or, not <paramref name="lower"/>, above it, of the gamma distribution of shape <paramref name="a"/> and scale 1.</summary>
    private static BigReal? GammaInverse(BigReal a, BigReal probability, bool lower)
    {
        if (probability.Sign == 0) return BigReal.Zero;
        var tails = new Probability.GammaTails(a);
        var near = probability.CompareTo(Probability.Half) <= 0 ? lower : !lower;
        var target = near == lower ? probability : BigReal.One.Minus(probability);
        return Probability.Search(near ? tails.Lower : tails.Upper, x => GammaDensity(a, x), near, target, a.ToDouble(), double.PositiveInfinity);
    }

    /// <summary>GAMMA.DIST and GAMMADIST.</summary>
    private static Operand GammaDist(FunctionCall call)
    {
        if (!TryNumbers(call, 3, out var given, out var failure)) return failure;
        if (!TryFlag(call, 3, out var cumulative, out failure)) return failure;
        if (given[0] < 0 || given[1] <= 0 || given[2] <= 0) return Outside;
        if (BeyondCounts(given[1])) return call.Evaluator.Refuse();
        var (alpha, scale) = (BigReal.Of(given[1]), BigReal.Of(given[2]));
        if (given[0] == 0) return cumulative ? Number(0) : AtZero(given[1], BigReal.One.DividedBy(scale, Bits));
        var at = BigReal.Of(given[0]).DividedBy(scale, Bits);
        return Answer(call, cumulative ? new Probability.GammaTails(alpha).Lower(at) : GammaDensity(alpha, at).DividedBy(scale, Bits));
    }

    /// <summary>GAMMA.INV and GAMMAINV. A probability of 1, which no number reaches, is <c>#NUM!</c>.</summary>
    private static Operand GammaInv(FunctionCall call)
    {
        if (!TryNumbers(call, 3, out var given, out var failure)) return failure;
        if (given[0] < 0 || given[0] >= 1 || given[1] <= 0 || given[2] <= 0) return Outside;
        if (BeyondCounts(given[1])) return call.Evaluator.Refuse();
        return Answer(call, GammaInverse(BigReal.Of(given[1]), BigReal.Of(given[0]), lower: true)?.Times(BigReal.Of(given[2]), Bits));
    }

    /// <summary>Degrees of freedom, truncated; below 1, or above 10^10, there are none.</summary>
    private static bool TryDegrees(double given, out double degrees)
    {
        degrees = Math.Truncate(given);
        return degrees is >= 1 and <= 1e10;
    }

    /// <summary>CHISQ.DIST: x below 0, or no degrees of freedom, is <c>#NUM!</c>.</summary>
    private static Operand ChiSqDist(FunctionCall call)
    {
        if (!TryNumbers(call, 2, out var given, out var failure)) return failure;
        if (!TryFlag(call, 2, out var cumulative, out failure)) return failure;
        if (given[0] < 0 || !TryDegrees(given[1], out var freedom)) return Outside;
        if (given[0] == 0) return cumulative ? Number(0) : AtZero(freedom / 2, Probability.Half);
        var at = BigReal.Of(given[0]).Scaled(-1);
        var shape = BigReal.Of(freedom).Scaled(-1);
        return Answer(call, cumulative ? new Probability.GammaTails(shape).Lower(at) : GammaDensity(shape, at).Scaled(-1));
    }

    /// <summary>CHISQ.DIST.RT and CHIDIST.</summary>
    private static Operand ChiSqDistRt(FunctionCall call)
    {
        if (!TryNumbers(call, 2, out var given, out var failure)) return failure;
        return given[0] < 0 || !TryDegrees(given[1], out var freedom) ? Outside : Answer(call, ChiSquaredAbove(BigReal.Of(given[0]), freedom));
    }

    private static BigReal? ChiSquaredAbove(BigReal x, double freedom) => new Probability.GammaTails(BigReal.Of(freedom).Scaled(-1)).Upper(x.Scaled(-1));

    private static Operand ChiSqInv(FunctionCall call) => ChiSquaredInverse(call, lower: true);

    /// <summary>CHISQ.INV.RT and CHIINV.</summary>
    private static Operand ChiSqInvRt(FunctionCall call) => ChiSquaredInverse(call, lower: false);

    private static Operand ChiSquaredInverse(FunctionCall call, bool lower)
    {
        if (!TryNumbers(call, 2, out var given, out var failure)) return failure;
        var probability = given[0];
        if (probability < 0 || probability > 1 || !TryDegrees(given[1], out var freedom) || probability == (lower ? 1 : 0)) return Outside;
        if (probability == (lower ? 0 : 1)) return Number(0);
        return Answer(call, GammaInverse(BigReal.Of(freedom).Scaled(-1), BigReal.Of(probability), lower)?.Scaled(1));
    }

    /// <summary>CHISQ.TEST and CHITEST: arrays of other sizes, or of one number, are <c>#N/A</c>. Refused: anything but numbers in them.</summary>
    private static Operand ChiSqTest(FunctionCall call)
    {
        if (!TryArray(call, 0, out var actual, out var failure)) return failure;
        if (!TryArray(call, 1, out var expected, out failure)) return failure;
        var (rows, columns) = (actual.Rows, actual.Columns);
        if (rows != expected.Rows || columns != expected.Columns || (long)rows * columns == 1) return Operand.Of(ErrorValue.NA);
        var sum = BigReal.Zero;
        for (var r = 0; r < rows; r++)
        {
            for (var c = 0; c < columns; c++)
            {
                if (actual[r, c] is { IsError: true } wrong) return Operand.Of(wrong);
                if (expected[r, c] is { IsError: true } alsoWrong) return Operand.Of(alsoWrong);
                if (actual[r, c] is not { Kind: ValueKind.Number, Number: var a } || expected[r, c] is not { Kind: ValueKind.Number, Number: var e }) return call.Evaluator.Refuse();
                if (e == 0) return Operand.Of(ErrorValue.Div0);
                if (e < 0) return call.Evaluator.Refuse();
                var difference = BigReal.Of(a).Minus(BigReal.Of(e));
                sum = sum.Plus(difference.Times(difference, Bits).DividedBy(BigReal.Of(e), Bits)).Kept(Bits);
            }
        }
        var freedom = rows > 1 && columns > 1 ? (rows - 1.0) * (columns - 1) : ((double)rows * columns) - 1;
        return Answer(call, ChiSquaredAbove(sum, freedom));
    }

    /// <summary>POISSON.DIST and POISSON: x truncated; x or the mean below 0 is <c>#NUM!</c>.</summary>
    private static Operand PoissonDist(FunctionCall call)
    {
        if (!TryNumbers(call, 2, out var given, out var failure)) return failure;
        if (!TryFlag(call, 2, out var cumulative, out failure)) return failure;
        var (x, mean) = (Math.Truncate(given[0]), given[1]);
        if (x < 0 || mean < 0) return Outside;
        if (BeyondCounts(x)) return call.Evaluator.Refuse();
        if (mean == 0) return Number(cumulative || x == 0 ? 1 : 0);
        var next = BigReal.Of(x).Plus(BigReal.One);
        return Answer(call, cumulative ? new Probability.GammaTails(next).Upper(BigReal.Of(mean)) : GammaDensity(next, BigReal.Of(mean)));
    }

    /// <summary>GAMMA: 0 and a whole number below it are <c>#NUM!</c>, and so is an answer past every double.</summary>
    private static Operand Gamma(FunctionCall call)
    {
        if (!TryNumber(call, 0, out var x, out var failure)) return failure;
        if (x <= 0 && Math.Truncate(x) == x) return Outside;
        if (x > 172) return Outside;
        if (x < -200) return Number(0);
        // Γ(x) = Γ(x + n) / (x (x+1) … (x+n-1)), with x + n at least 1.
        var product = BigReal.One;
        var at = BigReal.Of(x);
        while (at.CompareTo(BigReal.One) < 0)
        {
            product = product.Times(at, Bits);
            at = at.Plus(BigReal.One);
        }
        return Answer(call, Probability.Exponential(Probability.LnGamma(at, Bits), Bits).DividedBy(product, Bits));
    }

    /// <summary>GAMMALN and GAMMALN.PRECISE.</summary>
    private static Operand GammaLn(FunctionCall call)
    {
        if (!TryNumber(call, 0, out var x, out var failure)) return failure;
        if (x <= 0) return Outside;
        return x is 1 or 2 ? Number(0) : Answer(call, Probability.LnGamma(BigReal.Of(x), 2 * Bits));
    }

    // ---- Beta, F, Student's t ------------------------------------------------------------------------------------

    /// <summary>x^(a-1) y^(b-1) / B(a, b).</summary>
    private static BigReal BetaDensity(BigReal a, BigReal b, BigReal x, BigReal y)
    {
        var front = BigReal.Ln(x, Bits).Times(a.Minus(BigReal.One), Bits).Plus(BigReal.Ln(y, Bits).Times(b.Minus(BigReal.One), Bits));
        return Probability.Exponential(front.Minus(Probability.LnBeta(a, b, Bits)).Kept(Bits), Bits);
    }

    /// <summary>The x with <paramref name="probability"/> below it, and y = 1 - x, each exact though it be near 0.</summary>
    private static (BigReal X, BigReal Y)? BetaInverse(BigReal a, BigReal b, BigReal probability)
    {
        var one = BigReal.One;
        var tails = new Probability.BetaTails(a, b);
        if (tails.Lower(Probability.Half, Probability.Half) is not { } middle) return null;
        // The search runs over whichever of x and y is at most 1/2, so that 1 less it loses nothing.
        var left = probability.CompareTo(middle) <= 0;
        BigReal? Below(BigReal v) => left ? tails.Lower(v, one.Minus(v)) : tails.Upper(one.Minus(v), v);
        BigReal? Above(BigReal v) => left ? tails.Upper(v, one.Minus(v)) : tails.Lower(one.Minus(v), v);
        BigReal Density(BigReal v) => left ? BetaDensity(a, b, v, one.Minus(v)) : BetaDensity(b, a, v, one.Minus(v));
        var wanted = left ? probability : one.Minus(probability);
        var rising = wanted.CompareTo(Probability.Half) <= 0;
        var mean = (left ? a : b).DividedBy(a.Plus(b), Bits).ToDouble();
        if (Probability.Search(rising ? Below : Above, Density, rising, rising ? wanted : one.Minus(wanted), Math.Min(Math.Max(mean, double.Epsilon), 0.375), 1) is not { } found) return null;
        return left ? (found, one.Minus(found)) : (one.Minus(found), found);
    }

    /// <summary>The bounds of a beta distribution, 0 and 1 when left out.</summary>
    private static bool TryBounds(FunctionCall call, int from, out double low, out double high, out Operand failure)
    {
        (low, high) = (0, 1);
        failure = default;
        return (!call.Has(from) || TryNumber(call, from, out low, out failure)) && (!call.Has(from + 1) || TryNumber(call, from + 1, out high, out failure));
    }

    /// <summary>BETA.DIST: x outside its bounds, equal bounds, or a parameter of 0 or below is <c>#NUM!</c>.</summary>
    private static Operand BetaDist(FunctionCall call) => TryFlag(call, 3, out var cumulative, out var failure) ? BetaAt(call, cumulative, 4) : failure;

    /// <summary>BETADIST: BETA.DIST's cumulative form.</summary>
    private static Operand BetaDistLegacy(FunctionCall call) => BetaAt(call, cumulative: true, 3);

    private static Operand BetaAt(FunctionCall call, bool cumulative, int from)
    {
        if (!TryNumbers(call, 3, out var given, out var failure)) return failure;
        if (!TryBounds(call, from, out var low, out var high, out failure)) return failure;
        var (x, alpha, beta) = (given[0], given[1], given[2]);
        if (alpha <= 0 || beta <= 0 || x < low || x > high || low == high) return Outside;
        if (BeyondCounts(alpha, beta)) return call.Evaluator.Refuse();
        var width = BigReal.Of(high).Minus(BigReal.Of(low));
        var at = BigReal.Of(x).Minus(BigReal.Of(low)).DividedBy(width, Bits);
        var rest = BigReal.Of(high).Minus(BigReal.Of(x)).DividedBy(width, Bits);
        var (a, b) = (BigReal.Of(alpha), BigReal.Of(beta));
        if (cumulative) return Answer(call, new Probability.BetaTails(a, b).Lower(at, rest));
        if (at.Sign == 0) return AtZero(alpha, b.DividedBy(width, Bits));
        if (rest.Sign == 0) return AtZero(beta, a.DividedBy(width, Bits));
        return Answer(call, BetaDensity(a, b, at, rest).DividedBy(width, Bits));
    }

    /// <summary>BETA.INV and BETAINV: a probability of 0 or below, or above 1, is <c>#NUM!</c>.</summary>
    private static Operand BetaInv(FunctionCall call)
    {
        if (!TryNumbers(call, 3, out var given, out var failure)) return failure;
        if (!TryBounds(call, 3, out var low, out var high, out failure)) return failure;
        var (probability, alpha, beta) = (given[0], given[1], given[2]);
        if (alpha <= 0 || beta <= 0 || probability <= 0 || probability > 1 || low >= high) return Outside;
        if (BeyondCounts(alpha, beta)) return call.Evaluator.Refuse();
        if (probability == 1) return Number(high);
        var found = BetaInverse(BigReal.Of(alpha), BigReal.Of(beta), BigReal.Of(probability));
        return Answer(call, found?.X.Times(BigReal.Of(high).Minus(BigReal.Of(low)), Bits).Plus(BigReal.Of(low)));
    }

    /// <summary>The arguments of F's functions: a first number, and two degrees of freedom.</summary>
    private static bool TryF(FunctionCall call, out double first, out BigReal d1, out BigReal d2, out Operand failure)
    {
        (first, d1, d2) = (0, default, default);
        if (!TryNumbers(call, 3, out var given, out failure)) return false;
        first = given[0];
        if (first < 0 || !TryDegrees(given[1], out var one) || !TryDegrees(given[2], out var two))
        {
            failure = Outside;
            return false;
        }
        (d1, d2) = (BigReal.Of(one), BigReal.Of(two));
        return true;
    }

    /// <summary>F's two tails at x: beta's, at d1 x / (d1 x + d2).</summary>
    private static BigReal? FTail(BigReal x, BigReal d1, BigReal d2, bool lower)
    {
        var scaled = x.Times(d1, Bits);
        var whole = scaled.Plus(d2);
        var tails = new Probability.BetaTails(d1.Scaled(-1), d2.Scaled(-1));
        var (at, rest) = (scaled.DividedBy(whole, Bits), d2.DividedBy(whole, Bits));
        return lower ? tails.Lower(at, rest) : tails.Upper(at, rest);
    }

    /// <summary>F.DIST: x below 0, or no degrees of freedom, is <c>#NUM!</c>.</summary>
    private static Operand FDist(FunctionCall call)
    {
        if (!TryF(call, out var first, out var d1, out var d2, out var failure)) return failure;
        if (!TryFlag(call, 3, out var cumulative, out failure)) return failure;
        var x = BigReal.Of(first);
        if (cumulative) return Answer(call, FTail(x, d1, d2, lower: true));
        if (first == 0) return AtZero(d1.Scaled(-1).ToDouble(), BigReal.One);
        // The density of beta at d1 x / (d1 x + d2), times that quotient's own rise, d1 d2 / (d1 x + d2)².
        var scaled = x.Times(d1, Bits);
        var whole = scaled.Plus(d2);
        var rise = d1.Times(d2, Bits).DividedBy(whole.Times(whole, Bits), Bits);
        return Answer(call, BetaDensity(d1.Scaled(-1), d2.Scaled(-1), scaled.DividedBy(whole, Bits), d2.DividedBy(whole, Bits)).Times(rise, Bits));
    }

    /// <summary>F.DIST.RT and FDIST.</summary>
    private static Operand FDistRt(FunctionCall call) =>
        TryF(call, out var first, out var d1, out var d2, out var failure) ? Answer(call, FTail(BigReal.Of(first), d1, d2, lower: false)) : failure;

    private static Operand FInv(FunctionCall call) => FInverse(call, lower: true);

    /// <summary>F.INV.RT and FINV.</summary>
    private static Operand FInvRt(FunctionCall call) => FInverse(call, lower: false);

    private static Operand FInverse(FunctionCall call, bool lower)
    {
        if (!TryF(call, out var first, out var d1, out var d2, out var failure)) return failure;
        if (first > 1 || first == (lower ? 1 : 0)) return Outside;
        if (first == (lower ? 0 : 1)) return Number(0);
        var (a, b) = (d1.Scaled(-1), d2.Scaled(-1));
        if ((lower ? BetaInverse(a, b, BigReal.Of(first)) : BetaInverse(b, a, BigReal.Of(first))) is not { } found) return call.Evaluator.Refuse();
        var (x, y) = lower ? found : (found.Y, found.X);
        return Answer(call, x.Times(d2, Bits).DividedBy(y.Times(d1, Bits), Bits));
    }

    /// <summary>F.TEST and FTEST: the two-tailed probability that the variances do not differ; fewer than two numbers, or a variance of 0, is <c>#DIV/0!</c>.</summary>
    private static Operand FTest(FunctionCall call)
    {
        if (!TrySample(call, 0, out var a, out var failure)) return failure;
        if (!TrySample(call, 1, out var b, out failure)) return failure;
        if (a.Count < 2 || b.Count < 2 || a.Squares.Sign == 0 || b.Squares.Sign == 0) return Operand.Of(ErrorValue.Div0);
        var (d1, d2) = (BigReal.Whole(a.Count - 1), BigReal.Whole(b.Count - 1));
        var f = a.Squares.Times(d2, Bits).DividedBy(b.Squares.Times(d1, Bits), Bits);
        if (FTail(f, d1, d2, lower: true) is not { } below || FTail(f, d1, d2, lower: false) is not { } above) return call.Evaluator.Refuse();
        return Answer(call, (below.CompareTo(above) < 0 ? below : above).Scaled(1));
    }

    /// <summary>Student's t above <paramref name="t"/>, for t at least 0.</summary>
    private static BigReal? StudentAbove(BigReal t, BigReal freedom)
    {
        var square = t.Times(t, 2 * Bits);
        var whole = freedom.Plus(square);
        return new Probability.BetaTails(freedom.Scaled(-1), Probability.Half).Lower(freedom.DividedBy(whole, Bits), square.DividedBy(whole, Bits))?.Scaled(-1);
    }

    private static BigReal StudentDensity(BigReal t, BigReal freedom)
    {
        var level = BigReal.One.Plus(t.Times(t, 2 * Bits).DividedBy(freedom, Bits));
        var front = BigReal.Ln(level, Bits).Times(freedom.Plus(BigReal.One).Scaled(-1), Bits).Negated().Minus(Probability.LnBeta(freedom.Scaled(-1), Probability.Half, Bits)).Kept(Bits);
        return Probability.Exponential(front, Bits).DividedBy(freedom.Sqrt(Bits), Bits);
    }

    /// <summary>The t above 0 with <paramref name="tail"/>, at most 1/2, above it.</summary>
    private static BigReal? StudentInverse(BigReal tail, BigReal freedom)
    {
        if (tail.CompareTo(Probability.Half) == 0) return BigReal.Zero;
        return Probability.Search(t => StudentAbove(t, freedom), t => StudentDensity(t, freedom), false, tail, TailStart(tail), double.PositiveInfinity);
    }

    /// <summary>T.DIST: fewer than 1 degree of freedom is <c>#NUM!</c>.</summary>
    private static Operand TDist(FunctionCall call)
    {
        if (!TryFlag(call, 2, out var cumulative, out var failure)) return failure;
        return Student(call, (t, freedom) =>
        {
            if (!cumulative) return StudentDensity(t, freedom);
            var above = StudentAbove(t.Abs(), freedom);
            return t.Sign > 0 && above is { } rest ? BigReal.One.Minus(rest) : above;
        });
    }

    private static Operand TDistRt(FunctionCall call) => Student(call, (t, freedom) =>
    {
        var above = StudentAbove(t.Abs(), freedom);
        return t.Sign < 0 && above is { } rest ? BigReal.One.Minus(rest) : above;
    });

    /// <summary>T.DIST.2T: x below 0 is <c>#NUM!</c>.</summary>
    private static Operand TDist2T(FunctionCall call) => Student(call, (t, freedom) => StudentAbove(t, freedom)?.Scaled(1), notBelow: true);

    private static Operand Student(FunctionCall call, Func<BigReal, BigReal, BigReal?> at, bool notBelow = false)
    {
        if (!TryNumbers(call, 2, out var given, out var failure)) return failure;
        return !TryDegrees(given[1], out var freedom) || (notBelow && given[0] < 0) ? Outside : Answer(call, at(BigReal.Of(given[0]), BigReal.Of(freedom)));
    }

    /// <summary>TDIST: one tail or two, the third argument, truncated; another count, or x below 0, is <c>#NUM!</c>.</summary>
    private static Operand TDistLegacy(FunctionCall call)
    {
        if (!TryNumber(call, 2, out var tails, out var failure)) return failure;
        var count = Math.Truncate(tails);
        if (count is not (1 or 2)) return Outside;
        return Student(call, (t, freedom) => StudentAbove(t, freedom)?.Scaled((int)count - 1), notBelow: true);
    }

    /// <summary>T.INV: a probability of 0 or below, or of 1 or above, is <c>#NUM!</c>.</summary>
    private static Operand TInv(FunctionCall call)
    {
        if (!TryNumbers(call, 2, out var given, out var failure)) return failure;
        if (given[0] <= 0 || given[0] >= 1 || !TryDegrees(given[1], out var freedom)) return Outside;
        var below = BigReal.Of(given[0]);
        if (below.CompareTo(Probability.Half) > 0) return Answer(call, StudentInverse(BigReal.One.Minus(below), BigReal.Of(freedom)));
        return Answer(call, StudentInverse(below, BigReal.Of(freedom))?.Negated());
    }

    /// <summary>T.INV.2T and TINV: a probability of 0 or below, or above 1, is <c>#NUM!</c>.</summary>
    private static Operand TInv2T(FunctionCall call)
    {
        if (!TryNumbers(call, 2, out var given, out var failure)) return failure;
        if (given[0] <= 0 || given[0] > 1 || !TryDegrees(given[1], out var freedom)) return Outside;
        return Answer(call, StudentInverse(BigReal.Of(given[0]).Scaled(-1), BigReal.Of(freedom)));
    }

    /// <summary>T.TEST and TTEST: paired (type 1), of one variance (2) or of two (3); the degrees of freedom of the last are not rounded.</summary>
    private static Operand TTest(FunctionCall call)
    {
        if (!TryNumber(call, 2, out var tails, out var failure)) return failure;
        if (!TryNumber(call, 3, out var type, out failure)) return failure;
        var (count, kind) = (Math.Truncate(tails), Math.Truncate(type));
        if (count is not (1 or 2) || kind is not (1 or 2 or 3)) return Outside;
        BigReal t, freedom;
        if (kind == 1)
        {
            if (!TryPairedT(call, out t, out freedom, out failure)) return failure;
        }
        else if (!TrySeparateT(call, pooled: kind == 2, out t, out freedom, out failure)) return failure;
        return Answer(call, StudentAbove(t.Abs(), freedom)?.Scaled((int)count - 1));
    }

    /// <summary>The t of the differences; arrays of other counts are <c>#N/A</c>. Refused: anything but numbers in them.</summary>
    private static bool TryPairedT(FunctionCall call, out BigReal t, out BigReal freedom, out Operand failure)
    {
        (t, freedom) = (default, default);
        if (!TryArray(call, 0, out var a, out failure)) return false;
        if (!TryArray(call, 1, out var b, out failure)) return false;
        if (!TryPlainNumbers(call, a, out var first, out failure)) return false;
        if (!TryPlainNumbers(call, b, out var second, out failure)) return false;
        if (first.Count != second.Count)
        {
            failure = Operand.Of(ErrorValue.NA);
            return false;
        }
        var sample = Summary([.. first.Zip(second, (x, y) => BigReal.Of(x).Minus(BigReal.Of(y)))]);
        if (sample.Count < 2 || sample.Squares.Sign == 0)
        {
            failure = Operand.Of(ErrorValue.Div0);
            return false;
        }
        freedom = BigReal.Whole(sample.Count - 1);
        t = sample.Mean.DividedBy(sample.Squares.DividedBy(BigReal.Whole(sample.Count).Times(freedom, Bits), Bits).Sqrt(Bits), Bits);
        return true;
    }

    private static bool TryPlainNumbers(FunctionCall call, ValueArray array, out List<double> numbers, out Operand failure)
    {
        numbers = [];
        failure = default;
        foreach (var value in array.All())
        {
            if (value is { Kind: ValueKind.Number } number)
            {
                numbers.Add(number.Number);
                continue;
            }
            failure = value is { IsError: true } error ? Operand.Of(error) : call.Evaluator.Refuse();
            return false;
        }
        return true;
    }

    private static bool TrySeparateT(FunctionCall call, bool pooled, out BigReal t, out BigReal freedom, out Operand failure)
    {
        const int p = Bits;
        (t, freedom) = (default, default);
        if (!TrySample(call, 0, out var a, out failure)) return false;
        if (!TrySample(call, 1, out var b, out failure)) return false;
        if (a.Count < 2 || b.Count < 2 || (a.Squares.Sign == 0 && b.Squares.Sign == 0))
        {
            failure = Operand.Of(ErrorValue.Div0);
            return false;
        }
        var (n1, n2, d1, d2) = (BigReal.Whole(a.Count), BigReal.Whole(b.Count), BigReal.Whole(a.Count - 1), BigReal.Whole(b.Count - 1));
        var difference = a.Mean.Minus(b.Mean);
        if (pooled)
        {
            freedom = d1.Plus(d2);
            var variance = a.Squares.Plus(b.Squares).DividedBy(freedom, p);
            var spread = variance.Times(n1.Plus(n2), p).DividedBy(n1.Times(n2, p), p);
            t = difference.DividedBy(spread.Sqrt(p), p);
            return true;
        }
        var (v1, v2) = (a.Squares.DividedBy(n1.Times(d1, p), p), b.Squares.DividedBy(n2.Times(d2, p), p));
        var sum = v1.Plus(v2);
        freedom = sum.Times(sum, p).DividedBy(v1.Times(v1, p).DividedBy(d1, p).Plus(v2.Times(v2, p).DividedBy(d2, p)), p);
        t = difference.DividedBy(sum.Sqrt(p), p);
        return true;
    }

    /// <summary>A sample's count, mean, and sum of squares about the mean.</summary>
    private readonly record struct Sample(int Count, BigReal Mean, BigReal Squares);

    /// <summary>The numbers of one argument, texts, booleans and blanks in a range passed over.</summary>
    private static bool TrySample(FunctionCall call, int index, out Sample sample, out Operand failure)
    {
        sample = default;
        failure = default;
        var numbers = new List<double>();
        if (AddNumbers(call.Evaluator, call.KeepingBlanks(index), numbers, keptBlankAsZero: false) is { } error)
        {
            failure = Operand.Of(error);
            return false;
        }
        sample = Summary([.. numbers.Select(BigReal.Of)]);
        return true;
    }

    private static Sample Summary(BigReal[] numbers)
    {
        if (numbers.Length == 0) return new(0, BigReal.Zero, BigReal.Zero);
        var n = BigReal.Whole(numbers.Length);
        var sum = BigReal.Zero;
        foreach (var v in numbers) sum = sum.Plus(v);
        var squares = BigReal.Zero;
        // n Σ (x - mean)² = Σ (n x - Σ x)² / n, whose differences are exact.
        foreach (var v in numbers)
        {
            var difference = v.Times(n, 4 * Bits).Minus(sum);
            squares = squares.Plus(difference.Times(difference, Bits)).Kept(Bits);
        }
        return new(numbers.Length, sum.DividedBy(n, Bits), squares.DividedBy(n.Times(n, Bits), Bits));
    }

    /// <summary>FISHER: x of -1 or below, or 1 or above, is <c>#NUM!</c>.</summary>
    private static Operand Fisher(FunctionCall call)
    {
        if (!TryNumber(call, 0, out var x, out var failure)) return failure;
        return x <= -1 || x >= 1 ? Outside : Number(PortableMath.Atanh(x));
    }

    private static Operand FisherInv(FunctionCall call) =>
        TryNumber(call, 0, out var y, out var failure) ? Number(PortableMath.Tanh(y)) : failure;

    // ---- Binomial, negative binomial, hypergeometric -------------------------------------------------------------

    /// <summary>ln of the combinations of <paramref name="k"/> out of <paramref name="n"/>.</summary>
    private static BigReal LnCombinations(double n, double k)
    {
        var (of, taken) = (BigReal.Of(n), BigReal.Of(k));
        return Probability.LnBeta(taken.Plus(BigReal.One), of.Minus(taken).Plus(BigReal.One), Bits).Plus(BigReal.Ln(of.Plus(BigReal.One), Bits)).Negated();
    }

    /// <summary>Exactly <paramref name="k"/> of <paramref name="n"/>, each with <paramref name="chance"/>.</summary>
    private static BigReal BinomialAt(double k, double n, BigReal chance)
    {
        var rest = BigReal.One.Minus(chance);
        if (chance.Sign == 0) return k == 0 ? BigReal.One : BigReal.Zero;
        if (rest.Sign == 0) return k == n ? BigReal.One : BigReal.Zero;
        var power = BigReal.Ln(chance, Bits).Times(BigReal.Of(k), Bits).Plus(BigReal.Ln(rest, Bits).Times(BigReal.Of(n - k), Bits));
        return Probability.Exponential(LnCombinations(n, k).Plus(power).Kept(Bits), Bits);
    }

    /// <summary>At most <paramref name="k"/> of <paramref name="n"/>.</summary>
    private static BigReal? BinomialUpTo(double k, double n, BigReal chance)
    {
        if (k < 0) return BigReal.Zero;
        return k >= n ? BigReal.One : new Probability.BetaTails(BigReal.Of(n - k), BigReal.Of(k).Plus(BigReal.One)).Lower(BigReal.One.Minus(chance), chance);
    }

    /// <summary>BINOM.DIST and BINOMDIST: the counts truncated; a count outside 0 to <c>trials</c>, or a chance outside 0 to 1, is <c>#NUM!</c>.</summary>
    private static Operand BinomDist(FunctionCall call)
    {
        if (!TryNumbers(call, 3, out var given, out var failure)) return failure;
        if (!TryFlag(call, 3, out var cumulative, out failure)) return failure;
        var (k, n, chance) = (Math.Truncate(given[0]), Math.Truncate(given[1]), given[2]);
        if (k < 0 || k > n || chance < 0 || chance > 1) return Outside;
        if (BeyondCounts(n)) return call.Evaluator.Refuse();
        return Answer(call, cumulative ? BinomialUpTo(k, n, BigReal.Of(chance)) : BinomialAt(k, n, BigReal.Of(chance)));
    }

    /// <summary>BINOM.DIST.RANGE: exactly the number of successes, or from it to the second.</summary>
    private static Operand BinomDistRange(FunctionCall call)
    {
        if (!TryNumbers(call, 3, out var given, out var failure)) return failure;
        var (n, chance, from) = (Math.Truncate(given[0]), given[1], Math.Truncate(given[2]));
        var to = from;
        if (call.Has(3))
        {
            if (!TryNumber(call, 3, out var last, out failure)) return failure;
            to = Math.Truncate(last);
        }
        if (n < 0 || chance < 0 || chance > 1 || from < 0 || from > n || to < from || to > n) return Outside;
        if (BeyondCounts(n)) return call.Evaluator.Refuse();
        var each = BigReal.Of(chance);
        if (from == to) return Answer(call, BinomialAt(from, n, each));
        if (BinomialUpTo(from - 1, n, each) is not { } below) return call.Evaluator.Refuse();
        return Answer(call, BinomialUpTo(to, n, each)?.Minus(below));
    }

    /// <summary>BINOM.INV and CRITBINOM: the least count whose cumulative probability is at least <c>alpha</c>. Refused: a chance or an alpha of 0 or 1.</summary>
    private static Operand BinomInv(FunctionCall call)
    {
        if (!TryNumbers(call, 3, out var given, out var failure)) return failure;
        var (n, chance, alpha) = (Math.Truncate(given[0]), given[1], given[2]);
        if (n < 0 || chance < 0 || chance > 1 || alpha < 0 || alpha > 1) return Outside;
        if (BeyondCounts(n) || chance is 0 or 1 || alpha is 0 or 1) return call.Evaluator.Refuse();
        var (low, high) = (0.0, n);
        while (low < high)
        {
            var middle = Math.Floor((low + high) / 2);
            if (BinomialUpTo(middle, n, BigReal.Of(chance)) is not { } below) return call.Evaluator.Refuse();
            var over = below.Minus(BigReal.Of(alpha));
            // A sum that is alpha itself was computed to within a few of its last bits.
            if (over.Sign >= 0 || (below.Sign > 0 && over.Top < below.Top - 180)) high = middle;
            else low = middle + 1;
        }
        return Number(low);
    }

    /// <summary>NEGBINOM.DIST; NEGBINOMDIST, of three arguments, is not cumulative.</summary>
    private static Operand NegBinomDist(FunctionCall call)
    {
        if (!TryNumbers(call, 3, out var given, out var failure)) return failure;
        if (!TryFlag(call, 3, out var cumulative, out failure)) return failure;
        var (failures, successes, chance) = (Math.Truncate(given[0]), Math.Truncate(given[1]), given[2]);
        if (failures < 0 || successes < 1 || chance < 0 || chance > 1) return Outside;
        if (BeyondCounts(failures + successes) || chance is 0 or 1) return call.Evaluator.Refuse();
        var each = BigReal.Of(chance);
        if (cumulative) return Answer(call, new Probability.BetaTails(BigReal.Of(successes), BigReal.Of(failures).Plus(BigReal.One)).Lower(each, BigReal.One.Minus(each)));
        // The last trial succeeds: successes - 1 of the others, and that one.
        return Answer(call, BinomialAt(successes - 1, failures + successes - 1, each).Times(each, Bits));
    }

    /// <summary>HYPGEOM.DIST; HYPGEOMDIST, of four arguments, is not cumulative. Refused: a cumulative sum of more than 20,000 terms.</summary>
    private static Operand HypGeomDist(FunctionCall call)
    {
        if (!TryNumbers(call, 4, out var given, out var failure)) return failure;
        if (!TryFlag(call, 4, out var cumulative, out failure)) return failure;
        var (hits, drawn, marked, all) = (Math.Truncate(given[0]), Math.Truncate(given[1]), Math.Truncate(given[2]), Math.Truncate(given[3]));
        var least = Math.Max(0, drawn - all + marked);
        if (drawn <= 0 || drawn > all || marked <= 0 || marked > all || hits < least || hits > Math.Min(drawn, marked)) return Outside;
        if (BeyondCounts(all)) return call.Evaluator.Refuse();
        var term = Probability.Exponential(LnCombinations(marked, hits).Plus(LnCombinations(all - marked, drawn - hits)).Minus(LnCombinations(all, drawn)).Kept(Bits), Bits);
        if (!cumulative) return Answer(call, term);
        if (hits - least > 20_000) return call.Evaluator.Refuse();
        var sum = term;
        for (var k = hits; k > least; k--)
        {
            // The chance of k - 1 from that of k.
            term = term.Times(BigReal.Whole(new BigInteger(k) * new BigInteger(all - marked - drawn + k)), Bits)
                .DividedBy(BigReal.Whole(new BigInteger(marked - k + 1) * new BigInteger(drawn - k + 1)), Bits);
            sum = sum.Plus(term).Kept(Bits);
        }
        return Answer(call, sum);
    }
}
