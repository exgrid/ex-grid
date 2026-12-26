using System.Buffers.Binary;
using System.IO.Compression;

namespace ExGrid.Compression;

/// <summary>
/// GZIP (RFC 1952), unpacked for a part of a file that says how long it is (ADR-1008), such as a Parquet page. The
/// platform's <see cref="GZipStream"/> unpacks it and holds it to its checksum.
/// </summary>
internal static class GZip
{
    /// <summary>The bytes a byte unpacks to at most, rounded up: DEFLATE's limit.</summary>
    private const int Most = 1032;

    /// <summary>Unpacks one GZIP member that holds exactly <paramref name="size"/> bytes.</summary>
    public static byte[] Unpack(ReadOnlyMemory<byte> input, int size)
    {
        if (size > (long)input.Length * Most)
            throw BrokenCompressionException.OtherLength(size);
        // Platforms differ on several members one after another: some unpack each and browsers refuse the second, so the
        // length the last one ends with is held to the whole, and several are refused everywhere.
        if (input.Length < 4 || BinaryPrimitives.ReadUInt32LittleEndian(input.Span[^4..]) != (uint)size)
            throw BrokenCompressionException.OtherLength(size);
        var output = new byte[size];
        try
        {
            using var stream = new GZipStream(new MemoryStream(input.ToArray(), writable: false), CompressionMode.Decompress);
            // One byte more is asked for, so that the checksum at the end is read.
            if (stream.ReadAtLeast(output, size, throwOnEndOfStream: false) == size && stream.ReadByte() < 0)
                return output;
        }
        catch (InvalidDataException e)
        {
            throw new BrokenCompressionException("it is cut short or damaged", e);
        }
        throw new BrokenCompressionException("it is cut short or damaged");
    }
}
