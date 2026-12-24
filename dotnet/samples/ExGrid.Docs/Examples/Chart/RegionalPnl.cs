using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>A year's P&amp;L in USD millions, a row a trader: a region holds desks, and a desk traders.</summary>
public static class RegionalPnl
{
    private sealed record Result(string Region, string Desk, string Trader, decimal Pnl)
    {
        /// <summary>The names a bar opens through, outermost first.</summary>
        public string[] Names { get; } = [Region, Desk, Trader];
    }

    private static readonly Result[] Results =
    [
        new("Americas", "Rates", "Alvarez", 8.4m), new("Americas", "Rates", "Brandt", -2.1m), new("Americas", "Rates", "Chen", 5.6m),
        new("Americas", "Credit", "Dubois", 7.2m), new("Americas", "Credit", "Evans", 3.9m),
        new("Americas", "Equities", "Flores", -4.8m), new("Americas", "Equities", "Garcia", 1.7m),
        new("Americas", "FX", "Hall", 2.5m),
        new("EMEA", "Rates", "Ivanov", 4.1m), new("EMEA", "Rates", "Jensen", 3.3m),
        new("EMEA", "Credit", "Keller", -1.4m), new("EMEA", "Credit", "Laurent", 2.2m),
        new("EMEA", "Commodities", "Moretti", 6.7m), new("EMEA", "Commodities", "Novak", -0.9m),
        new("Asia", "FX", "Okada", 5.2m), new("Asia", "FX", "Park", 1.1m),
        new("Asia", "Equities", "Rao", 3.4m), new("Asia", "Equities", "Sato", -2.6m),
    ];

    private static readonly string[] Levels = ["Region", "Desk", "Trader"];

    /// <summary>The bars under the names gone into: the regions, one region's desks, or one desk's traders.</summary>
    public static ChartDefinition Under(IReadOnlyList<string> opened)
    {
        var level = opened.Count;
        var bars = Results.Where(r => opened.SequenceEqual(r.Names.Take(level)))
            .GroupBy(r => r.Names[level]).Select(g => (Name: g.Key, Pnl: g.Sum(r => r.Pnl))).ToArray();
        return new(
            ChartAxis.Categories([.. bars.Select(b => b.Name)], Levels[level]) with
            {
                // The positions a click goes into: every region and every desk, and no trader.
                Opens = level < 2 ? [.. bars.Select((_, x) => x)] : [],
            },
            [ChartSeries.Of("pnl", "P&L", SeriesKind.Amount, [.. bars.Select((b, x) => new ChartPoint(x, b.Pnl))]) with { FormatCode = "0.0\"m\"" }]);
    }

    /// <summary>The same rows as a table a Chart Spec reads, which adds them up itself.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(
        ("region", Results.Select(r => (object?)r.Region).ToArray()),
        ("desk", Results.Select(r => (object?)r.Desk).ToArray()),
        ("trader", Results.Select(r => (object?)r.Trader).ToArray()),
        ("pnl", Results.Select(r => (object?)r.Pnl).ToArray()));
}
