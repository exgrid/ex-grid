using System.Buffers.Binary;
using System.Globalization;
using System.Numerics;
using System.Security.Cryptography;
using System.Text;

namespace ExGrid.Data.Xlsx.Tests.Cases;

/// <summary>How a case protects its file with a password.</summary>
/// <param name="Scheme"><c>agile</c> or <c>standard</c>.</param>
/// <param name="Hash">Agile's hash; Standard's is SHA-1.</param>
/// <param name="Integrity">Whether an Agile file carries the workbook's HMAC.</param>
/// <param name="Edits">Text replaced in Agile's XML after it is written.</param>
/// <param name="Info">What says how the file is encrypted, in place of what would be written.</param>
/// <param name="Damage"><c>package</c>: one bit of the encrypted workbook turned; <c>length</c>: it says it is longer than it is;
/// <c>chain</c>: its last sector is missing from the chain; <c>circle</c>: its chain comes back to its first sector.</param>
internal sealed record Protection(
#pragma warning disable CS1573 // The rest say what they are by their names.
    string Password, string Scheme, string Hash, int KeyBits, int SpinCount, bool Integrity, IReadOnlyList<(string From, string To)> Edits,
    byte[]? Info, string? Damage, int SectorSize);
#pragma warning restore CS1573

/// <summary>
/// A workbook protected with a password as Excel protects one (MS-OFFCRYPTO, ADR-1006), written for the shared cases with the
/// platform's own cipher and hashes; and the OLE compound file (MS-CFB) it is put in. The Script Core's runner protects one the
/// same way.
/// </summary>
internal static class ProtectedFiles
{
    private const uint End = 0xFFFFFFFE;

    public static byte[] Protect(byte[] file, Protection how)
    {
        var (info, encrypted) = how.Scheme switch
        {
            "agile" => Agile(file, how),
            "standard" => Standard(file, how),
            _ => throw new InvalidOperationException($"'{how.Scheme}' is not a way to protect a file."),
        };
        if (how.Damage == "package")
            encrypted[encrypted.Length / 2] ^= 1;
        if (how.Damage == "length")
            BinaryPrimitives.WriteInt32LittleEndian(encrypted, encrypted.Length);
        return Compound([("EncryptionInfo", how.Info ?? info), ("EncryptedPackage", encrypted)], how.SectorSize, how.Damage);
    }

    /// <summary>The bytes a file needs that would be random: counted, so that a case is the same file every time.</summary>
    private static byte[] Counted(int length, int from) => [.. Enumerable.Range(0, length).Select(i => (byte)(from + i * 7))];

    private static byte[] U32(params uint[] numbers)
    {
        var bytes = new byte[numbers.Length * 4];
        for (var i = 0; i < numbers.Length; i++)
            BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(i * 4), numbers[i]);
        return bytes;
    }

    private static byte[] Filled(ReadOnlySpan<byte> bytes, int length, byte fill)
    {
        var result = new byte[length];
        result.AsSpan().Fill(fill);
        bytes[..Math.Min(bytes.Length, length)].CopyTo(result);
        return result;
    }

    private static byte[] Encrypt(byte[] key, byte[]? iv, ReadOnlySpan<byte> bytes)
    {
        using var aes = Aes.Create();
        aes.Key = key;
        var blocks = Filled(bytes, (bytes.Length + 15) / 16 * 16, 0);
        return iv is null ? aes.EncryptEcb(blocks, PaddingMode.None) : aes.EncryptCbc(blocks, iv, PaddingMode.None);
    }

    private static (byte[] Info, byte[] Encrypted) Agile(byte[] file, Protection how)
    {
        var name = new HashAlgorithmName(how.Hash);
        byte[] Digest(params byte[][] pieces) => CryptographicOperations.HashData(name, pieces.SelectMany(p => p).ToArray());
        var keyLength = how.KeyBits / 8;
        byte[] dataSalt = Counted(16, 1), passwordSalt = Counted(16, 2), packageKey = Counted(keyLength, 3), verifier = Counted(16, 4);
        var spun = Digest(passwordSalt, Encoding.Unicode.GetBytes(how.Password));
        for (var i = 0; i < how.SpinCount; i++)
            spun = Digest(U32((uint)i), spun);
        string Under(string purpose, byte[] bytes)
            => Convert.ToBase64String(Encrypt(Filled(Digest(spun, Convert.FromHexString(purpose)), keyLength, 0x36), passwordSalt, bytes));
        byte[] Vector(byte[] purpose) => Filled(Digest(dataSalt, purpose), 16, 0x36);

        var pieces = new List<byte>(U32((uint)file.Length, 0));
        for (int at = 0, segment = 0; at < file.Length; at += 4096, segment++)
            pieces.AddRange(Encrypt(packageKey, Vector(U32((uint)segment)), file.AsSpan(at, Math.Min(4096, file.Length - at))));
        byte[] encrypted = [.. pieces];
        var hashSize = Digest().Length;
        var hmacKey = Counted(hashSize, 5);
        var hmac = CryptographicOperations.HmacData(name, hmacKey, encrypted);
        string Sealed(string purpose, byte[] bytes) => Convert.ToBase64String(Encrypt(packageKey, Vector(Convert.FromHexString(purpose)), bytes));
        string Cipher(byte[] salt) => string.Create(CultureInfo.InvariantCulture,
            $"saltSize=\"16\" blockSize=\"16\" keyBits=\"{how.KeyBits}\" hashSize=\"{hashSize}\" cipherAlgorithm=\"AES\" cipherChaining=\"ChainingModeCBC\" hashAlgorithm=\"{how.Hash}\" saltValue=\"{Convert.ToBase64String(salt)}\"");
        var spins = how.SpinCount.ToString(CultureInfo.InvariantCulture);
        var xml = new StringBuilder()
            .Append("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\r\n")
            .Append("""<encryption xmlns="http://schemas.microsoft.com/office/2006/encryption" xmlns:p="http://schemas.microsoft.com/office/2006/keyEncryptor/password">""")
            .Append($"<keyData {Cipher(dataSalt)}/>")
            .Append(how.Integrity ? $"""<dataIntegrity encryptedHmacKey="{Sealed("5fb2ad010cb9e1f6", hmacKey)}" encryptedHmacValue="{Sealed("a0677f02b22c8433", hmac)}"/>""" : "")
            .Append("""<keyEncryptors><keyEncryptor uri="http://schemas.microsoft.com/office/2006/keyEncryptor/password">""")
            .Append($"""<p:encryptedKey spinCount="{spins}" {Cipher(passwordSalt)} encryptedVerifierHashInput="{Under("fea7d2763b4b9e79", verifier)}" """)
            .Append($"""encryptedVerifierHashValue="{Under("d7aa0f6d3061344e", Digest(verifier))}" encryptedKeyValue="{Under("146e0be7abacd0d6", packageKey)}"/>""")
            .Append("</keyEncryptor></keyEncryptors></encryption>")
            .ToString();
        foreach (var (from, to) in how.Edits)
        {
            var at = xml.IndexOf(from, StringComparison.Ordinal);
            if (at < 0)
                throw new InvalidOperationException($"What says how the file is encrypted does not hold '{from}'.");
            xml = string.Concat(xml.AsSpan(0, at), to, xml.AsSpan(at + from.Length));
        }
        return ([.. U32(0x00040004, 0x40), .. Encoding.UTF8.GetBytes(xml)], encrypted);
    }

    private static (byte[] Info, byte[] Encrypted) Standard(byte[] file, Protection how)
    {
        static byte[] Digest(params byte[][] pieces) => SHA1.HashData(pieces.SelectMany(p => p).ToArray());
        byte[] salt = Counted(16, 1), verifier = Counted(16, 2);
        var spun = Digest(salt, Encoding.Unicode.GetBytes(how.Password));
        for (var i = 0; i < 50_000; i++)
            spun = Digest(U32((uint)i), spun);
        var last = Digest(spun, U32(0));
        byte[] Half(byte fill) => Digest([.. Filled(last, 64, 0).Select(b => (byte)(b ^ fill))]);
        byte[] key = [.. ((byte[])[.. Half(0x36), .. Half(0x5C)]).Take(how.KeyBits / 8)];
        var algorithm = how.KeyBits switch
        {
            128 => 0x660Eu,
            192 => 0x660Fu,
            256 => 0x6610u,
            _ => throw new InvalidOperationException($"{how.KeyBits} is not a key's length."),
        };
        byte[] header =
        [
            .. U32(0x24, 0, algorithm, 0x8004, (uint)how.KeyBits, 0x18, 0, 0),
            .. Encoding.Unicode.GetBytes("Microsoft Enhanced RSA and AES Cryptographic Provider\0"),
        ];
        byte[] info =
        [
            .. U32(0x00020004, 0x24, (uint)header.Length), .. header, .. U32(16), .. salt, .. Encrypt(key, null, verifier),
            .. U32(20), .. Encrypt(key, null, Digest(verifier)),
        ];
        return (info, [.. U32((uint)file.Length, 0), .. Encrypt(key, null, file)]);
    }

    /// <summary>
    /// An OLE compound file of the streams given, each shorter than 4,096 bytes in the mini stream. The sectors of a longer one
    /// lie in the file the other way round, so that its chain is followed and not only read on.
    /// </summary>
    private static byte[] Compound((string Name, byte[] Bytes)[] streams, int size, string? damage)
    {
        var fat = new List<uint>();
        var sectors = new List<byte[]>();
        uint Chain(byte[] bytes, bool reversed)
        {
            var count = (bytes.Length + size - 1) / size;
            if (count == 0)
                return End;
            var first = sectors.Count;
            int At(int i) => first + (reversed ? count - 1 - i : i);
            sectors.AddRange(Enumerable.Repeat<byte[]>([], count));
            fat.AddRange(Enumerable.Repeat(End, count));
            for (var i = 0; i < count; i++)
            {
                sectors[At(i)] = Filled(bytes.AsSpan(i * size, Math.Min(size, bytes.Length - i * size)), size, 0);
                fat[At(i)] = i == count - 1 ? End : (uint)At(i + 1);
            }
            if (reversed && damage == "chain")
                fat[At(count - 2)] = End;
            if (reversed && damage == "circle")
                fat[At(count - 2)] = (uint)At(0);
            return (uint)At(0);
        }
        var mini = new List<byte>();
        var miniFat = new List<uint>();
        var placed = new List<(string Name, uint Start, int Size)>();
        foreach (var (name, bytes) in streams)
        {
            if (bytes.Length >= 4096)
            {
                placed.Add((name, Chain(bytes, reversed: true), bytes.Length));
                continue;
            }
            var count = (bytes.Length + 63) / 64;
            var start = (uint)miniFat.Count;
            mini.AddRange(Filled(bytes, count * 64, 0));
            for (var i = 0; i < count; i++)
                miniFat.Add(i == count - 1 ? End : start + (uint)i + 1);
            placed.Add((name, count == 0 ? End : start, bytes.Length));
        }
        placed.Insert(0, ("Root Entry", Chain([.. mini], reversed: false), mini.Count));
        var miniFatSectors = (miniFat.Count * 4 + size - 1) / size;
        var miniFatStart = Chain(Filled(U32([.. miniFat]), miniFatSectors * size, 0xFF), reversed: false);
        var directory = new List<byte>();
        foreach (var (name, start, length) in placed)
        {
            var entry = new byte[128];
            var written = Encoding.Unicode.GetBytes(name + "\0");
            written.CopyTo(entry, 0);
            BinaryPrimitives.WriteUInt16LittleEndian(entry.AsSpan(64), (ushort)written.Length);
            entry[66] = (byte)(directory.Count == 0 ? 5 : 2);
            entry.AsSpan(68, 12).Fill(0xFF);
            U32(start, (uint)length).CopyTo(entry, 116);
            directory.AddRange(entry);
        }
        var directoryStart = Chain([.. directory], reversed: false);
        // The FAT lists its own sectors and the DIFAT's, whose count depends on how many sectors there are to list.
        var perSector = size / 4;
        var fatCount = 0;
        var difatCount = 0;
        while (true)
        {
            var needed = (sectors.Count + fatCount + difatCount + perSector - 1) / perSector;
            var more = Math.Max(0, (needed - 109 + perSector - 2) / (perSector - 1));
            if (needed == fatCount && more == difatCount)
                break;
            (fatCount, difatCount) = (needed, more);
        }
        var fatStart = (uint)sectors.Count;
        fat.AddRange(Enumerable.Repeat(0xFFFFFFFDu, fatCount));
        fat.AddRange(Enumerable.Repeat(0xFFFFFFFCu, difatCount));
        uint[] fatSectors = [.. Enumerable.Range(0, fatCount).Select(i => fatStart + (uint)i)];
        var difat = new List<byte>();
        for (var i = 0; i < difatCount; i++)
        {
            var block = Filled(U32([.. fatSectors.Skip(109 + i * (perSector - 1)).Take(perSector - 1)]), size, 0xFF);
            U32(i == difatCount - 1 ? End : fatStart + (uint)(fatCount + i + 1)).CopyTo(block, size - 4);
            difat.AddRange(block);
        }
        var header = new byte[size];
        ReadOnlySpan<byte> signature = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
        signature.CopyTo(header);
        BinaryPrimitives.WriteUInt16LittleEndian(header.AsSpan(24), 0x3E);
        BinaryPrimitives.WriteUInt16LittleEndian(header.AsSpan(26), (ushort)(size == 512 ? 3 : 4));
        BinaryPrimitives.WriteUInt16LittleEndian(header.AsSpan(28), 0xFFFE);
        BinaryPrimitives.WriteUInt16LittleEndian(header.AsSpan(30), (ushort)BitOperations.Log2((uint)size));
        BinaryPrimitives.WriteUInt16LittleEndian(header.AsSpan(32), 6);
        U32((uint)fatCount, directoryStart, 0, 4096, miniFatStart, (uint)miniFatSectors, difatCount == 0 ? End : fatStart + (uint)fatCount, (uint)difatCount)
            .CopyTo(header, 44);
        Filled(U32([.. fatSectors.Take(109)]), 436, 0xFF).CopyTo(header, 76);
        return [.. header, .. sectors.SelectMany(s => s), .. Filled(U32([.. fat]), fatCount * size, 0xFF), .. difat];
    }
}
