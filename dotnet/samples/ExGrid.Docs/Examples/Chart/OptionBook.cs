using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>A book of ninety option trades, each measured on six quantities: what do the ones that lost have in common?</summary>
public static class OptionBook
{
    /// <summary>A trade. Its Greeks are in thousands of USD, for a point of the underlying, its square and a point of volatility.</summary>
    public sealed record Trade(string Id, string Desk, decimal Delta, decimal Gamma, decimal Vega, int Days, string Rating, decimal Pnl);

    private static readonly string[] Desks = ["Rates", "FX", "Equity"];

    /// <summary>The counterparties' ratings, the best first.</summary>
    public static readonly string[] Ratings = ["AAA", "AA", "A", "BBB", "BB"];

    // The same numbers on every machine and every run.
    private static readonly Func<double> Next = Seeded(7);

    /// <summary>The trades. Gamma is large where few days are left, vega where many are, and a day of large moves cost whoever was short gamma.</summary>
    public static readonly Trade[] Trades = [.. Enumerable.Range(0, 90).Select(i =>
    {
        var days = 3 + (int)(357 * Math.Pow(Next(), 1.3));
        var size = 20 + 80 * Next();
        var bought = Next() < 0.55 ? 1 : -1;
        var gamma = bought * size * 0.4 / Math.Pow(1 + days / 30.0, 0.7);
        return new Trade($"T{i + 1:000}", Desks[i % 3], Whole((Next() - 0.45) * 2.2 * size), Math.Round((decimal)gamma, 1), Whole(bought * size * Math.Sqrt(days) / 9),
            days, Ratings[(int)(Ratings.Length * Math.Pow(Next(), 1.2))], Whole(gamma * 8 + 120 * (Next() - 0.5)));
    })];

    /// <summary>The columns: each has a scale of its own. Of days, fewer is the more pressing, so its scale runs down.</summary>
    private static readonly (string Title, ProfileColumn Column, Func<Trade, ChartValue?> Value)[] Columns =
    [
        ("Delta", new() { FormatCode = "#,##0" }, t => t.Delta),
        ("Gamma", new() { FormatCode = "0.0" }, t => t.Gamma),
        ("Vega", new() { FormatCode = "#,##0" }, t => t.Vega),
        ("Days left", new() { Reversed = true }, t => t.Days),
        // The best grade stands at the top.
        ("Rating", new() { Names = Ratings, Reversed = true }, t => Array.IndexOf(Ratings, t.Rating)),
    ];

    /// <summary>A line, or a dot in every plot, for each trade: a desk's in its colour, or every one in the colour of its P&amp;L.</summary>
    public static ChartDefinition Chart(ProfileShape shape, bool byPnl) => new(ChartAxis.Categories([.. Columns.Select(c => c.Title)]),
        byPnl ? [Rows("trades", "Trades", Trades) with { ColourBy = new PointColour("P&L, USD k", [.. Trades.Select(t => (ChartValue?)t.Pnl)]) { Centre = 0 } }]
            : [.. Desks.Select(desk => Rows(desk, desk, Trades.Where(t => t.Desk == desk)))])
    {
        Profiles = new ProfileDrawing { As = shape, Columns = [.. Columns.Select(c => c.Column)] },
    };

    /// <summary>The same rows as a table an AI may name.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(
        ("trade", Of(t => t.Id)), ("desk", Of(t => t.Desk)), ("delta", Of(t => t.Delta)), ("gamma", Of(t => t.Gamma)), ("vega", Of(t => t.Vega)),
        ("days", Of(t => t.Days)), ("rating", Of(t => t.Rating)), ("pnl", Of(t => t.Pnl)));

    // Each row is known by its trade's id, which a selection hands back.
    private static ChartSeries Rows(string id, string name, IEnumerable<Trade> trades) =>
        ChartSeries.Rows(id, name, trades.Select(t => new ChartProfile([.. Columns.Select(c => c.Value(t))], t.Id, t.Id)));

    private static object?[] Of(Func<Trade, object?> value) => [.. Trades.Select(value)];

    private static decimal Whole(double value) => Math.Round((decimal)value);

    private static Func<double> Seeded(long seed) => () => (seed = seed * 16807 % 2147483647) / 2147483647.0;
}
