using System.Buffers.Binary;
using System.Numerics;

namespace ExGrid.Compression;

/// <summary>
/// The checksums LZ4's and ZSTD's frames carry of what they hold: XXH32 and XXH64
/// (github.com/Cyan4973/xxHash, doc/xxhash_spec.md), both with the seed 0 (ADR-1000).
/// </summary>
internal static class XxHash
{
    private const uint P1 = 0x9E3779B1, P2 = 0x85EBCA77, P3 = 0xC2B2AE3D, P4 = 0x27D4EB2F, P5 = 0x165667B1;
    private const ulong L1 = 0x9E3779B185EBCA87, L2 = 0xC2B2AE3D27D4EB4F, L3 = 0x165667B19E3779F9, L4 = 0x85EBCA77C2B2AE63, L5 = 0x27D4EB2F165667C5;

    public static uint Of32(ReadOnlySpan<byte> bytes)
    {
        unchecked
        {
            var length = (uint)bytes.Length;
            uint hash;
            if (bytes.Length >= 16)
            {
                uint a = P1 + P2, b = P2, c = 0, d = 0 - P1;
                for (; bytes.Length >= 16; bytes = bytes[16..])
                {
                    a = BitOperations.RotateLeft(a + (Word(bytes) * P2), 13) * P1;
                    b = BitOperations.RotateLeft(b + (Word(bytes[4..]) * P2), 13) * P1;
                    c = BitOperations.RotateLeft(c + (Word(bytes[8..]) * P2), 13) * P1;
                    d = BitOperations.RotateLeft(d + (Word(bytes[12..]) * P2), 13) * P1;
                }
                hash = BitOperations.RotateLeft(a, 1) + BitOperations.RotateLeft(b, 7) + BitOperations.RotateLeft(c, 12) + BitOperations.RotateLeft(d, 18);
            }
            else
            {
                hash = P5;
            }
            hash += length;
            for (; bytes.Length >= 4; bytes = bytes[4..])
                hash = BitOperations.RotateLeft(hash + (Word(bytes) * P3), 17) * P4;
            foreach (var each in bytes)
                hash = BitOperations.RotateLeft(hash + (each * P5), 11) * P1;
            hash = (hash ^ (hash >> 15)) * P2;
            hash = (hash ^ (hash >> 13)) * P3;
            return hash ^ (hash >> 16);
        }
    }

    public static ulong Of64(ReadOnlySpan<byte> bytes)
    {
        unchecked
        {
            var length = (ulong)bytes.Length;
            ulong hash;
            if (bytes.Length >= 32)
            {
                ulong a = L1 + L2, b = L2, c = 0, d = 0 - L1;
                for (; bytes.Length >= 32; bytes = bytes[32..])
                {
                    a = Round(a, Long(bytes));
                    b = Round(b, Long(bytes[8..]));
                    c = Round(c, Long(bytes[16..]));
                    d = Round(d, Long(bytes[24..]));
                }
                hash = BitOperations.RotateLeft(a, 1) + BitOperations.RotateLeft(b, 7) + BitOperations.RotateLeft(c, 12) + BitOperations.RotateLeft(d, 18);
                hash = Merge(Merge(Merge(Merge(hash, a), b), c), d);
            }
            else
            {
                hash = L5;
            }
            hash += length;
            for (; bytes.Length >= 8; bytes = bytes[8..])
                hash = (BitOperations.RotateLeft(hash ^ Round(0, Long(bytes)), 27) * L1) + L4;
            if (bytes.Length >= 4)
            {
                hash = (BitOperations.RotateLeft(hash ^ (Word(bytes) * L1), 23) * L2) + L3;
                bytes = bytes[4..];
            }
            foreach (var each in bytes)
                hash = BitOperations.RotateLeft(hash ^ (each * L5), 11) * L1;
            hash = (hash ^ (hash >> 33)) * L2;
            hash = (hash ^ (hash >> 29)) * L3;
            return hash ^ (hash >> 32);
        }
    }

    private static ulong Round(ulong lane, ulong input) => unchecked(BitOperations.RotateLeft(lane + (input * L2), 31) * L1);

    private static ulong Merge(ulong hash, ulong lane) => unchecked(((hash ^ Round(0, lane)) * L1) + L4);

    private static uint Word(ReadOnlySpan<byte> bytes) => BinaryPrimitives.ReadUInt32LittleEndian(bytes);

    private static ulong Long(ReadOnlySpan<byte> bytes) => BinaryPrimitives.ReadUInt64LittleEndian(bytes);
}
