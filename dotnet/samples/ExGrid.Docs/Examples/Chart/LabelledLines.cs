using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Two charts read without a pointer: each desk's VaR through a year, named and valued at its end, and a year's P&amp;L beside its plan, every month written.</summary>
public static class LabelledLines
{
    private static readonly DateOnly Start = new(2026, 1, 2);

    private static readonly (string Desk, double Level, double Swing, double Drift)[] Desks =
        [("Rates", 11.5, 1.9, 1.6), ("Credit", 8.2, 1.1, 2.9), ("Equities", 9.6, 1.6, -2.7), ("FX", 4.1, 0.8, 0.4)];

    /// <summary>
    /// A week a point. Every line ends in its desk's name and its last value, moved apart where two end close together, and
    /// Rates' highest is written too.
    /// </summary>
    public static readonly ChartDefinition Var = new(ChartAxis.Dates("Week") with { FormatCode = "mmm yyyy" },
        [.. Desks.Select((d, i) => ChartSeries.Of(d.Desk, d.Desk, SeriesKind.Level, Weeks(d, i)) with
        {
            FormatCode = "0.0\"M\"",
            PointLabels = new PointLabels(i == 0 ? [LabelAt.Last, LabelAt.Highest] : [LabelAt.Last]) { Text = [LabelText.Series, LabelText.Value] },
        })]);

    private static readonly (string Month, double Actual, double Plan)[] Months =
    [
        ("Jan", 1.4, 1.5), ("Feb", 1.9, 1.6), ("Mar", 0.8, 1.7), ("Apr", 1.8, 1.7), ("May", 2.3, 1.8), ("Jun", 1.1, 1.9),
        ("Jul", 2.6, 2.0), ("Aug", 2.2, 2.0), ("Sep", 1.6, 2.1), ("Oct", 2.4, 2.2), ("Nov", 3.1, 2.3), ("Dec", 2.7, 2.4),
    ];

    /// <summary>A month a point, few enough for a value at each.</summary>
    public static readonly ChartDefinition Pnl = new(ChartAxis.Categories([.. Months.Select(m => m.Month)]),
    [
        ChartSeries.Of("actual", "Actual", SeriesKind.Level, [.. Months.Select((m, i) => new ChartPoint(i, ChartValue.Of(m.Actual)))]) with
        {
            FormatCode = "0.0\"M\"", Keys = new AppearanceKeys("actual", Marker: "circle"), PointLabels = new PointLabels([LabelAt.All]),
        },
        ChartSeries.Of("plan", "Plan", SeriesKind.Level, [.. Months.Select((m, i) => new ChartPoint(i, ChartValue.Of(m.Plan)))]) with
        {
            FormatCode = "0.0\"M\"", Keys = new AppearanceKeys("actual", LineStyle: "dashed"), PointLabels = new PointLabels([LabelAt.Last]) { Text = [LabelText.Series, LabelText.Value] },
        },
    ]);

    // A walk that is the same each time the page is drawn: two waves of different lengths and a drift.
    private static ChartPoint[] Weeks((string Desk, double Level, double Swing, double Drift) d, int i) =>
        [.. Enumerable.Range(0, 52).Select(w => new ChartPoint(Start.AddDays(7 * w).DayNumber,
            ChartValue.Of(d.Level + d.Drift * w / 51 + d.Swing * (Math.Sin(w / 6.0 + i * 1.7) + 0.4 * Math.Sin(w * 1.9 + i)))))];
}
