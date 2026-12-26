using System.Globalization;

namespace ExChart.Engine;

/// <summary>
/// The bins some values were divided into (ADR-0903): their width, where the first starts and how many there are, the rule the width came from,
/// and the line that says all of it. The chart never counts: a Consumer asks for the bins, explicitly, gives the axis their <see cref="Width"/>, hands
/// each <see cref="Count"/> in as an Amount's points, and puts the <see cref="Note"/> among the chart's Notes.
/// </summary>
// The arithmetic is the Script Core's, step for step, so both answer the same bins (tests/cases/chart/bins.json).
public sealed class Bins
{
    // The most bins a rule that names no width gives.
    private const int MostChosen = 200;

    // The most bins there may be, which a width given can ask for.
    internal const int Most = 1_000;

    // How near an edge a value is on it, in widths: 0.3 divided by 0.1 is a hair less than 3.
    private const double OnEdge = 1e-9;

    // The first bin is the one from this many widths to the next.
    private readonly double _first;
    private readonly int _values;
    private readonly int _missing;

    private Bins(double width, double first, int length, string method, int values, int missing) =>
        (Width, _first, Length, Method, _values, _missing) = (width, first, length, method, values, missing);

    /// <summary>How wide each bin is: the axis' <see cref="ChartAxis.BinWidth"/>.</summary>
    public double Width { get; }

    /// <summary>The lower edge of the first bin.</summary>
    public double From => OnGrid(_first * Width, Width);

    /// <summary>The upper edge of the last.</summary>
    public double To => OnGrid((_first + Length) * Width, Width);

    /// <summary>How many bins there are, those that hold nothing included.</summary>
    public int Length { get; }

    /// <summary>The rule the width came from: <c>Sturges</c>, <c>Freedman–Diaconis</c>, or empty where the width was given, or how many there were to be.</summary>
    public string Method { get; }

    /// <summary>What the bins are, in one line: how many values they were made for, their count, their width, which edge each holds and the rule.</summary>
    public string Note
    {
        get
        {
            var missing = _missing == 0 ? "" : $" {Grouped(_missing)}{(_values == 0 ? "" : " more")} {(_missing == 1 ? "has" : "have")} no value.";
            return _values == 0 ? $"There are no values to divide into bins.{missing}" : $"{Grouped(_values)} {(_values == 1 ? "value" : "values")} in {Grouped(Length)} {(Length == 1 ? "bin" : "bins")} of {Figure(Width)}, each from its lower edge up to its upper one{(Method.Length == 0 ? "" : $" ({Method}, rounded up)")}.{missing}";
        }
    }

    /// <summary>
    /// How many of <paramref name="values"/> each bin holds, as an Amount's points: every bin, at its middle. A value no bin holds is refused, and a
    /// missing one, null, counted nowhere.
    /// </summary>
    public IReadOnlyList<ChartPoint> Count(IEnumerable<ChartValue?> values)
    {
        ArgumentNullException.ThrowIfNull(values);
        var held = new int[Length];
        foreach (var v in values)
        {
            if (v is null) continue;
            var value = v.Value.ToDouble();
            var i = IndexOf(value, Width) - _first;
            if (!(i >= 0 && i < held.Length))
                throw new ChartRefusedException($"{R(value)} is in none of the bins{(Length == 0 ? "" : $", which are from {Figure(From)} to {Figure(To)}")}: make them of every value that is counted.");
            held[(int)i]++;
        }
        return held.Select((y, i) => new ChartPoint(Middle(_first + i), y)).ToArray();
    }

    /// <summary>The middle of the bin <paramref name="value"/> is counted in, where its bar stands: null for a missing value, which is counted nowhere.</summary>
    public double? MiddleOf(ChartValue? value) => value is { } v ? Middle(IndexOf(v.ToDouble(), Width)) : null;

    private double Middle(double index) => OnGrid((index + 0.5) * Width, Width);

    /// <summary>
    /// The bins of an axis for <paramref name="values"/>, a missing one being null: <paramref name="width"/> wide, or of the round width next above what
    /// about <paramref name="count"/> of them need, or, with neither, of the width the values ask for. Where there are no values there are no bins, and the
    /// width is 1 unless it is given.
    /// </summary>
    public static Bins Of(IEnumerable<ChartValue?> values, double? width = null, int? count = null)
    {
        ArgumentNullException.ThrowIfNull(values);
        if (width is not null && count is not null)
            throw new ArgumentException("A rule gives the bins' width or how many there are to be, not both.");
        if (width is { } w && (!(w > 0) || double.IsPositiveInfinity(w)))
            throw new ArgumentException($"A bin {R(w)} wide has no width.");
        if (count is < 1 or > Most)
            throw new ArgumentException($"{R(count.Value)} is no number of bins; it is a whole one from 1 to {Grouped(Most)}.");
        var all = values.ToList();
        var held = all.OfType<ChartValue>().Select(v => v.ToDouble()).Order().ToList();
        if (held.Count == 0)
            return new Bins(width ?? 1, 0, 0, "", 0, all.Count);
        var (low, high) = (held[0], held[^1]);
        var (chosen, method) = width is { } asked ? (asked, "") : Chosen(held, count);
        var first = IndexOf(low, chosen);
        var length = IndexOf(high, chosen) - first + 1;
        if (!(length <= Most))
            throw new ChartRefusedException($"From {Figure(low)} to {Figure(high)} there are more than {Grouped(Most)} bins of {Figure(chosen)}: give a wider one.");
        return new Bins(chosen, first, (int)length, method, held.Count, all.Count - held.Count);
    }

    /// <summary>The edges of the bin whose middle is <paramref name="middle"/>.</summary>
    internal static (double From, double To) Edges(double middle, double width) => (OnGrid(middle - width / 2, width), OnGrid(middle + width / 2, width));

    /// <summary>Why <paramref name="axis"/> cannot be divided into its bins, or null where it can, or has none.</summary>
    internal static string? Refusal(ChartAxis axis, IReadOnlyList<ChartSeries> series)
    {
        if (axis.BinWidth is not { } width) return null;
        if (axis.Values != AxisValues.Numbers)
            return $"The axis places {(axis.Values == AxisValues.Dates ? "dates" : "labels")}, which are not divided into bins: only an axis of numbers has a bin width.";
        if (!(width > 0) || double.IsPositiveInfinity(width))
            return $"The axis' bins are {R(width)} wide, which is no width.";
        if (axis.EffectiveScale != AxisScale.Proportional)
            return "An axis divided into bins is proportional: a bin is one width of the axis' own units.";
        foreach (var s in series)
            if (Outside(s.Kind) is { } what)
                return $"'{s.Name}' is {what}, which does not stand in bins: an axis with a bin width takes Amounts, and Levels over them.";
        var xs = series.SelectMany(s => s.Points.Select(p => p.X)).Distinct().Order().ToList();
        for (var i = 1; i < xs.Count; i++)
            if (xs[i] - xs[i - 1] < width * (1 - OnEdge))
                return $"The bins about {axis.WritePoint(xs[i - 1])} and {axis.WritePoint(xs[i])} lie over one another: each is {axis.WritePoint(width)} wide, and a point stands in the middle of its bin.";
        return null;
    }

    // What a series is that does not stand in bins, or null; one with no kind is refused for that.
    private static string? Outside(SeriesKind kind) => kind switch
    {
        SeriesKind.RateOverInterval => "a Rate over an interval",
        SeriesKind.AmountPerPeriod => "an Amount per period",
        SeriesKind.Observation => "an Observation",
        SeriesKind.PriceRange => "a Price Range",
        SeriesKind.Change => "a Change",
        SeriesKind.Distribution => "a Distribution",
        SeriesKind.Span => "a Span",
        SeriesKind.Profile => "a Profile",
        SeriesKind.Part => "a Part",
        SeriesKind.Flow => "a Flow",
        SeriesKind.Stage => "a Stage",
        SeriesKind.Node => "of Nodes",
        _ => null,
    };

    // A number that stands on the grid of bins `width` wide, rounded to a billionth of it, or as it is where that is finer than fifteen places. Never "-0".
    private static double OnGrid(double value, double width)
    {
        var digits = Math.Max(0, 9 - Math.Floor(Math.Log10(width)));
        return (digits > 15 ? value : Math.Round(value, (int)digits)) + 0;
    }

    // The bin `value` is in, counted in widths from zero: the one it is the lower edge of where it stands on one. Far from zero a quotient of doubles is
    // less exact than a billionth.
    private static double IndexOf(double value, double width)
    {
        var at = value / width;
        var edge = Math.Round(at);
        return (Math.Abs(at - edge) <= Math.Max(OnEdge, Math.Min(0.01, Math.Abs(at) * 1e-15)) ? edge : Math.Floor(at)) + 0;
    }

    // The width for `count` bins, or the narrower of the two rules', each rounded up, and what it is called.
    private static (double Width, string Method) Chosen(List<double> sorted, int? count)
    {
        var span = sorted[^1] - sorted[0];
        if (span == 0) return (1, "");
        var whole = sorted.All(v => v == Math.Floor(v));
        double Rounded(double width)
        {
            var step = TickLayout.Nice(0, width, 1).Step;
            return OnGrid(whole ? Math.Max(1, step == 2.5 ? 5 : step) : step, step);
        }
        if (count is { } asked) return (Rounded(span / asked), "");
        var sturges = span / (Math.Log2(sorted.Count) + 1);
        var freedman = 2 * (Quantile(sorted, 0.75) - Quantile(sorted, 0.25)) / Math.Cbrt(sorted.Count);
        var (width, method) = freedman > 0 && freedman < sturges ? (freedman, "Freedman–Diaconis") : (sturges, "Sturges");
        return (Rounded(Math.Max(width, span / MostChosen)), method);
    }

    // The value a share of the way up the sorted ones, between the two it stands between, as NumPy's default has it.
    private static double Quantile(List<double> sorted, double share)
    {
        var at = (sorted.Count - 1) * share;
        var below = (int)Math.Floor(at);
        return below + 1 < sorted.Count ? sorted[below] + (at - below) * (sorted[below + 1] - sorted[below]) : sorted[below];
    }

    // A figure in a sentence: a whole number in groups of three.
    private static string Figure(double n) => n == Math.Floor(n) && Math.Abs(n) < 1e15 ? n.ToString("N0", CultureInfo.InvariantCulture) : R(n);

    private static string Grouped(int n) => n.ToString("N0", CultureInfo.InvariantCulture);

    private static string R(double n) => n.ToString("R", CultureInfo.InvariantCulture);
}
