namespace ExChart.Engine;

/// <summary>
/// A stretch a vertical axis leaves out, so that values far from the others leave those readable (ADR-0945). With no ends of its own, the chart leaves out the widest
/// one nothing it shows stands in, and none where that would not at least double the height of the rest.
/// </summary>
public sealed record AxisBreak
{
    /// <summary>The axis it is on; the left by default.</summary>
    public AxisSide Axis { get; init; }

    /// <summary>Its panel; the one of no name by default.</summary>
    public string Panel { get; init; } = "";

    /// <summary>The last value before it; given with <see cref="To"/>, or not at all.</summary>
    public ChartValue? From { get; init; }

    /// <summary>The first value after it.</summary>
    public ChartValue? To { get; init; }
}

/// <summary>A stretch of an axis that is left out, by the values it runs between (ADR-0945).</summary>
/// <param name="From">The last value of the axis before it.</param>
/// <param name="To">The first value after it.</param>
public readonly record struct LeftOut(double From, double To);
