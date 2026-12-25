using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Xunit;

namespace ExGrid.Data.Tests.Cases;

/// <summary>
/// The shared Computed Column cases (<c>tests/cases/data/computed-column.json</c>, kind <c>computedColumn</c>;
/// ADR-0802), run against ExGrid.Data: a declaration's <c>computed</c> read and written, every refusal of a formula,
/// what each row comes to and why one is Blank, and a ratio's total. The Script Core's runner is
/// <c>packages/data/test/computed-column-cases.test.ts</c>; <c>tests/cases/README.md</c> says what the file holds.
/// </summary>
public class ComputedColumnCaseTests
{
    private static readonly string[] Given = ["name", "read", "rows", "holds"];

    private static JsonArray File => JsonNode.Parse(System.IO.File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "cases", "data", "computed-column.json")))!["cases"]!.AsArray();

    public static TheoryData<string> Cases() => [.. File.Select(c => (string)c!["name"]!)];

    [Theory, MemberData(nameof(Cases))] // ADR-0802: a Computed Column case holds on ExGrid.Data
    public void Computed_column(string name)
    {
        var entry = File.Single(c => (string?)c!["name"] == name)!.AsObject();
        if (entry["refused"] is { } refused)
        {
            var said = Assert.Throws<BoardRefusedException>(() => Answer(entry));
            Assert.Equal((string)refused["path"]!, said.Path);
            Assert.Equal((string)refused["message"]!, said.Message);
            return;
        }
        // What was declared and what is asked is no answer: every other key of the case is held.
        var asked = entry.Select(member => member.Key).Except(Given).ToArray();
        Assert.NotEmpty(asked);
        var answers = Answer(entry);
        foreach (var key in asked)
            Assert.True(JsonNode.DeepEquals(entry[key], answers[key]), $"{key}: expected {entry[key]?.ToJsonString()}, answered {answers[key]?.ToJsonString()}.");
    }

    private static JsonObject Answer(JsonObject entry)
    {
        using var declaration = JsonDocument.Parse((string)Must(entry, "read")!);
        var input = BoardInput.Read("trades", declaration.RootElement, "inputs.trades");
        if (!entry.ContainsKey("rows"))
        {
            using var written = JsonDocument.Parse(input.WriteDeclaration());
            Assert.Equal(input.WriteDeclaration(), BoardInput.Read("trades", written.RootElement, "inputs.trades").WriteDeclaration());
            return new JsonObject
            {
                ["columns"] = Typed(input.Columns),
                ["shape"] = Typed(input.Shape.Columns),
                ["computed"] = new JsonArray([.. input.Computed.Select(column => (JsonNode)new JsonObject
                {
                    ["name"] = column.Name,
                    ["formula"] = column.Formula,
                    ["type"] = BoardInput.NameOf(column.Kind),
                    ["isRatio"] = column.IsRatio,
                    ["dividesBy"] = new JsonArray([.. column.DividesBy.Select(name => (JsonNode)name)]),
                    ["noRatioOfSums"] = column.NoRatioOfSums,
                })]),
                ["written"] = input.WriteDeclaration(),
            };
        }
        // The rows are held by a source of the columns `holds` names where the case gives them, and otherwise of those
        // the input declares.
        var held = entry["holds"] is { } holds ? holds.AsArray().Select(c => new DataShapeColumn((string)c!["name"]!, KindOf((string)c["type"]!))) : input.Columns;
        var computed = input.WithComputed(new BoardInput("trades", held).FromJson((string)Must(entry, "rows")!));
        var rows = computed.Snapshot.Rows;
        var answers = new JsonObject
        {
            ["computes"] = new JsonArray([.. input.Computed.Select(column => (JsonNode)new JsonObject
            {
                ["name"] = column.Name,
                ["kind"] = BoardInput.NameOf(computed.Snapshot[column.Name].Kind),
                ["values"] = new JsonArray([.. rows.Select(row => Value(computed.Snapshot.ValueAt(row, computed.Snapshot[column.Name])))]),
            })]),
            ["blanks"] = new JsonArray([.. computed.Blanks.Select(blanks => (JsonNode)new JsonObject
            {
                ["missingValue"] = blanks.MissingValue,
                ["zeroDivisor"] = blanks.ZeroDivisor,
                ["notFinite"] = blanks.NotFinite,
            })]),
        };
        if (entry["ratioOfSums"] is { } asks)
        {
            answers["ratioOfSums"] = new JsonArray([.. asks.AsArray().Select(ask =>
            {
                var column = input.Computed.Single(c => c.Name == (string)ask!["column"]!);
                return (JsonNode)new JsonObject
                {
                    ["column"] = column.Name,
                    ["rows"] = ask!["rows"]!.DeepClone(),
                    ["is"] = Value(column.RatioOfSums(computed.Snapshot, ask["rows"]!.AsArray().Select(row => rows[(int)row!]))),
                };
            })]);
        }
        return answers;
    }

    private static JsonArray Typed(IEnumerable<DataShapeColumn> columns)
        => new([.. columns.Select(c => (JsonNode)new JsonObject { ["name"] = c.Name, ["type"] = BoardInput.NameOf(c.Kind) })]);

    private static SnapshotKind KindOf(string name) => Enum.GetValues<SnapshotKind>().Single(k => BoardInput.NameOf(k) == name);

    private static JsonNode? Value(object? value) => value switch
    {
        null => null,
        decimal number => number.ToString(CultureInfo.InvariantCulture),
        double number => number,
        _ => throw new InvalidOperationException($"{value.GetType().Name} is not a value a computed column holds."),
    };

    private static JsonNode Must(JsonObject entry, string key) => entry[key] ?? throw new InvalidOperationException($"The case leaves out '{key}'.");
}
