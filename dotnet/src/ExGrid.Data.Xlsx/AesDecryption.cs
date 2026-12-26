using System.Buffers.Binary;
using System.Security.Cryptography;

namespace ExGrid.Data.Xlsx;

/// <summary>
/// AES decryption of whole blocks in place, with no padding, as a password-protected workbook is encrypted (MS-OFFCRYPTO,
/// ADR-1006). .NET has no AES in a browser, so there it is <see cref="ManagedAes"/>; everywhere else it is the platform's.
/// </summary>
internal interface IAesDecryptor : IDisposable
{
    /// <summary>Decrypts <paramref name="data"/>, each block chained to the one before it and the first to <paramref name="iv"/>.</summary>
    void Cbc(Span<byte> data, ReadOnlySpan<byte> iv);

    /// <summary>Decrypts each block of <paramref name="data"/> by itself.</summary>
    void Ecb(Span<byte> data);

    /// <summary>The platform's AES under <paramref name="key"/>, or in a browser this package's own.</summary>
    public static IAesDecryptor Under(ReadOnlySpan<byte> key)
        => OperatingSystem.IsBrowser() ? new ManagedAes(key) : new PlatformAes(key);
}

/// <summary>The platform's AES.</summary>
[System.Runtime.Versioning.UnsupportedOSPlatform("browser")]
internal sealed class PlatformAes : IAesDecryptor
{
    private readonly Aes aes = Aes.Create();

    public PlatformAes(ReadOnlySpan<byte> key) => aes.Key = key.ToArray();

    public void Cbc(Span<byte> data, ReadOnlySpan<byte> iv) => aes.DecryptCbc(data, iv, data, PaddingMode.None);

    public void Ecb(Span<byte> data) => aes.DecryptEcb(data, data, PaddingMode.None);

    public void Dispose() => aes.Dispose();
}

/// <summary>AES's inverse cipher (FIPS 197), for a browser, where .NET has none. The tests hold it to the platform's.</summary>
internal sealed class ManagedAes : IAesDecryptor
{
    private const int Size = 16;

    private static readonly byte[] SBox = new byte[256];
    private static readonly byte[] InverseSBox = new byte[256];

    /// <summary>For each byte of the state, InvSubBytes and InvMixColumns of it in one word; the other three columns are this one turned.</summary>
    private static readonly uint[] Columns = new uint[256];

    private readonly int rounds;

    /// <summary>The round keys of the equivalent inverse cipher (FIPS 197 §5.3.5), the last round's first.</summary>
    private readonly uint[] keys;

    static ManagedAes()
    {
        // Every byte but 0 as a power of 3 (p) beside its inverse (q), as FIPS 197 §5.1.1 builds the S-box.
        byte p = 1, q = 1;
        do
        {
            p ^= Double(p);
            q ^= (byte)(q << 1);
            q ^= (byte)(q << 2);
            q ^= (byte)(q << 4);
            if ((q & 0x80) != 0)
                q ^= 0x09;
            SBox[p] = (byte)(q ^ byte.RotateLeft(q, 1) ^ byte.RotateLeft(q, 2) ^ byte.RotateLeft(q, 3) ^ byte.RotateLeft(q, 4) ^ 0x63);
        }
        while (p != 1);
        SBox[0] = 0x63;
        for (var i = 0; i < 256; i++)
            InverseSBox[SBox[i]] = (byte)i;
        for (var i = 0; i < 256; i++)
        {
            var x = InverseSBox[i];
            var x2 = Double(x);
            var x4 = Double(x2);
            var x8 = Double(x4);
            Columns[i] = (uint)(((x8 ^ x4 ^ x2) << 24) | ((x8 ^ x) << 16) | ((x8 ^ x4 ^ x) << 8) | (x8 ^ x2 ^ x));
        }
    }

    /// <param name="key">16, 24 or 32 bytes.</param>
    public ManagedAes(ReadOnlySpan<byte> key)
    {
        if (key.Length is not (16 or 24 or 32))
            throw new ArgumentException($"An AES key of {key.Length} bytes.", nameof(key));
        var n = key.Length / 4;
        rounds = n + 6;
        var w = new uint[(rounds + 1) * 4];
        for (var i = 0; i < n; i++)
            w[i] = BinaryPrimitives.ReadUInt32BigEndian(key[(i * 4)..]);
        byte rcon = 1;
        for (var i = n; i < w.Length; i++)
        {
            var t = w[i - 1];
            if (i % n == 0)
            {
                t = Substitute(uint.RotateLeft(t, 8)) ^ ((uint)rcon << 24);
                rcon = Double(rcon);
            }
            else if (n > 6 && i % n == 4)
            {
                t = Substitute(t);
            }
            w[i] = w[i - n] ^ t;
        }
        keys = new uint[w.Length];
        for (var round = 0; round <= rounds; round++)
        {
            for (var c = 0; c < 4; c++)
            {
                var x = w[(rounds - round) * 4 + c];
                // InvMixColumns of a round key is the column table of what the S-box makes of it.
                keys[round * 4 + c] = round == 0 || round == rounds ? x : Mix(Substitute(x));
            }
        }
    }

    public void Cbc(Span<byte> data, ReadOnlySpan<byte> iv)
    {
        Whole(data);
        Span<byte> previous = stackalloc byte[Size];
        Span<byte> current = stackalloc byte[Size];
        iv[..Size].CopyTo(previous);
        for (var at = 0; at < data.Length; at += Size)
        {
            var block = data.Slice(at, Size);
            block.CopyTo(current);
            Block(block);
            for (var i = 0; i < Size; i++)
                block[i] ^= previous[i];
            current.CopyTo(previous);
        }
    }

    public void Ecb(Span<byte> data)
    {
        Whole(data);
        for (var at = 0; at < data.Length; at += Size)
            Block(data.Slice(at, Size));
    }

    public void Dispose()
    {
    }

    private static void Whole(ReadOnlySpan<byte> data)
    {
        if (data.Length % Size != 0)
            throw new ArgumentException($"{data.Length} bytes are not whole AES blocks.", nameof(data));
    }

    private static byte Double(byte x) => (byte)((x << 1) ^ ((x & 0x80) == 0 ? 0 : 0x1B));

    private static uint Substitute(uint x)
        => ((uint)SBox[x >> 24] << 24) | ((uint)SBox[(byte)(x >> 16)] << 16) | ((uint)SBox[(byte)(x >> 8)] << 8) | SBox[(byte)x];

    private static uint Mix(uint x)
        => Columns[x >> 24] ^ uint.RotateRight(Columns[(byte)(x >> 16)], 8) ^ uint.RotateRight(Columns[(byte)(x >> 8)], 16) ^ uint.RotateRight(Columns[(byte)x], 24);

    private void Block(Span<byte> block)
    {
        var k = keys;
        var a = BinaryPrimitives.ReadUInt32BigEndian(block) ^ k[0];
        var b = BinaryPrimitives.ReadUInt32BigEndian(block[4..]) ^ k[1];
        var c = BinaryPrimitives.ReadUInt32BigEndian(block[8..]) ^ k[2];
        var d = BinaryPrimitives.ReadUInt32BigEndian(block[12..]) ^ k[3];
        var at = 4;
        for (var round = 1; round < rounds; round++, at += 4)
        {
            // Each new column takes its four bytes from four of the old ones, as InvShiftRows moves them.
            var na = Column(a, d, c, b) ^ k[at];
            var nb = Column(b, a, d, c) ^ k[at + 1];
            var nc = Column(c, b, a, d) ^ k[at + 2];
            var nd = Column(d, c, b, a) ^ k[at + 3];
            (a, b, c, d) = (na, nb, nc, nd);
        }
        BinaryPrimitives.WriteUInt32BigEndian(block, Last(a, d, c, b) ^ k[at]);
        BinaryPrimitives.WriteUInt32BigEndian(block[4..], Last(b, a, d, c) ^ k[at + 1]);
        BinaryPrimitives.WriteUInt32BigEndian(block[8..], Last(c, b, a, d) ^ k[at + 2]);
        BinaryPrimitives.WriteUInt32BigEndian(block[12..], Last(d, c, b, a) ^ k[at + 3]);
    }

    private static uint Column(uint w, uint x, uint y, uint z)
        => Columns[w >> 24] ^ uint.RotateRight(Columns[(byte)(x >> 16)], 8) ^ uint.RotateRight(Columns[(byte)(y >> 8)], 16) ^ uint.RotateRight(Columns[(byte)z], 24);

    private static uint Last(uint w, uint x, uint y, uint z)
        => ((uint)InverseSBox[w >> 24] << 24) | ((uint)InverseSBox[(byte)(x >> 16)] << 16) | ((uint)InverseSBox[(byte)(y >> 8)] << 8) | InverseSBox[(byte)z];
}
