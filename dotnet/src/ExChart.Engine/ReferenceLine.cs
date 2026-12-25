namespace ExChart.Engine;

/// <summary>
/// A line a chart's values are read against (ADR-0814): at one value, or a band between two or on one side of one. Its
/// name says what it is, and the chart writes the value after it.
/// </summary>
/// <param name="Name">What it is, as its label, the summary and the Notes say it: "Limit", "Target", "Quarter 3"; required.</param>
public sealed record ReferenceLine(string Name)
{
    /// <summary>The value or the position it stands at; a band gives <see cref="From"/> and <see cref="To"/> in its place.</summary>
    public ChartValue? At { get; init; }

    /// <summary>A band's lower end; null for every value below <see cref="To"/>.</summary>
    public ChartValue? From { get; init; }

    /// <summary>A band's upper end; null for every value above <see cref="From"/>.</summary>
    public ChartValue? To { get; init; }

    /// <summary>The axis it stands on; the left by default.</summary>
    public ReferenceAxis Axis { get; init; }

    /// <summary>Its panel; null on a value axis for the one of no name, and on the positions' for every panel.</summary>
    public string? Panel { get; init; }

    /// <summary>Its tone, or null for none.</summary>
    public ReferenceTone? Tone { get; init; }

    /// <summary>Whether its value axis reaches it, however far it lies; true by default.</summary>
    public bool Reach { get; init; } = true;

    /// <summary>How a value that was computed was made, which the Notes say.</summary>
    public string? Method { get; init; }

    /// <summary>
    /// The line at the mean of every value a Level, an Amount or an Observation holds, which says in the Notes that it is (ADR-0814). It does
    /// not move as the viewer narrows the chart.
    /// </summary>
    /// <param name="series">The series.</param>
    /// <param name="name">What the line is called.</param>
    /// <exception cref="ChartRefusedException">The series' values stand for intervals, are a candle's, are a function's, or are not all there.</exception>
    public static ReferenceLine Mean(ChartSeries series, string name = "Average") => ReferenceLines.Mean(series, name);

    /// <summary>The line at the median of every value a Level, an Amount or an Observation holds, as <see cref="Mean"/> is at their mean.</summary>
    /// <param name="series">The series.</param>
    /// <param name="name">What the line is called.</param>
    /// <exception cref="ChartRefusedException">The series' values stand for intervals, are a candle's, are a function's, or are not all there.</exception>
    public static ReferenceLine Median(ChartSeries series, string name = "Median") => ReferenceLines.Median(series, name);

    /// <summary>The panel it stands in, or null for every one.</summary>
    internal string? OwnPanel => Panel ?? (Axis == ReferenceAxis.Positions ? null : "");
}
