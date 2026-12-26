using ExPivot.Engine;

namespace ExGrid.Docs.Examples.Pivot;

/// <summary>One invented position of a trading book, with a figure for each of the wide source's measures.</summary>
public sealed record Position(string Desk, string Trader, string Book, string Currency, string Counterparty, IReadOnlyList<int> Risk, IReadOnlyList<int> Pnl);

/// <summary>A wide source, as a warehouse's table is: 113 fields, 108 of them figures.</summary>
public static class Positions
{
    public static readonly IReadOnlyList<string> Greeks = ["Delta", "Gamma", "Vega", "Theta", "Rho"];
    public static readonly IReadOnlyList<string> Tenors = ["1W", "1M", "2M", "3M", "6M", "9M", "1Y", "2Y", "3Y", "5Y", "10Y", "30Y"];
    public static readonly IReadOnlyList<string> Results = ["Realized", "Unrealized", "Fees", "Financing"];
    public static readonly IReadOnlyList<string> Months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    public static readonly PivotFields<Position> Fields = FieldsOf();

    /// <summary>240 positions, the same ones each time.</summary>
    public static IReadOnlyList<Position> Sample() => [.. Enumerable.Range(0, 240).Select(i => new Position(
        Of(["Rates", "Credit", "FX", "Equities"], i),
        Of(["Ito", "Moreau", "Okafor", "Silva", "Weber"], i),
        $"Book {i % 12 + 1}",
        Of(["USD", "EUR", "JPY"], i / 4),
        Of(["Alder Bank", "Birch Capital", "Cedar Funds", "Dogwood Trust"], i / 3),
        [.. Enumerable.Range(0, Greeks.Count * Tenors.Count).Select(at => Figure(i, at))],
        [.. Enumerable.Range(0, Results.Count * Months.Count).Select(at => Figure(i, 100 + at))]))];

    private static PivotFields<Position> FieldsOf()
    {
        var fields = PivotFields.Of<Position>()
            .Text("Desk", p => p.Desk)
            .Text("Trader", p => p.Trader)
            .Text("Book", p => p.Book)
            .Text("Currency", p => p.Currency)
            .Text("Counterparty", p => p.Counterparty);
        foreach (var (name, at) in Greeks.SelectMany(greek => Tenors.Select(tenor => $"{greek} {tenor}")).Select((name, at) => (name, at)))
            fields = fields.Number(name, p => p.Risk[at], format: "#,##0");
        foreach (var (name, at) in Results.SelectMany(result => Months.Select(month => $"{result} {month}")).Select((name, at) => (name, at)))
            fields = fields.Number(name, p => p.Pnl[at], format: "#,##0");
        return fields;
    }

    private static string Of(string[] names, int at) => names[at % names.Length];

    private static int Figure(int position, int at) => (position * 7919 + at * 10473) % 20011 - 9000;
}
