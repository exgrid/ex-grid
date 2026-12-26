using System.Globalization;
using ExGrid.Compression;

namespace ExGrid.Data.Parquet;

/// <summary>A page's rows.</summary>
/// <param name="Rows">How many.</param>
/// <param name="Blanks">1 for each row that is Blank; <see langword="null"/> where none is.</param>
/// <param name="Values">The values of the rows that are not Blank, in order.</param>
/// <param name="End">Where the page ends in the column's bytes.</param>
internal sealed record ParquetPage(int Rows, byte[]? Blanks, ParquetValues Values, int End);

/// <summary>The bytes a read may still unpack, over every column's pages together.</summary>
internal sealed class UnpackedBudget
{
    private readonly long most;

    public UnpackedBudget(long most) => this.most = Left = most;

    public long Left { get; private set; }

    public void Spend(long bytes)
    {
        if (bytes > Left)
            throw Refusal();
        Left -= bytes;
    }

    public SnapshotException Refusal()
        => new(string.Create(CultureInfo.InvariantCulture, $"The Parquet file unpacks to more than the {most:N0} bytes the read allows."));
}

/// <summary>
/// The pages of one column's row group (github.com/apache/parquet-format, README.md and Compression.md; ADR-1008), one
/// after another, until they hold its rows: each unpacked, held to its checksum where it carries one, and read into
/// which of its rows are Blank and the values of the others.
/// </summary>
internal sealed class ColumnPages
{
    private static readonly string[] EncodingNames =
    [
        "PLAIN", "", "PLAIN_DICTIONARY", "RLE", "BIT_PACKED", "DELTA_BINARY_PACKED", "DELTA_LENGTH_BYTE_ARRAY", "DELTA_BYTE_ARRAY",
        "RLE_DICTIONARY", "BYTE_STREAM_SPLIT", "ALP",
    ];

    private readonly ReadOnlyMemory<byte> bytes;
    private readonly ParquetLeaf column;
    private readonly string name;
    private readonly Codec? codec;
    private readonly UnpackedBudget budget;
    private int left;
    private int at;

    public ColumnPages(ReadOnlyMemory<byte> bytes, ParquetLeaf column, string name, ColumnChunk chunk, int rows, UnpackedBudget budget)
    {
        this.bytes = bytes;
        this.column = column;
        this.name = name;
        codec = CodecOf(chunk.Codec, name);
        this.budget = budget;
        left = rows;
    }

    /// <summary>The entries the pages' codes say, once their page has been read.</summary>
    public ParquetValues? Dictionary { get; private set; }

    /// <summary>The next page that holds rows; <see langword="null"/> once every row has been read.</summary>
    public ParquetPage? Next()
    {
        while (left > 0)
        {
            try
            {
                if (Read() is { } page)
                {
                    left -= page.Rows;
                    return page;
                }
            }
            catch (BrokenParquetException e)
            {
                throw ParquetFooter.Malformed($"a page of this column cannot be read, because {e.Message}", name, e);
            }
        }
        return null;
    }

    /// <summary>Reads a page; <see langword="null"/> for one that holds no rows of its own.</summary>
    private ParquetPage? Read()
    {
        // PageHeader: type (1), uncompressed_page_size (2), compressed_page_size (3), crc (4).
        var (header, end) = ThriftStruct.Read(bytes, at);
        var length = header.Count(3);
        if (length > bytes.Length - end)
            throw BrokenParquetException.EndsEarly();
        at = end + (int)length;
        var body = bytes.Slice(end, (int)length);
        if (header.Integer(4) is { } checksum && Crc32.Of(body.Span) != unchecked((uint)checksum))
            throw ParquetFooter.Malformed("a page of this column does not match its checksum", name);
        // DATA_PAGE 0, INDEX_PAGE 1, DICTIONARY_PAGE 2, DATA_PAGE_V2 3.
        var type = header.Count(1);
        var size = header.Count(2);
        if (size > int.MaxValue)
            throw new BrokenParquetException("it is said to hold more than a page does");
        if (type == 1)
            return null;
        if (type is not (0 or 2 or 3))
            throw ParquetFooter.Malformed($"a page of this column is of the kind {type}, which the format does not have", name);
        // The levels of a page of the second kind stand before its values, and are not packed.
        var levels = type == 3 ? LevelsOf(header, body.Length) : 0;
        if (levels > size)
            throw BrokenParquetException.EndsEarly();
        var packed = type != 3 || header.Needed(8).Flag(7) != false;
        budget.Spend(size);
        var values = Unpacked(body[levels..], (int)size - levels, packed);
        switch (type)
        {
            case 2:
                ReadDictionary(header, values);
                return null;
            case 0:
                return First(header, values);
            default:
                return Second(header, body, values);
        }
    }

    private ReadOnlyMemory<byte> Unpacked(ReadOnlyMemory<byte> body, int size, bool packed)
    {
        if (codec is null || !packed)
        {
            return body.Length == size
                ? body
                : throw ParquetFooter.Malformed(string.Create(CultureInfo.InvariantCulture, $"a page of this column does not hold the {size:N0} bytes it is said to"), name);
        }
        // A page of nothing but Blanks has no values, and some writers write nothing packed for it.
        if (size == 0)
            return default;
        try
        {
            return codec.Unpack(body, size);
        }
        catch (BrokenCompressionException e)
        {
            throw ParquetFooter.Malformed($"a page of this column, compressed with {codec.Name}, cannot be unpacked: {e.Message}", name, e);
        }
    }

    private void ReadDictionary(ThriftStruct header, ReadOnlyMemory<byte> values)
    {
        // DictionaryPageHeader: num_values (1), encoding (2).
        var dictionary = header.Needed(7);
        if (Dictionary is not null)
            throw new BrokenParquetException("it is a second dictionary");
        var encoding = dictionary.Count(2);
        if (encoding is not (0 or 2))
            throw Encoding(encoding);
        // An entry of any type but BOOLEAN takes a byte at least.
        var count = dictionary.Count(1);
        if (count > values.Length * 8L)
            throw BrokenParquetException.EndsEarly();
        Dictionary = Plain(values, (int)count);
    }

    /// <summary>A data page of the first kind: its levels and its values are packed together.</summary>
    private ParquetPage First(ThriftStruct header, ReadOnlyMemory<byte> values)
    {
        // DataPageHeader: num_values (1), encoding (2), definition_level_encoding (3).
        var data = header.Needed(5);
        var rows = RowsOf(data.Count(1));
        if (!column.Optional)
            return PageOf(rows, null, rows, data.Count(2), values);
        var levels = data.Count(3);
        if (levels != 3)
            throw Encoding(levels);
        var blanks = new byte[rows];
        var start = rows == 0 ? 0 : ParquetEncodings.RunsWithLength(values.Span, 1, blanks.AsSpan());
        return PageOf(rows, blanks, BlanksOf(blanks), data.Count(2), values[start..]);
    }

    /// <summary>A data page of the second kind: its levels stand before its values, as they are in the file.</summary>
    private ParquetPage Second(ThriftStruct header, ReadOnlyMemory<byte> body, ReadOnlyMemory<byte> values)
    {
        // DataPageHeaderV2: num_values (1), encoding (4), definition_levels_byte_length (5), repetition_levels_byte_length (6).
        var data = header.Needed(8);
        var rows = RowsOf(data.Count(1));
        if (!column.Optional)
            return PageOf(rows, null, rows, data.Count(4), values);
        var blanks = new byte[rows];
        var start = (int)data.Count(6);
        ParquetEncodings.Runs(body.Span[..(start + (int)data.Count(5))], start, 1, blanks.AsSpan());
        return PageOf(rows, blanks, BlanksOf(blanks), data.Count(4), values);
    }

    private int RowsOf(long rows) => rows > left ? throw new BrokenParquetException("it holds more rows than its row group") : (int)rows;

    private ParquetPage PageOf(int rows, byte[]? blanks, int held, long encoding, ReadOnlyMemory<byte> values)
        => new(rows, held == rows ? null : blanks, Values(encoding, values, held), at);

    private ParquetValues Values(long encoding, ReadOnlyMemory<byte> values, int count)
    {
        // A page of nothing but Blanks says an encoding and has no values in it.
        if (count == 0)
            return ParquetEncodings.Fixed(default, 0, integers: false, 0);
        var physical = column.Physical;
        switch (encoding)
        {
            case 0:
                return Plain(values, count);
            case 2 or 8:
                return Dictionary is null
                    ? throw new BrokenParquetException("it is written by a dictionary that is not there")
                    : ParquetEncodings.Codes(values.Span, count);
            case 3 when physical == PhysicalType.BOOLEAN:
                return ParquetEncodings.RunFlags(values.Span, count);
            case 5 when physical is PhysicalType.INT32 or PhysicalType.INT64:
                return ParquetEncodings.DeltaValues(values.Span, Width, count);
            case 6 when physical == PhysicalType.BYTE_ARRAY:
                return ParquetEncodings.LengthsThenTexts(values, 0, count);
            case 7 when physical is PhysicalType.BYTE_ARRAY or PhysicalType.FIXED_LEN_BYTE_ARRAY:
            {
                var whole = ParquetEncodings.FrontCoded(values, count, budget.Left) ?? throw budget.Refusal();
                budget.Spend(whole.Bytes.Length);
                return physical == PhysicalType.BYTE_ARRAY ? whole : ParquetEncodings.SameWidth(whole, Width);
            }
            case 9 when physical is not (PhysicalType.BOOLEAN or PhysicalType.BYTE_ARRAY or PhysicalType.INT96):
                return ParquetEncodings.SplitBytes(values.Span, Width, Integers, count);
            default:
                throw Encoding(encoding);
        }
    }

    private ParquetValues Plain(ReadOnlyMemory<byte> values, int count) => column.Physical switch
    {
        PhysicalType.BOOLEAN => ParquetEncodings.PlainFlags(values.Span, count),
        PhysicalType.BYTE_ARRAY => ParquetEncodings.PlainTexts(values, count),
        _ => ParquetEncodings.Fixed(values, Width, Integers, count),
    };

    /// <summary>The bytes a value of the column's type takes.</summary>
    private int Width => column.Physical switch
    {
        PhysicalType.FIXED_LEN_BYTE_ARRAY => column.Length,
        PhysicalType.INT96 => 12,
        PhysicalType.INT64 or PhysicalType.DOUBLE => 8,
        _ => 4,
    };

    private bool Integers => column.Physical is PhysicalType.INT32 or PhysicalType.INT64;

    private SnapshotException Encoding(long encoding)
    {
        var known = encoding < EncodingNames.Length ? EncodingNames[encoding] : "";
        var said = known.Length == 0 ? string.Create(CultureInfo.InvariantCulture, $"the encoding {encoding}") : known;
        return new SnapshotException(null, name, $"its values are written as {said}, which this reader does not read for the type {column.Physical}.");
    }

    /// <summary>The bytes the levels of a page of the second kind take, before its values.</summary>
    private static int LevelsOf(ThriftStruct header, int length)
    {
        var data = header.Needed(8);
        var (definition, repetition) = (data.Count(5), data.Count(6));
        return definition > length || repetition > length - definition ? throw BrokenParquetException.EndsEarly() : (int)(definition + repetition);
    }

    /// <summary>Turns levels, 1 for a value and 0 for none, into 1 for each Blank; and counts the values.</summary>
    private static int BlanksOf(Span<byte> levels)
    {
        var held = 0;
        foreach (ref var level in levels)
        {
            held += level;
            level = (byte)(1 - level);
        }
        return held;
    }

    private static Codec? CodecOf(long codec, string column) => codec switch
    {
        0 => null,
        1 => new Codec("SNAPPY", (packed, size) => Snappy.Unpack(packed.Span, size)),
        2 => new Codec("GZIP", (packed, size) => GZip.Unpack(packed, size)),
        6 => new Codec("ZSTD", (packed, size) => Zstd.UnpackFrames(packed.Span, size)),
        7 => new Codec("LZ4_RAW", (packed, size) => Lz4.UnpackRaw(packed.Span, size)),
        3 => throw Refused("LZO", column),
        4 => throw Refused("BROTLI", column),
        5 => throw Refused("LZ4", column),
        _ => throw Refused(string.Create(CultureInfo.InvariantCulture, $"the codec {codec}"), column),
    };

    private static SnapshotException Refused(string codec, string column) => new(null, column,
        $"its pages are compressed with {codec}, which this reader does not unpack; write the file with SNAPPY, ZSTD, GZIP or LZ4_RAW, or uncompressed.");

    /// <summary>What a page's bytes are packed with.</summary>
    private sealed record Codec(string Name, Func<ReadOnlyMemory<byte>, int, ReadOnlyMemory<byte>> Unpack);
}
