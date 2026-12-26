namespace ExChart.Engine;

/// <summary>A point of a series: its position on the horizontal axis and its value, or null where it is missing — a gap, never a zero.</summary>
/// <param name="X">The position: a day number with the time of that day as its fraction, as <see cref="ChartAxis.PositionOf(DateTime)"/> gives it, a number, or a category's index.</param>
/// <param name="Y">The value, or null where it is missing.</param>
public readonly record struct ChartPoint(double X, ChartValue? Y)
{
    /// <summary>What the point is, such as a name, which an Observation's tooltip says (ADR-0290); null when it has none.</summary>
    public string? Name { get; init; }

    /// <summary>The Row Key of the row the point was read from, raised when it is clicked (ADR-0290); null when it has none.</summary>
    public object? Row { get; init; }

    /// <summary>What the point of a Change is in its walk; a change by default (ADR-0751).</summary>
    public WalkPart Part { get; init; }
}

/// <summary>
/// A column an Observation's tooltip says beside its values, such as a node's probability (ADR-0321):
/// one value a point, in the points' order, written as its table holds it. The tooltip says only the
/// columns a Consumer names, never every column of the table.
/// </summary>
/// <param name="Title">What the values are, as the tooltip says it.</param>
/// <param name="Values">One value a point, written; null where the point has none.</param>
public sealed record PointDetail(string Title, IReadOnlyList<string?> Values);

/// <summary>A range of an Interpolated series and the method the Consumer used over it (ADR-0257).</summary>
/// <param name="From">Where the range starts.</param>
/// <param name="To">Where it ends.</param>
/// <param name="Method">The method's name, as the tooltip and the Notes say it.</param>
/// <param name="Extrapolated">Whether the range lies beyond the quotes.</param>
public sealed record Segment(double From, double To, string Method, bool Extrapolated = false);

/// <summary>A range of a series' positions whose values the Consumer expects rather than measured, and what they are (ADR-0812).</summary>
/// <param name="From">The first position of the part.</param>
/// <param name="Meaning">What the values are: "Forecast", "Estimate", "Budget"; required.</param>
public sealed record ForecastPart(double From, string Meaning)
{
    /// <summary>The last position, itself in the part; by default every point from <see cref="From"/> on is.</summary>
    public double To { get; init; } = double.PositiveInfinity;
}

/// <summary>
/// The labels a series writes on the chart beside its points (ADR-0813), at a bar past its end or inside it, or a chart past the end of each
/// Stack (ADR-0817).
/// </summary>
/// <param name="At">Which points carry one; at least one.</param>
public sealed record PointLabels(IReadOnlyList<LabelAt> At)
{
    /// <summary>What each says, always in the order series, name, value; the value alone by default.</summary>
    public IReadOnlyList<LabelText> Text { get; init; } = [LabelText.Value];
}

/// <summary>The keys a series' look is chosen by; the same key always takes the same look (ADR-0256).</summary>
/// <param name="Colour">The colour key.</param>
/// <param name="LineStyle">The line-style key, or null for a solid line.</param>
/// <param name="Marker">The marker key, or null for the first marker.</param>
public sealed record AppearanceKeys(string Colour, string? LineStyle = null, string? Marker = null);
