using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>How a year of daily P&amp;L is spread, and the size of a month's trades: values counted in bins by the page, with ExChart.Engine's helper.</summary>
public static class PnlSpread
{
    /// <summary>The desks' P&amp;L on each of 252 business days, in USD.</summary>
    public static readonly IReadOnlyList<(string Desk, decimal Pnl)> Days = MakeDays();

    /// <summary>A month's trades: the product and the notional, in USD millions.</summary>
    public static readonly IReadOnlyList<(string Product, decimal Notional)> Trades = MakeTrades();

    /// <summary>The desks' days as a table an AI may name: a row a desk and day.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(
        ("desk", Days.Select(d => (object?)d.Desk).ToArray()),
        ("pnl", Days.Select(d => (object?)d.Pnl).ToArray()));

    /// <summary>
    /// The year's days in the bins the width makes, or in the ones the values ask for: over them how many a normal distribution of the same mean
    /// and spread would put in each, and the third worst day, which is the Value at Risk at 99% read off the year itself.
    /// </summary>
    public static ChartDefinition Year(double? width)
    {
        var pnl = Days.Chunk(2).Select(day => day.Sum(d => d.Pnl)).ToArray();
        var bins = Bins.Of(pnl.Select(v => (ChartValue?)v), width);
        var days = bins.Count(pnl.Select(v => (ChartValue?)v));
        var mean = (double)pnl.Average();
        var spread = Math.Sqrt(pnl.Average(v => Math.Pow((double)v - mean, 2)));
        ChartValue Normal(double x) => Math.Round(pnl.Length * bins.Width / (spread * Math.Sqrt(2 * Math.PI)) * Math.Exp(-Math.Pow((x - mean) / spread, 2) / 2), 1);

        return new(ChartAxis.Numbers("Daily P&L, USD") with { BinWidth = bins.Width, FormatCode = "#,##0" },
        [
            ChartSeries.Of("days", "Days", SeriesKind.Amount, days),
            ChartSeries.Of("normal", "Normal distribution", SeriesKind.Level, days.Select(d => new ChartPoint(d.X, Normal(d.X)))) with { Interpolated = true },
        ], [bins.Note])
        {
            ReferenceLines = [new("VaR 99%") { Axis = ReferenceAxis.Positions, At = pnl.Order().ElementAt(2), Tone = ReferenceTone.Negative, Method = "the third worst day of 252" }],
        };
    }

    /// <summary>The month's trades by size, each product's counted in the bins made of all of them, so that they stand on one another.</summary>
    public static readonly ChartDefinition Sizes = BySize();

    private static ChartDefinition BySize()
    {
        var bins = Bins.Of(Trades.Select(t => (ChartValue?)t.Notional), count: 20);
        return new(ChartAxis.Numbers("Notional, USD m") with { BinWidth = bins.Width },
            [.. Trades.GroupBy(t => t.Product).Select(g => ChartSeries.Of(g.Key, g.Key, SeriesKind.Amount, bins.Count(g.Select(t => (ChartValue?)t.Notional))) with { Stack = "Trades" })],
            [bins.Note]);
    }

    // Two desks a day, the second quieter, and one day in 21 three times as wild: more days far out than a normal distribution has.
    private static List<(string, decimal)> MakeDays()
    {
        var next = Seeded(11);
        return [.. Enumerable.Range(0, 252).SelectMany(day =>
        {
            var wild = day % 21 == 8 ? 3 : 1;
            return new[] { ("Rates", Math.Round((decimal)(2_600 + 14_000 * wild * Bell(next)))), ("Credit", Math.Round((decimal)(900 + 8_000 * wild * Bell(next)))) };
        })];
    }

    private static List<(string, decimal)> MakeTrades()
    {
        var next = Seeded(5);
        return [.. Enumerable.Range(0, 420).Select(i =>
        {
            var (product, middle) = (i % 7) switch { < 4 => ("Swaps", 18), < 6 => ("Forwards", 9), _ => ("Options", 30) };
            return (product, Math.Round((decimal)Math.Min(95, middle * Math.Exp(0.55 * Bell(next))), 1));
        })];
    }

    private static double Bell(Func<double> next) => Math.Sqrt(-2 * Math.Log(next())) * Math.Cos(2 * Math.PI * next());

    // The same numbers on every machine and every run.
    private static Func<double> Seeded(long seed) => () => (seed = seed * 16807 % 2147483647) / 2147483647.0;
}
