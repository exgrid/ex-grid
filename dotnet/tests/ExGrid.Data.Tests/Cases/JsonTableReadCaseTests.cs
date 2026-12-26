using System.Text.Json.Nodes;
using ExGrid.Data.Csv;
using ExGrid.Data.JsonTables;
using Xunit;

namespace ExGrid.Data.Tests.Cases;

/// <summary>
/// The shared cases of a JSON file of rows (<c>tests/cases/data/json-table-read.json</c>; ADR-1007), run against
/// ExGrid.Data as <see cref="CsvReadCaseTests"/> runs the CSV's: through the default buffer, and through one of sixteen
/// bytes filled a few bytes a read, which must answer alike. The Script Core's runner is
/// <c>packages/data/test/json-table-read-cases.test.ts</c>.
/// </summary>
public class JsonTableReadCaseTests
{
    private const string File = "json-table-read.json";

    private static readonly string Root = Path.Combine(AppContext.BaseDirectory, "cases", "data", File);

    public static TheoryData<string> Cases()
        => [.. CsvReadCaseTests.Read(Root)["cases"]!.AsArray().Select(entry => (string)entry!["name"]!)];

    [Theory, MemberData(nameof(Cases))] // ADR-1007: a JSON file of rows is read alike on both platforms, through any buffer
    public void Json_table_read(string name)
    {
        var entry = CsvReadCaseTests.Read(Root)["cases"]!.AsArray().Single(c => (string?)c!["name"] == name)!.AsObject();
        var bytes = CsvReadCaseTests.Bytes(CsvReadCaseTests.Must(entry, "file"));
        var answer = Answer(entry, bytes, CsvLoad.DefaultBufferSize, int.MaxValue);
        Assert.Equal(answer.ToJsonString(), Answer(entry, bytes, 16, 5).ToJsonString());
        if (CsvReadCaseTests.Writing)
        {
            CsvReadCaseTests.Write(File, name, answer);
            return;
        }
        var expected = CsvReadCaseTests.Must(entry, "expect");
        Assert.True(JsonNode.DeepEquals(expected, answer), $"Expected {expected.ToJsonString()}, answered {answer.ToJsonString()}.");
    }

    private static JsonObject Answer(JsonObject entry, byte[] bytes, int bufferSize, int chunk)
    {
        try
        {
            var schema = Schema(CsvReadCaseTests.Must(entry, "schema").AsObject());
            return CsvReadCaseTests.Shown(JsonLoad.ReadAsync(schema, new CsvFixtures.Trickle(bytes, chunk), null, TestContext.Current.CancellationToken, bufferSize)
                .AsTask().GetAwaiter().GetResult());
        }
        catch (SnapshotException refusal)
        {
            return new JsonObject
            {
                ["refused"] = new JsonObject { ["message"] = refusal.Message, ["row"] = refusal.Row, ["column"] = refusal.Column },
            };
        }
        catch (ArgumentException)
        {
            return new JsonObject { ["refused"] = "argument" };
        }
    }

    /// <summary>The case's Schema, as the TypeScript `JsonTableSchema` writes one: a key left out is left out.</summary>
    private static JsonTableSchema Schema(JsonObject written)
        => new([.. CsvReadCaseTests.Must(written, "columns").AsArray().Select(node =>
        {
            var column = node!.AsObject();
            return new JsonTableColumn((string)CsvReadCaseTests.Must(column, "name")!, Enum.Parse<SnapshotKind>((string)CsvReadCaseTests.Must(column, "kind")!, ignoreCase: true))
            {
                Member = (string?)column["member"],
                Caption = (string?)column["caption"],
                DateFormats = CsvReadCaseTests.Texts(column["dateFormats"]),
                Epoch = column["epoch"] is { } epoch ? Enum.Parse<JsonEpoch>((string)epoch!, ignoreCase: true) : null,
                Optional = (bool?)column["optional"] ?? false,
            };
        })])
        {
            Layout = written["layout"] is { } layout ? Enum.Parse<JsonTableLayout>((string)layout!, ignoreCase: true) : JsonTableLayout.Rows,
            RecordKey = (string?)written["recordKey"],
        };
}
