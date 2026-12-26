using ExChart;
using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Bars that are each read against a figure of their own: a desk's limit, a month's budget, a region's target.</summary>
public static class DeskTargets
{
    // A desk whose exposure was not reported has its limit all the same, and one was never given a limit.
    private static readonly (string Desk, decimal? Exposure, decimal? Limit)[] Desks =
    [
        ("Rates", 5.4m, 5.0m), ("Credit", 4.9m, 5.0m), ("Equity derivatives", 3.1m, 4.0m), ("FX options", 2.6m, 2.6m), ("Commodities", 0.9m, 2.0m), ("Structured credit", null, 1.5m), ("Repo", 0.8m, null),
    ];

    /// <summary>What each desk has at risk, a row a desk.</summary>
    public static readonly IChartData Exposures = global::ExChart.Engine.ChartData.Of(
        ("desk", Desks.Select(d => (object?)d.Desk).ToArray()),
        ("exposure", Desks.Select(d => (object?)d.Exposure).ToArray()));

    /// <summary>The limits, in a table of their own as a risk system keeps them: in another order, and one for a desk that has closed.</summary>
    public static readonly IChartData Limits = global::ExChart.Engine.ChartData.Of(
        ("desk", Desks.Where(d => d.Limit is not null).Select(d => (object?)d.Desk).Reverse().Append("Metals").ToArray()),
        ("limit", Desks.Where(d => d.Limit is not null).Select(d => (object?)d.Limit).Reverse().Append(1.0m).ToArray()));

    /// <summary>Each desk's exposure against its limit, in millions of USD.</summary>
    public static readonly ChartDefinition Use = new(ChartAxis.Categories([.. Desks.Select(d => d.Desk)]) with { Down = true },
    [
        ChartSeries.Of("exposure", "Exposure", SeriesKind.Amount, [.. Desks.Select((d, x) => new ChartPoint(x, d.Exposure))]) with
        {
            Target = new("Limit", [.. Desks.Select((d, x) => new TargetValue(x, d.Limit))]),
            FormatCode = "0.0",
        },
    ]);

    /// <summary>The same exposures on dials, each as its share of its desk's limit, with where a warning is given and what is over.</summary>
    public static ChartDefinition Dials(GaugeShape shape) => new(ChartAxis.Categories([.. Desks.Select(d => d.Desk)]),
    [
        ChartSeries.Of("exposure", "Exposure", SeriesKind.Amount, [.. Desks.Select((d, x) => new ChartPoint(x, d.Exposure) { Row = d.Desk })]) with
        {
            Target = new("Limit", [.. Desks.Select((d, x) => new TargetValue(x, d.Limit))]),
            FormatCode = "0.0",
        },
    ])
    {
        Gauge = new GaugeDrawing { As = shape },
        ReferenceLines = [new("Warning") { From = 0.8m, To = 1 }, new("Over the limit") { From = 1, Tone = ReferenceTone.Negative }],
    };

    /// <summary>One figure that has a place on a scale and no length from zero: a needle, on a scale whose ends the page says.</summary>
    public static readonly ChartDefinition Coverage = new(ChartAxis.Categories(["Liquidity coverage"]),
        [ChartSeries.Of("coverage", "Liquidity coverage", SeriesKind.Level, [new ChartPoint(0, 1.27m)]) with { FormatCode = "0%" }])
    {
        Gauge = new GaugeDrawing { From = 0.8, To = 1.6 },
        ReferenceLines = [new("Below the minimum") { To = 1, Tone = ReferenceTone.Negative }],
    };

    /// <summary>What is said of the desks chosen: how much of its limit each has left.</summary>
    public static string Say(ChartSelection selection)
    {
        var chosen = Desks.Where(d => selection.Points.Any(p => d.Desk.Equals(p.Row))).ToList();
        return chosen.Count == 0 ? "Click a desk to see how much of its limit is left." : string.Join(" ", chosen.Select(Left));
    }

    private static string Left((string Desk, decimal? Exposure, decimal? Limit) d) => d is not { Exposure: { } used, Limit: { } limit } ? $"{d.Desk} has no limit."
        : used > limit ? $"{d.Desk} is {used - limit:0.0} million past its limit."
        : $"{d.Desk} has {limit - used:0.0} of {limit:0.0} million left.";

    private static readonly decimal[] Earned = [2.1m, 2.6m, 3.4m, 2.2m, 1.7m, 2.9m, 2.4m, 1.1m, 2.8m, 2.7m, 2.6m, 2.3m];
    private static readonly decimal[] Budget = [2.0m, 2.2m, 2.8m, 2.4m, 2.4m, 2.8m, 2.4m, 1.6m, 2.6m, 2.8m, 2.6m, 2.0m];

    /// <summary>A year's revenue against its budget, in millions of USD; the last three months are the outlook.</summary>
    public static readonly ChartDefinition Months = new(ChartAxis.Dates("Month") with { FormatCode = "mmm yyyy" },
    [
        ChartSeries.Of("revenue", "Revenue", SeriesKind.Amount, [.. Earned.Select((v, m) => new ChartPoint(FirstOf(m), v))]) with
        {
            Target = new("Budget", [.. Budget.Select((v, m) => new TargetValue(FirstOf(m), v))]),
            Forecasts = [new(FirstOf(9), Meaning: "Outlook")],
            FormatCode = "0.0",
        },
    ]);

    private static readonly (string Region, decimal Share, decimal Target)[] Regions = [("Tokyo", 96, 95), ("London", 91, 95), ("New York", 77, 90), ("Sao Paulo", 54, 80)];

    /// <summary>A bullet chart: the share of trades confirmed within the hour, each region's target, and what counts as poor and as good behind them.</summary>
    public static readonly ChartDefinition Confirmed = new(ChartAxis.Categories([.. Regions.Select(r => r.Region)]) with { Down = true },
    [
        ChartSeries.Of("confirmed", "Confirmed", SeriesKind.Amount, [.. Regions.Select((r, x) => new ChartPoint(x, r.Share))]) with
        {
            Target = new("Target", [.. Regions.Select((r, x) => new TargetValue(x, r.Target))]),
            FormatCode = "0",
        },
    ])
    {
        ReferenceLines = [new("Poor") { From = 0, To = 50, Tone = ReferenceTone.Negative }, new("Good") { From = 75, To = 100, Tone = ReferenceTone.Positive }],
    };

    private static double FirstOf(int month) => new DateOnly(2026, month + 1, 1).DayNumber;
}
