using System.Buffers.Binary;
using Xunit;

namespace ExGrid.Data.Tests;

/// <summary>What the shared cases do not hold of a Parquet file (ADR-1008): what is read of a stream, slices and
/// progress, a cancelled read, bytes changed on the way, and a file read from its path.</summary>
public class ParquetLoadTests
{
    private static readonly string Files = Path.Combine(AppContext.BaseDirectory, "cases", "parquet", "files");

    private static CancellationToken Stop => TestContext.Current.CancellationToken;

    private static byte[] FileOf(string name) => File.ReadAllBytes(Path.Combine(Files, name));

    [Fact] // ADR-1008: of a stream that can be moved about in, only the footer and the pages of the columns named are read
    public async Task Only_the_footer_and_the_columns_named_are_read()
    {
        // A mebibyte of nothing before the footer, as other columns' pages would lie there.
        var bytes = FileOf("kinds.parquet");
        var footer = bytes.Length - 8 - BinaryPrimitives.ReadInt32LittleEndian(bytes.AsSpan(bytes.Length - 8));
        var file = new CountedStream([.. bytes[..footer], .. new byte[1 << 20], .. bytes[footer..]]);

        var snapshot = await SnapshotParquet.ReadAsync(file, new ParquetReadOptions { Columns = ["int8", "text"] }, cancellationToken: Stop);

        Assert.Equal([-128L, "Rates"], snapshot.Columns.Select(column => snapshot.ValueAt(snapshot.Rows.First(), column)));
        // The end of the file is read at once, up to 64 KiB of it, where most files' footers are whole.
        Assert.InRange(file.Taken, 1 << 16, (1 << 16) + 1000);
    }

    [Fact] // ADR-1008: a stream that cannot be moved about in is held whole, to the bytes the read allows
    public async Task A_stream_read_once_is_held_to_the_limit()
    {
        var bytes = FileOf("trades-snappy-v1.parquet");
        var refused = await Assert.ThrowsAsync<SnapshotException>(async ()
            => await SnapshotParquet.ReadAsync(new CsvFixtures.Trickle(bytes, 100, seekable: false), options: new SnapshotLoadOptions { MaxUnpackedBytes = bytes.Length - 1 }, cancellationToken: Stop));
        Assert.Contains($"than the {bytes.Length - 1:N0} bytes the read allows", refused.Message, StringComparison.Ordinal);
    }

    [Fact] // ADR-1008: a read yields between slices, tells how far it has come and ends at every row
    public async Task Progress_ends_at_every_row()
    {
        var told = new List<SnapshotProgress>();
        var yields = 0;
        var options = new SnapshotLoadOptions
        {
            SliceBudget = TimeSpan.Zero,
            Yield = () =>
            {
                yields++;
                return default;
            },
            Progress = new CsvFixtures.Told(told),
        };
        var snapshot = await SnapshotParquet.ReadAsync(FileOf("trades-snappy-v1.parquet"), options: options, cancellationToken: Stop);

        // Three row groups of six columns, several pages each.
        Assert.True(yields > 40);
        var read = told.Where(progress => progress.Bytes is not null).ToList();
        Assert.Equal(new SnapshotProgress(snapshot.RowCount, snapshot.RowCount, read[^1].TotalBytes, read[^1].TotalBytes), read[^1]);
        Assert.Equal(read.OrderBy(progress => progress.Rows), read);
        Assert.Equal(read.OrderBy(progress => progress.Bytes), read);
        Assert.All(read, progress => Assert.Equal((snapshot.RowCount, read[^1].TotalBytes), (progress.TotalRows, progress.TotalBytes)));
    }

    [Fact] // ADR-1008: a cancelled read throws and yields nothing
    public async Task A_cancelled_read_yields_nothing()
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
        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () => await SnapshotParquet.ReadAsync(FileOf("trades-snappy-v1.parquet"), options: options, cancellationToken: stop.Token));
    }

    [Fact] // ADR-1008: bytes changed on the way are refused by name or read, and never fail the reader otherwise
    public async Task Changed_bytes_are_refused_or_read()
    {
        // The same changes every run.
        var random = new Random(1);
        var names = Directory.GetFiles(Files).Where(path => new FileInfo(path).Length > 60).Order(StringComparer.Ordinal).ToList();
        var (read, refused) = (0, 0);
        foreach (var name in names)
        {
            var whole = await File.ReadAllBytesAsync(name, Stop);
            for (var i = 0; i < 40; i++)
            {
                var changed = whole.ToArray();
                for (var c = i % 3; c >= 0; c--)
                    changed[4 + random.Next(changed.Length - 8)] = (byte)random.Next(256);
                try
                {
                    await SnapshotParquet.ReadAsync(changed, options: new SnapshotLoadOptions { MaxUnpackedBytes = 1_000_000 }, cancellationToken: Stop);
                    read++;
                }
                catch (SnapshotException)
                {
                    refused++;
                }
            }
        }
        Assert.True(read > 100);
        Assert.True(refused > names.Count * 20);
    }

    [Fact] // ADR-1008: a file is read from its path too
    public async Task A_file_is_read_from_its_path()
    {
        var path = Path.Combine(Files, "trades-snappy-v1.parquet");
        Assert.Equal((await SnapshotParquet.ReadAsync(FileOf("trades-snappy-v1.parquet"), cancellationToken: Stop)).RowCount, (await SnapshotParquet.ReadAsync(path, cancellationToken: Stop)).RowCount);
    }

    /// <summary>A stream over a file that keeps count of the bytes taken of it.</summary>
    private sealed class CountedStream(byte[] file) : Stream
    {
        public long Taken { get; private set; }

        public override long Position { get; set; }

        public override long Length => file.Length;

        public override bool CanRead => true;

        public override bool CanSeek => true;

        public override bool CanWrite => false;

        public override int Read(byte[] buffer, int offset, int count)
        {
            var read = (int)Math.Min(count, Length - Position);
            file.AsSpan((int)Position, read).CopyTo(buffer.AsSpan(offset));
            Position += read;
            Taken += read;
            return read;
        }

        public override long Seek(long offset, SeekOrigin origin) => Position = origin switch
        {
            SeekOrigin.Begin => offset,
            SeekOrigin.Current => Position + offset,
            _ => Length + offset,
        };

        public override void Flush() { }

        public override void SetLength(long value) => throw new NotSupportedException();

        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }
}
