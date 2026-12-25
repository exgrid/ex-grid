using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>What a box says nothing of: how the values lie in it. Three desks with one box, the fills of four venues, and each ticket of five traders.</summary>
public static class DeskShapes
{
    private static readonly string[] Desks = ["Rates", "Power", "Short volatility"];
    private static readonly string[] Venues = ["Venue A", "Venue B", "Venue C", "Venue D"];
    private static readonly string[] Traders = ["Trader 1", "Trader 2", "Trader 3", "Trader 4", "Trader 5"];

    // The same numbers on every machine and every run.
    private static readonly Func<double> Next = Seeded(41);

    // Half a year of days. Rates is a bell; Power makes money on one kind of day and loses it on the other; Short volatility earns a little on most days and pays on a few.
    private static readonly decimal[][] Days =
    [
        Drawn(126, _ => 2 + 32 * Bell()),
        Drawn(126, i => (i % 9 < 5 ? 25 : -23) + 7 * Bell()),
        Drawn(126, i => i % 11 == 0 ? -45 - 40 * Math.Abs(Bell()) : 14 + 14 * Bell()),
    ];

    // What each of twelve hundred fills cost against the mid, in basis points: Venue C fills one order in four again, at a worse price.
    private static readonly decimal[][] Fills =
    [
        Drawn(1200, _ => 1.4 + 0.6 * Bell()), Drawn(1200, _ => 1.7 + 0.9 * Bell()), Drawn(1200, i => i % 4 == 0 ? 4.6 + 0.5 * Bell() : 1.0 + 0.4 * Bell()), Drawn(1200, _ => 2.4 + 0.5 * Bell()),
    ];

    // Each trader's tickets of a month, a few or many.
    private static readonly decimal[][] Tickets =
        [Drawn(34, _ => 4 + 9 * Bell()), Drawn(12, _ => 7 + 12 * Bell()), Drawn(58, _ => 1 + 6 * Bell()), Drawn(7, _ => 16 + 8 * Bell()), Drawn(26, i => i == 9 ? 71 : -1 + 7 * Bell())];

    /// <summary>The half year's days as a table an AI may name: a row a desk and day.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(
        ("desk", Days.SelectMany((days, i) => days.Select(_ => (object?)Desks[i])).ToArray()), ("pnl", Days.SelectMany(days => days).Select(v => (object?)v).ToArray()));

    /// <summary>The outline above each box and every day below it: ExChart.Engine's helper estimates the one and hands the others on.</summary>
    public static readonly ChartDefinition HalfYear = new(ChartAxis.Categories(Desks) with { Down = true },
        [ChartSeries.Boxes("pnl", "Daily P&L", Distribution.Of(Groups(Days), new DistributionRule { Outline = new OutlineRule(), Dots = true })) with { FormatCode = "#,##0" }]);

    /// <summary>The outline to both sides of its box, a violin: too many fills to draw one by one.</summary>
    public static readonly ChartDefinition Slippage = new(ChartAxis.Categories(Venues),
        [ChartSeries.Boxes("slippage", "Slippage", Distribution.Of(Groups(Fills), new DistributionRule { Outline = new OutlineRule { Widths = OutlineWidths.Shared } })) with { FormatCode = "0.0" }]);

    /// <summary>Every ticket at its own height over its box: seven tickets are seen to be seven.</summary>
    public static readonly ChartDefinition ByTicket = new(ChartAxis.Categories(Traders),
        [ChartSeries.Boxes("tickets", "P&L of a ticket", Distribution.Of(Groups(Tickets), new DistributionRule { Dots = true })) with { FormatCode = "#,##0.0" }]);

    private static IEnumerable<DistributionGroup> Groups(decimal[][] values) => values.Select((held, x) => new DistributionGroup(x, held.Select(v => (ChartValue?)v)));

    private static decimal[] Drawn(int count, Func<int, double> value) => [.. Enumerable.Range(0, count).Select(i => Math.Round((decimal)value(i), 1))];

    private static double Bell() => Math.Sqrt(-2 * Math.Log(Next())) * Math.Cos(2 * Math.PI * Next());

    private static Func<double> Seeded(long seed) => () => (seed = seed * 16807 % 2147483647) / 2147483647.0;
}
