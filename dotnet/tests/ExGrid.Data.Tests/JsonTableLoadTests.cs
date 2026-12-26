using System.IO.Compression;
using System.Text;
using System.Text.Json;
using Xunit;

namespace ExGrid.Data.Tests;

/// <summary>What the shared cases do not hold of a JSON file of rows (ADR-1007): batches and segments, progress, a
/// cancelled load, the limit on what a packed file unpacks to, and a Schema's equality.</summary>
public class JsonTableLoadTests
{
    private const int Rows = 70_000;

    private static CancellationToken Stop => TestContext.Current.CancellationToken;

    private static JsonTableSchema Schema(JsonTableLayout layout) => new(
    [
        new("id", SnapshotKind.Integer),
        new("desk", SnapshotKind.Text),
        new("notional", SnapshotKind.Decimal),
    ])
    {
        Layout = layout,
        RecordKey = "id",
    };

    private static string? Desk(int row) => row % 7 == 0 ? null : $"Desk {row % 5}";

    private static byte[] File(JsonTableLayout layout)
    {
        var rows = Enumerable.Range(0, Rows).Select(row => new { id = row, desk = Desk(row), notional = row / 4m });
        return layout switch
        {
            JsonTableLayout.Rows => JsonSerializer.SerializeToUtf8Bytes(rows),
            JsonTableLayout.Lines => Encoding.UTF8.GetBytes(string.Concat(rows.Select(row => JsonSerializer.Serialize(row) + "\n"))),
            _ => JsonSerializer.SerializeToUtf8Bytes(new { id = rows.Select(r => r.id), other = rows, desk = rows.Select(r => r.desk), notional = rows.Select(r => r.notional) }),
        };
    }

    [Theory] // ADR-1007: rows past a batch are read in order, however they are laid out, and progress ends at every row
    [InlineData(JsonTableLayout.Rows)]
    [InlineData(JsonTableLayout.Lines)]
    [InlineData(JsonTableLayout.Columns)]
    public async Task Rows_past_a_batch_are_read_in_order(JsonTableLayout layout)
    {
        var file = File(layout);
        var told = new Told();
        var snapshot = await Schema(layout).ReadAsync(new MemoryStream(file), new SnapshotLoadOptions { SliceBudget = TimeSpan.Zero, Yield = () => default, Progress = told }, Stop);

        Assert.Equal(Rows, snapshot.RowCount);
        var row = 0;
        foreach (var each in snapshot.Rows)
        {
            Assert.Equal((long)row, snapshot.ValueAt(each, snapshot.Columns[0]));
            Assert.Equal(Desk(row), snapshot.ValueAt(each, snapshot.Columns[1]));
            Assert.Equal(row / 4m, snapshot.ValueAt(each, snapshot.Columns[2]));
            row++;
        }
        var bytes = told.Reports.Where(report => report.Bytes is not null).ToList();
        Assert.True(bytes.Count > 60);
        Assert.Equal(bytes.OrderBy(report => report.Bytes), bytes);
        Assert.Equal(new SnapshotProgress(Rows, Rows, file.Length, file.Length), bytes[^1]);
    }

    [Fact] // ADR-1007: a cancelled load throws and yields nothing
    public async Task A_cancelled_load_yields_nothing()
    {
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(Stop);
        var options = new SnapshotLoadOptions
        {
            SliceBudget = TimeSpan.Zero,
            Yield = () =>
            {
                stop.Cancel();
                return default;
            },
        };
        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () => await Schema(JsonTableLayout.Lines).ReadAsync(new MemoryStream(File(JsonTableLayout.Lines)), options, stop.Token));
    }

    [Fact] // ADR-1001: a packed file that unpacks to more than the load allows is refused
    public async Task A_packed_file_is_unpacked_to_a_limit()
    {
        var file = File(JsonTableLayout.Lines);
        var packed = new MemoryStream();
        await using (var gzip = new GZipStream(packed, CompressionLevel.Fastest, leaveOpen: true))
            await gzip.WriteAsync(file, Stop);

        var refused = await Assert.ThrowsAsync<SnapshotException>(async ()
            => await Schema(JsonTableLayout.Lines).ReadAsync(new MemoryStream(packed.ToArray()), new SnapshotLoadOptions { MaxUnpackedBytes = 1000 }, Stop));
        Assert.Equal("The file is packed with gzip, and unpacks to more than the 1,000 bytes the read allows.", refused.Message);
        var read = await Schema(JsonTableLayout.Lines).ReadAsync(new MemoryStream(packed.ToArray()), new SnapshotLoadOptions { MaxUnpackedBytes = file.Length }, Stop);
        Assert.Equal(Rows, read.RowCount);
    }

    [Fact] // ADR-1007: a file is read from its path too
    public async Task A_file_is_read_from_its_path()
    {
        var path = Path.GetTempFileName();
        try
        {
            await System.IO.File.WriteAllBytesAsync(path, File(JsonTableLayout.Rows), Stop);
            Assert.Equal(Rows, (await Schema(JsonTableLayout.Rows).ReadAsync(path, cancellationToken: Stop)).RowCount);
        }
        finally
        {
            System.IO.File.Delete(path);
        }
    }

    [Fact] // ADR-1007: two Schemas declared alike are equal, whichever lists they hold
    public void Schemas_declared_alike_are_equal()
    {
        static JsonTableSchema Declared(params string[] formats)
            => new([new JsonTableColumn("when", SnapshotKind.Date) { Member = "at", DateFormats = formats }]) { Layout = JsonTableLayout.Lines };

        Assert.Equal(Declared("yyyy-MM-dd"), Declared("yyyy-MM-dd"));
        Assert.Equal(Declared("yyyy-MM-dd").GetHashCode(), Declared("yyyy-MM-dd").GetHashCode());
        Assert.NotEqual(Declared("yyyy-MM-dd"), Declared("yyyyMMdd"));
        Assert.NotEqual(Declared("yyyy-MM-dd"), Declared("yyyy-MM-dd") with { Layout = JsonTableLayout.Rows });
        Assert.NotEqual(new JsonTableColumn("n", SnapshotKind.Date), new JsonTableColumn("n", SnapshotKind.Date) { Epoch = JsonEpoch.Seconds });
        Assert.NotEqual(new JsonTableColumn("n", SnapshotKind.Date), new JsonTableColumn("n", SnapshotKind.Date) { Optional = true });
    }

    private sealed class Told : IProgress<SnapshotProgress>
    {
        public List<SnapshotProgress> Reports { get; } = [];

        public void Report(SnapshotProgress value) => Reports.Add(value);
    }
}
