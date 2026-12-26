using ExGrid.Data.Csv;
using ExGrid.Data.Parquet;

namespace ExGrid.Data;

/// <summary>
/// A Snapshot from an Apache Parquet file (ADR-1008), which pandas, Polars, DuckDB and Spark write.
/// <para>
/// The file says its own types, so nothing is declared: a text is a Text, a <c>DECIMAL</c> a Decimal, exactly, a whole
/// number an Integer, a date, a time and a timestamp a Date, a <c>FLOAT</c> or a <c>DOUBLE</c> a Double, and a
/// <c>BOOLEAN</c> a Boolean. Pages compressed with SNAPPY, GZIP, ZSTD or LZ4_RAW are unpacked by this package itself.
/// Only the footer and the pages of the columns read are read of a stream that can be moved about in; one that cannot
/// is held whole first.
/// </para>
/// <para>
/// A read either yields a Snapshot or fails whole (<see cref="SnapshotException"/>), naming the column, and the row where
/// a value is the problem: a column of a type a Snapshot does not hold, such as a list, a value its kind cannot hold, a
/// codec or an encoding this reader does not know, a Record Key that is Blank or carried twice, a file that would take
/// more than <see cref="SnapshotLoadOptions.MaxUnpackedBytes"/>, and bytes that are cut short, damaged, encrypted or not
/// Parquet.
/// </para>
/// </summary>
public static class SnapshotParquet
{
    /// <summary>
    /// Reads <paramref name="stream"/>, from where it stands to its end, into a Snapshot, in slices sized by time that
    /// yield between them and report progress (<see cref="SnapshotLoadOptions"/>). A cancelled load throws
    /// <see cref="OperationCanceledException"/> and yields nothing. The stream is read, never closed.
    /// </summary>
    /// <exception cref="ArgumentException">The columns to read contradict themselves; the message says how.</exception>
    /// <exception cref="SnapshotException">The file is refused.</exception>
    public static ValueTask<Snapshot> ReadAsync(
        Stream stream, ParquetReadOptions? read = null, SnapshotLoadOptions? options = null, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(stream);
        var asked = Checked(read);
        return ReadWholeAsync();

        async ValueTask<Snapshot> ReadWholeAsync()
        {
            cancellationToken.ThrowIfCancellationRequested();
            var most = options?.MaxUnpackedBytes ?? SnapshotLoadOptions.DefaultMaxUnpackedBytes;
            var source = await ParquetSource.OfAsync(stream, most, cancellationToken).ConfigureAwait(false);
            return await ParquetLoad.ReadAsync(source, asked, options, cancellationToken).ConfigureAwait(false);
        }
    }

    /// <summary>Reads a file already held whole, as
    /// <see cref="ReadAsync(Stream, ParquetReadOptions?, SnapshotLoadOptions?, CancellationToken)"/> reads a stream.</summary>
    /// <exception cref="ArgumentException">The columns to read contradict themselves; the message says how.</exception>
    /// <exception cref="SnapshotException">The file is refused.</exception>
    public static ValueTask<Snapshot> ReadAsync(
        ReadOnlyMemory<byte> file, ParquetReadOptions? read = null, SnapshotLoadOptions? options = null, CancellationToken cancellationToken = default)
        => ParquetLoad.ReadAsync(new ParquetSource.Held(file), Checked(read), options, cancellationToken);

    /// <summary>Reads the file at <paramref name="path"/>, as
    /// <see cref="ReadAsync(Stream, ParquetReadOptions?, SnapshotLoadOptions?, CancellationToken)"/> reads a stream.</summary>
    /// <exception cref="ArgumentException">The columns to read contradict themselves; the message says how.</exception>
    /// <exception cref="SnapshotException">The file is refused.</exception>
    public static async ValueTask<Snapshot> ReadAsync(
        string path, ParquetReadOptions? read = null, SnapshotLoadOptions? options = null, CancellationToken cancellationToken = default)
    {
        ArgumentException.ThrowIfNullOrEmpty(path);
        await using var stream = CsvLoad.OpenFile(path);
        return await ReadAsync(stream, read, options, cancellationToken).ConfigureAwait(false);
    }

    private static ParquetReadOptions Checked(ParquetReadOptions? read)
    {
        read ??= new ParquetReadOptions();
        if (read.Columns is not { } names)
            return read;
        // A copy, so that what was checked is what is read.
        string[] columns = [.. names];
        if (Array.Exists(columns, name => name is null))
            throw new ArgumentException("The columns to read are a list of their names, and one is null.", nameof(read));
        if (columns.Length == 0)
            throw new ArgumentException("The columns to read name no column; leave them out to read every one.", nameof(read));
        if (Array.Find(columns, name => Array.IndexOf(columns, name) != Array.LastIndexOf(columns, name)) is { } twice)
            throw new ArgumentException($"The columns to read name '{twice}' twice.", nameof(read));
        if (read.RecordKey is { } key && !columns.Contains(key))
            throw new ArgumentException($"The Record Key '{key}' is not one of the columns to read.", nameof(read));
        return new ParquetReadOptions { Columns = columns, RecordKey = read.RecordKey };
    }
}
