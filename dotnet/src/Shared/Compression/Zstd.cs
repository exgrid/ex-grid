using System.Buffers.Binary;
using System.Numerics;

namespace ExGrid.Compression;

/// <summary>
/// ZSTD, unpacked (ADR-1000), after RFC 8878, whose sections the comments name. .NET has it from .NET 11 on, and not in
/// a browser, so the packages carry this. Every length, offset and code the bytes say is checked before it is followed,
/// and a checksum the frame carries is held to. Dictionaries are refused: a file of data is unpacked by whoever holds
/// it, and none names one.
/// </summary>
internal static class Zstd
{
    private const uint FrameMagic = 0xFD2FB528;
    private const uint SkippableMagic = 0x184D2A5;
    private const int MaxBlock = 128 << 10;

    /// <summary>Unpacks ZSTD frames that hold exactly <paramref name="size"/> bytes. A length the bytes cannot hold is
    /// refused before it is given any memory.</summary>
    public static byte[] UnpackFrames(ReadOnlySpan<byte> input, int size)
    {
        CheckLength(input, size);
        var output = new byte[size];
        UnpackFrames(input, output);
        return output;
    }

    private static void CheckLength(ReadOnlySpan<byte> input, int size)
    {
        if (size > Most(input))
            throw BrokenCompressionException.OtherLength(size);
    }

    /// <summary>Unpacks ZSTD frames that hold exactly as many bytes as <paramref name="output"/> has.</summary>
    public static void UnpackFrames(ReadOnlySpan<byte> input, Span<byte> output)
    {
        CheckLength(input, output.Length);
        var at = 0;
        var to = 0;
        while (NextFrame(input, ref at) is { } header)
        {
            var frame = to;
            var carried = new Carried();
            bool last;
            do
            {
                var bytes = NextBlock(input, ref at, header, out var kind, out var size, out last);
                if (kind == 2)
                {
                    var start = to;
                    to = UnpackBlock(bytes, output, start, frame, carried);
                    if (to - start > header.LargestBlock)
                        throw Broken("a block of it is larger than its frame allows");
                }
                else
                {
                    if (size > output.Length - to)
                        throw BrokenCompressionException.TooMuch();
                    if (kind == 0)
                        bytes.CopyTo(output[to..]);
                    else
                        output.Slice(to, size).Fill(bytes[0]);
                    to += size;
                }
            }
            while (!last);
            if (header.ContentSize is { } said && said != (ulong)(to - frame))
                throw Broken("it does not hold what its frame says");
            if (header.Checksum && Word(input, ref at) != (uint)XxHash.Of64(output[frame..to]))
                throw Broken("what it holds does not match its checksum");
        }
        if (to != output.Length)
            throw BrokenCompressionException.OtherLength(output.Length);
    }

    /// <summary>The most the frames of <paramref name="input"/> can unpack to, from their blocks' own headers, so that a
    /// length they cannot hold is refused before anything is unpacked.</summary>
    public static long Most(ReadOnlySpan<byte> input)
    {
        var at = 0;
        var total = 0L;
        while (NextFrame(input, ref at) is { } header)
        {
            bool last;
            do
            {
                NextBlock(input, ref at, header, out var kind, out var size, out last);
                total += kind == 2 ? MaxBlock : size;
            }
            while (!last);
            if (header.Checksum)
                Word(input, ref at);
        }
        return total;
    }

    private static BrokenCompressionException Broken(string what) => new(what);

    private static uint Word(ReadOnlySpan<byte> input, ref int at)
    {
        if (input.Length - at < 4)
            throw BrokenCompressionException.EndsEarly();
        at += 4;
        return BinaryPrimitives.ReadUInt32LittleEndian(input[(at - 4)..]);
    }

    /// <summary>A frame's header (section 3.1.1.1).</summary>
    private sealed record FrameHeader(ulong? ContentSize, bool Checksum, int LargestBlock);

    /// <summary>The next frame's header, a skippable frame passed over; null at the end of the bytes.</summary>
    private static FrameHeader? NextFrame(ReadOnlySpan<byte> input, ref int at)
    {
        while (at < input.Length)
        {
            var magic = Word(input, ref at);
            if (magic >> 4 != SkippableMagic)
            {
                if (magic != FrameMagic)
                    throw Broken("it does not begin as a ZSTD frame does");
                return ReadFrameHeader(input, ref at);
            }
            var skipped = Word(input, ref at);
            if (skipped > input.Length - at)
                throw BrokenCompressionException.EndsEarly();
            at += (int)skipped;
        }
        return null;
    }

    private static FrameHeader ReadFrameHeader(ReadOnlySpan<byte> input, ref int at)
    {
        var flags = Number(input, ref at, 1);
        if ((flags & 8) != 0)
            throw Broken("its ZSTD frame is of a version not known");
        var single = (flags & 0x20) != 0;
        var window = ulong.MaxValue;
        if (!single)
        {
            var descriptor = Number(input, ref at, 1);
            var size = 1UL << (int)(10 + (descriptor >> 3));
            window = size + (size / 8 * (descriptor & 7));
        }
        if (Number(input, ref at, (1 << (int)(flags & 3)) >> 1) != 0)
            throw Broken("its ZSTD frame needs a dictionary it does not carry");
        var form = (int)(flags >> 6);
        var width = form == 0 ? (single ? 1 : 0) : 1 << form;
        var content = Number(input, ref at, width) + (width == 2 ? 256UL : 0);
        return new FrameHeader(width == 0 ? null : content, (flags & 4) != 0, (int)Math.Min(MaxBlock, single ? content : window));
    }

    private static ulong Number(ReadOnlySpan<byte> input, ref int at, int width)
    {
        if (width > input.Length - at)
            throw BrokenCompressionException.EndsEarly();
        var value = 0UL;
        for (var i = 0; i < width; i++)
            value |= (ulong)input[at++] << (8 * i);
        return value;
    }

    /// <summary>The next block (section 3.1.1.2): its kind (0 raw, 1 one byte repeated, 2 compressed), the size its header
    /// says, whether it is its frame's last, and its bytes.</summary>
    private static ReadOnlySpan<byte> NextBlock(ReadOnlySpan<byte> input, ref int at, FrameHeader header, out int kind, out int size, out bool last)
    {
        var head = (int)Number(input, ref at, 3);
        last = (head & 1) == 1;
        kind = (head >> 1) & 3;
        size = head >> 3;
        if (kind == 3)
            throw Broken("a block of it is of a kind there is not");
        if (size > header.LargestBlock)
            throw Broken("a block of it is larger than its frame allows");
        var length = kind == 1 ? 1 : size;
        if (length > input.Length - at)
            throw BrokenCompressionException.EndsEarly();
        at += length;
        return input.Slice(at - length, length);
    }

    /// <summary>What one block leaves to the next: the tables it may ask for again, and the last three offsets.</summary>
    private sealed class Carried
    {
        public HuffmanTable? Huffman;
        public FseTable? Literals;
        public FseTable? Offsets;
        public FseTable? Matches;
        public long First = 1;
        public long Second = 4;
        public long Third = 8;

        /// <summary>The offset a sequence's value says: a new one, or one of the three last used (section 3.1.1.5).</summary>
        public long Offset(long value, bool noLiterals)
        {
            if (value > 3)
            {
                (First, Second, Third) = (value - 3, First, Second);
                return First;
            }
            switch (value - (noLiterals ? 0 : 1))
            {
                case 0:
                    return First;
                case 1:
                    (First, Second) = (Second, First);
                    return First;
                case 2:
                    (First, Second, Third) = (Third, First, Second);
                    return First;
                default:
                    (First, Second, Third) = (First - 1, First, Second);
                    return First;
            }
        }
    }

    /// <summary>Unpacks a compressed block (section 3.1.1.3) into <paramref name="output"/> from <paramref name="start"/>,
    /// and returns where it ends.</summary>
    private static int UnpackBlock(ReadOnlySpan<byte> block, Span<byte> output, int start, int floor, Carried carried)
    {
        if (block.IsEmpty)
            throw BrokenCompressionException.EndsEarly();
        var literals = ReadLiterals(block, carried, out var at);
        var count = (int)Number(block, ref at, 1);
        if (count == 255)
            count = (int)Number(block, ref at, 2) + 0x7F00;
        else if (count >= 128)
            count = ((count - 128) << 8) + (int)Number(block, ref at, 1);
        var to = start;
        if (count == 0)
        {
            if (at != block.Length)
                throw Broken("a block of it does not end where its bits do");
        }
        else
        {
            var modes = (int)Number(block, ref at, 1);
            if ((modes & 3) != 0)
                throw Broken("a block of it is written in a way not known");
            var literalCodes = carried.Literals = ReadTable(block, ref at, modes >> 6, PredefinedLiterals, carried.Literals, 9, 35);
            var offsetCodes = carried.Offsets = ReadTable(block, ref at, (modes >> 4) & 3, PredefinedOffsets, carried.Offsets, 8, 31);
            var matchCodes = carried.Matches = ReadTable(block, ref at, (modes >> 2) & 3, PredefinedMatches, carried.Matches, 9, 52);
            var bits = new BackwardBits(block[at..]);
            var literalState = (int)bits.Read(literalCodes.Log);
            var offsetState = (int)bits.Read(offsetCodes.Log);
            var matchState = (int)bits.Read(matchCodes.Log);
            for (var sequence = 0; sequence < count; sequence++)
            {
                var offsetCode = offsetCodes.Symbols[offsetState];
                var matchCode = matchCodes.Symbols[matchState];
                var literalCode = literalCodes.Symbols[literalState];
                var value = (1L << offsetCode) + bits.Read(offsetCode);
                var length = MatchLengths.Bases[matchCode] + (int)bits.Read(MatchLengths.Bits[matchCode]);
                var run = LiteralLengths.Bases[literalCode] + (int)bits.Read(LiteralLengths.Bits[literalCode]);
                var offset = carried.Offset(value, run == 0);
                if (sequence < count - 1)
                {
                    literalState = literalCodes.Next(literalState, ref bits);
                    matchState = matchCodes.Next(matchState, ref bits);
                    offsetState = offsetCodes.Next(offsetState, ref bits);
                }
                if (bits.Left < 0)
                    throw BrokenCompressionException.EndsEarly();
                if (run > literals.Length)
                    throw Broken("a block of it asks for more literals than it holds");
                if (run + length > output.Length - to)
                    throw BrokenCompressionException.TooMuch();
                literals[..run].CopyTo(output[to..]);
                literals = literals[run..];
                to += run;
                if (offset <= 0 || offset > to - floor)
                    throw BrokenCompressionException.BeforeBeginning();
                Lz4.CopyMatch(output, to, (int)offset, length);
                to += length;
            }
            if (bits.Left != 0)
                throw Broken("a block of it does not end where its bits do");
        }
        if (literals.Length > output.Length - to)
            throw BrokenCompressionException.TooMuch();
        literals.CopyTo(output[to..]);
        return to + literals.Length;
    }

    private static FseTable ReadTable(ReadOnlySpan<byte> block, ref int at, int mode, FseTable predefined, FseTable? repeated, int maxLog, int maxSymbol)
    {
        switch (mode)
        {
            case 0:
                return predefined;
            case 1:
                var symbol = (int)Number(block, ref at, 1);
                if (symbol > maxSymbol)
                    throw Broken("a table of its codes names a code there is not");
                return FseTable.OneSymbol((byte)symbol);
            case 2:
                return ReadFseTable(block, ref at, maxLog, maxSymbol);
            default:
                return repeated ?? throw Broken("a block of it asks for the codes of one before it, and there is none");
        }
    }

    // ---- literals (section 3.1.1.3.1) ----------------------------------------------------------

    private static ReadOnlySpan<byte> ReadLiterals(ReadOnlySpan<byte> block, Carried carried, out int end)
    {
        // The header is five bytes at most, and read as if there were always five; what it says to follow is checked.
        Span<byte> head = stackalloc byte[8];
        head.Clear();
        block[..Math.Min(5, block.Length)].CopyTo(head);
        var word = BinaryPrimitives.ReadUInt64LittleEndian(head);
        var kind = (int)(word & 3);
        var form = (int)(word >> 2) & 3;
        if (kind <= 1)
        {
            var at = (form & 1) == 0 ? 1 : form == 1 ? 2 : 3;
            var plain = at switch { 1 => (int)(word & 0xFF) >> 3, 2 => (int)(word & 0xFFFF) >> 4, _ => (int)(word & 0xFFFFFF) >> 4 };
            if (plain > MaxBlock)
                throw Broken("a block of it is larger than the format allows");
            end = at + (kind == 1 ? 1 : plain);
            if (end > block.Length)
                throw BrokenCompressionException.EndsEarly();
            if (kind == 0)
                return block[at..end];
            var repeated = new byte[plain];
            repeated.AsSpan().Fill(block[at]);
            return repeated;
        }
        var width = form <= 1 ? 10 : form == 2 ? 14 : 18;
        var from = form <= 1 ? 3 : form == 2 ? 4 : 5;
        var mask = (1 << width) - 1;
        var size = (int)(word >> 4) & mask;
        end = from + ((int)(word >> (4 + width)) & mask);
        if (size > MaxBlock)
            throw Broken("a block of it is larger than the format allows");
        if (end > block.Length)
            throw BrokenCompressionException.EndsEarly();
        if (kind == 2)
            carried.Huffman = ReadHuffmanTable(block[..end], ref from);
        var table = carried.Huffman ?? throw Broken("a block of it asks for the codes of one before it, and there is none");
        var literals = new byte[size];
        if (form == 0)
        {
            table.Read(block[from..end], literals);
            return literals;
        }
        // Four streams, each a quarter of the literals; the first three say how long they are.
        if (from + 6 > end)
            throw BrokenCompressionException.EndsEarly();
        var quarter = (size + 3) >> 2;
        if (3 * quarter > size)
            throw Broken("its literals are fewer than their four streams");
        var lengths = block.Slice(from, 6);
        from += 6;
        for (var i = 0; i < 4; i++)
        {
            var to = i == 3 ? end : from + BinaryPrimitives.ReadUInt16LittleEndian(lengths[(2 * i)..]);
            if (to > end)
                throw BrokenCompressionException.EndsEarly();
            table.Read(block[from..to], literals.AsSpan((i * quarter)..(i == 3 ? size : (i + 1) * quarter)));
            from = to;
        }
        return literals;
    }

    /// <summary>A Huffman table (section 4.2): for the next <c>log</c> bits, the literal in the low byte, and how many of
    /// the bits are its code above it.</summary>
    private sealed class HuffmanTable(int log, ushort[] codes)
    {
        /// <summary>Reads <paramref name="output"/> whole from one stream (section 4.2.2).</summary>
        public void Read(ReadOnlySpan<byte> bytes, Span<byte> output)
        {
            var bits = new BackwardBits(bytes);
            foreach (ref var literal in output)
            {
                var code = codes[bits.Peek(log)];
                literal = (byte)code;
                bits.Left -= code >> 8;
            }
            if (bits.Left != 0)
                throw Broken("its literals do not end where their bits do");
        }
    }

    private static HuffmanTable ReadHuffmanTable(ReadOnlySpan<byte> bytes, ref int at)
    {
        var head = (int)Number(bytes, ref at, 1);
        var weights = new List<byte>(256);
        if (head >= 128)
        {
            var count = head - 127;
            var pairs = (count + 1) >> 1;
            if (pairs > bytes.Length - at)
                throw BrokenCompressionException.EndsEarly();
            for (var i = 0; i < count; i++)
            {
                var pair = bytes[at + (i >> 1)];
                weights.Add((byte)((i & 1) == 0 ? pair >> 4 : pair & 15));
            }
            at += pairs;
        }
        else
        {
            if (head > bytes.Length - at)
                throw BrokenCompressionException.EndsEarly();
            var packed = bytes.Slice(at, head);
            at += head;
            var from = 0;
            var table = ReadFseTable(packed, ref from, 6, 255);
            var bits = new BackwardBits(packed[from..]);
            // Two states take turns until the bits run out, and the one that waits says its symbol last.
            var state = (int)bits.Read(table.Log);
            var waiting = (int)bits.Read(table.Log);
            if (bits.Left < 0)
                throw BrokenCompressionException.EndsEarly();
            while (true)
            {
                if (weights.Count > 253)
                    throw Broken("its literals' codes are more than there are literals");
                weights.Add(table.Symbols[state]);
                var next = table.Next(state, ref bits);
                if (bits.Left < 0)
                {
                    weights.Add(table.Symbols[waiting]);
                    break;
                }
                (state, waiting) = (waiting, next);
            }
        }
        var total = 0;
        foreach (var weight in weights)
        {
            if (weight > 11)
                throw Broken("a code of its literals is longer than the format allows");
            if (weight > 0)
                total += 1 << (weight - 1);
        }
        if (total == 0)
            throw Broken("its literals have no codes");
        // The last literal's weight is what is left to the next power of two.
        var log = BitOperations.Log2((uint)total) + 1;
        var left = (1 << log) - total;
        if (log > 11 || !BitOperations.IsPow2(left))
            throw Broken("its literals' codes do not add up");
        weights.Add((byte)(BitOperations.Log2((uint)left) + 1));
        var codes = new ushort[1 << log];
        var place = 0;
        for (var weight = 1; weight <= log; weight++)
        {
            for (var literal = 0; literal < weights.Count; literal++)
            {
                if (weights[literal] != weight)
                    continue;
                var span = 1 << (weight - 1);
                codes.AsSpan(place, span).Fill((ushort)(literal | ((log + 1 - weight) << 8)));
                place += span;
            }
        }
        return new HuffmanTable(log, codes);
    }

    // ---- finite state entropy (section 4.1) ----------------------------------------------------

    /// <summary>A table: for each state, its symbol, and how the next state is read.</summary>
    private sealed class FseTable
    {
        private readonly byte[] bits;
        private readonly ushort[] bases;

        private FseTable(int log, byte[] symbols, byte[] bits, ushort[] bases)
        {
            Log = log;
            Symbols = symbols;
            this.bits = bits;
            this.bases = bases;
        }

        public int Log { get; }

        public byte[] Symbols { get; }

        public int Next(int state, ref BackwardBits from) => bases[state] + (int)from.Read(bits[state]);

        /// <summary>A table that always says one symbol, as an RLE table does.</summary>
        public static FseTable OneSymbol(byte symbol) => new(0, [symbol], new byte[1], new ushort[1]);

        /// <summary>Builds a table from the normalised counts of its symbols; -1 is a symbol less likely than one in the
        /// table.</summary>
        public static FseTable Of(ReadOnlySpan<short> counts, int log)
        {
            var size = 1 << log;
            var symbols = new byte[size];
            var next = new ushort[counts.Length];
            var high = size - 1;
            for (var symbol = 0; symbol < counts.Length; symbol++)
            {
                if (counts[symbol] == -1)
                {
                    symbols[high--] = (byte)symbol;
                    next[symbol] = 1;
                }
                else
                {
                    next[symbol] = (ushort)counts[symbol];
                }
            }
            var step = (size >> 1) + (size >> 3) + 3;
            var place = 0;
            for (var symbol = 0; symbol < counts.Length; symbol++)
            {
                for (var i = 0; i < counts[symbol]; i++)
                {
                    symbols[place] = (byte)symbol;
                    do
                        place = (place + step) & (size - 1);
                    while (place > high);
                }
            }
            if (place != 0)
                throw Broken("a table of its codes does not add up");
            var bits = new byte[size];
            var bases = new ushort[size];
            for (var state = 0; state < size; state++)
            {
                var count = next[symbols[state]]++;
                var needed = log - BitOperations.Log2(count);
                bits[state] = (byte)needed;
                bases[state] = (ushort)((count << needed) - size);
            }
            return new FseTable(log, symbols, bits, bases);
        }
    }

    /// <summary>Reads a table's description (section 4.1.1).</summary>
    private static FseTable ReadFseTable(ReadOnlySpan<byte> bytes, ref int start, int maxLog, int maxSymbol)
    {
        var at = 8 * start;
        var end = 8 * bytes.Length;
        var log = Forward(bytes, at, 4) + 5;
        at += 4;
        if (log > maxLog)
            throw Broken("a table of its codes is larger than the format allows");
        Span<short> counts = stackalloc short[256 + 3];
        counts.Clear();
        var symbols = 0;
        var remaining = 1 << log;
        while (remaining > 0)
        {
            if (symbols > maxSymbol)
                throw Broken("a table of its codes names a code there is not");
            var width = BitOperations.Log2((uint)remaining + 1) + 1;
            var below = (1 << width) - 2 - remaining;
            var half = 1 << (width - 1);
            var value = Forward(bytes, at, width);
            if ((value & (half - 1)) < below)
            {
                value &= half - 1;
                at += width - 1;
            }
            else
            {
                if (value >= half)
                    value -= below;
                at += width;
            }
            var count = value - 1;
            remaining -= Math.Abs(count);
            counts[symbols++] = (short)count;
            if (count != 0)
                continue;
            for (var zeros = 3; zeros == 3;)
            {
                zeros = Forward(bytes, at, 2);
                at += 2;
                symbols += zeros;
                if (at > end)
                    throw BrokenCompressionException.EndsEarly();
                if (symbols > maxSymbol + 1)
                    throw Broken("a table of its codes does not add up");
            }
        }
        if (at > end)
            throw BrokenCompressionException.EndsEarly();
        if (remaining != 0)
            throw Broken("a table of its codes does not add up");
        start = (at + 7) >> 3;
        return FseTable.Of(counts[..symbols], log);
    }

    /// <summary>The <paramref name="count"/> bits, 16 at most, from <paramref name="at"/> on; those past the end are 0.</summary>
    private static int Forward(ReadOnlySpan<byte> bytes, int at, int count)
    {
        var word = 0;
        for (var i = 0; i < 3; i++)
        {
            var place = (at >> 3) + i;
            if (place < bytes.Length)
                word |= bytes[place] << (8 * i);
        }
        return (word >> (at & 7)) & ((1 << count) - 1);
    }

    /// <summary>Bits read from the end of the bytes to their beginning (section 4.1), which is how ZSTD writes its codes.</summary>
    private ref struct BackwardBits
    {
        private readonly ReadOnlySpan<byte> bytes;

        /// <summary>The bits not read yet; below 0 once more were asked for than there are.</summary>
        public int Left;

        public BackwardBits(ReadOnlySpan<byte> bytes)
        {
            // The last byte's highest bit says where the bits begin.
            if (bytes.IsEmpty || bytes[^1] == 0)
                throw Broken("a stream of its bits has no end mark");
            this.bytes = bytes;
            Left = (8 * (bytes.Length - 1)) + BitOperations.Log2(bytes[^1]);
        }

        /// <summary>The next <paramref name="count"/> bits, 32 at most; those before the first are 0.</summary>
        public readonly uint Peek(int count)
        {
            var start = Left - count;
            var word = start >= 0 ? Word(start >> 3) >> (start & 7) : Left <= 0 ? 0 : (Word(0) & ((1UL << Left) - 1)) << -start;
            return (uint)(word & ((1UL << count) - 1));
        }

        public uint Read(int count)
        {
            var value = Peek(count);
            Left -= count;
            return value;
        }

        /// <summary>The eight bytes from <paramref name="at"/> on, those past the end 0.</summary>
        private readonly ulong Word(int at)
        {
            if (at + 8 <= bytes.Length)
                return BinaryPrimitives.ReadUInt64LittleEndian(bytes[at..]);
            var word = 0UL;
            for (var i = bytes.Length - 1; i >= at; i--)
                word = (word << 8) | bytes[i];
            return word;
        }
    }

    // ---- what the format fixes -----------------------------------------------------------------

    /// <summary>What a code of a literals' or a match's length says: its base, and how many bits are added to it
    /// (section 3.1.1.3.2.1.1). Each code's lengths begin where those of the one before end.</summary>
    private sealed class LengthCodes
    {
        public LengthCodes(int first, int plain, ReadOnlySpan<byte> bits)
        {
            Bases = new int[plain + bits.Length];
            Bits = new byte[plain + bits.Length];
            bits.CopyTo(Bits.AsSpan(plain));
            var next = first;
            for (var code = 0; code < Bases.Length; code++)
            {
                Bases[code] = next;
                next += 1 << Bits[code];
            }
        }

        public int[] Bases { get; }

        public byte[] Bits { get; }
    }

    private static readonly LengthCodes LiteralLengths = new(0, 16, [1, 1, 1, 1, 2, 2, 3, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    private static readonly LengthCodes MatchLengths = new(3, 32, [1, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);

    private static readonly FseTable PredefinedLiterals = FseTable.Of(
        [4, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 2, 1, 1, 1, 1, 1, -1, -1, -1, -1], 6);

    private static readonly FseTable PredefinedMatches = FseTable.Of(
        [1, 4, 3, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
         1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1, -1, -1], 6);

    private static readonly FseTable PredefinedOffsets = FseTable.Of(
        [1, 1, 1, 1, 1, 1, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1], 5);
}
