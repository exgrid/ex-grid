using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Values far from the others: what a bank has at risk with each counterparty, a clearing house among them, and a repo rate that jumped on one day. Invented.</summary>
public static class FarValues
{
    private static readonly (string Name, decimal Exposure)[] Counterparties =
    [
        ("Northern", 42), ("Harbour", 35), ("Meridian", 28), ("Alpine", 47), ("Lakeside", 21), ("Orchard", 33),
        ("Summit", 25), ("Granite", 39), ("Willow", 31), ("Falcon", 26), ("Clearing house", 9_000),
    ];

    /// <summary>The chart finds the stretch to leave out, and finds it again when a series is hidden or a value comes.</summary>
    public static readonly ChartDefinition Exposure = new(ChartAxis.Categories([.. Counterparties.Select(c => c.Name)], "Counterparty"),
    [
        new ChartSeries
        {
            Id = "exposure", Name = "Exposure", Kind = SeriesKind.Amount, FormatCode = "#,##0",
            Points = [.. Counterparties.Select((c, i) => new ChartPoint(i, c.Exposure))],
            PointLabels = new([LabelAt.All]),
        },
    ])
    {
        AxisBreaks = [new AxisBreak()],
    };

    /// <summary>The same exposures as a query answers them, for a Chart Spec.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(
        ("counterparty", Counterparties.Select(c => c.Name).ToArray()),
        ("exposure", Counterparties.Select(c => c.Exposure).ToArray()));

    /// <summary>Where the ends are known, the definition writes them. The day the rate jumped is the last of the quarter.</summary>
    public static readonly ChartDefinition RepoRate = new(ChartAxis.Dates("Date"),
    [
        new ChartSeries
        {
            Id = "repo", Name = "Overnight repo", Kind = SeriesKind.Level, FormatCode = "0.00%", FromZero = false,
            Points =
            [
                .. new[]
                {
                    0.0431m, 0.0430m, 0.0432m, 0.0433m, 0.0431m, 0.0430m, 0.0429m, 0.0431m, 0.0434m, 0.0436m, 0.0433m,
                    0.0432m, 0.0431m, 0.0433m, 0.0435m, 0.0437m, 0.0439m, 0.0442m, 0.0448m, 0.0925m, 0.0451m, 0.0440m,
                    0.0436m, 0.0434m, 0.0433m, 0.0431m, 0.0432m, 0.0430m, 0.0431m, 0.0433m,
                }.Zip(Weekdays(new DateOnly(2026, 9, 3)), (rate, day) => new ChartPoint(ChartAxis.PositionOf(day), rate)),
            ],
        },
    ])
    {
        AxisBreaks = [new AxisBreak { From = 0.0455m, To = 0.092m }],
    };

    private static IEnumerable<DateOnly> Weekdays(DateOnly from) =>
        Enumerable.Range(0, 60).Select(from.AddDays).Where(day => day.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday));
}
