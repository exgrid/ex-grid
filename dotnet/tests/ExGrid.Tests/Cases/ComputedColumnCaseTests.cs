using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Xunit;

namespace ExGrid.Tests.Cases;

/// <summary>
/// A grid's Computed Columns (<c>tests/cases/columns/computed-columns.json</c>, kind <c>gridComputedColumn</c>; ADR-0894), run
/// against <see cref="ComputedColumns"/>. The Script Core's runner is <c>packages/core/test/computed-columns.test.ts</c>.
/// </summary>
public class ComputedColumnCaseTests
{
    private const string Area = "columns";

    private static readonly GridColumn<JsonElement>[] Own =
    [
        new("desk", ColumnType.Text, row => row.GetProperty("desk").GetString()),
        new("revenue", ColumnType.Number, row => Number(row, "revenue")),
        new("cost", ColumnType.Number, row => Number(row, "cost")),
    ];

    private static object? Number(JsonElement row, string column)
        => row.GetProperty(column) is { ValueKind: JsonValueKind.Number } number ? number.GetDouble() : null;

    public static TheoryData<string, string> Cases() => SharedCases.Of(Area, "gridComputedColumn");

    [Theory, MemberData(nameof(Cases))] // ADR-0894: a Computed Column case holds on the C# core
    public void GridComputedColumnCase(string file, string name)
    {
        var (_, entry) = SharedCases.Find(Area, file, name);
        var definitions = entry.GetProperty("definitions").Deserialize<ComputedColumnDefinition[]>()!;
        if (entry.TryGetProperty("change", out var change))
        {
            // Written as the Script Core writes them too, so what one stores the other reads.
            var changed = JsonSerializer.Serialize(ComputedColumns.After(definitions, Change(change)));
            Assert.True(JsonNode.DeepEquals(JsonNode.Parse(entry.GetProperty("changed").GetRawText()), JsonNode.Parse(changed)), changed);
            return;
        }
        var made = ComputedColumns.With(Own, definitions, culture: CultureInfo.InvariantCulture);
        Assert.Equal(entry.GetProperty("columns").EnumerateArray().Select(column => column.GetString()), made.Columns.Select(column => column.Name));
        Assert.Equal(entry.GetProperty("refused").EnumerateArray().Select(pair => (pair[0].GetString(), pair[1].GetString())),
            made.Refused.Select(refusal => ((string?)refusal.Definition.Name, (string?)refusal.Reason)));
        if (!entry.TryGetProperty("rows", out var rows))
            return;
        foreach (var row in rows.EnumerateArray())
        {
            foreach (var shows in row[1].EnumerateObject())
            {
                var column = made.Columns.Single(each => each.Name == shows.Name);
                var value = column.Value(row[0]);
                Assert.Equal(shows.Value.GetString(), value is null ? null : column.Format is { } format ? format(value) : DisplayText.Of(value));
            }
        }
    }

    [Fact] // ADR-0894: the values are decimals, which the grid's source sorts and filters by
    public void The_values_are_decimals()
    {
        var made = ComputedColumns.With([new GridColumn<decimal>("a", ColumnType.Number, row => row)], [new("x", "X", "=[@a]/3")]);
        Assert.Equal(0.333333333333333m, made.Columns[1].Value(1m));
        Assert.True(made.Columns[1].IsQueryable);
        Assert.Equal("x", made.Columns[1].Computed?.Name);
    }

    [Fact] // ADR-0894 section 5: over a source that fetches, the column is one the grid neither sorts nor filters by
    public void Over_a_source_that_fetches_it_is_not_queryable()
        => Assert.False(ComputedColumns.With(Own, [new("x", "X", "=[@cost]")], queryable: false).Columns[^1].IsQueryable);

    private static ComputedColumnChange Change(JsonElement change)
    {
        string? Text(string member) => change.TryGetProperty(member, out var value) ? value.GetString() : null;
        return Text("kind") switch
        {
            "add" => new ComputedColumnAdded(Text("header")!, Text("formula")!, Text("format"), Text("after")!),
            "change" => new ComputedColumnEdited(Text("name")!, Text("header")!, Text("formula")!, Text("format")),
            "remove" => new ComputedColumnRemoved(Text("name")!),
            var other => throw new InvalidOperationException($"'{other}' is no change."),
        };
    }
}
