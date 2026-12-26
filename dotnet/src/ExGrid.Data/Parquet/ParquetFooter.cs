using System.Globalization;

namespace ExGrid.Data.Parquet;

/// <summary>The physical types, by the numbers the format gives them.</summary>
internal enum PhysicalType
{
    BOOLEAN,
    INT32,
    INT64,
    INT96,
    FLOAT,
    DOUBLE,
    BYTE_ARRAY,
    FIXED_LEN_BYTE_ARRAY,
}

/// <summary>What a column's bytes mean: the logical type, or the older converted type where there is none.</summary>
internal enum AnnotationId
{
    None,
    String,
    Enum,
    Json,
    Uuid,
    Date,
    Decimal,
    Time,
    Timestamp,
    Integer,

    /// <summary>One a Snapshot does not read.</summary>
    Other,
}

/// <summary>The units a time and a timestamp are counted in.</summary>
internal enum ParquetUnit
{
    MILLIS,
    MICROS,
    NANOS,
}

/// <summary>A column's annotation, with the parts its <paramref name="Id"/> has.</summary>
internal sealed record Annotation(
    AnnotationId Id, string Name = "", long Precision = 0, long Scale = 0, ParquetUnit Unit = default, long BitWidth = 0, bool Signed = false)
{
    public static readonly Annotation None = new(AnnotationId.None);
}

/// <summary>A column of plain values.</summary>
/// <param name="Physical">What its values are in the file.</param>
/// <param name="Length">The bytes of a value of <see cref="PhysicalType.FIXED_LEN_BYTE_ARRAY"/>.</param>
/// <param name="Annotation">What they mean.</param>
/// <param name="Optional">Whether a row may have no value, which its pages then say for each.</param>
/// <param name="Ordinal">Where the column stands among all the file's columns of plain values.</param>
internal sealed record ParquetLeaf(PhysicalType Physical, int Length, Annotation Annotation, bool Optional, int Ordinal)
{
    /// <summary>The column's type as a refusal names it.</summary>
    public string TypeName => Annotation.Id switch
    {
        AnnotationId.None => Physical == PhysicalType.FIXED_LEN_BYTE_ARRAY ? $"{Physical}({Length})" : Physical.ToString(),
        AnnotationId.Decimal => $"DECIMAL({Annotation.Precision}, {Annotation.Scale})",
        AnnotationId.Time or AnnotationId.Timestamp => $"{Annotation.Id.ToString().ToUpperInvariant()}({Annotation.Unit})",
        AnnotationId.Integer => $"{(Annotation.Signed ? "INT" : "UINT")}_{Annotation.BitWidth}",
        AnnotationId.Other => Annotation.Name,
        _ => Annotation.Id.ToString().ToUpperInvariant(),
    };
}

/// <summary>A column as the file's schema names it: of plain values, or nested, by what it is.</summary>
internal sealed record ParquetField(string Name, ParquetLeaf? Leaf, string Nested = "")
{
    public string TypeName => Leaf?.TypeName ?? Nested;
}

/// <summary>Where the pages of a column's row group lie.</summary>
internal readonly record struct ColumnChunk(long Codec, long Start, long Length, bool Encrypted);

/// <summary>A row group, its chunks by <see cref="ParquetLeaf.Ordinal"/>.</summary>
internal sealed record RowGroup(long Rows, ColumnChunk[] Chunks);

/// <summary>
/// A Parquet file's footer (github.com/apache/parquet-format, parquet.thrift), as much of it as a read takes
/// (ADR-1008): the columns with their types, and the row groups with where each column's pages lie.
/// </summary>
internal sealed record ParquetFooter(long Rows, ParquetField[] Fields, RowGroup[] Groups)
{
    /// <summary>The refusal of a file that does not hold what the format says.</summary>
    public static SnapshotException Malformed(string what, string? column = null, Exception? cause = null)
        => new(null, column, $"{(column is null ? "The" : "the")} Parquet file is malformed: {what}.", cause);

    /// <summary>Reads the footer's bytes.</summary>
    public static ParquetFooter Read(ReadOnlyMemory<byte> bytes)
    {
        try
        {
            return Of(ThriftStruct.Read(bytes, 0).Value);
        }
        catch (BrokenParquetException e)
        {
            throw Malformed($"its footer cannot be read, because {e.Message}", null, e);
        }
    }

    private static ParquetFooter Of(ThriftStruct file)
    {
        // FileMetaData: version (1), schema (2), num_rows (3), row_groups (4).
        var (fields, columns) = FieldsOf(file.Structs(2));
        var groups = Array.ConvertAll(file.Structs(4), group =>
        {
            // RowGroup: columns (1), total_byte_size (2), num_rows (3).
            var chunks = Array.ConvertAll(group.Structs(1), ChunkOf);
            if (chunks.Length != columns)
                throw new BrokenParquetException("a row group does not hold every column");
            return new RowGroup(group.Count(3), chunks);
        });
        var rows = file.Count(3);
        var held = UInt128.Zero;
        foreach (var group in groups)
            held += (UInt128)group.Rows;
        if (held != (UInt128)rows)
            throw new BrokenParquetException("its row groups do not hold the rows it says");
        return new ParquetFooter(rows, fields, groups);
    }

    private static ColumnChunk ChunkOf(ThriftStruct chunk)
    {
        // ColumnChunk: file_path (1), meta_data (3), crypto_metadata (8).
        if (chunk.Has(8))
            return new ColumnChunk(0, 0, 0, Encrypted: true);
        if (chunk.Has(1))
            throw new BrokenParquetException("a column of it lies in another file");
        // ColumnMetaData: codec (4), total_compressed_size (7), data_page_offset (9), dictionary_page_offset (11).
        var data = chunk.Needed(3);
        var pages = data.Count(9);
        // Some writers say 0 where there is no dictionary.
        var start = data.Integer(11) is { } dictionary and > 0 && dictionary < pages ? dictionary : pages;
        return new ColumnChunk(data.Count(4), start, data.Count(7), Encrypted: false);
    }

    /// <summary>The schema's own columns, and how many columns of plain values there are below them. The list holds the
    /// tree's elements one after another, each group before what is in it.</summary>
    private static (ParquetField[] Fields, int Columns) FieldsOf(ThriftStruct[] elements)
    {
        if (elements.Length == 0)
            throw new BrokenParquetException("its schema is empty");
        var at = 1;
        var columns = 0;
        var fields = new List<ParquetField>();
        for (var left = elements[0].Count(5); left > 0; left--)
        {
            var element = Next();
            var name = element.Text(4);
            var children = element.Integer(5);
            // SchemaElement: repetition_type (3), REQUIRED 0, OPTIONAL 1, REPEATED 2.
            var repetition = element.Integer(3);
            if (children > 0)
            {
                var annotation = AnnotationOf(element);
                fields.Add(new ParquetField(name, null, annotation.Id == AnnotationId.Other ? annotation.Name : "STRUCT"));
                Pass(children.Value);
                continue;
            }
            var ordinal = columns++;
            if (repetition == 2)
            {
                fields.Add(new ParquetField(name, null, "LIST"));
                continue;
            }
            // SchemaElement: type (1), type_length (2).
            var type = element.Count(1);
            if (type > (long)PhysicalType.FIXED_LEN_BYTE_ARRAY)
                throw new BrokenParquetException($"its column '{name}' is of a type the format does not have");
            var physical = (PhysicalType)type;
            var length = physical == PhysicalType.FIXED_LEN_BYTE_ARRAY ? element.Count(2) : 0;
            if (length > int.MaxValue)
                throw new BrokenParquetException($"its column '{name}' is of a type the format does not have");
            fields.Add(new ParquetField(name, new ParquetLeaf(physical, (int)length, AnnotationOf(element), repetition == 1, ordinal)));
        }
        if (at != elements.Length)
            throw new BrokenParquetException("its schema holds more than its columns");
        return ([.. fields], columns);

        ThriftStruct Next() => at < elements.Length ? elements[at++] : throw new BrokenParquetException("its schema ends early");

        // Passes over what is in a group of `children`.
        void Pass(long children)
        {
            for (var left = children; left > 0; left--)
            {
                // SchemaElement: num_children (5).
                if (Next().Integer(5) is { } inside and not 0)
                    left += inside;
                else
                    columns++;
            }
        }
    }

    private static Annotation AnnotationOf(ThriftStruct element)
    {
        // SchemaElement: converted_type (6), scale (7), precision (8), logicalType (10).
        if (element.Struct(10) is { } logical)
            return LogicalOf(logical);
        var converted = element.Integer(6);
        return converted switch
        {
            null => Annotation.None,
            0 => new Annotation(AnnotationId.String),
            1 or 2 => Other("MAP"),
            3 => Other("LIST"),
            4 => new Annotation(AnnotationId.Enum),
            5 => DecimalOf(element.Integer(8), element.Integer(7)),
            6 => new Annotation(AnnotationId.Date),
            7 => new Annotation(AnnotationId.Time, Unit: ParquetUnit.MILLIS),
            8 => new Annotation(AnnotationId.Time, Unit: ParquetUnit.MICROS),
            9 => new Annotation(AnnotationId.Timestamp, Unit: ParquetUnit.MILLIS),
            10 => new Annotation(AnnotationId.Timestamp, Unit: ParquetUnit.MICROS),
            >= 11 and <= 14 => new Annotation(AnnotationId.Integer, BitWidth: 8L << (int)(converted.Value - 11), Signed: false),
            >= 15 and <= 18 => new Annotation(AnnotationId.Integer, BitWidth: 8L << (int)(converted.Value - 15), Signed: true),
            19 => new Annotation(AnnotationId.Json),
            20 => Other("BSON"),
            21 => Other("INTERVAL"),
            _ => Other(Numbered(converted.Value)),
        };
    }

    private static Annotation LogicalOf(ThriftStruct union)
    {
        if (union.First is not { } id)
            return Annotation.None;
        var type = union.Needed(id);
        return id switch
        {
            1 => new Annotation(AnnotationId.String),
            2 => Other("MAP"),
            3 => Other("LIST"),
            4 => new Annotation(AnnotationId.Enum),
            // DecimalType: scale (1), precision (2).
            5 => DecimalOf(type.Integer(2), type.Integer(1)),
            6 => new Annotation(AnnotationId.Date),
            7 => new Annotation(AnnotationId.Time, Unit: UnitOf(type)),
            8 => new Annotation(AnnotationId.Timestamp, Unit: UnitOf(type)),
            // IntType: bitWidth (1), isSigned (2).
            10 => new Annotation(AnnotationId.Integer, BitWidth: type.Count(1), Signed: type.Flag(2) == true),
            11 => Other("UNKNOWN"),
            12 => new Annotation(AnnotationId.Json),
            13 => Other("BSON"),
            14 => new Annotation(AnnotationId.Uuid),
            15 => Other("FLOAT16"),
            16 => Other("VARIANT"),
            17 => Other("GEOMETRY"),
            18 => Other("GEOGRAPHY"),
            _ => Other(Numbered(id)),
        };
    }

    private static Annotation Other(string name) => new(AnnotationId.Other, name);

    private static string Numbered(long id) => string.Create(CultureInfo.InvariantCulture, $"numbered {id}");

    /// <summary>TimeType and TimestampType: isAdjustedToUTC (1), unit (2), a union of MILLIS (1), MICROS (2) and
    /// NANOS (3).</summary>
    private static ParquetUnit UnitOf(ThriftStruct type) => type.Needed(2).First switch
    {
        1 => ParquetUnit.MILLIS,
        2 => ParquetUnit.MICROS,
        3 => ParquetUnit.NANOS,
        _ => throw new BrokenParquetException("a time is counted in a unit the format does not have"),
    };

    private static Annotation DecimalOf(long? precision, long? declared)
    {
        // A scale left out is 0, which the format says.
        var scale = declared ?? 0;
        if (precision is not { } digits || digits < 1 || scale < 0 || scale > digits)
            throw new BrokenParquetException("a decimal does not say its digits and places");
        return new Annotation(AnnotationId.Decimal, Precision: digits, Scale: scale);
    }
}
