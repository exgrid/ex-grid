using System.Text.Json;
using System.Text.Json.Nodes;
using ExGrid.Data;

namespace ExBoard.Tests.Cases;

/// <summary>
/// The shared cases of describe_data (<c>tests/cases/board</c>, kind <c>dataDescription</c>; ADR-0720, ADR-0370
/// section 3), run against ExBoard's <see cref="BoardSpec.Describe(Snapshot)"/>: a table described without its rows, or
/// the tool's refusal, in the same words on both sides. The Script Core's runner is
/// <c>packages/board/test/describe-data-cases.test.ts</c>; <c>tests/cases/README.md</c> says what a file holds.
/// </summary>
public class DescribeDataCaseTests
{
    private static readonly string Root = Path.Combine(AppContext.BaseDirectory, "cases", "board");

    public static TheoryData<string, string> Cases()
    {
        var rows = new TheoryData<string, string>();
        foreach (var path in Directory.GetFiles(Root, "*.json").Order(StringComparer.Ordinal))
        {
            var document = Read(path);
            if ((string?)document["kind"] != "dataDescription")
                continue;
            foreach (var entry in document["cases"]!.AsArray())
                rows.Add(Path.GetFileName(path), (string)entry!["name"]!);
        }
        return rows;
    }

    [Theory, MemberData(nameof(Cases))] // ADR-0720: a table is told to the AI without its rows, alike on both sides
    public void Data_description(string file, string name)
    {
        var entry = Read(Path.Combine(Root, file))["cases"]!.AsArray().Single(c => (string?)c!["name"] == name)!.AsObject();
        if (entry["call"] is { } call)
        {
            // These cases' host knows no Data Handle.
            var answer = BoardSpec.Describe((string)call!, _ => null);
            Assert.Equal((string)entry["text"]!, answer.Text);
            Assert.Equal((bool)entry["accepted"]!, answer.Accepted);
            return;
        }
        using var declaration = JsonDocument.Parse(new JsonObject { ["columns"] = entry["declared"]!.DeepClone() }.ToJsonString());
        var input = BoardInput.Read("table", declaration.RootElement, "inputs.table");
        Assert.Equal((string)entry["text"]!, BoardSpec.Describe(input.FromJson((string)entry["rows"]!)));
    }

    private static JsonObject Read(string path) => JsonNode.Parse(File.ReadAllText(path))!.AsObject();
}
