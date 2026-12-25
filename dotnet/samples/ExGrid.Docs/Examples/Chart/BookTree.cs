using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>What a book is made of, on three levels: an asset class, a market in it, and a holding, each with its value and how it moved on the day.</summary>
public static class BookTree
{
    /// <summary>A holding: what it is in, outermost first, its value in millions of USD, and its move on the day in per cent.</summary>
    public sealed record Holding(string Class, string Market, string Name, decimal Value, decimal Move)
    {
        /// <summary>What the holding is known by: no two in a market have one name.</summary>
        public string Id => $"{Class}/{Market}/{Name}";
    }

    /// <summary>The holdings, in the order the asset classes are read.</summary>
    public static readonly Holding[] Holdings =
    [
        new("Government bonds", "United States", "2 years", 62.5m, 0.04m), new("Government bonds", "United States", "5 years", 48.0m, 0.12m),
        new("Government bonds", "United States", "10 years", 84.2m, 0.31m), new("Government bonds", "United States", "30 years", 27.9m, 0.86m),
        new("Government bonds", "Japan", "5 years", 38.4m, -0.05m), new("Government bonds", "Japan", "10 years", 71.0m, -0.18m), new("Government bonds", "Japan", "20 years", 22.6m, -0.44m),
        new("Government bonds", "Germany", "5 years", 19.8m, 0.09m), new("Government bonds", "Germany", "10 years", 41.3m, 0.22m),
        new("Corporate bonds", "Banks", "Senior", 33.7m, 0.06m), new("Corporate bonds", "Banks", "Tier 2", 18.2m, -0.21m), new("Corporate bonds", "Energy", "Producers", 14.5m, -0.35m),
        new("Corporate bonds", "Energy", "Pipelines", 9.1m, 0.03m), new("Corporate bonds", "Utilities", "Networks", 21.6m, 0.11m), new("Corporate bonds", "Telecoms", "Mobile", 12.4m, 0.02m),
        new("Equities", "Japan", "Banks", 24.8m, 1.42m), new("Equities", "Japan", "Autos", 17.3m, -1.86m), new("Equities", "Japan", "Electronics", 29.5m, -0.73m), new("Equities", "Japan", "Retail", 6.2m, 0.38m),
        new("Equities", "United States", "Software", 46.9m, 1.18m), new("Equities", "United States", "Chips", 38.8m, -2.37m), new("Equities", "United States", "Health care", 20.4m, 0.54m),
        new("Equities", "United States", "Energy", 11.7m, -1.12m), new("Equities", "Europe", "Industrials", 16.0m, 0.27m), new("Equities", "Europe", "Pharmaceuticals", 13.6m, 0.91m), new("Equities", "Europe", "Luxury", 8.9m, -1.54m),
        // In no market and with no name of its own: the class is the holding.
        new("Cash", "", "", 35.0m, 0.00m),
    ];

    /// <summary>The same holdings as a query gives them: a column a level, Cash under its own name at each, and what each made on the day.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(
        ("asset_class", Of(h => h.Class)), ("market", Of(h => h.Name == "" ? h.Class : h.Market)), ("holding", Of(h => h.Name == "" ? h.Class : h.Name)),
        ("value", Of(h => h.Value)), ("pnl", Of(h => h.Value * h.Move / 100)));

    private static object?[] Of(Func<Holding, object?> value) => [.. Holdings.Select(value)];

    /// <summary>The chart: a series for each asset class, its holdings in the order handed in, as large as their value and coloured by their class or by their move.</summary>
    public static ChartDefinition Chart(PartShape shape, bool byMove) => new(
        ChartAxis.Categories(["Asset class", "Market", "Holding"]),
        [.. Holdings.GroupBy(h => h.Class).Select(g => ChartSeries.Branch(g.Key, g.Key, g.Select(h => new ChartPart(h.Name == "" ? [] : [h.Market, h.Name], h.Value, h.Id))) with
        {
            FormatCode = "#,##0.0",
            ColourBy = byMove ? new PointColour("Day, %", [.. g.Select(h => (ChartValue?)h.Move)]) { Centre = 0 } : null,
        })])
    {
        Parts = new PartDrawing { As = shape, Title = "Value, USD m" },
    };
}
