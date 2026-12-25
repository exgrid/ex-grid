using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>What five desks had at risk at the end of each quarter, and in which currencies: invented, in thousands of dollars a basis point.</summary>
public static class BookByQuarter
{
    private static readonly string[] Desks = ["Rates", "Credit", "Inflation", "Repo", "Treasury"];
    private static readonly string[] Currencies = ["USD", "EUR", "JPY", "Other"];

    private static readonly Dictionary<string, (decimal[] ByDesk, decimal[] ByCurrency)> Book = new()
    {
        ["Q1 2026"] = ([62, 34, 18, 9, 41], [71, 48, 27, 18]),
        ["Q2 2026"] = ([48, 41, 26, 12, 37], [58, 61, 24, 21]),
        ["Q3 2026"] = ([55, 22, 37, 15, 58], [64, 40, 62, 21]),
    };

    /// <summary>The quarters there are, the first first.</summary>
    public static IReadOnlyList<string> Quarters { get; } = [.. Book.Keys];

    /// <summary>What each desk had at risk at the end of <paramref name="quarter"/>, against its limit.</summary>
    public static ChartDefinition ByDesk(string quarter) =>
        new(ChartAxis.Categories(Desks), [ChartSeries.Of("dv01", "DV01", SeriesKind.Amount, Book[quarter].ByDesk.Select((risk, i) => new ChartPoint(i, risk))) with { FormatCode = "0", PointLabels = new([LabelAt.All]) }])
        {
            ReferenceLines = [new ReferenceLine("Desk limit") { At = 60m }],
        };

    /// <summary>The same risk by currency, as shares of the whole.</summary>
    public static ChartDefinition ByCurrency(string quarter) =>
        new(ChartAxis.Categories([quarter]), [.. Currencies.Select((currency, i) => ChartSeries.Of(currency, currency, SeriesKind.Amount, [new ChartPoint(0, Book[quarter].ByCurrency[i])]) with
        {
            Stack = "DV01", Share = true, FormatCode = "0", PointLabels = new([LabelAt.All]),
        })])
        {
            Round = RoundShape.Donut,
            StackLabels = new([LabelAt.All]),
        };
}
