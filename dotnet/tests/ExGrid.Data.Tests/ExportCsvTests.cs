using System.Globalization;
using System.Numerics;
using System.Text;
using ExGrid.Data.Csv;
using Xunit;

namespace ExGrid.Data.Tests;

/// <summary>
/// What the shared cases of an Export Table written as CSV (<c>tests/cases/export/csv.json</c>, run by
/// <see cref="Cases.ExportCsvCaseTests"/>) cannot hold (ADR-1004): the values only .NET has, the file read back by this
/// package's own reader, the culture of the thread, and the write reported and cancelled between slices.
/// </summary>
public class ExportCsvTests
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static ExportTable<object?> One(params object?[] values) => new([new ExportColumn<object?>("V", row => row)], values);

    private static async Task<string> Text<TRow>(ExportTable<TRow> table, ExportCsvOptions? options = null)
    {
        var stream = new MemoryStream();
        await ExportCsv.WriteAsync(table, stream, options ?? new ExportCsvOptions { Headers = false, ByteOrderMark = false }, Token);
        return Encoding.UTF8.GetString(stream.ToArray());
    }

    private enum Side
    {
        Buy,
    }

    [Fact] // ADR-1004 §2: every number of .NET is its digits, a decimal with the places it is held with
    public async Task Each_kind_of_number_is_its_invariant_digits()
    {
        var text = await Text(One((byte)1, (sbyte)-1, (short)-2, (ushort)2, 3, 3u, -4L, 4UL, (Int128)5, (UInt128)6, BigInteger.Pow(10, 30),
            1.50m, 0.1f, (Half)0.5, 0.1));
        Assert.Equal("1\r\n-1\r\n-2\r\n2\r\n3\r\n3\r\n-4\r\n4\r\n5\r\n6\r\n1000000000000000000000000000000\r\n1.50\r\n0.1\r\n0.5\r\n0.1\r\n", text);
    }

    [Fact] // ADR-1004 §2: DBNull is a Blank, and anything else its own text in the invariant culture
    public async Task Anything_else_is_its_own_text()
    {
        var id = Guid.Parse("0f8fad5b-d9cb-469f-a165-70867728950e");
        Assert.Equal($"\"\"\r\nBuy\r\n{id}\r\n01:30:00\r\n", await Text(One(DBNull.Value, Side.Buy, id, TimeSpan.FromMinutes(90))));
    }

    [Fact] // ADR-1004 §3: the file is the same under any culture of the thread
    public async Task The_thread_s_culture_does_not_reach_the_file()
    {
        var before = CultureInfo.CurrentCulture;
        CultureInfo.CurrentCulture = new CultureInfo("de-DE");
        try
        {
            Assert.Equal("1.5\r\n-2.25\r\n2026-09-30\r\n", await Text(One(1.5, -2.25m, new DateOnly(2026, 9, 30))));
        }
        finally
        {
            CultureInfo.CurrentCulture = before;
        }
    }

    [Fact] // ADR-1004 §3: what the CSV reader reads is what the table held
    public async Task The_file_reads_back()
    {
        (string Note, decimal Price, DateTime? At, bool Done)[] rows =
            [("a \"b\", c\r\nd", 0.10m, new DateTime(2026, 9, 30, 13, 45, 0), true), ("=A1", -1234567.891m, null, false)];
        var table = new ExportTable<(string Note, decimal Price, DateTime? At, bool Done)>(
            [new("Note", row => row.Note), new("Price", row => row.Price), new("At", row => row.At), new("Done", row => row.Done)], rows);
        var stream = new MemoryStream();
        await ExportCsv.WriteAsync(table, stream, cancellationToken: Token);
        // The stream is left open, and nothing of the file is held back.
        stream.Position = 0;

        var schema = new CsvSchema([
            new("Note", SnapshotKind.Text), new("Price", SnapshotKind.Decimal), new("At", SnapshotKind.Date), new("Done", SnapshotKind.Boolean)]);
        var snapshot = await schema.ReadAsync(stream, cancellationToken: Token);

        Assert.Equal(rows.Select(row => new object?[] { row.Note, row.Price, row.At, row.Done }),
            snapshot.Rows.Select(row => snapshot.Columns.Select(column => snapshot.ValueAt(row, column)).ToArray()));
    }

    [Fact] // ADR-1004 §5: options an enum lets past are refused, and no file is written by a guess
    public async Task Unknown_options_are_refused()
    {
        await Assert.ThrowsAsync<ArgumentException>(() => Text(One(1), new ExportCsvOptions { Values = (ExportCsvValues)9 }));
        await Assert.ThrowsAsync<ArgumentException>(() => Text(One(1), new ExportCsvOptions { Separator = (CsvSeparator)9 }));
    }

    /// <summary>Tells the test on the thread that writes, where <see cref="Progress{T}"/> would post it to another.</summary>
    private sealed class Told(Action<ExportProgress> told) : IProgress<ExportProgress>
    {
        public void Report(ExportProgress value) => told(value);
    }

    private static readonly ExportTable<int> Many = new(
        [new("Id", row => row), new("Note", row => $"Note {row}, of many")], [.. Enumerable.Range(0, 300_000)]);

    [Fact] // ADR-1004 §6: a large table is written in slices, each reported, and every row stands in the file
    public async Task A_large_table_is_written_in_slices()
    {
        var reports = new List<ExportProgress>();
        var text = await Text(Many, new ExportCsvOptions { Progress = new Told(reports.Add) });

        Assert.True(reports.Count > 1, $"{reports.Count} reports.");
        Assert.Equal(reports.Order(Comparer<ExportProgress>.Create((a, b) => a.Rows.CompareTo(b.Rows))), reports);
        Assert.Equal(new ExportProgress(300_000, 300_000), reports[^1]);
        Assert.StartsWith("\uFEFFId,Note\r\n0,\"Note 0, of many\"\r\n", text, StringComparison.Ordinal);
        Assert.EndsWith("299999,\"Note 299999, of many\"\r\n", text, StringComparison.Ordinal);
        Assert.Equal(300_002, text.Split("\r\n").Length);
    }

    [Fact] // ADR-1004 §6: a write cancelled between slices is given up, and one cancelled before it begins reads and writes nothing
    public async Task A_write_is_cancelled()
    {
        using var cancel = CancellationTokenSource.CreateLinkedTokenSource(Token);
        var options = new ExportCsvOptions { Progress = new Told(_ => cancel.Cancel()) };
        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () => await ExportCsv.WriteAsync(Many, Stream.Null, options, cancel.Token));

        var read = 0;
        var stream = new MemoryStream();
        var counted = new ExportTable<int>([new("V", row => { read++; return row; })], [1, 2]);
        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () => await ExportCsv.WriteAsync(counted, stream, cancellationToken: cancel.Token));
        Assert.Equal(0, read);
        Assert.Equal(0, stream.Length);
    }

    [Fact] // ADR-1004 §1: the headers are the names where a column gives none, and what a column needs is asked for by name
    public void A_column_says_what_it_needs()
    {
        Assert.Equal("Id", new ExportColumn<int>("Id", row => row).Header);
        Assert.Throws<ArgumentException>(() => new ExportColumn<int>("", row => row));
        Assert.Throws<ArgumentNullException>(() => new ExportColumn<int>("Id", null!));
        Assert.Throws<ArgumentNullException>(() => new ExportTable<int>([new("Id", row => row)], null!));
    }
}
