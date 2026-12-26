using System.Text.Json.Nodes;
using Xunit;

namespace ExGrid.Data.Tests.Cases;

/// <summary>
/// The shared cases of a Parquet file (<c>tests/cases/parquet/parquet-read.json</c>; ADR-1008), run against ExGrid.Data:
/// each file is read from memory, from a stream that can be moved about in, begun partway, and from one that cannot, which
/// must answer alike, and the Snapshot it made, or how it was refused, is held to the values the file was made from. The
/// Script Core's runner is <c>packages/data/test/parquet-read-cases.test.ts</c>.
/// </summary>
public class ParquetReadCaseTests
{
    private static readonly string Root = Path.Combine(AppContext.BaseDirectory, "cases", "parquet");

    private static readonly string Written = Path.Combine(Root, "parquet-read.json");

    public static TheoryData<string> Cases()
        => [.. CsvReadCaseTests.Read(Written)["cases"]!.AsArray().Select(entry => (string)entry!["name"]!)];

    [Theory, MemberData(nameof(Cases))] // ADR-1008: a Parquet file is read alike on both platforms, however its bytes come
    public async Task Parquet_read(string name)
    {
        var entry = CsvReadCaseTests.Read(Written)["cases"]!.AsArray().Single(c => (string?)c!["name"] == name)!.AsObject();
        var bytes = await File.ReadAllBytesAsync(Path.Combine(Root, (string)CsvReadCaseTests.Must(entry, "file")!), TestContext.Current.CancellationToken);
        var read = new ParquetReadOptions
        {
            Columns = entry["columns"] is JsonArray columns ? [.. columns.Select(column => (string)column!)] : null,
            RecordKey = (string?)entry["recordKey"],
        };
        var options = entry["maxUnpackedBytes"] is { } most ? new SnapshotLoadOptions { MaxUnpackedBytes = (long)most } : null;

        var answer = await Answer(() => SnapshotParquet.ReadAsync(bytes, read, options, TestContext.Current.CancellationToken));
        var expected = CsvReadCaseTests.Must(entry, "expect");
        Assert.True(JsonNode.DeepEquals(expected, answer), $"Expected {expected.ToJsonString()}, answered {answer.ToJsonString()}.");

        using var partway = new MemoryStream([1, 2, 3, .. bytes]) { Position = 3 };
        Assert.Equal(answer.ToJsonString(), (await Answer(() => SnapshotParquet.ReadAsync(partway, read, options, TestContext.Current.CancellationToken))).ToJsonString());
        using var trickle = new CsvFixtures.Trickle(bytes, 1000, seekable: false);
        // One held whole first is held to the bytes a read may take before it is looked at.
        if (options is null)
            Assert.Equal(answer.ToJsonString(), (await Answer(() => SnapshotParquet.ReadAsync(trickle, read, options, TestContext.Current.CancellationToken))).ToJsonString());
    }

    private static async Task<JsonObject> Answer(Func<ValueTask<Snapshot>> read)
    {
        try
        {
            return CsvReadCaseTests.Shown(await read());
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
}
