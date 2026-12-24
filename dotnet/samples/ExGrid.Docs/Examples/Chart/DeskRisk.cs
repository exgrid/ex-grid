using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Two values at each position: a desk's risk at two year ends, a day's low and high, a quote's bid and offer.</summary>
public static class DeskRisk
{
    // A desk that opened in 2026 has no value for 2025, and one that closed has none for 2026.
    private static readonly (string Desk, decimal? Last, decimal? This)[] Desks =
    [
        ("Rates", 5.4m, 3.2m), ("Credit", 4.4m, 4.9m), ("Equity derivatives", 3.8m, 3.1m), ("FX options", 1.2m, 2.6m), ("Commodities", 2.0m, 1.1m), ("Structured credit", 1.6m, null), ("Repo", null, 0.8m),
    ];

    /// <summary>The same as a query gives it: a row a desk and year end, and no row where there is no value.</summary>
    public static readonly IChartData Table = MakeTable();

    /// <summary>What each desk could lose in a day, at the end of 2025 and of 2026, in millions of USD. The ends have names, so either may be the larger.</summary>
    public static readonly ChartDefinition TwoYearEnds = new(ChartAxis.Categories([.. Desks.Select(d => d.Desk)]) with { Down = true },
    [
        ChartSeries.Between("var", "VaR", Desks.Select((d, x) => new ChartSpan(x, d.Last, d.This)), new("end of 2025", "end of 2026")) with { FormatCode = "0.0" },
    ])
    {
        ReferenceLines = [new("Desk limit") { At = 5, Tone = ReferenceTone.Negative }],
    };

    /// <summary>From where to where the price of Brent crude ran on each business day of two months, in USD.</summary>
    public static readonly ChartDefinition Days = new(ChartAxis.Dates("Day"),
        [ChartSeries.Between("brent", "Brent crude", MakeDays()) with { FormatCode = "0.00" }])
    {
        EventMarks = [new(new DateOnly(2026, 6, 7).DayNumber, "Producers meet")],
    };

    private static readonly string[] Tenors = ["1W", "1M", "3M", "6M", "1Y", "2Y"];

    /// <summary>What implied volatility is quoted at, from the bid to the offer, in percent: two pairs side by side at each tenor.</summary>
    public static readonly ChartDefinition Quotes = new(ChartAxis.Categories(Tenors, "Tenor"),
    [
        ChartSeries.Between("eurusd", "EUR/USD", Quoted((6.4m, 7.6m), (6.9m, 7.4m), (7.2m, 7.6m), (7.4m, 7.8m), (7.6m, 8.0m), (7.6m, 8.3m))) with { FormatCode = "0.0" },
        ChartSeries.Between("usdjpy", "USD/JPY", Quoted((8.9m, 10.6m), (9.3m, 10.0m), (9.5m, 10.0m), (9.6m, 10.1m), (9.7m, 10.2m), (9.5m, 10.5m))) with { FormatCode = "0.0" },
    ]);

    private static IEnumerable<ChartSpan> Quoted(params (decimal Bid, decimal Offer)[] quotes) => quotes.Select((q, x) => new ChartSpan(x, q.Bid, q.Offer));

    private static IChartData MakeTable()
    {
        var rows = Desks.SelectMany(d => new (string Desk, string Year, decimal? Var)[] { (d.Desk, "2025", d.Last), (d.Desk, "2026", d.This) }).Where(r => r.Var is not null).ToArray();
        return global::ExChart.Engine.ChartData.Of(
            ("desk", rows.Select(r => (object?)r.Desk).ToArray()),
            ("year", rows.Select(r => (object?)r.Year).ToArray()),
            ("var", rows.Select(r => (object?)r.Var).ToArray()));
    }

    // A price that wanders from day to day, and jumps on the Monday after the producers met.
    private static List<ChartSpan> MakeDays()
    {
        var next = Seeded(31);
        var days = Enumerable.Range(0, 61).Select(i => new DateOnly(2026, 5, 1).AddDays(i)).Where(d => d.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday));
        var price = 71.4;
        List<ChartSpan> made = [];
        foreach (var day in days)
        {
            var open = price + (day == new DateOnly(2026, 6, 8) ? 4.1 : 0);
            price = open + (next() - 0.5) * 2.2;
            var low = Math.Min(open, price) - next() * 0.9;
            var high = Math.Max(open, price) + next() * 0.9;
            made.Add(new(day.DayNumber, Math.Round((decimal)low, 2), Math.Round((decimal)high, 2)));
        }
        return made;
    }

    // The same numbers on every machine and every run.
    private static Func<double> Seeded(long seed) => () => (seed = seed * 16807 % 2147483647) / 2147483647.0;
}
