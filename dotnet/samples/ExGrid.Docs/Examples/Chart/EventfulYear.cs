using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Two charts that say what happened: a desk's risk and P&amp;L with the year's events over both, and a yield under a year of auctions.</summary>
public static class EventfulYear
{
    private static readonly DateOnly Start = new(2026, 1, 2);

    private static readonly string[] Tenors = ["2y", "5y", "10y", "30y"];

    /// <summary>
    /// A weekday a point, in two panels. An event with no series runs down through both; one that names a series is about its point on
    /// that day, and has a ring there.
    /// </summary>
    public static readonly ChartDefinition Desk = new(ChartAxis.Dates("Day") with { FormatCode = "mmm yyyy" },
    [
        ChartSeries.Of("var", "VaR", SeriesKind.Level, Days(Var)) with { FormatCode = "0.0\"M\"", Panel = "VaR" },
        ChartSeries.Of("pnl", "P&L", SeriesKind.Level, Days(Pnl)) with { FormatCode = "0.0\"M\"", Panel = "P&L" },
    ])
    {
        EventMarks =
        [
            On(new(2026, 2, 5), "Rate held") with { Text = "The central bank held at 3.25% against a cut most expected." },
            On(new(2026, 4, 14), "Limit raised") with { Text = "From 12M to 15M, agreed by the risk committee." },
            On(new(2026, 5, 20), "Trade booked twice") with { Series = "var", Tone = ReferenceTone.Negative, Text = "Corrected the next morning. Without it the VaR of the day was 10.2M." },
            On(new(2026, 6, 11), "Rate cut") with { Tone = ReferenceTone.Positive, Text = "By 25 basis points, to 3.00%." },
            On(new(2026, 6, 12), "Payrolls"),
            On(new(2026, 9, 17), "Rate cut") with { Tone = ReferenceTone.Positive, Text = "By 25 basis points, to 2.75%." },
            On(new(2026, 10, 28), "Worst day") with { Series = "pnl", Tone = ReferenceTone.Negative, Text = "A swap spread widened by 14 basis points in an afternoon." },
        ],
    };

    /// <summary>
    /// An auction every second week, each with a name: more than a chart this wide has room for. Every one keeps its dot, the names that
    /// fit are written, and the Notes count the rest.
    /// </summary>
    public static readonly ChartDefinition Auctions = new(ChartAxis.Dates("Day") with { FormatCode = "mmm yyyy" },
        [ChartSeries.Of("yield", "Ten-year yield", SeriesKind.Level, Days(Yield)) with { FormatCode = "0.00%" }])
    {
        EventMarks = [.. Enumerable.Range(0, 26).Select(i => On(Start.AddDays(11 + 14 * i), $"{Tenors[i % Tenors.Length]} auction"))],
    };

    private static EventMark On(DateOnly day, string name) => new(day.DayNumber, name);

    // Walks that are the same each time the page is drawn.
    private static ChartPoint[] Days(Func<int, double> value) =>
        [.. Enumerable.Range(0, 364).Select(Start.AddDays).Where(d => d.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday))
            .Select(d => new ChartPoint(d.DayNumber, ChartValue.Of(value(d.DayNumber - Start.DayNumber))))];

    private static double Var(int t) => Math.Round(8.6 + 1.1 * Math.Sin(t / 38.0) + 0.45 * Math.Sin(t / 5.3) + 0.3 * Math.Sin(t * 1.7)
        + (t > 101 ? 1.8 * (1 - Math.Exp(-(t - 101) / 20.0)) : 0) + (t == 138 ? 5 : 0), 2);

    private static double Pnl(int t) => Math.Round(0.024 * t + 0.6 * Math.Sin(t / 21.0) + 0.25 * Math.Sin(t / 3.1) - (t >= 299 ? 2.4 : 0) + (t > 299 ? 0.03 * (t - 299) : 0), 2);

    private static double Yield(int t) => Math.Round(0.0312 + 0.0022 * Math.Sin(t / 47.0) + 0.0005 * Math.Sin(t / 6.1) + 0.0002 * Math.Sin(t * 1.3), 4);
}
