using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>How the days of six desks are spread, and what fills cost against the mid: many values at a position, as a box each.</summary>
public static class DeskSpread
{
    private static readonly string[] Desks = ["Rates", "Credit", "FX options", "Equity derivatives", "Commodities", "Repo"];

    /// <summary>The desks' P&amp;L on each of 250 business days in two years, in thousands of USD.</summary>
    public static readonly IReadOnlyList<(string Desk, string Year, decimal Pnl)> Days = MakeDays();

    /// <summary>The same as a table an AI may name: a row a desk and day.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(
        ("desk", Days.Select(d => (object?)d.Desk).ToArray()),
        ("year", Days.Select(d => (object?)d.Year).ToArray()),
        ("pnl", Days.Select(d => (object?)d.Pnl).ToArray()));

    /// <summary>A box a desk: ExChart.Engine's helper computes it, its whiskers reaching the last day within one and a half times the box.</summary>
    public static readonly ChartDefinition LastYear = new(ChartAxis.Categories(Desks),
        [ChartSeries.Boxes("pnl", "Daily P&L", Distribution.Of(ByDesk("2026"))) with { FormatCode = "#,##0" }])
    {
        ReferenceLines = [new("Daily loss limit") { At = -100, Tone = ReferenceTone.Negative }],
    };

    /// <summary>Two years beside one another on an axis that runs down, the whiskers from the 5th percentile to the 95th.</summary>
    public static readonly ChartDefinition TwoYears = new(ChartAxis.Categories(Desks) with { Down = true },
        [.. new[] { "2025", "2026" }.Select(year => ChartSeries.Boxes(year, year, Distribution.Of(ByDesk(year), new DistributionRule { Percentiles = (5, 95) })) with { FormatCode = "#,##0" })]);

    // Boxes a database computed, a row a month: its five percentiles, and how many fills they stand for.
    private static readonly (DateOnly Month, decimal P10, decimal P25, decimal P50, decimal P75, decimal P90, int Fills)[] Query =
    [
        (new(2026, 1, 30), 0.2m, 0.9m, 1.6m, 2.6m, 4.1m, 1_920), (new(2026, 2, 27), 0.1m, 0.8m, 1.5m, 2.4m, 3.9m, 1_804), (new(2026, 3, 31), 0.4m, 1.3m, 2.2m, 3.7m, 6.2m, 2_655), (new(2026, 4, 30), 0.3m, 1.0m, 1.8m, 2.9m, 4.6m, 2_011),
        (new(2026, 5, 29), 0.2m, 0.9m, 1.7m, 2.7m, 4.2m, 1_876), (new(2026, 6, 30), 0.2m, 0.8m, 1.6m, 2.6m, 4.0m, 1_990), (new(2026, 7, 31), -0.4m, 0.3m, 0.9m, 1.6m, 2.7m, 2_240), (new(2026, 8, 31), -0.5m, 0.2m, 0.8m, 1.4m, 2.3m, 1_702),
        (new(2026, 9, 30), -0.4m, 0.3m, 0.8m, 1.5m, 2.5m, 2_318), (new(2026, 10, 30), -0.5m, 0.2m, 0.7m, 1.4m, 2.4m, 2_406), (new(2026, 11, 30), -0.6m, 0.2m, 0.7m, 1.3m, 2.2m, 2_287),
    ];

    /// <summary>What a fill cost against the mid in each month: the boxes are the query's own, so the page says how they were made.</summary>
    public static readonly ChartDefinition Slippage = new(ChartAxis.Dates("Month"),
    [
        ChartSeries.Boxes("slippage", "Slippage", new("the 10th and the 90th percentile",
            [.. Query.Select(q => new DistributionBox(q.Month.DayNumber, q.P10, q.P25, q.P50, q.P75, q.P90) { Count = q.Fills })]) { Quartiles = "PERCENTILE_CONT" }) with { FormatCode = "0.0" },
    ])
    {
        EventMarks = [new(new DateOnly(2026, 7, 1).DayNumber, "New order router")],
    };

    private static IEnumerable<DistributionGroup> ByDesk(string year) =>
        Desks.Select((desk, x) => new DistributionGroup(x, Days.Where(d => d.Desk == desk && d.Year == year).Select(d => (ChartValue?)d.Pnl)));

    // What each desk makes on an ordinary day, how far its days run, and how often one is three times as wild.
    private static List<(string, string, decimal)> MakeDays()
    {
        var next = Seeded(23);
        (string Year, double[] Middle, double[] Reach, int Wild)[] years =
        [
            ("2025", [6, 4, 3, 9, 5, 1.5], [22, 13, 19, 30, 24, 2.5], 40), ("2026", [8, 1, 5, 12, 2, 2], [18, 21, 16, 36, 30, 3], 25),
        ];
        return [.. years.SelectMany(y => Enumerable.Range(0, 250).SelectMany(day => Desks.Select((desk, i) =>
            (desk, y.Year, Math.Round((decimal)(y.Middle[i] + y.Reach[i] * ((day + 7 * i) % y.Wild == 3 ? 3 : 1) * Bell(next)), 1)))))];
    }

    private static double Bell(Func<double> next) => Math.Sqrt(-2 * Math.Log(next())) * Math.Cos(2 * Math.PI * next());

    // The same numbers on every machine and every run.
    private static Func<double> Seeded(long seed) => () => (seed = seed * 16807 % 2147483647) / 2147483647.0;
}
