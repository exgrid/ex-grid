using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>A fund house's fees, month by month over a year and a half. Invented.</summary>
public static class FeesByMonth
{
    // Each month's fees, on its last day, as the books close.
    private static readonly decimal[] Fees =
    [
        15.6m, 14.1m, 17.7m, 16.0m, 16.3m, 21.5m,
        15.9m, 15.2m, 18.8m, 16.7m, 17.0m, 20.6m, 17.4m, 15.8m, 19.9m, 18.1m, 18.6m, 24.3m,
    ];

    private static readonly DateOnly[] Months = [.. Fees.Select((_, i) => new DateOnly(2025, 8, 1).AddMonths(i).AddDays(-1))];

    /// <summary>Each bar has its month under it, and each year stands once under its months.</summary>
    public static readonly ChartDefinition InYears = new(ChartAxis.Dates("Month") with { Grouped = true },
    [
        new ChartSeries
        {
            Id = "fees", Name = "Fees", Kind = SeriesKind.Amount, FormatCode = "0.0",
            Points = [.. Fees.Zip(Months, (fee, month) => new ChartPoint(ChartAxis.PositionOf(month), fee))],
        },
    ]);

    /// <summary>The same fees as a query answers them, for a Chart Spec.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(("month", Months), ("fees", Fees));
}
