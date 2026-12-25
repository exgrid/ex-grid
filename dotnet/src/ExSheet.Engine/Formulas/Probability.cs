using System.Numerics;

namespace ExSheet.Engine.Formulas;

/// <summary>
/// The functions the probability distributions are made of (the Script Core's <c>probability.ts</c>; ADR-0841): the
/// logarithm of the gamma function, the regularised incomplete gamma and beta functions with both their tails, and
/// the search that turns them round. Each is computed in <see cref="BigReal"/> to far more bits than a double holds,
/// by series whose terms are all positive, so that a tail of 1E-300 is as exact as a half, and a distribution's
/// answer is the true one rounded once.
/// </summary>
internal static class Probability
{
    /// <summary>The bits a function is computed to: 53 for the double, and the rest for what the sums lose.</summary>
    public const int Precision = 256;

    /// <summary>The most terms a series takes. Past it, at parameters in the millions and beyond, the function is not computed.</summary>
    private const int MostTerms = 20_000;

    /// <summary>Below this power of two every double is 0.</summary>
    private const int Underflow = -1100;

    /// <summary>The bits that keep enough of a tail as small as the smallest double when it is taken from 1.</summary>
    private const int Highest = 1280;

    /// <summary>The terms of Stirling's series at hand: at y = q / 4 they give q bits, up to <see cref="Highest"/>.</summary>
    private const int StirlingTerms = 160;

    public static readonly BigReal Half = BigReal.One.Scaled(-1);

    // ---- ln Γ ----------------------------------------------------------------------------------------------------

    private static readonly Lazy<BigInteger[]> Tangents = new(TangentNumbers);

    /// <summary>The tangent numbers T1, T2, …, from which B2k = ±2k Tk / (4^k (4^k - 1)).</summary>
    private static BigInteger[] TangentNumbers()
    {
        var t = new BigInteger[StirlingTerms + 1];
        t[1] = 1;
        for (var k = 2; k <= StirlingTerms; k++) t[k] = (k - 1) * t[k - 1];
        for (var k = 2; k <= StirlingTerms; k++)
        {
            for (var j = k; j <= StirlingTerms; j++) t[j] = ((j - k) * t[j - 1]) + ((j - k + 2) * t[j]);
        }
        return t;
    }

    /// <summary>ln Γ(x) for x above 0, to an absolute error far below 2^-<paramref name="q"/> times the largest of its parts.</summary>
    public static BigReal LnGamma(BigReal x, int q)
    {
        // Γ(x) = Γ(x + n) / (x (x+1) … (x+n-1))
        var far = BigReal.Whole(q / 4);
        var product = BigReal.One;
        var y = x;
        while (y.CompareTo(far) < 0)
        {
            product = product.Times(y, q);
            y = y.Plus(BigReal.One);
        }
        var inverse = BigReal.One.DividedBy(y, q);
        var square = inverse.Times(inverse, q);
        var sum = y.Minus(Half).Times(BigReal.Ln(y, q), q).Minus(y).Plus(BigReal.Ln(BigReal.Pi(q).Scaled(1), q).Scaled(-1));
        var power = inverse;
        var t = Tangents.Value;
        for (var k = 1; k < t.Length; k++)
        {
            var four = BigInteger.One << (2 * k);
            // B2k / (2k (2k-1)) = ±Tk / ((2k-1) 4^k (4^k - 1))
            var term = power.Times(BigReal.Whole(t[k]), q).DividedBy(BigReal.Whole(((2 * k) - 1) * four * (four - 1)), q);
            sum = k % 2 == 1 ? sum.Plus(term) : sum.Minus(term);
            if (term.Top < -q - 8) break;
            power = power.Times(square, q);
        }
        return sum.Minus(BigReal.Ln(product, q)).Kept(q);
    }

    /// <summary>ln B(a, b) = ln Γ(a) + ln Γ(b) - ln Γ(a + b).</summary>
    public static BigReal LnBeta(BigReal a, BigReal b, int q) =>
        LnGamma(a, q).Plus(LnGamma(b, q)).Minus(LnGamma(a.Plus(b), q)).Kept(q);

    /// <summary>e^x, 0 where it lies below every double by far.</summary>
    public static BigReal Exponential(BigReal x, int q) => x.Top >= 20 && x.Sign < 0 ? BigReal.Zero : BigReal.Exp(x, q);

    /// <summary>What <paramref name="compute"/> gives of a difference from 1, computed to more bits until the difference has kept enough of them.</summary>
    private static BigReal? Complement(Func<int, BigReal?> compute)
    {
        for (var q = Precision; ; q = Math.Min(2 * q, Highest))
        {
            if (compute(q) is not { } part) return null;
            var rest = BigReal.One.Minus(part);
            // 40 bits for the error of the part itself.
            if (rest.Sign > 0 && rest.Top > 140 - q) return rest;
            if (q == Highest) return BigReal.Zero;
        }
    }

    /// <summary>A value kept for each precision it is asked for.</summary>
    private static Func<int, BigReal> Remembered(Func<int, BigReal> compute)
    {
        var known = new Dictionary<int, BigReal>();
        return q =>
        {
            if (!known.TryGetValue(q, out var value)) known[q] = value = compute(q);
            return value;
        };
    }

    // ---- The incomplete gamma and beta functions -----------------------------------------------------------------

    /// <summary>The regularised incomplete gamma functions P(a, x), <c>Lower</c>, and Q(a, x), <c>Upper</c>, for x at least 0; <see langword="null"/> where the series takes too many terms.</summary>
    public sealed class GammaTails
    {
        private readonly BigReal _a;
        private readonly BigReal _twice;
        private readonly Func<int, BigReal> _constant;

        public GammaTails(BigReal a)
        {
            _a = a;
            _twice = a.Plus(BigReal.One).Scaled(1);
            _constant = Remembered(q => LnGamma(a.Plus(BigReal.One), q));
        }

        public BigReal? Lower(BigReal x) => x.Sign == 0 ? BigReal.Zero : Beyond(x) ? BigReal.One : Series(x, Precision);

        public BigReal? Upper(BigReal x) => x.Sign == 0 ? BigReal.One : Beyond(x) ? BigReal.Zero : Complement(q => Series(x, q));

        private BigReal? Series(BigReal x, int q)
        {
            // P(a, x) = x^a e^-x / Γ(a+1) × (1 + x/(a+1) + x²/((a+1)(a+2)) + …)
            var term = BigReal.One;
            var sum = BigReal.One;
            var below = _a;
            for (var n = 0; term.Top > sum.Top - q; n++)
            {
                if (n > MostTerms) return null;
                below = below.Plus(BigReal.One);
                term = term.Times(x, q).DividedBy(below, q);
                sum = sum.Plus(term).Kept(q);
            }
            return Exponential(_a.Times(BigReal.Ln(x, q), q).Minus(x).Minus(_constant(q)).Kept(q), q).Times(sum, q);
        }

        /// <summary>Far above the shape, Q(a, x) is at most twice x^a e^-x / Γ(a): where that is no double, neither is Q.</summary>
        private bool Beyond(BigReal x) => x.CompareTo(_twice) > 0
            && _a.Times(BigReal.Ln(x, Precision), Precision).Minus(x).Minus(_constant(Precision)).Plus(BigReal.Ln(_twice, Precision)).CompareTo(BigReal.Whole(Underflow)) < 0;
    }

    /// <summary>The regularised incomplete beta function I_x(a, b), <c>Lower</c>, given x and y = 1 - x, both, so that neither loses what is near 1; and 1 less it, <c>Upper</c>.</summary>
    public sealed class BetaTails
    {
        private readonly BigReal _a;
        private readonly BigReal _b;
        private readonly Func<int, BigReal> _constant;

        public BetaTails(BigReal a, BigReal b)
        {
            _a = a;
            _b = b;
            _constant = Remembered(q => LnBeta(a, b, q));
        }

        public BigReal? Lower(BigReal x, BigReal y) => Tail(_a, _b, x, y);

        public BigReal? Upper(BigReal x, BigReal y) => Tail(_b, _a, y, x);

        private BigReal? Series(BigReal first, BigReal second, BigReal x, BigReal y, int q)
        {
            // I_x(a, b) = x^a y^b / (a B(a, b)) × (1 + (a+b)/(a+1) x + (a+b)(a+b+1)/((a+1)(a+2)) x² + …)
            var term = BigReal.One;
            var sum = BigReal.One;
            var above = first.Plus(second);
            var below = first;
            for (var n = 0; term.Top > sum.Top - q; n++)
            {
                if (n > MostTerms) return null;
                below = below.Plus(BigReal.One);
                term = term.Times(above, q).Times(x, q).DividedBy(below, q);
                above = above.Plus(BigReal.One);
                sum = sum.Plus(term).Kept(q);
            }
            var front = first.Times(BigReal.Ln(x, q), q).Plus(second.Times(BigReal.Ln(y, q), q)).Minus(_constant(q)).Kept(q);
            return Exponential(front, q).Times(sum, q).DividedBy(first, q);
        }

        private BigReal? Tail(BigReal first, BigReal second, BigReal x, BigReal y)
        {
            if (x.Sign == 0) return BigReal.Zero;
            if (y.Sign == 0) return BigReal.One;
            // Each tail has its series: the one with fewer terms, by how long they grow and then how fast they fall.
            var (f, g, u, v) = (first.ToDouble(), second.ToDouble(), x.ToDouble(), y.ToDouble());
            var direct = (Math.Max(0, ((f + g) * u) - f) / v) + (Precision / v) <= (Math.Max(0, ((f + g) * v) - g) / u) + (Precision / u);
            return direct ? Series(first, second, x, y, Precision) : Complement(q => Series(second, first, y, x, q));
        }
    }

    /// <summary>Made for each call: what it remembers is not shared between threads.</summary>
    private static BigReal NormalUpper(BigReal u) => new GammaTails(Half).Upper(u) ?? throw new InvalidOperationException("Internal: the normal tail was not computed.");

    /// <summary>The standard normal distribution's tail above <paramref name="z"/>, for z at least 0.</summary>
    public static BigReal NormalTail(BigReal z) =>
        NormalUpper(z.Times(z, 2 * Precision).Scaled(-1)).Scaled(-1);

    /// <summary>The standard normal density.</summary>
    public static BigReal NormalDensity(BigReal z) =>
        Exponential(z.Times(z, 2 * Precision).Scaled(-1).Negated(), Precision).DividedBy(BigReal.Pi(Precision).Scaled(1).Sqrt(Precision), Precision);

    // ---- The search ----------------------------------------------------------------------------------------------

    /// <summary>
    /// The x above 0, and below <paramref name="end"/>, whose tail holds <paramref name="target"/>: Newton's method, on
    /// the logarithms while far away, inside a bracket that each step narrows. The last step is taken in
    /// <see cref="BigReal"/>, so its result has far more bits than a double. <see langword="null"/>
    /// where the tail is not computed, or x lies below every double.
    /// </summary>
    /// <param name="mass">The tail.</param>
    /// <param name="density">The distribution's density.</param>
    /// <param name="rising">Whether the mass grows with x: the tail below it.</param>
    /// <param name="target">What the tail holds at the answer.</param>
    /// <param name="start">Where the search begins.</param>
    /// <param name="end">What the answer lies below.</param>
    public static BigReal? Search(Func<BigReal, BigReal?> mass, Func<BigReal, BigReal> density, bool rising, BigReal target, double start, double end)
    {
        var low = 0.0;
        var high = end;
        var x = start;
        for (var i = 0; i < 400; i++)
        {
            var at = BigReal.Of(x);
            if (mass(at) is not { } held) return null;
            var over = held.Minus(target);
            if (over.Sign == 0) return at;
            if ((over.Sign > 0) == rising) high = x;
            else low = x;
            var slope = density(at);
            var next = double.NaN;
            if (held.Sign != 0 && slope.Sign != 0)
            {
                var ratio = held.DividedBy(target, Precision).ToDouble();
                if (Math.Abs(ratio - 1) < 0.125)
                {
                    var step = over.DividedBy(slope, Precision);
                    var exact = rising ? at.Minus(step) : at.Plus(step);
                    if (step.Top < at.Top - 48) return exact;
                    next = exact.ToDouble();
                }
                else if (ratio > 0 && double.IsFinite(ratio))
                {
                    var change = PortableMath.Log(ratio) * held.DividedBy(at.Times(slope, Precision), Precision).ToDouble();
                    next = x * PortableMath.Exp(rising ? -change : change);
                }
            }
            if (!(next > low && next < high)) next = double.IsPositiveInfinity(high) ? x * 16 : low == 0 ? x / 16 : high / low > 4 ? Math.Sqrt(low) * Math.Sqrt(high) : low + ((high - low) / 2);
            if (double.IsPositiveInfinity(next))
            {
                // Past the largest double.
                if (x == double.MaxValue) return BigReal.One.Scaled(1100);
                next = double.MaxValue;
            }
            // Below the smallest double, where what it is multiplied by next would find a 0.
            if (next == 0 && x == double.Epsilon) return null;
            if (next == 0) next = double.Epsilon;
            if (next == x || next == low || next == high) return at;
            x = next;
        }
        return null;
    }
}
