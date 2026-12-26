using ExChart;
using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Two things that go from one place to another: a bank's year, from what it earned to what it kept, and a month's deals, from the region they came from to the desk that holds them.</summary>
public static class MoneyFlows
{
    /// <summary>A line of the year's statement: what it is of, where the money comes from and where it goes, in millions of USD.</summary>
    public sealed record Line(string Group, string From, string To, decimal Amount)
    {
        /// <summary>What the line is known by.</summary>
        public string Id => $"{From} → {To}";
    }

    /// <summary>A deal of the month, with its notional in millions of USD.</summary>
    public sealed record Deal(string Region, string Product, string Desk, decimal Notional);

    /// <summary>The year's statement.</summary>
    public static readonly Line[] Year =
    [
        new("Income", "Net interest", "Revenue", 4200m), new("Income", "Fees", "Revenue", 2600m), new("Income", "Trading", "Revenue", 1900m),
        new("Costs", "Revenue", "Operating costs", 5100m), new("Costs", "Revenue", "Credit losses", 600m),
        new("Costs", "Operating costs", "Staff", 2900m), new("Costs", "Operating costs", "Technology", 1300m), new("Costs", "Operating costs", "Premises", 500m), new("Costs", "Operating costs", "Other", 400m),
        new("Profit", "Revenue", "Profit before tax", 3000m), new("Costs", "Profit before tax", "Tax", 750m), new("Profit", "Profit before tax", "Net profit", 2250m),
        new("Profit", "Net profit", "Dividends", 900m), new("Profit", "Net profit", "Retained", 1350m),
    ];

    /// <summary>The month's deals.</summary>
    public static readonly Deal[] Deals =
    [
        new("Japan", "Swaps", "Rates", 420m), new("Japan", "Swaps", "Rates", 260m), new("Japan", "Bonds", "Rates", 310m), new("Japan", "Bonds", "Treasury", 180m), new("Japan", "Forwards", "FX", 240m),
        new("Japan", "Forwards", "FX", 90m), new("Japan", "Options", "Equities", 75m),
        new("Europe", "Swaps", "Rates", 350m), new("Europe", "Bonds", "Credit", 220m), new("Europe", "Bonds", "Rates", 140m), new("Europe", "Default swaps", "Credit", 260m), new("Europe", "Forwards", "FX", 130m),
        new("Europe", "Options", "FX", 60m),
        new("United States", "Swaps", "Rates", 510m), new("United States", "Bonds", "Credit", 330m), new("United States", "Bonds", "Treasury", 270m), new("United States", "Default swaps", "Credit", 190m),
        new("United States", "Options", "Equities", 280m), new("United States", "Options", "Rates", 110m),
        new("Asia", "Forwards", "FX", 210m), new("Asia", "Bonds", "Credit", 120m), new("Asia", "Swaps", "Rates", 95m), new("Asia", "Options", "FX", 85m),
    ];

    /// <summary>The deals as a query gives them, a row a deal.</summary>
    public static readonly IChartData DealTable = global::ExChart.Engine.ChartData.Of(
        ("region", Of(d => d.Region)), ("product", Of(d => d.Product)), ("desk", Of(d => d.Desk)), ("notional", Of(d => d.Notional)));

    private static object?[] Of(Func<Deal, object?> value) => [.. Deals.Select(value)];

    /// <summary>The year: every name in it a bar, and a series for what each line is of.</summary>
    public static ChartDefinition YearChart() => new(
        ChartAxis.Categories([.. Year.SelectMany(l => new[] { l.From, l.To }).Distinct()]),
        [.. Year.GroupBy(l => l.Group).Select(g => ChartSeries.Between(g.Key, g.Key, g.Select(l => new ChartFlow(l.From, l.To, l.Amount, l.Id))) with { FormatCode = "#,##0" })])
    {
        Flows = new FlowDrawing { Title = "USD m" },
    };

    /// <summary>The deals: a column for each step, and a series for each region all the way, so that its colour is followed to the desks.</summary>
    public static ChartDefinition DealChart()
    {
        (string Name, string[] Names)[] columns = [("Region", Names(d => d.Region)), ("Product", Names(d => d.Product)), ("Desk", Names(d => d.Desk))];
        return new ChartDefinition(
            ChartAxis.Categories([.. columns.SelectMany(c => c.Names)]) with { Groups = [.. columns.SelectMany(c => c.Names.Select(_ => (IReadOnlyList<string>)[c.Name]))] },
            [.. Deals.GroupBy(d => d.Region).Select(region => ChartSeries.Between(region.Key, region.Key,
                [
                    .. region.GroupBy(d => d.Product).Select(p => Summed(region.Key, p.Key, p)),
                    .. region.GroupBy(d => (d.Product, d.Desk)).Select(p => Summed(p.Key.Product, p.Key.Desk, p)),
                ]) with { FormatCode = "#,##0" })])
        {
            Flows = new FlowDrawing { Title = "Notional, USD m" },
        };

        static string[] Names(Func<Deal, string> name) => [.. Deals.Select(name).Distinct()];

        static ChartFlow Summed(string from, string to, IEnumerable<Deal> deals) => new(from, to, deals.Sum(d => d.Notional), KeyOf(deals.First().Region, from, to));
    }

    // What a flow of the deals is known by: the bands of two regions run between the same two names, and those of one have the same deals in two columns.
    private static string KeyOf(string region, string from, string to) => $"{region}: {from} → {to}";

    private static bool RunsThrough(Deal deal, string key) => key == KeyOf(deal.Region, deal.Region, deal.Product) || key == KeyOf(deal.Region, deal.Product, deal.Desk);

    /// <summary>What is said of the flows chosen: the lines of the statement, or the deals that run through them.</summary>
    public static string Say(ChartSelection selection, bool ofDeals)
    {
        var rows = selection.Points.Select(p => p.Row).OfType<string>().ToList();
        if (rows.Count == 0)
            return "Click a band to choose it, or a bar to choose all that meets it.";
        if (!ofDeals)
            return $"{rows.Count} of {Year.Length} lines: {string.Join(", ", Year.Where(l => rows.Contains(l.Id)).Select(l => $"{l.Id} {l.Amount:#,##0}"))}.";
        var deals = Deals.Where(d => rows.Any(key => RunsThrough(d, key))).ToList();
        return $"{deals.Count} of {Deals.Length} deals run through what is chosen, {deals.Sum(d => d.Notional):#,##0} USD m in all.";
    }
}
