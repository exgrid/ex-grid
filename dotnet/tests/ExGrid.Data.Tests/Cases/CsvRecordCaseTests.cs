using System.Text.Json.Nodes;
using ExGrid.Data.Csv;
using Xunit;

namespace ExGrid.Data.Tests.Cases;

/// <summary>
/// The shared cases of a CSV's records as texts (<c>tests/cases/data/csv-records.json</c>; ADR-1003), run against
/// <see cref="CsvRecordReader"/>: through the default buffer, and through one of sixteen bytes filled a few bytes a read,
/// which must answer alike. The Script Core's runner is <c>packages/data/test/csv-records-cases.test.ts</c>.
/// </summary>
public class CsvRecordCaseTests
{
    private static readonly string Root = Path.Combine(AppContext.BaseDirectory, "cases", "data", "csv-records.json");

    public static TheoryData<string> Cases()
        => [.. CsvReadCaseTests.Read(Root)["cases"]!.AsArray().Select(entry => (string)entry!["name"]!)];

    [Theory, MemberData(nameof(Cases))] // ADR-1003: a CSV's records are read as texts alike on both platforms, through any buffer
    public async Task Csv_records(string name)
    {
        var entry = CsvReadCaseTests.Read(Root)["cases"]!.AsArray().Single(c => (string?)c!["name"] == name)!.AsObject();
        var bytes = CaseFile.Bytes(CsvReadCaseTests.Must(entry, "file"));
        var expected = CsvReadCaseTests.Must(entry, "expect").AsObject();
        foreach (var (bufferSize, chunk, seekable) in new[] { (CsvLoad.DefaultBufferSize, int.MaxValue, true), (16, 5, false) })
        {
            var answer = await Answer(entry["options"]?.AsObject() ?? [], new CsvFixtures.Trickle(bytes, chunk, seekable), bufferSize, expected.ContainsKey("count"));
            Assert.True(JsonNode.DeepEquals(expected, answer), $"Expected {expected.ToJsonString()}, answered {answer.ToJsonString()}.");
        }
    }

    private static async Task<JsonObject> Answer(JsonObject options, Stream stream, int bufferSize, bool counts)
    {
        try
        {
            using var reader = await CsvRecordReader.OpenAsync(stream, Options(options), null, bufferSize, TestContext.Current.CancellationToken);
            var records = new List<IReadOnlyList<string>>();
            while (await reader.ReadAsync() is { } batch)
                records.AddRange(batch);
            var answer = new JsonObject { ["separator"] = reader.Separator.ToString().ToLowerInvariant(), ["encoding"] = Named(reader.Encoding) };
            if (counts)
                answer["count"] = records.Count;
            else
                answer["records"] = new JsonArray([.. records.Select(r => new JsonArray([.. r.Select(f => (JsonNode)f)]))]);
            return answer;
        }
        catch (SnapshotException refusal)
        {
            return new JsonObject { ["refused"] = refusal.Message };
        }
        catch (ArgumentException)
        {
            return new JsonObject { ["refused"] = "argument" };
        }
    }

    private static string Named(CsvEncoding encoding)
        => new[] { "utf-8", "shift-jis", "utf-16le", "utf-16be", "windows-1252" }.Single(name => CsvReadCaseTests.EncodingNamed(name) == encoding);

    private static CsvRecordOptions Options(JsonObject written) => new()
    {
        Separator = written["separator"] is { } separator ? Enum.Parse<CsvSeparator>((string)separator!, ignoreCase: true) : null,
        Encoding = written["encoding"] is { } encoding ? CsvReadCaseTests.EncodingNamed((string)encoding!)! : CsvEncoding.Utf8,
        Quote = written["quote"] is { } quote ? Enum.Parse<CsvQuote>((string)quote!, ignoreCase: true) : CsvQuote.Double,
        Comment = written["comment"] is { } comment ? ((string)comment!)[0] : null,
        SkipLines = (int?)written["skipLines"] ?? 0,
        SkipEmptyLines = (bool?)written["skipEmptyLines"] ?? false,
        Culture = written["culture"] is { } culture ? HeldCultures.Named((string)culture!) : null,
    };

    [Fact] // ADR-1003: records are handed over a batch at a time, with progress in the file's bytes, and a read is cancelled between them
    public async Task Records_are_read_in_batches_and_cancelled_between_them()
    {
        var bytes = System.Text.Encoding.ASCII.GetBytes(string.Concat(Enumerable.Repeat("1,2\n", 3000)));
        var told = new List<SnapshotProgress>();
        var load = new SnapshotLoadOptions { SliceBudget = TimeSpan.Zero, Yield = () => default, Progress = new Told(told) };
        using var reader = await CsvRecordReader.OpenAsync(new MemoryStream(bytes), null, load, TestContext.Current.CancellationToken);
        var sizes = new List<int?>();
        for (var i = 0; i < 4; i++)
            sizes.Add((await reader.ReadAsync())?.Count);
        Assert.Equal([1024, 1024, 952, null], sizes);
        Assert.Equal([new(1024, null, 4096, 12000), new(2048, null, 8192, 12000), new(3000, 3000, 12000, 12000)], told);

        using var source = new CancellationTokenSource();
        using var cancelled = await CsvRecordReader.OpenAsync(new MemoryStream(bytes), cancellationToken: source.Token);
        Assert.NotNull(await cancelled.ReadAsync());
        await source.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () => await cancelled.ReadAsync());
    }

    private sealed class Told(List<SnapshotProgress> told) : IProgress<SnapshotProgress>
    {
        public void Report(SnapshotProgress value) => told.Add(value);
    }
}
