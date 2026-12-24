using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Where the exposure is, whatever its size: each quarter's bars as shares of what the quarter came to.</summary>
public static class RegionalMix
{
    private static readonly string[] Quarters = ["Q2 2025", "Q3 2025", "Q4 2025", "Q1 2026", "Q2 2026"];

    /// <summary>The share written in each bar, the quarter's exposure over it, and a limit on the first region, which stands on the axis of shares at 0.4.</summary>
    public static readonly ChartDefinition ByQuarter = new(ChartAxis.Categories(Quarters),
        [Part("Japan", "Exposure", 131, 140, 166, 174, 171), Part("United States", "Exposure", 88, 121, 143, 158, 204), Part("Europe", "Exposure", 74, 69, 80, 77, 92), Part("Rest of Asia", "Exposure", 25, 31, 34, 35, 44)])
    {
        StackLabels = new([LabelAt.All]),
        ReferenceLines = [new("Limit on Japan") { At = ChartValue.Of(0.4m) }],
    };

    /// <summary>Two quarters no share can be read from: a desk that lost money beside two that earned, and a figure nobody has yet.</summary>
    public static readonly ChartDefinition NoWhole = new(ChartAxis.Categories(Quarters),
        [Part("Rates", "Income", 41, 38, 45, 47, 52), Part("Credit", "Income", 18, -12, 9, 16, 19), Part("FX", "Income", 15, 14, 17, 13, null)]);

    /// <summary>The latest quarter as a pie: one position, so one circle, each region's share in or beside its slice.</summary>
    public static readonly ChartDefinition Latest = new(ChartAxis.Categories(["Q2 2026"]),
        [Named("Japan", 171), Named("United States", 204), Named("Europe", 92), Named("Rest of Asia", 44), Named("Latin America", 9), Named("Africa", 6)])
    {
        Round = RoundShape.Pie,
        StackLabels = new([LabelAt.All]),
    };

    /// <summary>Every quarter as a donut of its own whole, the total in its hole: the bars' definition, less the limit, which needs an axis, and less a share in every slice, which five small rings have no room for.</summary>
    public static readonly ChartDefinition Donuts = new(ByQuarter.Axis, [.. ByQuarter.Series.Select(s => s with { PointLabels = null })])
    {
        Round = RoundShape.Donut,
        StackLabels = new([LabelAt.All]),
    };

    /// <summary>The desks' income drawn round: the two quarters with no whole are empty rings.</summary>
    public static readonly ChartDefinition RoundNoWhole = new(NoWhole.Axis, [.. NoWhole.Series.Select(s => s with { PointLabels = null })]) { Round = RoundShape.Pie };

    private static ChartSeries Named(string name, decimal value) =>
        Part(name, "Exposure", value) with { PointLabels = new([LabelAt.All]) { Text = [LabelText.Series, LabelText.Value] } };

    private static ChartSeries Part(string name, string stack, params decimal?[] values) =>
        ChartSeries.Of(name, name, SeriesKind.Amount, [.. values.Select((v, i) => new ChartPoint(i, v is { } value ? ChartValue.Of(value) : null))]) with
        {
            Stack = stack, Share = true, FormatCode = "0", PointLabels = new([LabelAt.All]),
        };
}
