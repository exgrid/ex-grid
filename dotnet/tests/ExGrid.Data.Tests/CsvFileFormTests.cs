using System.IO.Compression;
using System.Text;
using ExGrid.Data;
using ExGrid.Data.Csv;
using Xunit;
using static ExGrid.Data.Tests.CsvFixtures;
using static ExGrid.Data.Tests.Fixtures;

namespace ExGrid.Data.Tests;

/// <summary>
/// A CSV out of a file packed with gzip, or in UTF-16 or Windows-1252 (ADR-1001): what a load tells of its
/// progress, how far it lets a packed file go, and what it leaves of the stream it reads. What such a file reads
/// as is in the shared cases (<c>tests/cases/data/csv-read.json</c>).
/// </summary>
public class CsvFileFormTests
{
    private static readonly CsvSchema Schema = new([new("A", SnapshotKind.Text), new("B", SnapshotKind.Integer)]);

    private static readonly string Text = "A,B\n" + string.Concat(Enumerable.Range(0, 5_000).Select(i => $"é{i % 7},{i}\n"));

    private static byte[] Packed(byte[] bytes)
    {
        using var packed = new MemoryStream();
        using (var gzip = new GZipStream(packed, CompressionLevel.Optimal))
            gzip.Write(bytes);
        return packed.ToArray();
    }

    public static TheoryData<string> Forms => ["utf-8", "gzip", "utf-16", "windows-1252"];

    private static (CsvSchema Schema, byte[] File) Form(string form) => form switch
    {
        "utf-8" => (Schema, Encoding.UTF8.GetBytes(Text)),
        "gzip" => (Schema, Packed(Encoding.UTF8.GetBytes(Text))),
        "utf-16" => (Schema, [0xFF, 0xFE, .. Encoding.Unicode.GetBytes(Text)]),
        _ => (Schema with { Encoding = CsvEncoding.Windows1252 }, Encoding.Latin1.GetBytes(Text)),
    };

    [Theory, MemberData(nameof(Forms))] // ADR-1001: progress is told in the file's own bytes, and the stream is left open
    public async Task Progress_is_told_in_the_files_own_bytes(string form)
    {
        var (schema, file) = Form(form);
        using var stream = new MemoryStream(file);
        var told = new List<SnapshotProgress>();
        var options = new SnapshotLoadOptions { SliceBudget = TimeSpan.Zero, Progress = new Told(told) };

        var snapshot = await schema.ReadAsync(stream, options, TestContext.Current.CancellationToken);

        Assert.Equal(5_000, snapshot.RowCount);
        // Making the columns, once every record is read, tells the rows alone.
        var reading = told.Where(each => each.Bytes is not null).ToList();
        Assert.True(reading.Count > 2);
        Assert.All(reading, each => Assert.Equal(file.Length, each.TotalBytes));
        Assert.Equal(reading.Select(each => each.Bytes).Order(), reading.Select(each => each.Bytes));
        Assert.Equal(file.Length, reading[^1].Bytes);
        Assert.True(stream.CanRead);
    }

    [Fact] // ADR-1001: a packed file that unpacks to more than the options allow is refused, and one that unpacks to as much is not
    public async Task A_packed_file_unpacks_to_no_more_than_the_options_allow()
    {
        var bytes = Encoding.UTF8.GetBytes(Text);
        var file = Packed(bytes);

        var read = await Schema.ReadAsync(new MemoryStream(file), new SnapshotLoadOptions { MaxUnpackedBytes = bytes.Length }, TestContext.Current.CancellationToken);
        var refusal = await Assert.ThrowsAsync<SnapshotException>(async () => await Schema.ReadAsync(
            new MemoryStream(file), new SnapshotLoadOptions { MaxUnpackedBytes = 40_000 }, TestContext.Current.CancellationToken));

        Assert.Equal(5_000, read.RowCount);
        Assert.Equal("The file is packed with gzip, and unpacks to more than the 40,000 bytes the read allows.", refusal.Message);
        await Assert.ThrowsAsync<ArgumentOutOfRangeException>(async () => await Schema.ReadAsync(
            new MemoryStream(file), new SnapshotLoadOptions { MaxUnpackedBytes = 0 }, TestContext.Current.CancellationToken));
    }

    [Fact] // ADR-1001: a file not packed is held to no length, since it is as long as it is
    public async Task A_file_that_is_not_packed_is_held_to_no_length()
    {
        var snapshot = await Schema.ReadAsync(
            new MemoryStream(Encoding.UTF8.GetBytes(Text)), new SnapshotLoadOptions { MaxUnpackedBytes = 1 }, TestContext.Current.CancellationToken);

        Assert.Equal(5_000, snapshot.RowCount);
    }

    [Fact] // ADR-1001: a line that is skipped may be longer than the buffer the file is read through
    public void A_skipped_line_may_be_longer_than_the_buffer()
    {
        var longLine = new string('x', 500);
        var schema = Schema with { SkipLines = 1, Comment = '#', SkipEmptyLines = true };

        var snapshot = Read(schema, Encoding.UTF8.GetBytes($"{longLine}\r\n#{longLine}\r\nA,B\r\n\r\n#{longLine}\r\nx,1\r\n"), bufferSize: 16, chunk: 3);

        Assert.Equal(["x"], Values(snapshot, "A"));
    }

    [Fact] // ADR-1001: two Schemas that differ in how the file is cut are not equal
    public void Schemas_that_cut_a_file_otherwise_are_not_equal()
    {
        Assert.NotEqual(Schema, Schema with { Quote = CsvQuote.None });
        Assert.NotEqual(Schema, Schema with { SkipLines = 1 });
        Assert.NotEqual(Schema, Schema with { Comment = '#' });
        Assert.NotEqual(Schema, Schema with { SkipEmptyLines = true });
        Assert.Equal(Schema with { Comment = '#' }, Schema with { Comment = '#' });
    }

    private sealed class Told(List<SnapshotProgress> told) : IProgress<SnapshotProgress>
    {
        public void Report(SnapshotProgress value) => told.Add(value);
    }
}
