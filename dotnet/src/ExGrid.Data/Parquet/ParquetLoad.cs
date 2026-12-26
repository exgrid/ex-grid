using System.Buffers.Binary;
using System.Globalization;
using ExGrid.Data.Csv;

namespace ExGrid.Data.Parquet;

/// <summary>
/// Reads a Parquet file into a <see cref="SnapshotColumnsBuilder"/> (ADR-1008): the footer first, which says the columns
/// and where each one's pages lie, and then the pages of the columns asked for and of no other, a row group at a time.
/// </summary>
internal static class ParquetLoad
{
    /// <summary>The bytes read from the end at first, which hold most files' footers whole.</summary>
    private const int EndingRead = 1 << 16;

    /// <summary>The most columns a refusal lists.</summary>
    private const int Listed = 20;

    /// <summary>What a file begins and ends with, and what one whose footer is encrypted does.</summary>
    private static ReadOnlySpan<byte> Magic => "PAR1"u8;

    private static ReadOnlySpan<byte> EncryptedMagic => "PARE"u8;

    public static async ValueTask<Snapshot> ReadAsync(
        ParquetSource source, ParquetReadOptions read, SnapshotLoadOptions? options, CancellationToken cancellationToken)
    {
        var most = options?.MaxUnpackedBytes ?? SnapshotLoadOptions.DefaultMaxUnpackedBytes;
        var footer = await FooterOfAsync(source, cancellationToken).ConfigureAwait(false);
        cancellationToken.ThrowIfCancellationRequested();
        var builder = new SnapshotColumnsBuilder(options, cancellationToken);
        var columns = Chosen(footer, read, builder);
        var rows = footer.Rows;
        if (rows > int.MaxValue)
            throw new SnapshotException(string.Create(CultureInfo.InvariantCulture, $"The Parquet file holds {rows:N0} rows, more than the {int.MaxValue:N0} a Snapshot holds."));
        if (columns.Length == 0 && rows > 0)
            throw new SnapshotException(string.Create(CultureInfo.InvariantCulture, $"The Parquet file holds {rows:N0} rows and no column, and a Snapshot holds rows only in its columns."));
        // A run of one value takes a few bytes however many rows it is, so what the rows will take is asked first.
        if (rows * columns.Length * 8 > most)
        {
            throw new SnapshotException(string.Create(CultureInfo.InvariantCulture,
                $"The Parquet file holds {rows:N0} rows in the {columns.Length} columns read, which take more than the {most:N0} bytes the read allows."));
        }
        builder.TotalRows = rows;
        var budget = new UnpackedBudget(most);
        var totalBytes = 0L;
        foreach (var group in footer.Groups)
        {
            foreach (var (_, leaf, _) in columns)
                totalBytes = Math.Min(long.MaxValue / 2, totalBytes + group.Chunks[leaf.Ordinal].Length);
        }
        var bytes = 0L;
        var cells = 0L;
        var groupStart = 0L;
        foreach (var group in footer.Groups)
        {
            foreach (var (name, leaf, reader) in columns)
            {
                var chunk = group.Chunks[leaf.Ordinal];
                if (chunk.Encrypted)
                    throw new SnapshotException(null, name, "the Parquet file holds this column encrypted, and an encrypted column is not read.");
                if (chunk.Length > source.Length - chunk.Start)
                    throw ParquetFooter.Malformed("the pages of this column lie outside the file", name);
                var pages = new ColumnPages(await source.ReadAsync(chunk.Start, chunk.Length, cancellationToken).ConfigureAwait(false), leaf, name, chunk, (int)group.Rows, budget);
                reader.Adopt(null);
                var row = groupStart;
                while (pages.Next() is { } page)
                {
                    if (page.Values.Kind == ParquetValuesKind.Codes)
                        reader.Adopt(pages.Dictionary);
                    var value = 0;
                    for (var start = 0; start < page.Rows; start += ParquetColumnReader.SliceRows)
                    {
                        var length = Math.Min(ParquetColumnReader.SliceRows, page.Rows - start);
                        var (held, refused) = ReadSlice(reader, page, start, length, value);
                        if (refused is { } refusal)
                            throw new SnapshotException(row + refusal.Row + 1, name, refusal.Reason);
                        value += held;
                        row += length;
                        cells += length;
                        await builder.CheckpointAtAsync(cells / columns.Length, bytes + page.End, totalBytes).ConfigureAwait(false);
                    }
                }
                bytes += chunk.Length;
            }
            groupStart += group.Rows;
        }
        cancellationToken.ThrowIfCancellationRequested();
        builder.Report(new SnapshotProgress(rows, rows, totalBytes, totalBytes));
        return await builder.BuildAsync().ConfigureAwait(false);
    }

    /// <summary>Reads a run of a page's rows, whose values are the page's from the <paramref name="value"/>th on: how many
    /// values it has, and the row and the reason of the first one refused.</summary>
    private static (int Held, (int Row, string Reason)? Refused) ReadSlice(ParquetColumnReader reader, ParquetPage page, int start, int rows, int value)
    {
        var blanks = page.Blanks is null ? default : page.Blanks.AsSpan(start, rows);
        var held = rows - blanks.Count((byte)1);
        if (held == rows)
            blanks = default;
        if (reader.Take(page.Values, value, held, out var at) is { } reason)
            return (held, (RowOf(blanks, at), reason));
        reader.Append(rows, blanks, held);
        return (held, null);
    }

    /// <summary>The row that has the value <paramref name="at"/> of a run whose Blanks are <paramref name="blanks"/>.</summary>
    private static int RowOf(ReadOnlySpan<byte> blanks, int at)
    {
        if (blanks.IsEmpty)
            return at;
        var row = 0;
        for (var left = at; ; row++)
        {
            if (blanks[row] == 0 && left-- == 0)
                return row;
        }
    }

    private static async ValueTask<ParquetFooter> FooterOfAsync(ParquetSource source, CancellationToken cancellationToken)
    {
        var beginning = await source.ReadAsync(0, Math.Min(4, source.Length), cancellationToken).ConfigureAwait(false);
        if (beginning.Span.SequenceEqual(EncryptedMagic))
            throw new SnapshotException("The Parquet file is encrypted, and an encrypted file is not read.");
        if (!beginning.Span.SequenceEqual(Magic))
            throw new SnapshotException("The bytes are not a Parquet file: they do not begin with PAR1.");
        var length = (int)Math.Min(EndingRead, source.Length);
        var ending = await source.ReadAsync(source.Length - length, length, cancellationToken).ConfigureAwait(false);
        if (source.Length < 12 || !ending.Span[^4..].SequenceEqual(Magic))
            throw new SnapshotException("The Parquet file is cut short: it does not end with PAR1.");
        var size = BinaryPrimitives.ReadUInt32LittleEndian(ending.Span[^8..]);
        if (size > source.Length - 12)
            throw ParquetFooter.Malformed("its footer is longer than the file");
        var footer = size + 8L <= length
            ? ending[^(int)(size + 8)..^8]
            : await source.ReadAsync(source.Length - 8 - size, size, cancellationToken).ConfigureAwait(false);
        return ParquetFooter.Read(footer);
    }

    /// <summary>The columns to read, each with what reads it.</summary>
    private static (string Name, ParquetLeaf Leaf, ParquetColumnReader Reader)[] Chosen(ParquetFooter footer, ParquetReadOptions read, SnapshotColumnsBuilder builder)
    {
        var fields = footer.Fields;
        var byName = new Dictionary<string, ParquetField>(StringComparer.Ordinal);
        var twice = new HashSet<string>(StringComparer.Ordinal);
        foreach (var field in fields)
        {
            if (!byName.TryAdd(field.Name, field))
                twice.Add(field.Name);
        }
        var picked = read.Columns is null ? fields : [.. read.Columns.Select(name => byName.TryGetValue(name, out var field) ? field : throw Missing(name))];
        var columns = new (string Name, ParquetLeaf Leaf, ParquetColumnReader Reader)[picked.Length];
        for (var i = 0; i < picked.Length; i++)
        {
            var field = picked[i];
            var name = field.Name;
            if (name.Length == 0)
                throw new SnapshotException(string.Create(CultureInfo.InvariantCulture, $"The Parquet file's column {i + 1} has no name; every column of a Snapshot is named."));
            if (twice.Contains(name))
                throw new SnapshotException(null, name, "the Parquet file has two columns of this name, and a column's name is unique within a Snapshot.");
            if (field.Leaf is not { } leaf || ParquetColumnReader.For(name, leaf, builder) is not { } reader)
                throw new SnapshotException(null, name, $"the Parquet type {field.TypeName} is not one a Snapshot reads; name the columns to read to leave it out.");
            columns[i] = (name, leaf, reader);
        }
        if (read.RecordKey is { } key)
        {
            var column = builder.Columns.FirstOrDefault(each => each.Name == key) ?? throw Missing(key);
            if (column.Kind is not (SnapshotKind.Text or SnapshotKind.Integer))
                throw new SnapshotException(null, key, $"a Record Key is a Text or an Integer column; this one is {column.Kind}.");
            builder.Key(key);
        }
        return columns;

        SnapshotException Missing(string name)
        {
            var names = string.Join(", ", fields.Take(Listed).Select(field => $"'{field.Name}'"));
            var more = fields.Length > Listed ? string.Create(CultureInfo.InvariantCulture, $" and {fields.Length - Listed:N0} more") : "";
            return new SnapshotException($"The Parquet file has no column '{name}'; {(fields.Length == 0 ? "it has none" : $"it has {names}{more}")}.");
        }
    }
}

/// <summary>A file read a part at a time.</summary>
internal abstract class ParquetSource
{
    public abstract long Length { get; }

    /// <summary>The <paramref name="length"/> bytes from <paramref name="start"/> on, which the caller knows the file has.</summary>
    public abstract ValueTask<ReadOnlyMemory<byte>> ReadAsync(long start, long length, CancellationToken cancellationToken);

    /// <summary>What reads <paramref name="stream"/> from where it stands: a part at a time where it can be moved about in,
    /// and held whole, of at most <paramref name="most"/> bytes, where it cannot.</summary>
    public static async ValueTask<ParquetSource> OfAsync(Stream stream, long most, CancellationToken cancellationToken)
    {
        if (CsvLoad.Remaining(stream) is { } length)
            return new Seekable(stream, stream.Position, length);
        var held = new MemoryStream();
        var buffer = new byte[1 << 16];
        while (await stream.ReadAsync(buffer, cancellationToken).ConfigureAwait(false) is var read and > 0)
        {
            if (held.Length + read > Math.Min(most, Array.MaxLength))
                throw new UnpackedBudget(most).Refusal();
            held.Write(buffer, 0, read);
        }
        return new Held(held.GetBuffer().AsMemory(0, (int)held.Length));
    }

    public sealed class Held(ReadOnlyMemory<byte> bytes) : ParquetSource
    {
        public override long Length => bytes.Length;

        public override ValueTask<ReadOnlyMemory<byte>> ReadAsync(long start, long length, CancellationToken cancellationToken)
            => ValueTask.FromResult(bytes.Slice((int)start, (int)length));
    }

    private sealed class Seekable(Stream stream, long origin, long length) : ParquetSource
    {
        public override long Length => length;

        public override async ValueTask<ReadOnlyMemory<byte>> ReadAsync(long start, long count, CancellationToken cancellationToken)
        {
            if (count > Array.MaxLength)
                throw ParquetFooter.Malformed(string.Create(CultureInfo.InvariantCulture, $"a part of it is {count:N0} bytes long, more than is read at once"));
            var bytes = new byte[count];
            stream.Position = origin + start;
            await stream.ReadExactlyAsync(bytes, cancellationToken).ConfigureAwait(false);
            return bytes;
        }
    }
}
