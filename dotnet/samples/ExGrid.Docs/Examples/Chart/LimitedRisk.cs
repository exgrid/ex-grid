using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Two charts read against something: a desk's VaR against its limit and its own average, and a fund's months against the range they are meant to stay in.</summary>
public static class LimitedRisk
{
    private static readonly DateOnly Start = new(2026, 1, 2);

    private static readonly ChartSeries Var = ChartSeries.Of("var", "VaR", SeriesKind.Level, Days()) with
    {
        FormatCode = "0.0\"M\"", PointLabels = new PointLabels([LabelAt.Last, LabelAt.Highest]),
    };

    /// <summary>
    /// A weekday a point. The limit is far above most of the year and the axis reaches it all the same; the average is made by a
    /// helper, which the Notes name; and the days the model was being changed are a band across.
    /// </summary>
    public static readonly ChartDefinition Risk = new(ChartAxis.Dates("Day") with { FormatCode = "mmm yyyy" }, [Var])
    {
        ReferenceLines =
        [
            new("Limit") { At = 15, Tone = ReferenceTone.Negative },
            ReferenceLine.Mean(Var),
            new("New model") { Axis = ReferenceAxis.Positions, From = new DateOnly(2026, 6, 15).DayNumber, To = new DateOnly(2026, 7, 10).DayNumber },
        ],
    };

    private static readonly double[] Returns = [0.012, 0.018, -0.004, 0.009, 0.021, -0.011, 0.016, 0.007, 0.013, 0.019, 0.005, 0.014];

    /// <summary>A month a point: the range the fund aims at, the loss it may not pass, and zero, which each month is above or below.</summary>
    public static readonly ChartDefinition Months = new(
        ChartAxis.Categories(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]),
        [ChartSeries.Of("return", "Return", SeriesKind.Level, [.. Returns.Select((r, i) => new ChartPoint(i, ChartValue.Of(r)))]) with
        {
            FormatCode = "0.0%", Keys = new AppearanceKeys("return", Marker: "circle"),
        }])
    {
        ReferenceLines =
        [
            new("Target range") { From = 0.005m, To = 0.02m, Tone = ReferenceTone.Positive },
            new("Stop loss") { At = -0.02m, Tone = ReferenceTone.Negative },
            new("Break-even") { At = 0 },
        ],
    };

    // A walk that is the same each time the page is drawn, with a week in October that comes close to the limit.
    private static ChartPoint[] Days() =>
        [.. Enumerable.Range(0, 364).Select(d => Start.AddDays(d)).Where(d => d.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday)).Select(d =>
        {
            var t = d.DayNumber - Start.DayNumber;
            var spike = 5.2 * Math.Exp(-Math.Pow((t - 285) / 9.0, 2));
            return new ChartPoint(d.DayNumber, ChartValue.Of(Math.Round(8.4 + 1.3 * Math.Sin(t / 38.0) + 0.5 * Math.Sin(t / 5.3) + 0.35 * Math.Sin(t * 1.7) + spike, 2)));
        })];
}
