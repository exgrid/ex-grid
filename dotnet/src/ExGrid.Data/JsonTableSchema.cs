using ExGrid.Data.Csv;
using ExGrid.Data.JsonTables;

namespace ExGrid.Data;

/// <summary>
/// How a JSON file of rows is read into a Snapshot (ADR-1007): how it lays its rows out, and each column's kind and
/// the member it is read from. JSON tells no decimal from a double, no integer and no date, so the kinds are declared,
/// never guessed. A member no column reads is passed over.
/// <para>
/// The file is read as bytes, straight into the Snapshot's columns, with no object made per row. It is in UTF-8, as
/// JSON is, or in UTF-16 where its byte-order mark says so; one packed with gzip is unpacked as it is read
/// (ADR-1001).
/// </para>
/// <para>
/// A load either yields a Snapshot or fails whole (<see cref="SnapshotException"/>), naming the row, counted from one,
/// and the column: a value its kind does not read, a row that is not an object, a member written twice in a row, a
/// declared member no row has, columns of different lengths, and a Record Key that is Blank or carried twice; and so
/// does a file that is not JSON, naming the line.
/// </para>
/// </summary>
/// <param name="Columns">The columns to read, in the order the Snapshot holds them.</param>
public sealed record JsonTableSchema(IReadOnlyList<JsonTableColumn> Columns)
{
    /// <summary>How the file lays its rows out. A list of objects by default.</summary>
    public JsonTableLayout Layout { get; init; }

    /// <summary>
    /// The name of the column that is the Record Key: a Text or Integer column whose value tells each row from every
    /// other. A Blank key, and a key carried by two rows, fail the load. None by default.
    /// </summary>
    public string? RecordKey { get; init; }

    /// <summary>
    /// Reads <paramref name="stream"/>, from where it stands to its end, into a Snapshot, in slices sized by time that
    /// yield between them and report progress (<see cref="SnapshotLoadOptions"/>). A cancelled load throws
    /// <see cref="OperationCanceledException"/> and yields nothing. The stream is read, never closed.
    /// </summary>
    /// <exception cref="ArgumentException">The Schema contradicts itself; the message says how.</exception>
    /// <exception cref="SnapshotException">The file is refused, naming the row and the column.</exception>
    public ValueTask<Snapshot> ReadAsync(Stream stream, SnapshotLoadOptions? options = null, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(stream);
        return JsonLoad.ReadAsync(this, stream, options, cancellationToken, CsvLoad.DefaultBufferSize);
    }

    /// <summary>Reads the file at <paramref name="path"/> into a Snapshot, as
    /// <see cref="ReadAsync(Stream, SnapshotLoadOptions?, CancellationToken)"/> reads a stream.</summary>
    /// <exception cref="ArgumentException">The Schema contradicts itself; the message says how.</exception>
    /// <exception cref="SnapshotException">The file is refused, naming the row and the column.</exception>
    public async ValueTask<Snapshot> ReadAsync(string path, SnapshotLoadOptions? options = null, CancellationToken cancellationToken = default)
    {
        ArgumentException.ThrowIfNullOrEmpty(path);
        await using var stream = CsvLoad.OpenFile(path);
        return await ReadAsync(stream, options, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>Whether two Schemas are declared alike, their columns compared one by one.</summary>
    public bool Equals(JsonTableSchema? other)
        => other is not null
            && Layout == other.Layout
            && RecordKey == other.RecordKey
            && (ReferenceEquals(Columns, other.Columns)
                || (Columns is not null && other.Columns is not null && Columns.SequenceEqual(other.Columns)));

    /// <summary>A hash of what <see cref="Equals(JsonTableSchema?)"/> compares.</summary>
    public override int GetHashCode() => HashCode.Combine(Layout, RecordKey, Columns?.Count);
}
