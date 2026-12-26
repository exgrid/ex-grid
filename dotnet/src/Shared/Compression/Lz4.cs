using System.Buffers.Binary;

namespace ExGrid.Compression;

/// <summary>
/// LZ4, unpacked (ADR-1000): the block (github.com/lz4/lz4, doc/lz4_Block_format.md) and the frame around blocks
/// (doc/lz4_Frame_format.md), which is what Arrow's LZ4_FRAME is. Every length and offset the bytes say is checked
/// before it is followed, and a checksum the frame carries is held to.
/// </summary>
internal static class Lz4
{
    private const uint FrameMagic = 0x184D2204;

    /// <summary>The magics of a frame that holds something else, which a reader passes over, without their last four bits.</summary>
    private const uint SkippableMagic = 0x184D2A5;

    /// <summary>Unpacks the block <paramref name="input"/> into <paramref name="output"/> from <paramref name="start"/>,
    /// and returns where it ends. A match may reach back to <paramref name="floor"/>.</summary>
    public static int UnpackBlock(ReadOnlySpan<byte> input, Span<byte> output, int start, int floor)
    {
        var at = 0;
        var to = start;
        while (true)
        {
            if (at >= input.Length)
                throw BrokenCompressionException.EndsEarly();
            var token = input[at++];
            var literals = Length(input, ref at, token >> 4);
            if (literals > input.Length - at)
                throw BrokenCompressionException.EndsEarly();
            if (literals > output.Length - to)
                throw BrokenCompressionException.TooMuch();
            input.Slice(at, (int)literals).CopyTo(output[to..]);
            at += (int)literals;
            to += (int)literals;
            // The last sequence ends with its literals.
            if (at == input.Length)
                return to;
            if (at + 2 > input.Length)
                throw BrokenCompressionException.EndsEarly();
            var offset = BinaryPrimitives.ReadUInt16LittleEndian(input[at..]);
            at += 2;
            var length = Length(input, ref at, token & 15) + 4;
            if (offset == 0 || offset > to - floor)
                throw BrokenCompressionException.BeforeBeginning();
            if (length > output.Length - to)
                throw BrokenCompressionException.TooMuch();
            CopyMatch(output, to, offset, (int)length);
            to += (int)length;
        }
    }

    /// <summary>A length: its first four bits, and where they are all set a byte more until one is not 255.</summary>
    private static long Length(ReadOnlySpan<byte> input, ref int at, int first)
    {
        long length = first;
        if (first < 15)
            return length;
        byte more;
        do
        {
            if (at >= input.Length)
                throw BrokenCompressionException.EndsEarly();
            more = input[at++];
            length += more;
        }
        while (more == 255);
        return length;
    }

    /// <summary>Unpacks one block with no frame around it, which Parquet calls LZ4_RAW (ADR-1008), that holds exactly
    /// <paramref name="size"/> bytes.</summary>
    public static byte[] UnpackRaw(ReadOnlySpan<byte> input, int size)
    {
        CheckLength(input, size);
        var output = new byte[size];
        return UnpackBlock(input, output, 0, 0) == size ? output : throw BrokenCompressionException.OtherLength(size);
    }

    /// <summary>Unpacks LZ4 frames that hold exactly <paramref name="size"/> bytes. A length the bytes cannot hold is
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
        // One byte unpacks to 255 at most.
        if (size > input.Length * 255L)
            throw BrokenCompressionException.OtherLength(size);
    }

    /// <summary>Unpacks LZ4 frames that hold exactly as many bytes as <paramref name="output"/> has.</summary>
    public static void UnpackFrames(ReadOnlySpan<byte> input, Span<byte> output)
    {
        CheckLength(input, output.Length);
        var at = 0;
        var to = 0;
        while (at < input.Length)
        {
            var magic = Word(input, ref at);
            if (magic >> 4 == SkippableMagic)
            {
                var skipped = Word(input, ref at);
                if (skipped > input.Length - at)
                    throw BrokenCompressionException.EndsEarly();
                at += (int)skipped;
                continue;
            }
            if (magic != FrameMagic)
                throw new BrokenCompressionException("it does not begin as an LZ4 frame does");
            to = UnpackFrame(input, ref at, output, to);
        }
        if (to != output.Length)
            throw BrokenCompressionException.OtherLength(output.Length);
    }

    private static int UnpackFrame(ReadOnlySpan<byte> input, ref int at, Span<byte> output, int frame)
    {
        if (at + 3 > input.Length)
            throw BrokenCompressionException.EndsEarly();
        var descriptor = at;
        var flags = input[at];
        var blockSize = (input[at + 1] >> 4) & 7;
        if (flags >> 6 != 1 || (flags & 2) != 0 || blockSize < 4)
            throw new BrokenCompressionException("its LZ4 frame is of a version not known");
        if ((flags & 1) != 0)
            throw new BrokenCompressionException("its LZ4 frame needs a dictionary it does not carry");
        var linked = (flags & 0x20) == 0;
        var blockSums = (flags & 0x10) != 0;
        var holdsSize = (flags & 8) != 0;
        var contentSum = (flags & 4) != 0;
        var maxBlock = 1 << (8 + (2 * blockSize));
        at += holdsSize ? 10 : 2;
        if (at >= input.Length)
            throw BrokenCompressionException.EndsEarly();
        if (input[at] != (byte)(XxHash.Of32(input[descriptor..at]) >> 8))
            throw new BrokenCompressionException("its LZ4 frame's header does not match its checksum");
        var contentSize = holdsSize ? BinaryPrimitives.ReadUInt64LittleEndian(input[(descriptor + 2)..]) : 0;
        at++;
        var to = frame;
        while (true)
        {
            var head = Word(input, ref at);
            if (head == 0)
                break;
            var length = (int)(head & 0x7FFFFFFF);
            if (length > maxBlock)
                throw new BrokenCompressionException("a block of it is larger than its frame allows");
            if (length > input.Length - at)
                throw BrokenCompressionException.EndsEarly();
            var block = input.Slice(at, length);
            at += length;
            if (blockSums && Word(input, ref at) != XxHash.Of32(block))
                throw new BrokenCompressionException("a block of it does not match its checksum");
            if (head >> 31 == 0)
            {
                var start = to;
                to = UnpackBlock(block, output, start, linked ? frame : start);
                if (to - start > maxBlock)
                    throw new BrokenCompressionException("a block of it is larger than its frame allows");
            }
            else
            {
                if (length > output.Length - to)
                    throw BrokenCompressionException.TooMuch();
                block.CopyTo(output[to..]);
                to += length;
            }
        }
        if (holdsSize && contentSize != (ulong)(to - frame))
            throw new BrokenCompressionException("it does not hold what its frame says");
        if (contentSum && Word(input, ref at) != XxHash.Of32(output[frame..to]))
            throw new BrokenCompressionException("what it holds does not match its checksum");
        return to;
    }

    private static uint Word(ReadOnlySpan<byte> input, ref int at)
    {
        if (input.Length - at < 4)
            throw BrokenCompressionException.EndsEarly();
        at += 4;
        return BinaryPrimitives.ReadUInt32LittleEndian(input[(at - 4)..]);
    }

    /// <summary>
    /// Copies <paramref name="length"/> bytes of <paramref name="output"/> from <paramref name="offset"/> back to
    /// <paramref name="to"/>: what LZ4, ZSTD and Snappy call a match. One longer than its offset repeats what it has
    /// just written. The caller has checked that both ends lie inside.
    /// </summary>
    public static void CopyMatch(Span<byte> output, int to, int offset, int length)
    {
        var from = to - offset;
        if (offset >= length)
        {
            output.Slice(from, length).CopyTo(output[to..]);
            return;
        }
        // Each copy doubles what there is to copy from, so a long run of one byte takes few of them.
        for (var copied = 0; copied < length;)
        {
            var more = Math.Min(offset + copied, length - copied);
            output.Slice(from, more).CopyTo(output[(to + copied)..]);
            copied += more;
        }
    }
}
