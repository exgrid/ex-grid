using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Levels that change on a day and stay as they are until the next: an invented central bank's rate, and a company's credit lines.</summary>
public static class StandingRates
{
    /// <summary>The policy rate holds until the next decision; the yield is looked at once a month, so its points are joined.</summary>
    public static readonly ChartDefinition RateAndYield = new(ChartAxis.Dates("Date"),
    [
        new ChartSeries
        {
            Id = "rate", Name = "Policy rate", Kind = SeriesKind.Level, Held = StepSide.Following, FormatCode = "0.00%",
            Points =
            [
                On(2025, 1, 2, 0.0450m), On(2025, 3, 20, 0.0425m), On(2025, 6, 19, 0.0400m), On(2025, 9, 18, 0.0375m),
                On(2025, 10, 30, 0.0350m), On(2026, 3, 19, 0.0325m), On(2026, 6, 11, 0.0300m), On(2026, 9, 17, 0.0275m),
                // The page knows that the rate still stood when the month ended, so it says so. The chart holds nothing past the last point.
                On(2026, 9, 30, 0.0275m),
            ],
        },
        new ChartSeries
        {
            Id = "yield", Name = "Two-year yield", Kind = SeriesKind.Level, FormatCode = "0.00%",
            Points =
            [
                .. new[]
                {
                    0.0431m, 0.0424m, 0.0418m, 0.0397m, 0.0389m, 0.0392m, 0.0378m, 0.0365m, 0.0361m, 0.0349m, 0.0346m,
                    0.0341m, 0.0338m, 0.0329m, 0.0322m, 0.0315m, 0.0309m, 0.0296m, 0.0291m, 0.0284m, 0.0270m,
                }.Select((y, i) => new ChartPoint(ChartAxis.PositionOf(new DateOnly(2025, 2, 1).AddMonths(i).AddDays(-1)), y)),
            ],
        },
    ]);

    /// <summary>What each bank has agreed to lend, USD m: every line changes on days of its own, and the total holds between them all.</summary>
    public static readonly ChartDefinition CreditLines = new(ChartAxis.Dates("Date"),
    [
        Line("Northern", On(2025, 1, 2, 250), On(2025, 7, 1, 300), On(2026, 4, 1, 220), On(2026, 9, 30, 220)),
        Line("Harbour", On(2025, 1, 2, 180), On(2025, 11, 14, 90), On(2026, 9, 30, 90)),
        Line("Meridian", On(2025, 1, 2, 0), On(2025, 5, 12, 120), On(2026, 2, 2, 200), On(2026, 9, 30, 200)),
    ])
    {
        StackLabels = new([LabelAt.Last]) { Text = [LabelText.Series, LabelText.Value] },
    };

    private static ChartSeries Line(string bank, params ChartPoint[] points) => new()
    {
        Id = bank, Name = bank, Kind = SeriesKind.Level, Stack = "Lines", Held = StepSide.Following, FormatCode = "#,##0", Points = [.. points],
        PointLabels = new([LabelAt.Last]) { Text = [LabelText.Series, LabelText.Value] },
    };

    private static ChartPoint On(int year, int month, int day, decimal value) => new(ChartAxis.PositionOf(new DateOnly(year, month, day)), value);
}
