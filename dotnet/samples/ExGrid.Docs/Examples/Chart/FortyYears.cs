using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>An invented index at the end of each quarter for forty years, and what was traded in it: a hundred times as high at the end as at the beginning.</summary>
public static class FortyYears
{
    private static readonly (DateOnly Quarter, decimal Close, decimal Traded)[] Quarters = [.. Enumerable.Range(0, 160).Select(i =>
    {
        // Two long falls, each made up again over the years after it.
        var fall = 0.6 * Math.Exp(-Math.Pow((i - 66) / 8.0, 2)) + 0.75 * Math.Exp(-Math.Pow((i - 93) / 5.0, 2));
        var level = 100 * Math.Exp(0.0288 * i + 0.09 * Math.Sin(i / 3.1) + 0.05 * Math.Sin(i * 1.3) - fall);
        return (new DateOnly(1986 + i / 4, i % 4 * 3 + 1, 1).AddMonths(3).AddDays(-1), Math.Round((decimal)level, 1), Math.Round((decimal)(4 + level * (0.02 + 0.006 * Math.Sin(i * 0.9))), 1));
    })];

    /// <summary>The index on a logarithmic axis, where a doubling is as high in 1990 as in 2020, over what was traded, which is drawn from zero.</summary>
    public static readonly ChartDefinition Chart = new(ChartAxis.Dates("Quarter"),
    [
        ChartSeries.Of("index", "Index", SeriesKind.Level, Quarters.Select(q => new ChartPoint(ChartAxis.PositionOf(q.Quarter), q.Close))) with { FormatCode = "#,##0" },
        ChartSeries.Of("traded", "Traded, EUR bn", SeriesKind.Amount, Quarters.Select(q => new ChartPoint(ChartAxis.PositionOf(q.Quarter), q.Traded))) with { FormatCode = "#,##0", Panel = "Traded" },
    ])
    {
        YScale = AxisScale.Logarithmic,
        PanelScales = new Dictionary<string, AxisScale> { ["Traded"] = AxisScale.Proportional },
        PanelHeights = new Dictionary<string, double> { ["Traded"] = 0.4 },
    };

    /// <summary>The same quarters as a query answers them, for a Chart Spec.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(
        ("quarter", Quarters.Select(q => q.Quarter).ToArray()),
        ("close", Quarters.Select(q => q.Close).ToArray()),
        ("traded", Quarters.Select(q => q.Traded).ToArray()));
}
