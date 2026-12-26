using ExChart;
using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>Who reports to whom on a trading floor of three offices, and who owns how much of whom in a banking group: two tables whose rows each name the one above them.</summary>
public static class TradingFloor
{
    /// <summary>Somebody on the floor, and whom they report to: null for the one at the top.</summary>
    public sealed record Person(string Id, string Name, string Role, string Office, string? Manager);

    /// <summary>The staff, a row a person.</summary>
    public static readonly Person[] Staff =
    [
        new("e01", "Aiko Mori", "Head of trading", "Tokyo", null),
        new("e02", "Ben Sato", "Rates", "Tokyo", "e01"), new("e03", "Carla Weber", "Credit", "London", "e01"), new("e04", "Daniel Tan", "Foreign exchange", "Singapore", "e01"),
        new("e05", "Emi Ito", "Government bonds", "Tokyo", "e02"), new("e06", "Farid Haddad", "Swaps", "Tokyo", "e02"), new("e07", "Grace Abe", "Repo", "Tokyo", "e02"),
        new("e08", "Hugo Clark", "Corporate bonds", "London", "e03"), new("e09", "Ines Costa", "Credit derivatives", "London", "e03"),
        new("e10", "Jun Lim", "Spot", "Singapore", "e04"), new("e11", "Kavya Rao", "Options", "Singapore", "e04"),
    ];

    /// <summary>The staff as a query gives them.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(
        ("id", Of(p => p.Id)), ("name", Of(p => p.Name)), ("role", Of(p => p.Role)), ("office", Of(p => p.Office)), ("manager", Of(p => p.Manager)));

    private static object?[] Of(Func<Person, object?> value) => [.. Staff.Select(value)];

    /// <summary>A series for each office, and an Edge from each manager to each who reports to them, across the offices as well.</summary>
    public static ChartDefinition Chart(bool? across) => new(new ChartAxis { Values = AxisValues.Labels },
        [.. Staff.GroupBy(p => p.Office).Select(office => ChartSeries.Joined(office.Key, office.Key, office.Select(p => new ChartNode(p.Name, p.Role, Row: p.Id))))])
    {
        Nodes = new NodeDrawing { Edges = [.. Staff.Where(p => p.Manager is not null).Select(p => new NodeEdge(p.Manager!, p.Id))], Across = across },
    };

    /// <summary>A company of the group, its capital in millions of USD, and which other owns how much of it.</summary>
    public sealed record Company(string Name, decimal Capital, string? Owner, decimal? Share);

    /// <summary>The group, a row a company.</summary>
    public static readonly Company[] Group =
    [
        new("Kita Holdings", 12_000m, null, null), new("Kita Bank", 8_000m, "Kita Holdings", 1m), new("Kita Securities", 2_500m, "Kita Holdings", 1m), new("Kita Leasing", 900m, "Kita Holdings", 0.667m),
        new("Kita Trust", 1_200m, "Kita Bank", 0.85m), new("Kita Bank Europe", 700m, "Kita Bank", 1m), new("Kita Asset Management", 400m, "Kita Securities", 0.51m), new("Nordlys Finans", 150m, "Kita Leasing", 0.4m),
    ];

    /// <summary>The group: each company with its capital, and beside the line to it the share of it that the one above owns.</summary>
    public static ChartDefinition GroupChart(bool? across) => new(new ChartAxis { Values = AxisValues.Labels },
        [ChartSeries.Joined("companies", "Companies", Group.Select(c => new ChartNode(c.Name, Value: c.Capital))) with { FormatCode = "#,##0" }])
    {
        Nodes = new NodeDrawing
        {
            Title = "Capital, USD m", Across = across,
            Edges = [.. Group.Where(c => c.Owner is not null).Select(c => new NodeEdge(c.Owner!, c.Name, $"{c.Share:0.#%}"))],
        },
    };

    /// <summary>What is said of the people chosen: everybody who works under them.</summary>
    public static string Say(ChartSelection selection)
    {
        var chosen = Staff.Where(p => selection.Points.Any(point => p.Id.Equals(point.Row))).ToList();
        return chosen.Count == 0 ? "Click a name to see who works under it." : string.Join(" ", chosen.Select(p =>
            Under(p.Id).Select(under => under.Name).ToList() is { Count: > 0 } names ? $"Under {p.Name}: {string.Join(", ", names)}." : $"Nobody works under {p.Name}."));
    }

    private static IEnumerable<Person> Under(string id) => Staff.Where(p => p.Manager == id).SelectMany(p => Under(p.Id).Prepend(p));
}
