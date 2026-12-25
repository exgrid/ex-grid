using ExChart;
using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>What stands around a middle: ratings, which are compared by their shape, and hours, whose last is followed by the first.</summary>
public static class FundRatings
{
    private static readonly string[] Criteria = ["Return", "Risk control", "Liquidity", "Cost", "Governance", "Track record"];

    // Out of five. Nordic Credit is too young to be rated on its record.
    private static readonly (string Fund, decimal?[] Scores)[] Funds =
    [
        ("Global Equity", [4.5m, 2.5m, 4.0m, 3.0m, 3.5m, 4.0m]),
        ("Nordic Credit", [2.5m, 4.5m, 2.0m, 4.0m, 4.5m, null]),
        ("Macro", [3.5m, 3.0m, 4.5m, 1.5m, 3.0m, 2.5m]),
    ];

    private static readonly int[] Electronic = [120, 90, 60, 70, 110, 220, 440, 860, 1_620, 1_480, 1_260, 1_040, 890, 1_140, 1_460, 1_790, 1_650, 1_060, 640, 470, 400, 320, 250, 180];
    private static readonly int[] Voice = [0, 0, 0, 0, 0, 20, 80, 320, 730, 620, 480, 380, 270, 390, 560, 690, 610, 320, 120, 50, 30, 20, 10, 0];

    /// <summary>The ratings, a row a fund and criterion.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(
        ("fund", Funds.SelectMany(f => f.Scores.Select(object? (_) => f.Fund)).ToArray()),
        ("criterion", Funds.SelectMany(_ => Criteria).Select(object? (c) => c).ToArray()),
        ("score", Funds.SelectMany(f => f.Scores).Select(object? (score) => score).ToArray()));

    /// <summary>Three funds by six ratings, each a shape on one scale to five, with what is asked of every one of them as a ring.</summary>
    public static ChartDefinition Shapes(bool fill) => new(ChartAxis.Categories(Criteria),
        [.. Funds.Select(f => ChartSeries.Of(f.Fund, f.Fund, SeriesKind.Level, [.. f.Scores.Select((score, x) => new ChartPoint(x, score) { Row = $"{f.Fund}, {Criteria[x]}" })]) with { FormatCode = "0.0" })])
    {
        Polar = new PolarDrawing { To = 5, Fill = fill },
        ReferenceLines = [new("Asked of every fund") { At = 2, Tone = ReferenceTone.Negative }],
    };

    /// <summary>The orders of each hour of a day, those by voice on top of those that came electronically.</summary>
    public static readonly ChartDefinition Hours = new(ChartAxis.Categories([.. Enumerable.Range(0, 24).Select(hour => $"{hour:00}:00")]), [Orders("Electronic", Electronic), Orders("Voice", Voice)])
    {
        Polar = new PolarDrawing(),
    };

    private static ChartSeries Orders(string way, int[] counts) =>
        ChartSeries.Of(way, way, SeriesKind.Amount, [.. counts.Select((count, hour) => new ChartPoint(hour, count))]) with { Stack = "Orders", FormatCode = "#,##0" };

    /// <summary>What is said of the ratings chosen: how each stands beside the same rating of the other funds.</summary>
    public static string Say(ChartSelection selection)
    {
        var chosen = Funds.SelectMany(f => Criteria.Select((criterion, x) => (f.Fund, Criterion: criterion, X: x, Score: f.Scores[x])))
            .Where(r => selection.Points.Any(p => $"{r.Fund}, {r.Criterion}".Equals(p.Row))).ToList();
        return chosen.Count == 0 ? "Click a rating to see how it stands beside the other funds'." : string.Join(" ", chosen.Select(r => $"{r.Fund} has {r.Score:0.0} for {r.Criterion.ToLowerInvariant()}, {Place(r.X, r.Score)}."));
    }

    private static string Place(int criterion, decimal? score)
    {
        var rated = Funds.Select(f => f.Scores[criterion]).OfType<decimal>().ToList();
        var above = rated.Count(other => other > score);
        return above == 0 ? $"the highest of {rated.Count}" : above == rated.Count - 1 ? $"the lowest of {rated.Count}" : $"with {above} above it";
    }
}
