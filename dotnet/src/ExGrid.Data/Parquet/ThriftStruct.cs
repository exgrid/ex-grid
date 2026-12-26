using System.Text;

namespace ExGrid.Data.Parquet;

/// <summary>Bytes that are not what Parquet's format says (ADR-1008). Internal: a reader refuses its file where it
/// knows what was read.</summary>
internal sealed class BrokenParquetException(string reason, Exception? innerException = null) : Exception(reason, innerException)
{
    public static BrokenParquetException EndsEarly() => new("it ends early");
}

/// <summary>
/// A struct of Thrift's compact protocol (github.com/apache/thrift, doc/specs/thrift-compact-protocol.md), as much as
/// reading a Parquet file's metadata takes (ADR-1008): it is read whole, field by field, whatever fields it has, and
/// what the caller needs is asked of it by number. A field of another type than the one asked for is refused.
/// </summary>
internal sealed class ThriftStruct
{
    /// <summary>The largest whole number a read takes, 2^53 - 1: what the Script Core's numbers hold exactly.</summary>
    private const long MaxWhole = (1L << 53) - 1;

    private static readonly UTF8Encoding Strict = new(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: true);

    private readonly Dictionary<long, object> fields;

    private ThriftStruct(Dictionary<long, object> fields, long? first) => (this.fields, First) = (fields, first);

    /// <summary>The number of the first field it has; a union has one.</summary>
    public long? First { get; }

    /// <summary>Reads the struct <paramref name="bytes"/> begins with, and says where it ends.</summary>
    public static (ThriftStruct Value, int End) Read(ReadOnlyMemory<byte> bytes, int start)
    {
        var reader = new CompactReader(bytes, start);
        var value = reader.Struct(0);
        return (value, reader.At);
    }

    public bool Has(long id) => fields.ContainsKey(id);

    /// <summary>A whole number, or <see langword="null"/> when the field is left out.</summary>
    public long? Integer(long id)
    {
        if (!fields.TryGetValue(id, out var value))
            return null;
        return value is long whole && whole is >= -MaxWhole and <= MaxWhole ? whole : throw WrongField(id);
    }

    /// <summary>A whole number that must be there, from 0.</summary>
    public long Count(long id) => Integer(id) is { } value and >= 0 ? value : throw WrongField(id);

    public bool? Flag(long id) => fields.TryGetValue(id, out var value) ? value as bool? ?? throw WrongField(id) : null;

    public string Text(long id)
    {
        if (!fields.TryGetValue(id, out var value) || value is not ReadOnlyMemory<byte> bytes)
            throw WrongField(id);
        try
        {
            return Strict.GetString(bytes.Span);
        }
        catch (DecoderFallbackException e)
        {
            throw WrongField(id, e);
        }
    }

    public ThriftStruct? Struct(long id) => fields.TryGetValue(id, out var value) ? value as ThriftStruct ?? throw WrongField(id) : null;

    /// <summary>A struct that must be there.</summary>
    public ThriftStruct Needed(long id) => Struct(id) ?? throw WrongField(id);

    /// <summary>A list of structs that must be there.</summary>
    public ThriftStruct[] Structs(long id)
    {
        if (!fields.TryGetValue(id, out var value) || value is not List<object> items)
            throw WrongField(id);
        return [.. items.Select(item => item as ThriftStruct ?? throw WrongField(id))];
    }

    private static BrokenParquetException WrongField(long id, Exception? cause = null)
        => new($"its field {id} is missing or is not what the format says", cause);

    private sealed class CompactReader(ReadOnlyMemory<byte> bytes, int start)
    {
        /// <summary>The deepest a value nests: Parquet's metadata nests about eight deep.</summary>
        private const int MaxDepth = 64;

        public int At { get; private set; } = start;

        public ThriftStruct Struct(int depth)
        {
            if (depth > MaxDepth)
                throw new BrokenParquetException("it nests too deep");
            var fields = new Dictionary<long, object>();
            long? first = null;
            var id = 0L;
            while (true)
            {
                var head = Byte();
                if (head == 0)
                    return new ThriftStruct(fields, first);
                var type = head & 15;
                id = head >> 4 == 0 ? Zigzag() : id + (head >> 4);
                first ??= id;
                // A field that is true or false says so in its type.
                fields[id] = type is 1 or 2 ? type == 1 : Value(type, depth);
            }
        }

        private object Value(int type, int depth)
        {
            switch (type)
            {
                case 1 or 2:
                    return Byte() == 1;
                case 3:
                    return (long)(sbyte)Byte();
                case 4 or 5 or 6:
                    return Zigzag();
                case 7:
                    return Take(8);
                case 8:
                    return Take(Varint());
                case 9 or 10:
                {
                    var head = Byte();
                    var size = head >> 4 == 15 ? Varint() : (UInt128)(head >> 4);
                    Fits(size);
                    var items = new List<object>((int)size);
                    for (var i = 0; i < (int)size; i++)
                        items.Add(Value(head & 15, depth + 1));
                    return items;
                }
                case 11:
                {
                    var size = Varint();
                    if (size == 0)
                        return new List<object>();
                    Fits(size);
                    var types = Byte();
                    var items = new List<object>();
                    for (var i = 0; i < (int)size; i++)
                    {
                        items.Add(Value(types >> 4, depth + 1));
                        items.Add(Value(types & 15, depth + 1));
                    }
                    return items;
                }
                case 12:
                    return Struct(depth + 1);
                case 13:
                    return Take(16);
                default:
                    throw new BrokenParquetException($"it holds a value of the type {type}, which Thrift does not have");
            }
        }

        private byte Byte() => At < bytes.Length ? bytes.Span[At++] : throw BrokenParquetException.EndsEarly();

        /// <summary>Refuses a length no bytes are left for: each item takes one at least.</summary>
        private void Fits(UInt128 length)
        {
            if (length > (UInt128)(bytes.Length - At))
                throw BrokenParquetException.EndsEarly();
        }

        private ReadOnlyMemory<byte> Take(UInt128 length)
        {
            Fits(length);
            At += (int)length;
            return bytes.Slice(At - (int)length, (int)length);
        }

        private UInt128 Varint()
        {
            var value = UInt128.Zero;
            for (var i = 0; i < 10; i++)
            {
                var part = Byte();
                value += (UInt128)(uint)(part & 0x7F) << (7 * i);
                if (part < 0x80)
                    return value;
            }
            throw new BrokenParquetException("it holds a number longer than Thrift writes");
        }

        /// <summary>A signed number. One past what a read takes is held as the largest there is, and refused where it is
        /// asked for.</summary>
        private long Zigzag()
        {
            var value = Varint();
            if (value > ulong.MaxValue)
                return long.MaxValue;
            var whole = (ulong)value;
            return (long)(whole >> 1) ^ -(long)(whole & 1);
        }
    }
}
