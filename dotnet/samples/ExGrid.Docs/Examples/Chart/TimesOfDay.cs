using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Two charts whose positions have a time: a night of order latency on calendar time, and three sessions of candles packed together.</summary>
public static class TimesOfDay
{
    /// <summary>
    /// A figure every five minutes from one evening to the next morning. <c>ChartAxis.PositionOf</c> of a <c>DateTime</c> is the position;
    /// nothing else says that this axis has times. The release and the failover stand at their minute.
    /// </summary>
    public static readonly ChartDefinition Night = new(ChartAxis.Dates("Time"),
        [ChartSeries.Of("latency", "Order latency", SeriesKind.Level, [.. Enumerable.Range(0, 181).Select(Latency)]) with { FormatCode = "0.0\" ms\"" }])
    {
        ReferenceLines = [new("Alert") { At = 40, Tone = ReferenceTone.Negative }],
        EventMarks =
        [
            new(At(10, 22, 10), "Release 2.4") { Text = "The pricing service, one region at a time." },
            new(At(11, 2, 35), "Failover") { Tone = ReferenceTone.Negative, Text = "The primary gateway stopped answering. The second one took over after 25 minutes." },
            new(At(11, 6, 0), "Batch done") { Tone = ReferenceTone.Positive },
        ],
    };

    /// <summary>A candle a quarter of an hour, 09:30 to 16:00, on Thursday, Friday and Monday: packed, so no night and no weekend is drawn.</summary>
    public static readonly ChartDefinition Sessions = new(ChartAxis.Dates("Time") with { Packed = true },
        [ChartSeries.Candles("index", "Index", Quarters()) with { FormatCode = "#,##0.00" }])
    {
        EventMarks = [new(At(12, 14, 0), "Rate held") { Text = "At 3.25%, as expected." }],
    };

    private static double At(int day, int hour, int minute) => ChartAxis.PositionOf(new DateTime(2026, 6, day, hour, minute, 0));

    // Figures that are the same each time the page is drawn.
    private static ChartPoint Latency(int step)
    {
        var at = new DateTime(2026, 6, 10, 18, 0, 0).AddMinutes(5 * step);
        var calm = 14 + 3 * Math.Sin(step / 17.0) + 1.6 * Math.Sin(step * 1.9);
        var release = step is >= 50 and < 62 ? 11 : 0;
        var failover = step is >= 103 and < 109 ? 38 - 3 * (step - 103) : 0;
        return new(ChartAxis.PositionOf(at), ChartValue.Of(Math.Round(calm + release + failover, 1)));
    }

    private static PriceBar[] Quarters()
    {
        var bars = new List<PriceBar>();
        var last = 5412.0;
        foreach (var day in new[] { 11, 12, 15 })
        {
            last += day == 15 ? -22 : 9; // The night moved it.
            for (var i = 0; i < 26; i++)
            {
                var step = bars.Count;
                var open = last;
                var close = open + 6 * Math.Sin(step / 6.0) + 5 * Math.Sin(step * 2.3) + (day == 12 && i == 18 ? 21 : 0);
                var reach = 3 + 2 * Math.Abs(Math.Sin(step * 1.1));
                bars.Add(new(ChartAxis.PositionOf(new DateTime(2026, 6, day, 9, 30, 0).AddMinutes(15 * i)),
                    Price(open), Price(Math.Max(open, close) + reach), Price(Math.Min(open, close) - reach), Price(close), null));
                last = close;
            }
        }
        return [.. bars];
    }

    private static ChartValue Price(double value) => ChartValue.Of(Math.Round(value, 2));
}
