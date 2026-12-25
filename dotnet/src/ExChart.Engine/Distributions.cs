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

    /// <summary>How densely the values lie from one height to the next, drawn as a shape about the box (ADR-0947); its places rise. Empty for none.</summary>
    public IReadOnlyList<OutlinePlace> Outline { get; init; } = [];

    /// <summary>Every value, each drawn as a dot at its own height (ADR-0947), those beyond the whiskers too; in any order. Empty where none is to be drawn.</summary>
    public IReadOnlyList<ChartValue> Values { get; init; } = [];

    // Whether it has its five figures.
    internal bool Whole => Low is not null && LowerQuartile is not null && Median is not null && UpperQuartile is not null && High is not null;
}

/// <summary>One place of a box's outline (ADR-0947).</summary>
/// <param name="Value">The height, in the values' own units.</param>
/// <param name="Density">How densely the values lie there: zero or above, in any unit that is one for the whole outline, and for all of them where they share their widths.</param>
public sealed record OutlinePlace(ChartValue Value, double Density);

/// <summary>Whether each outline of a <see cref="Distribution"/> has a scale of widths of its own, or those of a vertical axis share one (ADR-0947).</summary>
public enum OutlineWidths
{
    /// <summary>Every outline is as wide at its densest as there is room, so that widths compare within one and not between two.</summary>
    Each,

    /// <summary>One width is one density in all of them, and a narrow one may be a thread.</summary>
    Shared,
}

/// <summary>How <see cref="Distribution.Of(IEnumerable{DistributionGroup}, DistributionRule)"/> estimates the outlines of its boxes (ADR-0947).</summary>
public sealed record OutlineRule
{
    /// <summary>
    /// How far a value counts to either side of itself, in the values' units: the Gaussian kernel's standard deviation. Null for Silverman's, which each box has from its
    /// own values.
    /// </summary>
    public double? Bandwidth { get; init; }

    /// <summary>What the outlines' widths compare.</summary>
    public OutlineWidths Widths { get; init; }
}

/// <summary>What <see cref="Distribution.Of(IEnumerable{DistributionGroup}, DistributionRule)"/> makes of the values at a position: what the whiskers reach (ADR-0907), and what is drawn beside the box (ADR-0947).</summary>
public sealed record DistributionRule
{
    /// <summary>What the whiskers reach; not read where <see cref="Percentiles"/> are given.</summary>
    public WhiskerRule Whiskers { get; init; }

    /// <summary>Two percentiles the whiskers reach in place of it, such as 5 and 95; the one from 0 to 25 and the other from 75 to 100.</summary>
    public (double Lower, double Upper)? Percentiles { get; init; }

    /// <summary>How each box's outline of how densely its values lie is estimated, a violin's, or null for none.</summary>
    public OutlineRule? Outline { get; init; }

    /// <summary>Whether each box holds every value, drawn as a dot at its own height.</summary>
    public bool Dots { get; init; }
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

    /// <summary>How the outlines were estimated — "a Gaussian kernel of bandwidth 5"; required where a box has one, and said in the Notes (ADR-0947).</summary>
    public string Density { get; init; } = "";

    /// <summary>What the outlines' widths compare (ADR-0947).</summary>
    public OutlineWidths Widths { get; init; }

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

    /// <summary>
    /// The boxes of the values at each position as <paramref name="rule"/> says, with the outline of how densely the values lie and the values themselves where it asks
    /// for them (ADR-0947). A position of fewer than ten values, or of ten alike, has no outline. It says in <see cref="Density"/> how the others were estimated.
    /// </summary>
    /// <param name="groups">The values at each position.</param>
    /// <param name="rule">What is made of them.</param>
    public static Distribution Of(IEnumerable<DistributionGroup> groups, DistributionRule rule)
    {
        ArgumentNullException.ThrowIfNull(rule);
        ArgumentNullException.ThrowIfNull(groups);
        if (rule.Outline?.Bandwidth is { } bandwidth && !(double.IsFinite(bandwidth) && bandwidth > 0))
            throw new ArgumentException($"{R(bandwidth)} is no bandwidth: it is how far a value counts to either side of itself, above zero.");
        // Read once: the values may be a query's.
        var held = groups.Select(g => new DistributionGroup(g.X, g.Values.ToList())).ToList();
        var made = rule.Percentiles is { } ends ? Of(held, ends.Lower, ends.Upper) : Of(held, rule.Whiskers);
        if (rule is { Outline: null, Dots: false }) return made;
        var boxes = made.Boxes.Select((box, i) =>
        {
            var sorted = held[i].Values.OfType<ChartValue>().OrderBy(v => v.ToDouble()).ToArray();
            return box with
            {
                Outline = rule.Outline is { } outline ? Distributions.OutlineOf(sorted.Select(v => v.ToDouble()).ToArray(), outline.Bandwidth, box) : [],
                Values = rule.Dots ? sorted : [],
            };
        }).ToArray();
        return made with
        {
            Boxes = boxes,
            Density = rule.Outline is null ? "" : $"a Gaussian kernel {(rule.Outline.Bandwidth is { } said ? $"of bandwidth {R(said)}" : "of Silverman's bandwidth")} where there are {Distributions.FewestOutlined} values or more",
            Widths = rule.Outline?.Widths ?? OutlineWidths.Each,
        };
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
    /// <summary>How densely the values lie from its lowest place to its highest (ADR-0947); empty where it has no outline.</summary>
    public EquatableList<DrawnOutlinePlace> Outline { get; init; } = EquatableList<DrawnOutlinePlace>.Empty;

    /// <summary>Every value, the lowest first (ADR-0947); empty where the box does not hold them.</summary>
    public EquatableList<double> Values { get; init; } = EquatableList<double>.Empty;

    // The lowest and the highest height it draws, its values beyond, its mean and its outline included.
    internal (double Low, double High) Reach
    {
        get
        {
            var all = Beyond.Append(Low).Append(High).Append(Mean ?? Median).Concat(Outline.Select(o => o.Value)).ToList();
            return (all.Min(), all.Max());
        }
    }
}

/// <summary>A <see cref="Distribution"/>'s box in pixels (ADR-0907), cut at the plot's edges where its axis was narrowed.</summary>
/// <param name="X">Its centre across.</param>
/// <param name="HalfWidth">Half its width, with what is drawn about the box.</param>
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
    /// <summary>Half the width of the box itself, which is narrow inside its outline (ADR-0947).</summary>
    public double BodyHalfWidth { get; init; } = HalfWidth;

    /// <summary>The corners of its outline, closed from the last to the first; empty where it has none (ADR-0947).</summary>
    public EquatableList<DrawnPoint> Outline { get; init; } = EquatableList<DrawnPoint>.Empty;

    /// <summary>
    /// Its values as dots, the lowest first, one a device pixel; empty where it does not hold them (ADR-0947). Those beyond the whiskers are open, and stand here in place
    /// of <see cref="BeyondY"/>.
    /// </summary>
    public EquatableList<PlacedDot> Dots { get; init; } = EquatableList<PlacedDot>.Empty;

    /// <summary>Whether dots lie over one another, for want of room (ADR-0947).</summary>
    public bool Crowded { get; init; }

    // The heights it is drawn between, its values beyond the whiskers, its mean and its outline included.
    internal (double Top, double Foot) Extent
    {
        get
        {
            var all = Whiskers.SelectMany(w => new[] { w.From, w.To }).Concat(BeyondY).Concat(Outline.Select(o => o.Y)).ToList();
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

    /// <summary>The fewest values an outline is estimated of (ADR-0947): under it the shape is the kernel's more than the values'.</summary>
    public const int FewestOutlined = 10;

    // The most places an outline is estimated at, more than a plot has pixels, and the fewest, so that its curves are none of a few straight lines.
    private const int MostPlaces = 1000;
    private const int FewestPlaces = 64;

    // How far from itself a value counts, in bandwidths: past it the kernel is under a hundred-millionth of its height.
    private const double KernelReach = 6;

    /// <summary>
    /// How densely some values in order lie (ADR-0947), from the lowest to the highest and no further, since past them there are none: the mean of a Gaussian about each.
    /// Its places are a quarter of a bandwidth apart. The figures have six digits, which two engines agree on where the last of sixteen may differ.
    /// </summary>
    public static IReadOnlyList<OutlinePlace> OutlineOf(double[] sorted, double? asked, DistributionBox box)
    {
        if (sorted.Length < FewestOutlined || sorted[0] == sorted[^1]) return [];
        var (lowest, highest) = (sorted[0], sorted[^1]);
        var bandwidth = asked ?? Silverman(sorted, box);
        if (bandwidth == 0) return [];
        var steps = Math.Max(FewestPlaces, (int)Math.Min(MostPlaces, Math.Ceiling((highest - lowest) / (bandwidth / 4))));
        var height = 1 / (sorted.Length * bandwidth * Math.Sqrt(2 * Math.PI));
        var first = 0;
        var places = new OutlinePlace[steps + 1];
        for (var i = 0; i <= steps; i++)
        {
            var value = i == steps ? highest : lowest + (highest - lowest) * i / steps;
            while (sorted[first] < value - KernelReach * bandwidth) first++;
            var sum = 0d;
            for (var j = first; j < sorted.Length && sorted[j] <= value + KernelReach * bandwidth; j++)
            {
                var away = (sorted[j] - value) / bandwidth;
                sum += Math.Exp(-0.5 * away * away);
            }
            places[i] = new OutlinePlace(value, ToDigits(sum * height, 6));
        }
        return places;
    }

    // Silverman's rule of thumb, as R's bw.nrd0 has it: 0.9 of the lesser of the standard deviation and the quartiles' distance over 1.34, over the fifth root of how many
    // values there are. Four digits, which is more than a bandwidth means. Zero where the values are all alike.
    private static double Silverman(double[] sorted, DistributionBox box)
    {
        var mean = sorted.Aggregate(0d, (sum, v) => sum + v) / sorted.Length;
        var deviation = Math.Sqrt(sorted.Aggregate(0d, (sum, v) => sum + (v - mean) * (v - mean)) / (sorted.Length - 1));
        var between = (box.UpperQuartile!.Value.ToDouble() - box.LowerQuartile!.Value.ToDouble()) / 1.34;
        var spread = between > 0 ? Math.Min(deviation, between) : deviation;
        return ToDigits(0.9 * spread * Math.Pow(sorted.Length, -0.2), 4);
    }

    private static double ToDigits(double value, int digits) => value == 0 ? 0
        : double.Parse(value.ToString("E" + R(digits - 1), CultureInfo.InvariantCulture), NumberStyles.Float, CultureInfo.InvariantCulture);

    /// <summary>The whole boxes of a Distribution, in the order given.</summary>
    public static List<DrawnBox> Of(ChartSeries s) => s.Distribution is not { } held ? [] : held.Boxes.Select((b, point) => (Box: b, Point: point)).Where(b => b.Box.Whole)
        .Select(b => new DrawnBox(b.Box.X, b.Box.Low!.Value.ToDouble(), b.Box.LowerQuartile!.Value.ToDouble(), b.Box.Median!.Value.ToDouble(), b.Box.UpperQuartile!.Value.ToDouble(),
            b.Box.High!.Value.ToDouble(), b.Box.Mean?.ToDouble(), b.Box.Beyond.Select(v => v.ToDouble()).ToEquatableList(), b.Point)
        {
            Outline = b.Box.Outline.Select(o => new DrawnOutlinePlace(o.Value.ToDouble(), o.Density)).ToEquatableList(),
            Values = b.Box.Values.Select(v => v.ToDouble()).Order().ToEquatableList(),
        }).ToList();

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
        if (string.IsNullOrWhiteSpace(held.Density) && held.Boxes.Any(b => b.Outline.Count > 0))
            return $"'{s.Name}' does not say how its outlines were estimated: name it in density (\"a Gaussian kernel of bandwidth 5\").";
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
        if ((OutlineRefusal(s, box) ?? ValuesRefusal(box)) is { } shape) return shape;
        if (box.Beyond.Count == 0) return null;
        if (box.Low is not { } low || box.High is not { } high)
            return $"{s.Write(box.Beyond[0])} lies beyond whiskers that are missing.";
        foreach (var v in box.Beyond)
            if (v.ToDouble() >= low.ToDouble() && v.ToDouble() <= high.ToDouble())
                return $"{s.Write(v)} is given as beyond the whiskers, which reach from {s.Write(low)} to {s.Write(high)}.";
        return null;
    }

    // Why a box's outline is no shape about its values (ADR-0947).
    private static string? OutlineRefusal(ChartSeries s, DistributionBox box)
    {
        var outline = box.Outline;
        if (outline.Count == 0) return null;
        if (outline.Count == 1) return "its outline has one place, and a shape goes from one to another.";
        if (outline.FirstOrDefault(o => !(double.IsFinite(o.Density) && o.Density >= 0)) is { } odd)
            return $"its outline has a density of {R(odd.Density)} at {s.Write(odd.Value)}: one is zero or above.";
        for (var i = 1; i < outline.Count; i++)
            if (!(outline[i].Value.ToDouble() > outline[i - 1].Value.ToDouble()))
                return $"its outline goes from {s.Write(outline[i - 1].Value)} to {s.Write(outline[i].Value)}: its places rise.";
        return outline.All(o => o.Density == 0) ? "its outline is of no density anywhere." : null;
    }

    // Why the values a box holds are not those its figures are of (ADR-0947).
    private static string? ValuesRefusal(DistributionBox box)
    {
        if (box.Values.Count == 0) return null;
        if (!box.Whole) return "it holds its values, and lacks a figure of them.";
        if (box.Count is { } count && count != box.Values.Count)
            return $"it holds {Grouped(box.Values.Count)} {(box.Values.Count == 1 ? "value" : "values")}, and says it stands for {Grouped(count)}.";
        var (low, high) = (box.Low!.Value.ToDouble(), box.High!.Value.ToDouble());
        var past = box.Values.Select(v => v.ToDouble()).Where(v => v < low || v > high).Order().ToList();
        var given = box.Beyond.Select(v => v.ToDouble()).Order().ToList();
        return past.SequenceEqual(given) ? null
            : $"{Grouped(past.Count)} of the values it holds {(past.Count == 1 ? "lies" : "lie")} beyond the whiskers, and {(given.Count == past.Count ? "others are" : $"{Grouped(given.Count)} {(given.Count == 1 ? "is" : "are")}")} given as beyond.";
    }

    /// <summary>
    /// What a panel's Distributions must say of themselves: what their boxes hold, once for all that say the same, how many values are missing, and how many
    /// boxes stand for few. Where there is room about them, what is drawn there too (ADR-0947).
    /// </summary>
    public static IEnumerable<string> Notes(IEnumerable<ChartSeries> members, double from, double to, bool roomy)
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
            foreach (var own in (roomy ? ShapeNotes(held, shown) : []).Prepend(says))
            {
                if (said.Find(o => o.Says == own).Of is { } same) same.Add(s.Name);
                else said.Add((own, [s.Name]));
            }
            if (held.Missing != 0)
                rest.Add($"{s.Name}: {(held.Missing == 1 ? "1 value is" : $"{Grouped(held.Missing)} values are")} missing, and in no box.");
            if (shown.Count(b => b.Count < FewestValues) is > 0 and var few)
                rest.Add($"{s.Name}: {(few == 1 ? "1 box stands" : $"{Grouped(few)} boxes stand")} for fewer than {FewestValues} values.");
            if (roomy && shown.Any(b => b.Outline.Count > 0) && shown.Count(b => b.Outline.Count == 0) is > 0 and var bare)
                rest.Add($"{s.Name}: {(bare == 1 ? "1 box has" : $"{Grouped(bare)} boxes have")} no outline.");
        }
        return said.Select(o => $"{Listed(o.Of)}: {o.Says}").Concat(rest);
    }

    // What is drawn about the boxes says of itself (ADR-0947): how an outline was estimated and what its width means, and what a dot is.
    private static IEnumerable<string> ShapeNotes(Distribution held, List<DistributionBox> shown)
    {
        if (shown.Any(b => b.Outline.Count > 0))
            yield return $"an outline is wider where the values lie closer together, estimated with {held.Density}; "
                + (held.Widths == OutlineWidths.Shared ? "one width is one density in all of them." : "each has a scale of its own, so widths compare within one and not between two.");
        if (shown.Any(b => b.Values.Count > 0))
            yield return $"each dot is a value at its own height{(shown.Any(b => b.Values.Count > 0 && b.Beyond.Count > 0) ? ", an open one beyond the whiskers" : "")}, and stands aside where it would touch another.";
    }

    // Up to three names, or two and how many more.
    internal static string Listed(List<string> of) => of.Count <= 3 ? string.Join(", ", of) : $"{string.Join(", ", of.Take(2))} and {of.Count - 2} more";

    private static string Grouped(int n) => n.ToString("N0", CultureInfo.InvariantCulture);

    private static string R(double n) => n.ToString("R", CultureInfo.InvariantCulture);
}
