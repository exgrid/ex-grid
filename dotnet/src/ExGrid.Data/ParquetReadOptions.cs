namespace ExGrid.Data;

/// <summary>Which of a Parquet file's columns a read takes (ADR-1008). The file says their types itself.</summary>
public sealed class ParquetReadOptions
{
    /// <summary>
    /// The columns to read, by name, in the order the Snapshot holds them; every column of the file, in its order, when
    /// <see langword="null"/>, the default. Only their pages are read, so a few columns of a wide file cost what they
    /// hold.
    /// </summary>
    public IReadOnlyList<string>? Columns { get; init; }

    /// <summary>
    /// The name of the column that is the Record Key: a Text or Integer column whose value tells each row from every
    /// other. A Blank key, and a key carried by two rows, fail the load. None by default.
    /// </summary>
    public string? RecordKey { get; init; }
}
