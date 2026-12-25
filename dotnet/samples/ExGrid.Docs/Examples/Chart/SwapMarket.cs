using ExChart;
using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Who has sold swaps to whom, a row a deal, and the names in those deals with what each of them has outstanding.</summary>
public static class SwapMarket
{
    /// <summary>A counterparty, what it is, and its swaps outstanding in millions of USD.</summary>
    public sealed record Counterparty(string Name, string Type, decimal Outstanding);

    /// <summary>A swap one of them has sold to another.</summary>
    public sealed record Swap(string Seller, string Buyer, decimal Notional);

    /// <summary>The deals, a row a swap.</summary>
    public static readonly Swap[] Swaps =
    [
        new("Aldgate", "Bishopsgate", 420m), new("Aldgate", "Cornhill", 310m), new("Bishopsgate", "Cornhill", 260m), new("Cornhill", "Dowgate", 540m), new("Dowgate", "Aldgate", 150m),
        new("Aldgate", "Kingsway", 180m), new("Aldgate", "Lombard", 90m), new("Aldgate", "Moorgate", 240m), new("Aldgate", "Newgate", 60m), new("Bishopsgate", "Moorgate", 130m),
        new("Bishopsgate", "Ormond", 210m), new("Bishopsgate", "Poultry", 75m), new("Bishopsgate", "Savoy", 330m), new("Cornhill", "Queenhithe", 120m), new("Cornhill", "Ropemaker", 95m),
        new("Cornhill", "Savoy", 280m), new("Dowgate", "Temple", 370m), new("Dowgate", "Ropemaker", 45m), new("Dowgate", "Strand", 190m), new("Temple", "Cornhill", 85m),
        new("Eastcheap", "Farringdon", 65m), new("Eastcheap", "Gresham", 110m), new("Farringdon", "Gresham", 40m), new("Aldgate", "Kingsway", 55m), new("Dowgate", "Temple", 145m),
    ];

    private static readonly Dictionary<string, string[]> Types = new()
    {
        ["Banks"] = ["Aldgate", "Bishopsgate", "Cornhill", "Dowgate", "Eastcheap", "Farringdon", "Gresham"],
        ["Funds"] = ["Kingsway", "Lombard", "Moorgate", "Newgate", "Ormond", "Poultry", "Queenhithe", "Ropemaker"],
        ["Insurers"] = ["Savoy", "Strand", "Temple"],
    };

    /// <summary>The counterparties, each with the notional of every swap it has sold or bought.</summary>
    public static readonly Counterparty[] Counterparties =
        [.. Types.SelectMany(type => type.Value.Select(name => new Counterparty(name, type.Key, Swaps.Where(s => s.Seller == name || s.Buyer == name).Sum(s => s.Notional))))];

    /// <summary>The counterparties as a query gives them, a row a name.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(
        ("name", Of(Counterparties, c => c.Name)), ("type", Of(Counterparties, c => c.Type)), ("outstanding", Of(Counterparties, c => c.Outstanding)));

    /// <summary>The swaps as a query gives them, a row a deal.</summary>
    public static readonly IChartData SwapTable = global::ExChart.Engine.ChartData.Of(
        ("seller", Of(Swaps, s => s.Seller)), ("buyer", Of(Swaps, s => s.Buyer)), ("notional", Of(Swaps, s => s.Notional)));

    private static object?[] Of<T>(T[] rows, Func<T, object?> value) => [.. rows.Select(value)];

    /// <summary>The market: a dot for each name as large as what it has outstanding, and an Edge between two that have dealt, with an arrow to the buyer where the direction is asked for.</summary>
    public static ChartDefinition Chart(bool directed) => new(new ChartAxis { Values = AxisValues.Labels },
        [.. Counterparties.GroupBy(c => c.Type).Select(type => ChartSeries.Joined(type.Key, type.Key, type.Select(c => new ChartNode(c.Name, Value: c.Outstanding, Row: c.Name))) with { FormatCode = "#,##0" })])
    {
        Nodes = new NodeDrawing
        {
            As = NodeShape.Network, Title = "Swaps outstanding, USD m", Directed = directed,
            Edges = [.. Swaps.GroupBy(s => (s.Seller, s.Buyer)).Select(pair => new NodeEdge(pair.Key.Seller, pair.Key.Buyer, $"{pair.Sum(s => s.Notional):#,##0}"))],
        },
    };

    /// <summary>What is said of the names chosen: the swaps between them, or those of the one that is.</summary>
    public static string Say(ChartSelection selection)
    {
        var chosen = selection.Points.Select(p => p.Row).OfType<string>().ToHashSet();
        if (chosen.Count == 0)
            return "Click a name to see its swaps, or a line to see those between the two it joins.";
        var (swaps, whose) = chosen.Count == 1 ? (Swaps.Where(s => chosen.Contains(s.Seller) || chosen.Contains(s.Buyer)).ToList(), $"of {chosen.First()}")
            : (Swaps.Where(s => chosen.Contains(s.Seller) && chosen.Contains(s.Buyer)).ToList(), $"between {string.Join(", ", chosen)}");
        return $"{swaps.Count} of {Swaps.Length} swaps {whose}, {swaps.Sum(s => s.Notional):#,##0} USD m in all.";
    }
}
