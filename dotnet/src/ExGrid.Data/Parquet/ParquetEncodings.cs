using System.Buffers.Binary;
using System.Runtime.InteropServices;

namespace ExGrid.Data.Parquet;

/// <summary>
/// How a Parquet page writes its values (github.com/apache/parquet-format, Encodings.md; ADR-1008): plainly, as runs and
/// packed bits, as differences, or a byte of each value at a time. Every length the bytes say is checked before it is
/// followed.
/// </summary>
internal static class ParquetEncodings
{
    public static ParquetValues Fixed(ReadOnlyMemory<byte> bytes, int width, bool integers, int count)
        => (long)width * count > bytes.Length
            ? throw BrokenParquetException.EndsEarly()
            : new ParquetValues { Kind = ParquetValuesKind.Fixed, Count = count, Bytes = bytes, Width = width, Integers = integers };

    /// <summary>Reads <paramref name="output"/>'s numbers of <paramref name="width"/> bits each, written as runs of one
    /// number and as packed bits, from <paramref name="at"/> of <paramref name="bytes"/>.</summary>
    public static void Runs<T>(ReadOnlySpan<byte> bytes, int at, int width, Span<T> output)
        where T : unmanaged, System.Numerics.IBinaryInteger<T>
    {
        if (width > 32)
            throw new BrokenParquetException($"its numbers are {width} bits wide");
        var whole = (width + 7) / 8;
        while (!output.IsEmpty)
        {
            var head = Varint(bytes, ref at);
            var length = head >> 1;
            if (length == 0)
                throw new BrokenParquetException("it holds a run of nothing");
            if ((head & 1) == 1)
            {
                // Groups of eight numbers. The last may hold more than there are values, and be cut to them.
                var values = (int)Math.Min((long)length * 8, output.Length);
                if ((((long)values * width) + 7) / 8 > bytes.Length - at)
                    throw BrokenParquetException.EndsEarly();
                var bit = 0L;
                for (var i = 0; i < values; i++, bit += width)
                    output[i] = T.CreateTruncating(Bits(bytes, at, bit, width));
                output = output[values..];
                at = (int)Math.Min(bytes.Length + 1L, at + ((long)length * width));
                continue;
            }
            if (whole > bytes.Length - at)
                throw BrokenParquetException.EndsEarly();
            var value = 0u;
            for (var i = 0; i < whole; i++)
                value |= (uint)bytes[at + i] << (8 * i);
            at += whole;
            if (width < 32 && value >> width != 0)
                throw new BrokenParquetException($"it holds a run of a number that does not fit {width} bits");
            var run = (int)Math.Min(length, (uint)output.Length);
            output[..run].Fill(T.CreateTruncating(value));
            output = output[run..];
        }
    }

    /// <summary>Runs behind their length in bytes, four bytes of it; and where they end.</summary>
    public static int RunsWithLength<T>(ReadOnlySpan<byte> bytes, int width, Span<T> output)
        where T : unmanaged, System.Numerics.IBinaryInteger<T>
    {
        if (bytes.Length < 4)
            throw BrokenParquetException.EndsEarly();
        var length = BinaryPrimitives.ReadUInt32LittleEndian(bytes);
        if (length > bytes.Length - 4)
            throw BrokenParquetException.EndsEarly();
        Runs(bytes[..(4 + (int)length)], 4, width, output);
        return 4 + (int)length;
    }

    /// <summary>Codes into the column's dictionary: how many bits each takes, in a byte, and the runs.</summary>
    public static ParquetValues Codes(ReadOnlySpan<byte> bytes, int count)
    {
        var codes = new int[count];
        if (count > 0)
        {
            if (bytes.IsEmpty)
                throw BrokenParquetException.EndsEarly();
            Runs(bytes, 1, bytes[0], codes.AsSpan());
        }
        return new ParquetValues { Kind = ParquetValuesKind.Codes, Count = count, Codes = codes };
    }

    /// <summary><c>BOOLEAN</c> written plainly: a bit a value, the lowest first.</summary>
    public static ParquetValues PlainFlags(ReadOnlySpan<byte> bytes, int count)
    {
        if ((count + 7L) / 8 > bytes.Length)
            throw BrokenParquetException.EndsEarly();
        var flags = new byte[count];
        for (var i = 0; i < count; i++)
            flags[i] = (byte)((bytes[i >> 3] >> (i & 7)) & 1);
        return new ParquetValues { Kind = ParquetValuesKind.Flags, Count = count, Flags = flags };
    }

    /// <summary><c>BOOLEAN</c> written as runs.</summary>
    public static ParquetValues RunFlags(ReadOnlySpan<byte> bytes, int count)
    {
        var flags = new byte[count];
        if (count > 0)
            RunsWithLength(bytes, 1, flags.AsSpan());
        return new ParquetValues { Kind = ParquetValuesKind.Flags, Count = count, Flags = flags };
    }

    /// <summary><c>BYTE_ARRAY</c> written plainly: each value behind its length.</summary>
    public static ParquetValues PlainTexts(ReadOnlyMemory<byte> memory, int count)
    {
        var bytes = memory.Span;
        if (count * 4L > bytes.Length)
            throw BrokenParquetException.EndsEarly();
        var starts = new int[count];
        var lengths = new int[count];
        var at = 0;
        for (var i = 0; i < count; i++)
        {
            if (at > bytes.Length - 4)
                throw BrokenParquetException.EndsEarly();
            var length = BinaryPrimitives.ReadUInt32LittleEndian(bytes[at..]);
            at += 4;
            if (length > bytes.Length - at)
                throw BrokenParquetException.EndsEarly();
            starts[i] = at;
            lengths[i] = (int)length;
            at += (int)length;
        }
        return Texts(memory, starts, lengths);
    }

    /// <summary>A byte of each value at a time: first every value's lowest byte, then every value's next.</summary>
    public static ParquetValues SplitBytes(ReadOnlySpan<byte> bytes, int width, bool integers, int count)
    {
        if ((long)width * count > bytes.Length)
            throw BrokenParquetException.EndsEarly();
        var output = new byte[width * count];
        for (var k = 0; k < width; k++)
        {
            var from = bytes.Slice(k * count, count);
            for (int i = 0, to = k; i < from.Length; i++, to += width)
                output[to] = from[i];
        }
        return Fixed(output, width, integers, count);
    }

    /// <summary>
    /// <c>DELTA_BINARY_PACKED</c>: each number as its difference from the one before, the differences of a block less the
    /// smallest of them, in as few bits as each part of the block needs. Numbers wrap as 64-bit integers do; an
    /// <c>INT32</c> is the lower half of one.
    /// </summary>
    public static T[] Deltas<T>(ReadOnlySpan<byte> bytes, ref int at, int count)
        where T : unmanaged, System.Numerics.IBinaryInteger<T>
    {
        var block = Varint(bytes, ref at);
        var parts = Varint(bytes, ref at);
        var total = Varint(bytes, ref at);
        if (block == 0 || block % 128 != 0 || block > 1 << 20 || parts == 0 || block % parts != 0 || block / parts % 32 != 0)
            throw new BrokenParquetException("its differences are in blocks of a size the format does not have");
        if (total != count)
            throw new BrokenParquetException($"it holds {total} differences for {count} values");
        var perPart = (int)(block / parts);
        var output = new T[count];
        var value = Zigzag(bytes, ref at);
        if (count > 0)
            output[0] = T.CreateTruncating(value);
        for (var to = 1; to < count;)
        {
            var least = Zigzag(bytes, ref at);
            var widths = at;
            if (parts > bytes.Length - at)
                throw BrokenParquetException.EndsEarly();
            at += (int)parts;
            for (var part = 0; part < parts && to < count; part++)
            {
                var width = bytes[widths + part];
                if (width > 64)
                    throw new BrokenParquetException($"its differences are {width} bits wide");
                var values = Math.Min(perPart, count - to);
                if ((((long)values * width) + 7) / 8 > bytes.Length - at)
                    throw BrokenParquetException.EndsEarly();
                var bit = 0L;
                for (var i = 0; i < values; i++, bit += width)
                {
                    value += least + (long)Bits(bytes, at, bit, width);
                    output[to++] = T.CreateTruncating(value);
                }
                at = (int)Math.Min(bytes.Length + 1L, at + ((long)perPart * width / 8));
            }
        }
        return output;
    }

    /// <summary><c>DELTA_BINARY_PACKED</c>, as values.</summary>
    public static ParquetValues DeltaValues(ReadOnlySpan<byte> bytes, int width, int count)
    {
        var at = 0;
        var output = width == 4 ? MemoryMarshal.AsBytes(Deltas<int>(bytes, ref at, count).AsSpan()) : MemoryMarshal.AsBytes(Deltas<long>(bytes, ref at, count).AsSpan());
        return Fixed(output.ToArray(), width, integers: true, count);
    }

    /// <summary><c>DELTA_LENGTH_BYTE_ARRAY</c>: every value's length as differences, then every value's bytes.</summary>
    public static ParquetValues LengthsThenTexts(ReadOnlyMemory<byte> memory, int at, int count)
    {
        var lengths = LengthsOf(memory.Span, ref at, count);
        var starts = new int[count];
        for (var i = 0; i < count; i++)
        {
            if (lengths[i] > memory.Length - at)
                throw BrokenParquetException.EndsEarly();
            starts[i] = at;
            at += lengths[i];
        }
        return Texts(memory, starts, lengths);
    }

    /// <summary><c>DELTA_BYTE_ARRAY</c>: each value as how much of the one before it begins with, and the rest. Written out
    /// whole, the values may take far more than the page, so <paramref name="most"/> bounds them; <see langword="null"/>
    /// where they take more.</summary>
    public static ParquetValues? FrontCoded(ReadOnlyMemory<byte> memory, int count, long most)
    {
        var at = 0;
        var shared = LengthsOf(memory.Span, ref at, count);
        var rest = LengthsThenTexts(memory, at, count);
        var starts = new int[count];
        var lengths = new int[count];
        var total = 0L;
        var before = 0L;
        for (var i = 0; i < count; i++)
        {
            if (shared[i] > before)
                throw new BrokenParquetException("a value of it begins with more than the one before it holds");
            before = (long)shared[i] + rest.Lengths[i];
            starts[i] = (int)total;
            lengths[i] = (int)before;
            total += before;
            if (total > most || total > Array.MaxLength)
                return null;
        }
        var output = new byte[total];
        for (var i = 0; i < count; i++)
        {
            if (shared[i] > 0)
                output.AsSpan(starts[i - 1], shared[i]).CopyTo(output.AsSpan(starts[i]));
            rest[i].CopyTo(output.AsSpan(starts[i] + shared[i]));
        }
        return Texts(output, starts, lengths);
    }

    /// <summary>Values that must each take <paramref name="width"/> bytes, which <c>DELTA_BYTE_ARRAY</c> writes one after
    /// another.</summary>
    public static ParquetValues SameWidth(ParquetValues values, int width)
    {
        foreach (var length in values.Lengths)
        {
            if (length != width)
                throw new BrokenParquetException($"a value of it does not take the {width} bytes of its type");
        }
        return Fixed(values.Bytes, width, integers: false, values.Count);
    }

    private static ParquetValues Texts(ReadOnlyMemory<byte> bytes, int[] starts, int[] lengths)
        => new() { Kind = ParquetValuesKind.Text, Count = starts.Length, Bytes = bytes, Starts = starts, Lengths = lengths };

    /// <summary>Lengths written as differences, each from 0.</summary>
    private static int[] LengthsOf(ReadOnlySpan<byte> bytes, ref int at, int count)
    {
        var lengths = Deltas<int>(bytes, ref at, count);
        foreach (var length in lengths)
        {
            if (length < 0)
                throw new BrokenParquetException("a value of it has a length below 0");
        }
        return lengths;
    }

    /// <summary>The number of <paramref name="width"/> bits that begins <paramref name="bit"/> bits after byte
    /// <paramref name="start"/>. The caller has checked that they are there.</summary>
    private static ulong Bits(ReadOnlySpan<byte> bytes, int start, long bit, int width)
    {
        if (width == 0)
            return 0;
        var from = start + (int)(bit >> 3);
        var shift = (int)(bit & 7);
        var mask = ulong.MaxValue >> (64 - width);
        if (bytes.Length - from >= 9)
        {
            var low = BinaryPrimitives.ReadUInt64LittleEndian(bytes[from..]) >> shift;
            return (shift + width > 64 ? low | ((ulong)bytes[from + 8] << (64 - shift)) : low) & mask;
        }
        var value = UInt128.Zero;
        for (var i = 0; from + i < bytes.Length; i++)
            value |= (UInt128)bytes[from + i] << (8 * i);
        return (ulong)(value >> shift) & mask;
    }

    /// <summary>An unsigned number of up to 32 bits, seven bits a byte.</summary>
    private static uint Varint(ReadOnlySpan<byte> bytes, ref int at)
    {
        var value = 0UL;
        var start = at;
        for (var shift = 0; at < bytes.Length; shift += 7)
        {
            var part = bytes[at++];
            value += (ulong)(part & 0x7F) << shift;
            if (value > uint.MaxValue)
                break;
            if (part < 0x80)
                return (uint)value;
            if (shift == 56)
                break;
        }
        throw bytes.Length - start < 5 ? BrokenParquetException.EndsEarly() : new BrokenParquetException("it holds a number longer than 32 bits");
    }

    /// <summary>A number of up to 64 bits, seven bits a byte, its sign in its lowest bit.</summary>
    private static long Zigzag(ReadOnlySpan<byte> bytes, ref int at)
    {
        var value = 0UL;
        for (var i = 0; i < 10; i++)
        {
            if (at >= bytes.Length)
                throw BrokenParquetException.EndsEarly();
            var part = bytes[at++];
            value |= (ulong)(part & 0x7F) << (7 * i);
            if (part < 0x80)
                return (long)(value >> 1) ^ -(long)(value & 1);
        }
        throw new BrokenParquetException("it holds a number longer than 64 bits");
    }
}
