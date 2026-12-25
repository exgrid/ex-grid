using ExChart;
using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>What the branches of a bank have lent one another over the turn of the month, a row a loan: loans run both ways between most of them, and some stay within a branch.</summary>
public static class BranchLending
{
    /// <summary>A loan from one branch to another, in millions of USD.</summary>
    public sealed record Loan(string Lender, string Borrower, decimal Amount);

    /// <summary>The loans outstanding.</summary>
    public static readonly Loan[] Loans =
    [
        new("Tokyo", "London", 640m), new("Tokyo", "London", 210m), new("Tokyo", "New York", 980m), new("Tokyo", "Singapore", 450m), new("Tokyo", "Hong Kong", 320m), new("Tokyo", "Tokyo", 180m),
        new("London", "Tokyo", 150m), new("London", "New York", 420m), new("London", "New York", 260m), new("London", "Frankfurt", 540m), new("London", "Singapore", 130m),
        new("New York", "London", 710m), new("New York", "Tokyo", 240m), new("New York", "Frankfurt", 190m), new("New York", "New York", 260m),
        new("Frankfurt", "London", 380m), new("Frankfurt", "London", 170m), new("Frankfurt", "New York", 110m),
        new("Singapore", "Hong Kong", 290m), new("Singapore", "Tokyo", 160m), new("Singapore", "London", 90m),
        new("Hong Kong", "Singapore", 350m), new("Hong Kong", "Tokyo", 120m), new("Hong Kong", "New York", 140m),
    ];

    /// <summary>The loans as a query gives them, a row a loan.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(
        ("lender", Of(l => l.Lender)), ("borrower", Of(l => l.Borrower)), ("amount", Of(l => l.Amount)));

    private static object?[] Of(Func<Loan, object?> value) => [.. Loans.Select(value)];

    /// <summary>The branches around a ring, and a series for each that lends: its loans to one borrower are one flow.</summary>
    public static ChartDefinition Chart() => new(
        ChartAxis.Categories([.. Loans.Select(l => l.Lender).Distinct()]),
        [.. Loans.GroupBy(l => l.Lender).Select(lender => ChartSeries.Between(lender.Key, lender.Key,
            [.. lender.GroupBy(l => l.Borrower).Select(to => new ChartFlow(lender.Key, to.Key, to.Sum(l => l.Amount), KeyOf(lender.Key, to.Key)))]) with { FormatCode = "#,##0" })])
    {
        Flows = new FlowDrawing { As = FlowShape.Chord, Title = "Lent, USD m" },
    };

    private static string KeyOf(string lender, string borrower) => $"{lender} → {borrower}";

    /// <summary>What is said of the flows chosen: the loans behind them.</summary>
    public static string Say(ChartSelection selection)
    {
        var chosen = selection.Points.Select(p => p.Row).OfType<string>().ToList();
        if (chosen.Count == 0)
            return "Click a ribbon to choose what one branch has lent another, or an arc to choose all that a branch has lent and borrowed.";
        var loans = Loans.Where(l => chosen.Contains(KeyOf(l.Lender, l.Borrower))).ToList();
        return $"{loans.Count} of {Loans.Length} loans, {loans.Sum(l => l.Amount):#,##0} USD m in all: {string.Join(", ", chosen)}.";
    }
}
