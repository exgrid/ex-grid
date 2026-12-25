using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Why a quarter's settlements failed, and the exposure to each counterparty: names ranked by the page, with ExChart.Engine's helpers.</summary>
public static class SettlementFails
{
    /// <summary>The quarter's failed settlements by cause, in the order the operations desk files them.</summary>
    public static readonly IReadOnlyList<(string Cause, int Fails)> Causes =
    [
        ("Wrong account", 61), ("Late confirmation", 148), ("Wrong amount", 34), ("Missing SSI", 212), ("Rejected by CSD", 27), ("No stock", 95),
        ("Holiday mismatch", 9), ("Wrong currency", 14), ("Duplicate", 6), ("Limit breached", 11), ("Wrong ISIN", 18), ("System outage", 3),
    ];

    /// <summary>The exposure to each counterparty, in USD millions: what its swaps come to, and its options.</summary>
    public static readonly IReadOnlyList<(string Counterparty, decimal Swaps, decimal Options)> Exposures =
    [
        ("Alder Bank", 18.2m, 4.1m), ("Birch Capital", 42.7m, 0m), ("Cedar Life", 6.3m, 1.2m), ("Dogwood Fund", 11.9m, 27.4m), ("Elm Securities", 63.5m, 12.8m),
        ("Fir Pension", 9.4m, 0.6m), ("Gorse Trading", 3.1m, 5.5m), ("Hazel Bank", 30.6m, 22.3m), ("Ivy Partners", 2.2m, 1.9m), ("Juniper Re", 14.8m, 3.3m),
        ("Kapok Credit", 7.7m, 0m), ("Larch Asset", 25.1m, 8.6m), ("Maple Trust", 1.4m, 0.9m), ("Nutmeg Oil", 4.6m, 2.7m),
    ];

    /// <summary>The causes as a table an AI may name: a row a cause.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(
        ("cause", Causes.Select(c => (object?)c.Cause).ToArray()),
        ("fails", Causes.Select(c => (object?)c.Fails).ToArray()));

    /// <summary>The exposures as a query would answer them, a row a counterparty and product, and none where a counterparty has no such trade.</summary>
    public static readonly IChartData ExposureTable = MakeExposureTable();

    /// <summary>The causes from the most frequent down, every one or the first few, and which of <see cref="Causes"/> each is.</summary>
    public static Ranking Ranked(int? most) => Ranking.Of(Causes.Select(c => c.Cause), Causes.Select(c => (ChartValue?)c.Fails), most);

    /// <summary>A Pareto chart: the causes ranked as bars, how much of all the fails they come to so far as a line, and where that is 80%.</summary>
    public static ChartDefinition Pareto(Ranking ranking) => new(ChartAxis.Categories(ranking.Names, "Cause"),
    [
        ChartSeries.Of("fails", "Fails", SeriesKind.Amount, ranking.Points),
        ChartSeries.Of("reached", "Cumulative share", SeriesKind.Level, ranking.Cumulative.Points) with { Axis = AxisSide.Right, FormatCode = "0.0%" },
    ], [ranking.Note, ranking.Cumulative.Note])
    {
        ReferenceLines = [new("Vital few") { At = 0.8, Axis = ReferenceAxis.Right }],
    };

    /// <summary>The eight largest exposures: ranked by what the two products come to, and each product's own values put in that order.</summary>
    public static readonly ChartDefinition Largest = LargestExposures();

    private static IChartData MakeExposureTable()
    {
        var rows = Exposures.SelectMany(e => new[] { (e.Counterparty, Product: "Swaps", Usd: e.Swaps), (e.Counterparty, Product: "Options", Usd: e.Options) }).Where(r => r.Usd != 0).ToArray();
        return global::ExChart.Engine.ChartData.Of(
            ("counterparty", rows.Select(r => (object?)r.Counterparty).ToArray()),
            ("product", rows.Select(r => (object?)r.Product).ToArray()),
            ("usdm", rows.Select(r => (object?)r.Usd).ToArray()));
    }

    private static ChartDefinition LargestExposures()
    {
        var ranking = Ranking.Of(Exposures.Select(e => e.Counterparty), Exposures.Select(e => (ChartValue?)(e.Swaps + e.Options)), most: 8);
        ChartSeries Product(string name, Func<(string, decimal Swaps, decimal Options), decimal> value) =>
            ChartSeries.Of(name, name, SeriesKind.Amount, ranking.Order.Select((row, at) => new ChartPoint(at, value(Exposures[row])))) with { Stack = "Exposure", FormatCode = "#,##0.0" };

        return new(ChartAxis.Categories(ranking.Names) with { Down = true }, [Product("Swaps", e => e.Swaps), Product("Options", e => e.Options)], [ranking.Note]) { StackLabels = new([LabelAt.All]) };
    }
}
