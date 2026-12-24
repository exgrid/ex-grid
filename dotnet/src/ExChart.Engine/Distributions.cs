using System.Globalization;

namespace ExChart.Engine;

/// <summary>
/// One box of a <see cref="Distribution"/> (ADR-0907): the many values of a position in five figures, each no smaller than the one before it. One that lacks a
/// figure is not drawn.
/// </summary>
/// <param name="X">The position: a label's index, a number or a day number.</param>
/// <param name="Low">Where the lower whisker ends, or null.</param>
/// <param name="LowerQuartile">The value a quarter of them lie below, or null.</param>
/// <param name="Median">The value in their middle, or null.</param>
/// <param name="UpperQuartile">The value a quarter of them lie above, or null.</param>
/// <param name="High">Where the upper whisker ends, or null.</param>
public sealed record DistributionBox(double X, ChartValue? Low, ChartValue? LowerQuartile, ChartValue? Median, ChartValue? UpperQuartile, ChartValue? High)
{
    /// <summary>Their mean, drawn as a cross, or null for none.</summary>
    public ChartValue? Mean { get; init; }

    /// <summary>The values beyond the whiskers, one by one.</summary>
    public IReadOnlyList<ChartValue> Beyond { get; init; } = [];

    /// <summary>How many values the box stands for, or null where that is not known.</summary>
    public int? Count { get; init; }

    // Whether it has its five figures.
    internal bool Whole => Low is not null && LowerQuartile is not null && Median is not null && UpperQuartile is not null && High is not null;
}

/// <summary>What the whiskers of the boxes <see cref="Distribution.Of(IEnumerable{DistributionGroup}, WhiskerRule)"/> makes reach (ADR-0907).</summary>
public enum WhiskerRule
{
    /// <summary>The last value within one and a half times the box's length past the quartiles, Tukey's rule.</summary>
    Fences,

    /// <summary>The lowest and the highest value, so that none lies beyond.</summary>
    Extremes,
}

/// <summary>The values at one position of a <see cref="Distribution"/> (ADR-0907).</summary>
/// <param name="X">The position: a label's index, a number or a day number.</param>
/// <param name="Values">Its values, in any order; a missing one is null.</param>
public sealed record DistributionGroup(double X, IEnumerable<ChartValue?> Values);

/// <summary>
/// What a series of the kind <see cref="SeriesKind.Distribution"/> is drawn from (ADR-0907): its boxes, and what they say. The chart never computes: a Consumer
/// hands in the boxes, or calls <see cref="Of(IEnumerable{DistributionGroup}, WhiskerRule)"/>, explicitly, to make them of the values.
/// </summary>
/// <param name="Whiskers">What the whiskers reach — "the lowest and the highest value", "percentiles 5 and 95"; required, and said in the Notes.</param>
/// <param name="Boxes">The boxes, one a position, in any order.</param>
// The arithmetic is the Script Core's, step for step, so both answer the same boxes (tests/cases/chart/distributions.json).
public sealed record Distribution(string Whiskers, IReadOnlyList<DistributionBox> Boxes)
{
    /// <summary>How the quartiles were computed, said beside them: "QUARTILE.INC". Empty where it is not said.</summary>
    public string Quartiles { get; init; } = "";

    /// <summary>How many values had none, which the Notes say.</summary>
    public int Missing { get; init; }

    /// <summary>
    /// The boxes of the values at each position: the quartiles as Excel's <c>QUARTILE.INC</c> computes them, the whiskers as <paramref name="whiskers"/> says,
    /// every value past them one by one, the mean and the count. It says in <see cref="Quartiles"/> and <see cref="Whiskers"/> what it did, and in
    /// <see cref="Missing"/> how many values were missing. A position with no value has a box of none.
    /// </summary>
    /// <param name="groups">The values at each position.</param>
    /// <param name="whiskers">What the whiskers reach.</param>
    public static Distribution Of(IEnumerable<DistributionGroup> groups, WhiskerRule whiskers = WhiskerRule.Fences) => whiskers switch
    {
        WhiskerRule.Fences => Made(groups, "the last value within 1.5 times the box's length", Fences),
        WhiskerRule.Extremes => Made(groups, "the lowest and the highest value", (sorted, _, _) => (sorted[0], sorted[^1])),
        _ => throw new ArgumentOutOfRangeException(nameof(whiskers), whiskers, "Not a rule for a box's whiskers."),
    };

    /// <summary>The boxes of the values at each position, their whiskers reaching two percentiles, such as 5 and 95.</summary>
    /// <param name="groups">The values at each position.</param>
    /// <param name="lowerPercentile">Where the lower whisker ends, from 0 to 25.</param>
    /// <param name="upperPercentile">Where the upper whisker ends, from 75 to 100.</param>
    public static Distribution Of(IEnumerable<DistributionGroup> groups, double lowerPercentile, double upperPercentile)
    {
        if (!(lowerPercentile >= 0 && lowerPercentile <= 25 && upperPercentile >= 75 && upperPercentile <= 100))
            throw new ArgumentException($"The whiskers cannot reach percentiles {R(lowerPercentile)} and {R(upperPercentile)}: the one is from 0 to 25 and the other from 75 to 100, outside the box.");
        return Made(groups, $"percentiles {R(lowerPercentile)} and {R(upperPercentile)}", (sorted, _, _) => (Quantile(sorted, lowerPercentile), Quantile(sorted, upperPercentile)));
    }

    private static Distribution Made(IEnumerable<DistributionGroup> groups, string whiskers, Func<List<ChartValue>, ChartValue, ChartValue, (ChartValue Low, ChartValue High)> reach)
    {
        ArgumentNullException.ThrowIfNull(groups);
        var missing = 0;
        var boxes = groups.Select(g =>
        {
            var all = g.Values.ToList();
            var sorted = all.OfType<ChartValue>().OrderBy(v => v.ToDouble()).ToList();
            missing += all.Count - sorted.Count;
            if (sorted.Count == 0) return new DistributionBox(g.X, null, null, null, null, null);
            var (lowerQuartile, upperQuartile) = (Quantile(sorted, 25), Quantile(sorted, 75));
            var mean = Bars.ExactSum(sorted).ToDouble() / sorted.Count;
            var (low, high) = reach(sorted, lowerQuartile, upperQuartile);
            return new DistributionBox(g.X, low, lowerQuartile, Quantile(sorted, 50), upperQuartile, high)
            {
                Mean = Figure(mean, mean, sorted),
                Beyond = sorted.Where(v => v.ToDouble() < low.ToDouble() || v.ToDouble() > high.ToDouble()).ToArray(),
                Count = sorted.Count,
            };
        }).ToArray();
        return new Distribution(whiskers, boxes) { Quartiles = "QUARTILE.INC", Missing = missing };
    }

    // The last value on each side within one and a half times the box's length. A whisker ends at a value, or where none lies between the box and its reach at the box.
    private static (ChartValue Low, ChartValue High) Fences(List<ChartValue> sorted, ChartValue lowerQuartile, ChartValue upperQuartile)
    {
        var (q1, q3) = (lowerQuartile.ToDouble(), upperQuartile.ToDouble());
        var reach = 1.5 * (q3 - q1);
        var size = Math.Max(Math.Abs(q1), Math.Abs(q3));
        var (from, to) = (ToFifteen(q1 - reach, size), ToFifteen(q3 + reach, size));
        var low = sorted.First(v => v.ToDouble() >= from);
        var high = sorted.Last(v => v.ToDouble() <= to);
        return (low.ToDouble() > q1 ? lowerQuartile : low, high.ToDouble() < q3 ? upperQuartile : high);
    }

    // The value at a percentile of the sorted ones, between the two it stands between: Excel's QUARTILE.INC and PERCENTILE.INC. Its rank is counted in whole
    // numbers, as 23,655 hundredths: 249 times 0.95 is a hair under 236.55, and the figure between two values would be a hair under too.
    private static ChartValue Quantile(List<ChartValue> sorted, double percentile)
    {
        var scale = 1d;
        while (scale < 1e9 && Math.Round(percentile * scale) / scale != percentile) scale *= 10;
        var (rank, whole) = ((sorted.Count - 1) * (scale < 1e9 ? Math.Round(percentile * scale) : percentile * scale), 100 * scale);
        var past = rank % whole;
        var below = (int)Math.Round((rank - past) / whole);
        if (past == 0) return sorted[below];
        var (from, to) = (sorted[below].ToDouble(), sorted[below + 1].ToDouble());
        return from == to ? sorted[below] : Figure(from + past / whole * (to - from), Math.Max(Math.Abs(from), Math.Abs(to)), sorted);
    }

    // A computed figure of the type its values have, which is what a Consumer's format is handed: a decimal of decimals, where one holds it.
    private static ChartValue Figure(double value, double size, List<ChartValue> of)
    {
        var figure = ToFifteen(value, size);
        if (!of.TrueForAll(v => v.IsDecimal) || Math.Abs(figure) >= 1e28) return figure;
        var exact = DecimalReading.Of(figure);
        return exact == 0m && figure != 0 ? figure : exact;
    }

    // A figure computed of values as large as `size`, to fifteen of their digits, so that the half of 0.1 and 0.2 is 0.15 and no hair above it, and the middle of
    // -1,000.1 and 1,000.2 is 0.05. Never "-0".
    private static double ToFifteen(double value, double size)
    {
        if (!double.IsFinite(value)) return value;
        var digits = value == 0 ? 0 : Math.Min(15, 15 + TickWriting.PowerOf(value) - TickWriting.PowerOf(size));
        return digits < 1 ? 0 : double.Parse(value.ToString("E" + R(digits - 1), CultureInfo.InvariantCulture), NumberStyles.Float, CultureInfo.InvariantCulture);
    }

    private static string R(double n) => n.ToString("R", CultureInfo.InvariantCulture);
}

/// <summary>A whole box in the axis' units (ADR-0907).</summary>
/// <param name="X">The position across.</param>
/// <param name="Low">Where the lower whisker ends.</param>
/// <param name="LowerQuartile">The lower quartile, the box's foot.</param>
/// <param name="Median">The median.</param>
/// <param name="UpperQuartile">The upper quartile, the box's top.</param>
/// <param name="High">Where the upper whisker ends.</param>
/// <param name="Mean">The mean, or null.</param>
/// <param name="Beyond">The values beyond the whiskers.</param>
/// <param name="Point">The index of the box, and of the series' point it stands for.</param>
public sealed record DrawnBox(double X, double Low, double LowerQuartile, double Median, double UpperQuartile, double High, double? Mean, EquatableList<double> Beyond, int Point)
{
    // The lowest and the highest height it draws, its values beyond and its mean included.
    internal (double Low, double High) Reach
    {
        get
        {
            var all = Beyond.Append(Low).Append(High).Append(Mean ?? Median).ToList();
            return (all.Min(), all.Max());
        }
    }
}

/// <summary>A <see cref="Distribution"/>'s box in pixels (ADR-0907), cut at the plot's edges where its axis was narrowed.</summary>
/// <param name="X">Its centre across.</param>
/// <param name="HalfWidth">Half its width.</param>
/// <param name="Position">The position it stands at.</param>
/// <param name="Point">The index of the series' box it is.</param>
/// <param name="Body">The heights of its quartiles, the lower first; null where the axis shows nothing between them.</param>
/// <param name="MedianY">The median's height, or null where the axis does not show it.</param>
/// <param name="Whiskers">Its whiskers, each from the box outwards.</param>
/// <param name="Caps">The heights the whiskers end at.</param>
/// <param name="MeanY">The mean's height, or null.</param>
/// <param name="BeyondY">The heights of the values beyond the whiskers, one a device pixel.</param>
public sealed record PlacedBox(double X, double HalfWidth, double Position, int Point, (double Lower, double Upper)? Body, double? MedianY,
    EquatableList<(double From, double To)> Whiskers, EquatableList<double> Caps, double? MeanY, EquatableList<double> BeyondY)
{
    // The heights it is drawn between, its values beyond the whiskers and its mean included.
    internal (double Top, double Foot) Extent
    {
        get
        {
            var all = Whiskers.SelectMany(w => new[] { w.From, w.To }).Concat(BeyondY).ToList();
            if (Body is { } body) all.AddRange([body.Lower, body.Upper]);
            if (MeanY is { } mean) all.Add(mean);
            return (all.Min(), all.Max());
        }
    }
}

/// <summary>What a Distribution's boxes may hold, which is whole and what they say of themselves (ADR-0907).</summary>
internal static class Distributions
{
    /// <summary>The fewest values a box says no more than it knows of: it shows five figures.</summary>
    public const int FewestValues = 5;

    /// <summary>The whole boxes of a Distribution, in the order given.</summary>
    public static List<DrawnBox> Of(ChartSeries s) => s.Distribution is not { } held ? [] : held.Boxes.Select((b, point) => (Box: b, Point: point)).Where(b => b.Box.Whole)
        .Select(b => new DrawnBox(b.Box.X, b.Box.Low!.Value.ToDouble(), b.Box.LowerQuartile!.Value.ToDouble(), b.Box.Median!.Value.ToDouble(), b.Box.UpperQuartile!.Value.ToDouble(),
            b.Box.High!.Value.ToDouble(), b.Box.Mean?.ToDouble(), b.Box.Beyond.Select(v => v.ToDouble()).ToEquatableList(), b.Point)).ToList();

    /// <summary>Why a series cannot be drawn as boxes, or null where it can, or is none.</summary>
    public static string? Refusal(ChartSeries s, ChartAxis axis)
    {
        if (s.Kind != SeriesKind.Distribution)
            return s.Distribution is null ? null : $"'{s.Name}' has boxes, but is not a Distribution.";
        if (s.Distribution is not { } held || s.Sampler is not null || s.Points.Count != held.Boxes.Count)
            return $"'{s.Name}' is a Distribution, handed in as its boxes (low, lower quartile, median, upper quartile, high), not as points.";
        if (string.IsNullOrWhiteSpace(held.Whiskers))
            return $"'{s.Name}' does not say what its whiskers reach: name it (\"the lowest and the highest value\", \"percentiles 5 and 95\").";
        if (s.Segments.Count > 0 || s.Interpolated)
            return $"'{s.Name}' is a Distribution, which is drawn as boxes: it is not interpolated and has no segments.";
        if (s.Keys?.Marker is not null)
            return $"'{s.Name}' is a Distribution, which is drawn as boxes: a marker key has no marker to choose.";
        var seen = new HashSet<double>();
        foreach (var box in held.Boxes)
        {
            if (!double.IsFinite(box.X))
                return $"'{s.Name}' has a box at {R(box.X)}, which is no position.";
            if (!seen.Add(box.X))
                return $"'{s.Name}' has two boxes at {axis.Write(box.X)}: make one of all the values there, or give them positions of their own.";
            if (Disagreement(s, box) is { } refusal)
                return $"'{s.Name}' at {axis.Write(box.X)}: {refusal}";
        }
        return null;
    }

    // Where a box's figures cannot all be of the same values.
    private static string? Disagreement(ChartSeries s, DistributionBox box)
    {
        if (box.Count is { } count && count < 1)
            return $"{R(count)} is no number of values a box stands for.";
        (string Name, ChartValue? Value)[] figures =
            [("its lower whisker", box.Low), ("its lower quartile", box.LowerQuartile), ("its median", box.Median), ("its upper quartile", box.UpperQuartile), ("its upper whisker", box.High)];
        var held = figures.Where(f => f.Value is not null).Select(f => (f.Name, Value: f.Value!.Value)).ToList();
        for (var i = 1; i < held.Count; i++)
            if (held[i - 1].Value.ToDouble() > held[i].Value.ToDouble())
                return $"{held[i - 1].Name} {s.Write(held[i - 1].Value)} is above {held[i].Name} {s.Write(held[i].Value)}.";
        if (box.Beyond.Count == 0) return null;
        if (box.Low is not { } low || box.High is not { } high)
            return $"{s.Write(box.Beyond[0])} lies beyond whiskers that are missing.";
        foreach (var v in box.Beyond)
            if (v.ToDouble() >= low.ToDouble() && v.ToDouble() <= high.ToDouble())
                return $"{s.Write(v)} is given as beyond the whiskers, which reach from {s.Write(low)} to {s.Write(high)}.";
        return null;
    }

    /// <summary>
    /// What a panel's Distributions must say of themselves: what their boxes hold, once for all that say the same, how many values are missing, and how many
    /// boxes stand for few.
    /// </summary>
    public static IEnumerable<string> Notes(IEnumerable<ChartSeries> members, double from, double to)
    {
        var said = new List<(string Says, List<string> Of)>();
        var rest = new List<string>();
        foreach (var s in members)
        {
            if (s.Distribution is not { } held) continue;
            var shown = held.Boxes.Where(b => b.X >= from && b.X <= to && b.Whole).ToList();
            if (shown.Count == 0) continue;
            var method = string.IsNullOrWhiteSpace(held.Quartiles) ? "" : $" ({held.Quartiles})";
            var mean = shown.Any(b => b.Mean is not null) ? ", the cross the mean" : "";
            var says = $"a box holds the middle half of the values{method}, the line in it is the median{mean}, and the whiskers reach {held.Whiskers}.";
            if (said.Find(o => o.Says == says).Of is { } same) same.Add(s.Name);
            else said.Add((says, [s.Name]));
            if (held.Missing != 0)
                rest.Add($"{s.Name}: {(held.Missing == 1 ? "1 value is" : $"{Grouped(held.Missing)} values are")} missing, and in no box.");
            if (shown.Count(b => b.Count < FewestValues) is > 0 and var few)
                rest.Add($"{s.Name}: {(few == 1 ? "1 box stands" : $"{Grouped(few)} boxes stand")} for fewer than {FewestValues} values.");
        }
        return said.Select(o => $"{Listed(o.Of)}: {o.Says}").Concat(rest);
    }

    // Up to three names, or two and how many more.
    internal static string Listed(List<string> of) => of.Count <= 3 ? string.Join(", ", of) : $"{string.Join(", ", of.Take(2))} and {of.Count - 2} more";

    private static string Grouped(int n) => n.ToString("N0", CultureInfo.InvariantCulture);

    private static string R(double n) => n.ToString("R", CultureInfo.InvariantCulture);
}
