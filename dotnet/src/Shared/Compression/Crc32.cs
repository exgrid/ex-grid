using System.Buffers.Binary;

namespace ExGrid.Compression;

/// <summary>The CRC-32 a Parquet page carries (ISO 3309; ADR-1008), eight bytes at a time.</summary>
internal static class Crc32
{
    private static readonly uint[] Table = MakeTable();

    public static uint Of(ReadOnlySpan<byte> bytes)
    {
        var table = Table;
        var crc = uint.MaxValue;
        for (; bytes.Length >= 8; bytes = bytes[8..])
        {
            var low = BinaryPrimitives.ReadUInt32LittleEndian(bytes) ^ crc;
            var high = BinaryPrimitives.ReadUInt32LittleEndian(bytes[4..]);
            crc = table[(7 * 256) + (int)(low & 0xFF)] ^ table[(6 * 256) + (int)((low >> 8) & 0xFF)]
                ^ table[(5 * 256) + (int)((low >> 16) & 0xFF)] ^ table[(4 * 256) + (int)(low >> 24)]
                ^ table[(3 * 256) + (int)(high & 0xFF)] ^ table[(2 * 256) + (int)((high >> 8) & 0xFF)]
                ^ table[256 + (int)((high >> 16) & 0xFF)] ^ table[(int)(high >> 24)];
        }
        foreach (var each in bytes)
            crc = table[(int)((crc ^ each) & 0xFF)] ^ (crc >> 8);
        return ~crc;
    }

    /// <summary>Eight tables of 256: what a byte does to the checksum, and what it does seven bytes to one byte before.</summary>
    private static uint[] MakeTable()
    {
        var table = new uint[8 * 256];
        for (var n = 0; n < 256; n++)
        {
            var crc = (uint)n;
            for (var bit = 0; bit < 8; bit++)
                crc = (crc & 1) != 0 ? 0xEDB88320 ^ (crc >> 1) : crc >> 1;
            table[n] = crc;
        }
        for (var n = 256; n < table.Length; n++)
            table[n] = table[(int)(table[n - 256] & 0xFF)] ^ (table[n - 256] >> 8);
        return table;
    }
}
