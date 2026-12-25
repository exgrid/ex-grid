using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>A desk's year: measured to September and expected after it, in one column, beside its budget and its costs a month.</summary>
public static class Outlook
{
    /// <summary>Each month's end: the P&amp;L to date, its budget, the month's costs, and which of the two the row is.</summary>
    public static readonly (DateOnly Date, double Pnl, double Budget, double Cost, string Scenario)[] Months =
    [
        (new(2026, 1, 31), 1_200_000, 1_500_000, 410_000, "Actual"), (new(2026, 2, 28), 2_900_000, 3_000_000, 395_000, "Actual"),
        (new(2026, 3, 31), 3_400_000, 4_500_000, 520_000, "Actual"), (new(2026, 4, 30), 5_100_000, 6_000_000, 430_000, "Actual"),
        (new(2026, 5, 31), 6_800_000, 7_500_000, 415_000, "Actual"), (new(2026, 6, 30), 7_100_000, 9_000_000, 560_000, "Actual"),
        (new(2026, 7, 31), 8_900_000, 10_500_000, 440_000, "Actual"), (new(2026, 8, 31), 10_200_000, 12_000_000, 425_000, "Actual"),
        (new(2026, 9, 30), 11_600_000, 13_500_000, 530_000, "Actual"), (new(2026, 10, 31), 13_300_000, 15_000_000, 450_000, "Forecast"),
        (new(2026, 11, 30), 15_200_000, 16_500_000, 450_000, "Forecast"), (new(2026, 12, 31), 17_400_000, 18_000_000, 600_000, "Forecast"),
    ];

    /// <summary>
    /// The P&amp;L and the costs say where their values stop being measured, once, with no end: every point from October on.
    /// The budget is dashed in the P&amp;L's colour, so the P&amp;L's own forecast is dotted.
    /// </summary>
    public static readonly ChartDefinition Definition = new(ChartAxis.Dates("Month end") with { FormatCode = "mmm yyyy" },
    [
        ChartSeries.Of("pnl", "P&L", SeriesKind.Level, Points(m => m.Pnl)) with { Panel = "To date", FormatCode = "$#,##0,\"K\"", Forecasts = [Expected] },
        ChartSeries.Of("budget", "Budget", SeriesKind.Level, Points(m => m.Budget)) with
        {
            Panel = "To date", FormatCode = "$#,##0,\"K\"", Keys = new AppearanceKeys("pnl", LineStyle: "dashed"),
        },
        ChartSeries.Of("cost", "Costs", SeriesKind.AmountPerPeriod, CostPoints()) with { Panel = "Costs a year", FormatCode = "$#,##0,\"K\"", Forecasts = [Expected] },
    ]);

    /// <summary>The same rows as a table a capability made: month, pnl, budget, scenario.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(
        ("month", Months.Select(m => m.Date).ToArray()),
        ("pnl", Months.Select(m => m.Pnl).ToArray()),
        ("budget", Months.Select(m => m.Budget).ToArray()),
        ("scenario", Months.Select(m => m.Scenario).ToArray()));

    private static ForecastPart Expected => new(new DateOnly(2026, 10, 1).DayNumber, "Forecast");

    private static ChartPoint[] Points(Func<(DateOnly Date, double Pnl, double Budget, double Cost, string Scenario), double> value) =>
        [.. Months.Select(m => new ChartPoint(m.Date.DayNumber, ChartValue.Of(value(m))))];

    // A month's costs run from the month before's end, so the year's end opens the first.
    private static ChartPoint[] CostPoints() => [new(new DateOnly(2025, 12, 31).DayNumber, null), .. Points(m => m.Cost)];
}
