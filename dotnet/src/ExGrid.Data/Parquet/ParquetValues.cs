namespace ExGrid.Data.Parquet;

/// <summary>How a <see cref="ParquetValues"/> holds what it does.</summary>
internal enum ParquetValuesKind
{
    /// <summary>Values of one width, one after another, in the byte order the file has them in.</summary>
    Fixed,

    /// <summary>Values of any length, each somewhere in the bytes.</summary>
    Text,

    /// <summary>True as 1 and false as 0.</summary>
    Flags,

    /// <summary>Entries of the column's dictionary, by their codes.</summary>
    Codes,
}

/// <summary>The values of a page, or of a column's dictionary, plainly: whichever way the file writes them (ADR-1008).</summary>
internal sealed class ParquetValues
{
    public required ParquetValuesKind Kind { get; init; }

    public required int Count { get; init; }

    public ReadOnlyMemory<byte> Bytes { get; init; }

    /// <summary>The bytes a value of <see cref="ParquetValuesKind.Fixed"/> takes.</summary>
    public int Width { get; init; }

    /// <summary>Whether each is an integer, whose lowest byte comes first, rather than bytes.</summary>
    public bool Integers { get; init; }

    /// <summary>Where each value of <see cref="ParquetValuesKind.Text"/> begins in the bytes.</summary>
    public int[] Starts { get; init; } = [];

    public int[] Lengths { get; init; } = [];

    public byte[] Flags { get; init; } = [];

    public int[] Codes { get; init; } = [];

    /// <summary>The value's own bytes.</summary>
    public ReadOnlySpan<byte> this[int index] => Kind == ParquetValuesKind.Fixed
        ? Bytes.Span.Slice(index * Width, Width)
        : Bytes.Span.Slice(Starts[index], Lengths[index]);
}
