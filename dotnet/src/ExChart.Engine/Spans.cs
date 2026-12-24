using System.Globalization;

namespace ExChart.Engine;

/// <summary>The two values of a Span at one position (ADR-0908).</summary>
/// <param name="X">The position: a label's index, a number or a day number.</param>
/// <param name="From">Where it begins, or null: the lower value, or the first of two whose ends have names.</param>
/// <param name="To">Where it ends, or null: the higher value, or the second of two whose ends have names.</param>
public sealed record ChartSpan(double X, ChartValue? From, ChartValue? To)
{
    /// <summary>How far it is from the first value to the second, exactly, as the tooltip of a pair says it; null where either is missing.</summary>
    public ChartValue? Difference => From is { } from && To is { } to ? Bars.ExactSum([to, from.Negated]) : null;
}

/// <summary>What the two ends of a series' Spans are (ADR-0908), such as "2025" and "2026", or "Budget" and "Actual".</summary>
/// <param name="From">The first, drawn as an open circle.</param>
/// <param name="To">The second, drawn as a filled one.</param>
public sealed record SpanEnds(string From, string To);

/// <summary>A Span in the axis' units, whole or one end of a pair (ADR-0908).</summary>
/// <param name="X">The position across.</param>
/// <param name="From">Where it begins, or null where a pair lacks its first value.</param>
/// <param name="To">Where it ends, or null where a pair lacks its second.</param>
/// <param name="Point">The index of the Span, and of the series' point it stands for.</param>
public sealed record DrawnSpan(double X, double? From, double? To, int Point)
{
    /// <summary>The values it has, one or two.</summary>
    internal IEnumerable<double> Held => new[] { From, To }.OfType<double>();

    /// <summary>The lower and the higher of the values it has, which are one where it has one.</summary>
    internal (double Low, double High) Reach => (Held.Min(), Held.Max());
}

/// <summary>A Span in pixels (ADR-0908), cut at the plot's edges where its axis was narrowed.</summary>
/// <param name="X">Its centre across.</param>
/// <param name="HalfWidth">Half its width, which two circles have too for the pointer.</param>
/// <param name="Position">The position it stands at.</param>
/// <param name="Point">The index of the series' Span it is.</param>
/// <param name="Body">The heights it lies between, the lower value's first; null where a pair has one value, or the axis shows nothing between them.</param>
/// <param name="FromY">The height of its first value, or null where it has none or the axis does not show it.</param>
/// <param name="ToY">The height of its second value, or null where it has none or the axis does not show it.</param>
/// <param name="Paired">Whether its ends have names, and are drawn as an open and a filled circle.</param>
public sealed record PlacedSpan(double X, double HalfWidth, double Position, int Point, (double Lower, double Upper)? Body, double? FromY, double? ToY, bool Paired)
{
    // The heights it is drawn between.
    internal (double Top, double Foot) Extent
    {
        get
        {
            var all = new[] { Body?.Lower, Body?.Upper, FromY, ToY }.OfType<double>().ToList();
            return (all.Min(), all.Max());
        }
    }
}

/// <summary>A Span series (ADR-0908): what one may hold, which of its Spans can be drawn, and what the Notes say of its ends.</summary>
internal static class Spans
{
    /// <summary>The Spans of a series that are drawn, in the order given: a range that has both its ends, and a pair that has either.</summary>
    public static List<DrawnSpan> Of(ChartSeries s) => s.Spans is not { } held ? [] : held.Select((b, point) => new DrawnSpan(b.X, b.From?.ToDouble(), b.To?.ToDouble(), point))
        .Where(b => s.Ends is null ? b.From is not null && b.To is not null : b.From is not null || b.To is not null).ToList();

    /// <summary>Why a series cannot be drawn as Spans, or null where it can, or is none.</summary>
    public static string? Refusal(ChartSeries s, ChartAxis axis)
    {
        if (s.Kind != SeriesKind.Span)
            return s.Spans is null && s.Ends is null ? null : $"'{s.Name}' has Spans, but is not one of the kind Span.";
        if (s.Spans is not { } spans || s.Sampler is not null || s.Points.Count != spans.Count)
            return $"'{s.Name}' is of the kind Span, handed in as its spans (from, to), not as points.";
        if (s.Ends is { } ends)
        {
            if (string.IsNullOrWhiteSpace(ends.From) || string.IsNullOrWhiteSpace(ends.To))
                return $"'{s.Name}' names an end of its spans with nothing: say what each is (\"2025\" and \"2026\"), or name neither.";
            if (ends.From == ends.To)
                return $"'{s.Name}' calls both ends of its spans {ends.From}, and nobody could tell them apart.";
        }
        if (s.Segments.Count > 0 || s.Interpolated)
            return $"'{s.Name}' is of the kind Span: it is not interpolated and has no segments.";
        if (s.Keys?.Marker is not null)
            return $"'{s.Name}' is of the kind Span, whose ends are told apart by an open and a filled circle: a marker key has no marker to choose.";
        var seen = new HashSet<double>();
        foreach (var span in spans)
        {
            if (!double.IsFinite(span.X))
                return $"'{s.Name}' has a span at {span.X.ToString("R", CultureInfo.InvariantCulture)}, which is no position.";
            if (!seen.Add(span.X))
                return $"'{s.Name}' has two spans at {axis.Write(span.X)}: give them positions or series of their own.";
            if (s.Ends is null && span is { From: { } from, To: { } to } && from.ToDouble() > to.ToDouble())
                return $"'{s.Name}' at {axis.Write(span.X)} runs from {s.Write(from)} down to {s.Write(to)}: a span runs from the lower to the higher, and one that may go either way names its ends.";
        }
        return null;
    }

    /// <summary>Which circle is which end, once for all the series of a panel whose ends are the same.</summary>
    public static IEnumerable<string> Notes(IEnumerable<ChartSeries> members, double from, double to)
    {
        var said = new List<(string Says, List<string> Of)>();
        foreach (var s in members)
        {
            if (s.Ends is not { } ends || !Of(s).Exists(b => b.X >= from && b.X <= to)) continue;
            var says = $"the open circle is {ends.From}, the filled one {ends.To}.";
            if (said.Find(o => o.Says == says).Of is { } same) same.Add(s.Name);
            else said.Add((says, [s.Name]));
        }
        return said.Select(o => $"{Distributions.Listed(o.Of)}: {o.Says}");
    }
}
