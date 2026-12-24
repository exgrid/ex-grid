using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Balances at each month's end, whose sum is a figure of its own: what a book is made of, as areas on one another.</summary>
public static class StackedBalances
{
    private static readonly string[] Segments = ["Retail", "Corporate", "Institutional", "Public sector"];

    // USD bn at each month's end from January 2025, a row a segment.
    private static readonly decimal[][] Deposits =
    [
        [41.2m, 41.5m, 42.1m, 42.0m, 42.6m, 43.4m, 43.9m, 44.1m, 44.8m, 45.2m, 45.1m, 46.0m, 46.3m, 46.9m, 47.2m, 47.8m, 48.5m, 48.3m, 49.0m, 49.6m],
        [28.4m, 27.9m, 29.3m, 30.1m, 29.6m, 31.2m, 30.8m, 30.2m, 32.5m, 33.0m, 32.1m, 34.4m, 33.2m, 33.0m, 34.9m, 35.6m, 35.1m, 36.8m, 36.2m, 36.9m],
        [18.0m, 21.3m, 19.2m, 16.5m, 17.9m, 14.8m, 12.1m, 13.6m, 11.9m, 14.2m, 17.7m, 15.0m, 16.8m, 19.4m, 21.1m, 18.6m, 20.2m, 22.9m, 21.4m, 23.0m],
        [6.1m, 6.0m, 6.4m, 6.2m, 6.3m, 6.1m, 6.6m, 6.5m, 6.4m, 6.7m, 6.6m, 6.9m, 6.8m, 6.7m, 7.0m, 7.1m, 7.0m, 7.2m, 7.1m, 7.3m],
    ];

    /// <summary>Each segment's deposits on the ones before it, named at the plot's right, with what they come to over the last month and the highest.</summary>
    public static readonly ChartDefinition BySegment = new(ChartAxis.Dates("Month end") with { FormatCode = "mmm yyyy" },
        [.. Segments.Select((name, i) => Area(name, "Deposits", [.. Deposits[i]]) with { PointLabels = new([LabelAt.Last]) { Text = [LabelText.Series, LabelText.Value] } })])
    {
        StackLabels = new([LabelAt.Last]) { Text = [LabelText.Series, LabelText.Value] },
    };

    /// <summary>The same deposits, each segment as its share of the month's total: the highest edge is always 100%.</summary>
    public static readonly ChartDefinition MixBySegment = new(BySegment.Axis, [.. BySegment.Series.Select(s => s with { Share = true })]);

    /// <summary>Net positions, long and short: each side of zero holds its own, and the line across them is the book's.</summary>
    public static readonly ChartDefinition Net = new(ChartAxis.Dates("Month end") with { FormatCode = "mmm yyyy" },
    [
        Area("Rates", "Book", [12.0m, 14.5m, 9.1m, 6.4m, 8.8m, 11.2m, 13.9m, 12.4m, 10.6m, 9.8m, 12.7m, 15.1m]),
        Area("Credit", "Book", [5.2m, 3.1m, -4.6m, -7.9m, -6.2m, -2.4m, 2.8m, 4.9m, 6.3m, 5.7m, 4.2m, 3.6m]),
        Area("Hedges", "Book", [-8.1m, -9.0m, -7.7m, -5.1m, -5.9m, -7.3m, -9.8m, -10.4m, -9.6m, -8.8m, -9.9m, -11.0m]),
    ]);

    /// <summary>One desk did not report in June: nobody knows what the stack came to, so it is not drawn there.</summary>
    public static readonly ChartDefinition Unreported = new(ChartAxis.Dates("Month end") with { FormatCode = "mmm yyyy" },
    [
        Area("London", "Exposure", [31.0m, 32.4m, 33.1m, 32.0m, 34.6m, 35.2m, 36.0m, 35.4m, 36.8m, 37.1m, 38.0m, 38.4m]),
        Area("Tokyo", "Exposure", [12.2m, 12.0m, 13.5m, 13.1m, 12.8m, null, 14.1m, 14.6m, 14.0m, 15.2m, 15.0m, 15.9m]),
        Area("New York", "Exposure", [22.6m, 23.9m, 22.1m, 24.4m, 25.0m, 25.7m, 24.8m, 26.1m, 27.3m, 26.6m, 27.0m, 28.2m]),
    ]);

    /// <summary>The deposits as a query answers them: a row a month and segment.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(
        ("month", Deposits.SelectMany(own => own.Select((_, i) => MonthEnd(i))).ToArray()),
        ("segment", Deposits.SelectMany((own, s) => own.Select(_ => Segments[s])).ToArray()),
        ("balance", Deposits.SelectMany(own => own).ToArray()));

    // Naming the Stack says that the series add up, which their numbers do not show.
    private static ChartSeries Area(string name, string stack, decimal?[] values) =>
        ChartSeries.Of(name, name, SeriesKind.Level, [.. values.Select((v, i) => new ChartPoint(MonthEnd(i).DayNumber, v is { } value ? ChartValue.Of(value) : null))]) with
        {
            Stack = stack, FormatCode = "0.0",
        };

    private static DateOnly MonthEnd(int month) => new DateOnly(2025, 1, 1).AddMonths(month + 1).AddDays(-1);
}
