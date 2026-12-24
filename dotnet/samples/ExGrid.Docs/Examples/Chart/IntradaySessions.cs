using ExChart;
using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Twenty sessions of an invented index in rows of five minutes, 09:30 to 16:00: 1,560 rows, far more than a plot has candles for.</summary>
public static class IntradaySessions
{
    private static readonly DateTime[] Days =
        [.. Enumerable.Range(0, 26).Select(d => new DateTime(2026, 5, 18).AddDays(d)).Where(d => d.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday))];

    private static readonly PriceBar[] Rows = [.. MakeRows()];

    /// <summary>The chart, its nights and weekends left out. <paramref name="period"/> is null for the finest that fits.</summary>
    public static ChartDefinition Chart(CandlePeriod? period) => new(ChartAxis.Dates("Time") with { Packed = true },
        [ChartSeries.Candles("index", "Index", Rows) with { FormatCode = "#,##0.00", MergeTo = period }]);

    /// <summary>The range that shows the last <paramref name="days"/> sessions, or null for all of them.</summary>
    public static ChartRange? Last(int days) => days >= Days.Length ? null : new(ChartAxis.PositionOf(Days[^days]), null);

    // A random walk from a seed, so the figures are the same each time the page is drawn.
    private static IEnumerable<PriceBar> MakeRows()
    {
        var random = new Random(20260518);
        double Step(double size) => size * (random.NextDouble() + random.NextDouble() + random.NextDouble() - 1.5);
        var last = 5380.0;
        foreach (var day in Days)
        {
            last += Step(30); // The night moved it.
            for (var i = 0; i < 78; i++)
            {
                // Trading is busiest after the open and before the close.
                var busy = 1 + 1.6 * Math.Pow((i - 39) / 39.0, 2);
                var open = last;
                var close = open + Step(7 * busy) + 0.15;
                yield return new(ChartAxis.PositionOf(day.AddMinutes(570 + 5 * i)), Price(open),
                    Price(Math.Max(open, close) + 2.5 * busy * random.NextDouble()), Price(Math.Min(open, close) - 2.5 * busy * random.NextDouble()),
                    Price(close), ChartValue.Of(Math.Round(9_000 * busy * (0.7 + 0.6 * random.NextDouble()))));
                last = close;
            }
        }
    }

    private static ChartValue Price(double value) => ChartValue.Of(Math.Round(value, 2));
}
