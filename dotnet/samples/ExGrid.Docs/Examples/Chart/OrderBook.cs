using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>An order book of an invented coin at one moment: what is bid and offered at each price.</summary>
public static class OrderBook
{
    // The orders as an exchange sends them: a price and a quantity each, and a few far from the market.
    private static readonly (string Side, decimal Price, decimal Quantity)[] Sent =
    [
        .. Orders("buy", -1), ("buy", 48_000m, 95m), ("buy", 40_000m, 140m), ("buy", 32_000m, 60m),
        .. Orders("sell", 1), ("sell", 80_000m, 110m), ("sell", 100_000m, 210m),
    ];

    /// <summary>The orders in one table, with a column that says the side, as a Chart Spec reads them.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(
        ("side", Sent.Select(o => (object?)o.Side).ToArray()),
        ("price", Sent.Select(o => (object?)o.Price).ToArray()),
        ("quantity", Sent.Select(o => (object?)o.Quantity).ToArray()));

    /// <summary>The distances from the best price the page offers; null for the whole book.</summary>
    public static readonly IReadOnlyList<double?> Distances = [0.005, 0.02, null];

    /// <summary>The book's depth, as far from the best price of each side as asked.</summary>
    public static ChartDefinition Chart(double? within)
    {
        var depth = MarketDepth.Of("coin", "Coin", Side("buy"), Side("sell"), within, formatCode: "#,##0.0##");
        return new ChartDefinition(ChartAxis.Numbers("Price, USD") with { FormatCode = "#,##0" }, depth.Series, [depth.Note]) { ReferenceLines = depth.ReferenceLines };
    }

    private static IReadOnlyList<DepthRow> Side(string side) => [.. Sent.Where(o => o.Side == side).Select(o => new DepthRow(o.Price, o.Quantity))];

    // Orders thin out away from the market, and gather at round prices.
    private static IEnumerable<(string Side, decimal Price, decimal Quantity)> Orders(string side, int away)
    {
        for (var i = 0; i < 260; i++)
        {
            var price = Math.Round(64_210m + away * (2.5m + 2.5m * i + 0.025m * i * i), 2);
            yield return (side, price, Math.Round(0.05m + (decimal)Math.Abs(Math.Sin(i * 1.3 + away) * Math.Cos(i * 0.37)) * 0.8m, 3));
            if (i % 40 == 39)
                yield return (side, Math.Round(price / 100) * 100, 9.5m + i / 20m);
        }
    }
}
