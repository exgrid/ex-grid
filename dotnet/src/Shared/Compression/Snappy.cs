namespace ExGrid.Compression;

/// <summary>
/// Snappy, unpacked (ADR-1008): the raw format (github.com/google/snappy, format_description.txt), which is what a
/// Parquet page is packed with, and not the framing format. Every length and offset the bytes say is checked before it
/// is followed.
/// </summary>
internal static class Snappy
{
    /// <summary>The most bytes a byte unpacks to, rounded up: a copy takes three bytes and writes 64.</summary>
    private const int Most = 22;

    /// <summary>Unpacks Snappy's bytes that hold exactly <paramref name="size"/> bytes. A length the bytes cannot hold
    /// is refused before it is given any memory.</summary>
    public static byte[] Unpack(ReadOnlySpan<byte> input, int size)
    {
        var at = 0;
        var length = 0L;
        for (var shift = 0; ; shift += 7)
        {
            var part = Next(input, ref at);
            length += (long)(part & 0x7F) << shift;
            if (part < 0x80)
                break;
            if (shift >= 28)
                throw new BrokenCompressionException("its length is not one Snappy writes");
        }
        if (length != size || size > (long)input.Length * Most)
            throw BrokenCompressionException.OtherLength(size);
        var output = new byte[size];
        var to = 0;
        while (at < input.Length)
        {
            var tag = input[at++];
            if ((tag & 3) == 0)
            {
                var literals = (long)(tag >> 2);
                if (literals >= 60)
                {
                    var bytes = (int)literals - 59;
                    literals = 0;
                    for (var i = 0; i < bytes; i++)
                        literals += (long)Next(input, ref at) << (8 * i);
                }
                literals++;
                if (literals > input.Length - at)
                    throw BrokenCompressionException.EndsEarly();
                if (literals > size - to)
                    throw BrokenCompressionException.TooMuch();
                input.Slice(at, (int)literals).CopyTo(output.AsSpan(to));
                at += (int)literals;
                to += (int)literals;
                continue;
            }
            int copied;
            long offset;
            if ((tag & 3) == 1)
            {
                copied = ((tag >> 2) & 7) + 4;
                offset = ((tag >> 5) << 8) | Next(input, ref at);
            }
            else
            {
                copied = (tag >> 2) + 1;
                offset = Next(input, ref at) | ((long)Next(input, ref at) << 8);
                if ((tag & 3) == 3)
                    offset |= ((long)Next(input, ref at) << 16) | ((long)Next(input, ref at) << 24);
            }
            if (offset == 0 || offset > to)
                throw BrokenCompressionException.BeforeBeginning();
            if (copied > size - to)
                throw BrokenCompressionException.TooMuch();
            Lz4.CopyMatch(output, to, (int)offset, copied);
            to += copied;
        }
        return to == size ? output : throw BrokenCompressionException.OtherLength(size);
    }

    private static byte Next(ReadOnlySpan<byte> input, ref int at)
        => at < input.Length ? input[at++] : throw BrokenCompressionException.EndsEarly();
}
