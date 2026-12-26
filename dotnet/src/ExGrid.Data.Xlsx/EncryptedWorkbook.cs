using System.Buffers.Binary;
using System.Buffers.Text;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Xml;

namespace ExGrid.Data.Xlsx;

/// <summary>
/// A workbook protected with a password (MS-OFFCRYPTO, ADR-1006): how its <c>EncryptionInfo</c> stream says it was encrypted,
/// whether a password is the one, and the <c>.xlsx</c> inside, decrypted. Two of the format's schemes are read, the ones Excel
/// writes: Agile (Excel 2010 and later) and Standard (Excel 2007). Every other is refused by name.
/// </summary>
/// <remarks>
/// The file says how much work a password takes. It is held to the format's own limit, and paced, so that a page keeps painting
/// and a cancellation is seen.
/// </remarks>
internal static class EncryptedWorkbook
{
    /// <summary>More than any program writes there: a hundred certificates beside the password would fit.</summary>
    private const int MaxInfoLength = 1 << 20;

    /// <summary>The most times a file may ask for a password to be hashed ([MS-OFFCRYPTO] 2.3.4.10, ST_SpinCount).</summary>
    private const int MaxSpinCount = 10_000_000;

    /// <summary>The times Standard encryption hashes it, always.</summary>
    private const int StandardSpinCount = 50_000;

    private const int SegmentLength = 4096;
    private const int BlockSize = 16;

    private const string EncryptionNamespace = "http://schemas.microsoft.com/office/2006/encryption";
    private const string PasswordNamespace = "http://schemas.microsoft.com/office/2006/keyEncryptor/password";
    private const string CertificateNamespace = "http://schemas.microsoft.com/office/2006/keyEncryptor/certificate";

    // What each key of Agile encryption is derived for: the bytes hashed last ([MS-OFFCRYPTO] 2.3.4.11 to 2.3.4.14).
    private static readonly byte[] VerifierInputKey = [0xFE, 0xA7, 0xD2, 0x76, 0x3B, 0x4B, 0x9E, 0x79];
    private static readonly byte[] VerifierValueKey = [0xD7, 0xAA, 0x0F, 0x6D, 0x30, 0x61, 0x34, 0x4E];
    private static readonly byte[] PackageKeyKey = [0x14, 0x6E, 0x0B, 0xE7, 0xAB, 0xAC, 0xD0, 0xD6];
    private static readonly byte[] IntegrityKeyKey = [0x5F, 0xB2, 0xAD, 0x01, 0x0C, 0xB9, 0xE1, 0xF6];
    private static readonly byte[] IntegrityValueKey = [0xA0, 0x67, 0x7F, 0x02, 0xB2, 0x2C, 0x84, 0x33];

    private abstract record Info;

    /// <summary>The cipher and the hash of one part of an Agile file: the workbook's, or the password's.</summary>
    private sealed record AgileCipher(HashAlgorithmName Hash, int HashSize, int KeyLength, byte[] Salt);

    /// <param name="Data">How the workbook is encrypted.</param>
    /// <param name="Integrity">What the encrypted workbook's HMAC is made with and is; null where the file writes none.</param>
    /// <param name="Password">How the password is.</param>
    /// <param name="SpinCount">How many times the password is hashed.</param>
    /// <param name="VerifierInput">Random bytes, encrypted under the password.</param>
    /// <param name="VerifierValue">Their hash, encrypted under it too: what tells the password from another.</param>
    /// <param name="PackageKey">The key the workbook is encrypted under, encrypted under the password.</param>
    private sealed record AgileInfo(AgileCipher Data, (byte[] Key, byte[] Value)? Integrity, AgileCipher Password, int SpinCount,
        byte[] VerifierInput, byte[] VerifierValue, byte[] PackageKey) : Info;

    private sealed record StandardInfo(int KeyLength, byte[] Salt, byte[] Verifier, byte[] VerifierHash) : Info;

    private static XlsxException Damaged(string what, Exception? inner = null)
        => new(XlsxRefusal.Malformed, "The encrypted file is damaged: " + what, innerException: inner);

    private static XlsxException Unsupported(string how)
        => new(XlsxRefusal.UnsupportedEncryption,
            $"The file is encrypted with {how}, which is not read. Remove its encryption in the program it was saved from, and save it again.");

    /// <summary>
    /// The <c>.xlsx</c> inside a compound file whose directory names an encrypted workbook, decrypted with
    /// <see cref="XlsxReadOptions.Password"/>; or the refusal it stands for: <see cref="XlsxRefusal.Encrypted"/> when no password
    /// is given for a file that a password opens, <see cref="XlsxRefusal.WrongPassword"/>,
    /// <see cref="XlsxRefusal.UnsupportedEncryption"/>, or <see cref="XlsxRefusal.Malformed"/>.
    /// </summary>
    public static async ValueTask<MemoryStream> DecryptAsync(CompoundFile file, XlsxReadOptions options, CancellationToken cancellationToken)
    {
        if (file.EncryptionInfo is not { } infoStream)
            throw Unsupported("rights management (IRM)");
        if (file.EncryptedPackage is not { } packageStream)
            throw Damaged("it holds no encrypted workbook.");
        if (infoStream.Size > MaxInfoLength)
            throw Damaged("what says how it is encrypted is too long.");
        var info = Read(await file.ReadAsync(infoStream, cancellationToken).ConfigureAwait(false)
            ?? throw Damaged("what says how it is encrypted cannot be read."));
        if (options.Password is null)
            throw new XlsxException(XlsxRefusal.Encrypted, "The file is protected with a password, and none was given.");
        if (packageStream.Size > (ulong)Math.Min(options.MaxUncompressedBytes, Array.MaxLength))
            throw XlsxReader.LargerThan(options.MaxUncompressedBytes);
        var encrypted = await file.ReadAsync(packageStream, cancellationToken).ConfigureAwait(false)
            ?? throw Damaged("the encrypted workbook is cut short.");
        var work = new Work(Utf16(options.Password), new Pacer(options, cancellationToken), encrypted.Length);
        return info switch
        {
            AgileInfo agile => await DecryptAgileAsync(agile, encrypted, work).ConfigureAwait(false),
            StandardInfo standard => await DecryptStandardAsync(standard, encrypted, work).ConfigureAwait(false),
            _ => throw new InvalidOperationException("Internal: an encryption that is neither."),
        };
    }

    /// <summary>The password as it is hashed: UTF-16, each unit's low byte first.</summary>
    private static byte[] Utf16(string password)
    {
        var bytes = new byte[password.Length * 2];
        for (var i = 0; i < password.Length; i++)
            BinaryPrimitives.WriteUInt16LittleEndian(bytes.AsSpan(i * 2), password[i]);
        return bytes;
    }

    private sealed record Work(byte[] Password, Pacer Pacer, long TotalBytes)
    {
        public XlsxProgress At(long bytes) => new(-1, 0, 0, bytes, TotalBytes);
    }

    // ---- what the file says of its encryption --------------------------------------------------

    private static Info Read(byte[] info)
    {
        if (info.Length < 8)
            throw Damaged("what says how it is encrypted is cut short.");
        var major = BinaryPrimitives.ReadUInt16LittleEndian(info);
        var minor = BinaryPrimitives.ReadUInt16LittleEndian(info.AsSpan(2));
        return (major, minor) switch
        {
            (4, 4) => ReadAgile(info.AsMemory(8)),
            ( >= 2 and <= 4, 2) => ReadStandard(info.AsSpan(4)),
            (3 or 4, 3) => throw Unsupported("an extensible encryption"),
            (1, 1) => throw Unsupported("RC4"),
            _ => throw Unsupported(string.Create(CultureInfo.InvariantCulture, $"an encryption of version {major}.{minor}")),
        };
    }

    /// <summary>Standard encryption's header and verifier, after the version ([MS-OFFCRYPTO] 2.3.4.5).</summary>
    private static StandardInfo ReadStandard(ReadOnlySpan<byte> info)
    {
        static uint U32(ReadOnlySpan<byte> bytes, int at) => BinaryPrimitives.ReadUInt32LittleEndian(bytes[at..]);
        var headerLength = info.Length < 8 ? 0 : (long)U32(info, 4);
        // The flags twice, the header's length, eight numbers of it, the salt's length, the salt, the verifier, its hash.
        if (headerLength < 32 || info.Length < 8 + headerLength + 4 + 16 + 16 + 4 + 32)
            throw Damaged("what says how it is encrypted is cut short.");
        var flags = U32(info, 8);
        var algorithm = U32(info, 16);
        var hash = U32(info, 20);
        var bits = U32(info, 24);
        if ((flags & 0x10) != 0)
            throw Unsupported("a provider of its own");
        if (algorithm == 0x6801 || (algorithm == 0 && (flags & 0x20) == 0))
            throw Unsupported("RC4");
        var keyBits = algorithm switch
        {
            0x660E or 0 => 128,
            0x660F => 192,
            0x6610 => 256,
            _ => throw Unsupported(string.Create(CultureInfo.InvariantCulture, $"the algorithm 0x{algorithm:X}")),
        };
        if (hash is not (0 or 0x8004))
            throw Unsupported(string.Create(CultureInfo.InvariantCulture, $"the hash 0x{hash:X}"));
        if (bits != 0 && bits != keyBits)
            throw Damaged(string.Create(CultureInfo.InvariantCulture, $"its key has {bits} bits, and its algorithm takes {keyBits}."));
        var at = 8 + (int)headerLength;
        if (U32(info, at) != 16)
            throw Damaged("its salt is not 16 bytes.");
        return new StandardInfo(keyBits / 8, info.Slice(at + 4, 16).ToArray(), info.Slice(at + 20, 16).ToArray(), info.Slice(at + 40, 32).ToArray());
    }

    /// <summary>Agile encryption's own XML, after the version ([MS-OFFCRYPTO] 2.3.4.10). Three of its elements are read,
    /// wherever they stand, and none is descended into, so no depth of nesting costs more than its length.</summary>
    private static AgileInfo ReadAgile(ReadOnlyMemory<byte> bytes)
    {
        Dictionary<string, string>? data = null, integrity = null, password = null;
        var certificate = false;
        try
        {
            var text = new UTF8Encoding(false, throwOnInvalidBytes: true).GetString(bytes.Span);
            using var xml = XmlReader.Create(new StringReader(text.TrimStart('\uFEFF')), Package.Settings);
            while (xml.Read())
            {
                if (xml.NodeType != XmlNodeType.Element)
                    continue;
                switch (xml.NamespaceURI, xml.LocalName)
                {
                    case (EncryptionNamespace, "keyData"):
                        data ??= Attributes(xml);
                        break;
                    case (EncryptionNamespace, "dataIntegrity"):
                        integrity ??= Attributes(xml);
                        break;
                    case (PasswordNamespace, "encryptedKey"):
                        password ??= Attributes(xml);
                        break;
                    case (CertificateNamespace, "encryptedKey"):
                        certificate = true;
                        break;
                }
            }
        }
        catch (Exception e) when (e is XmlException or DecoderFallbackException)
        {
            throw Damaged("what says how it is encrypted is not well-formed XML: " + e.Message, e);
        }
        if (data is null)
            throw Damaged("it does not say how the workbook is encrypted.");
        if (password is null)
        {
            throw certificate ? Unsupported("a certificate and no password") : Damaged("it does not say how its password is checked.");
        }
        var spinCount = Whole(password, "spinCount");
        if (spinCount > MaxSpinCount)
        {
            throw Damaged(string.Create(CultureInfo.InvariantCulture,
                $"it asks for a password to be hashed {spinCount:N0} times, and {MaxSpinCount:N0} is the format's limit."));
        }
        var dataCipher = Cipher(data);
        var passwordCipher = Cipher(password);
        return new AgileInfo(
            dataCipher,
            integrity is null ? null : (
                Bytes(integrity, "encryptedHmacKey", Blocks(dataCipher.HashSize)),
                Bytes(integrity, "encryptedHmacValue", Blocks(dataCipher.HashSize))),
            passwordCipher,
            spinCount,
            Bytes(password, "encryptedVerifierHashInput", Blocks(passwordCipher.Salt.Length)),
            Bytes(password, "encryptedVerifierHashValue", Blocks(passwordCipher.HashSize)),
            Bytes(password, "encryptedKeyValue", Blocks(dataCipher.KeyLength)));
    }

    private static Dictionary<string, string> Attributes(XmlReader xml)
    {
        var attributes = new Dictionary<string, string>(StringComparer.Ordinal);
        while (xml.MoveToNextAttribute())
        {
            if (xml.Prefix.Length == 0)
                attributes[xml.LocalName] = xml.Value;
        }
        xml.MoveToElement();
        return attributes;
    }

    /// <summary>The whole blocks <paramref name="length"/> bytes take.</summary>
    private static int Blocks(int length) => (length + BlockSize - 1) / BlockSize * BlockSize;

    private static string Attribute(Dictionary<string, string> from, string name)
        => from.TryGetValue(name, out var value) ? value : throw Damaged($"it does not give its {name}.");

    private static int Whole(Dictionary<string, string> from, string name)
    {
        var text = Attribute(from, name).Trim(' ', '\t', '\r', '\n');
        return text.Length is >= 1 and <= 9 && int.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out var number)
            ? number
            : throw Damaged($"its {name} is '{text}', which is not a number it can have.");
    }

    /// <summary>Bytes written in base64, exactly <paramref name="length"/> of them.</summary>
    private static byte[] Bytes(Dictionary<string, string> from, string name, int length)
    {
        var text = Attribute(from, name);
        if (!Base64.IsValid(text))
            throw Damaged($"its {name} is not base64.");
        var bytes = Convert.FromBase64String(text);
        return bytes.Length == length
            ? bytes
            : throw Damaged(string.Create(CultureInfo.InvariantCulture, $"its {name} is {bytes.Length} bytes, and {length} are needed."));
    }

    private static AgileCipher Cipher(Dictionary<string, string> from)
    {
        var cipher = Attribute(from, "cipherAlgorithm");
        if (cipher != "AES")
            throw Unsupported(cipher);
        var chaining = Attribute(from, "cipherChaining");
        if (chaining != "ChainingModeCBC")
            throw Unsupported($"AES chained as {chaining}");
        var name = Attribute(from, "hashAlgorithm");
        var (hash, size) = name switch
        {
            "SHA1" => (HashAlgorithmName.SHA1, SHA1.HashSizeInBytes),
            "SHA256" => (HashAlgorithmName.SHA256, SHA256.HashSizeInBytes),
            "SHA384" => (HashAlgorithmName.SHA384, SHA384.HashSizeInBytes),
            "SHA512" => (HashAlgorithmName.SHA512, SHA512.HashSizeInBytes),
            _ => throw Unsupported($"the hash {name}"),
        };
        var hashSize = Whole(from, "hashSize");
        if (hashSize != size)
            throw Damaged(string.Create(CultureInfo.InvariantCulture, $"its hashSize is {hashSize}, and {name}'s is {size}."));
        var keyBits = Whole(from, "keyBits");
        if (keyBits is not (128 or 192 or 256))
            throw Damaged(string.Create(CultureInfo.InvariantCulture, $"its keyBits is {keyBits}, which AES does not take."));
        if (Whole(from, "blockSize") != BlockSize)
            throw Damaged("its blockSize is not AES's 16.");
        var saltSize = Whole(from, "saltSize");
        if (saltSize is < 1 or > 65_536)
            throw Damaged(string.Create(CultureInfo.InvariantCulture, $"its saltSize is {saltSize}, which is not one it can have."));
        return new AgileCipher(hash, size, keyBits / 8, Bytes(from, "saltValue", saltSize));
    }

    // ---- the password --------------------------------------------------------------------------

    /// <summary>The salt and the password hashed, and that hashed again <paramref name="spinCount"/> times, each time after its number.</summary>
    private static async ValueTask<byte[]> SpinAsync(HashAlgorithmName hash, int hashSize, byte[] salt, int spinCount, Work work)
    {
        var buffer = new byte[4 + hashSize];
        Digest(hash, salt, work.Password).CopyTo(buffer, 4);
        for (var i = 0; i < spinCount; i++)
        {
            BinaryPrimitives.WriteInt32LittleEndian(buffer, i);
            CryptographicOperations.HashData(hash, buffer, buffer.AsSpan(4));
            if (i % 1000 == 999)
                await work.Pacer.CheckpointAsync(work.At(0)).ConfigureAwait(false);
        }
        return buffer[4..];
    }

    private static byte[] Digest(HashAlgorithmName hash, byte[] first, byte[] second)
        => CryptographicOperations.HashData(hash, (byte[])[.. first, .. second]);

    /// <summary>The bytes cut to <paramref name="length"/>, or filled out to it with the format's 0x36.</summary>
    private static byte[] Fitted(byte[] bytes, int length)
    {
        var fitted = new byte[length];
        fitted.AsSpan().Fill(0x36);
        bytes.AsSpan(0, Math.Min(bytes.Length, length)).CopyTo(fitted);
        return fitted;
    }

    private static XlsxException WrongPassword()
        => new(XlsxRefusal.WrongPassword, "The password is not the one the file is protected with. Capital and small letters are told apart.");

    // ---- Agile ([MS-OFFCRYPTO] 2.3.4.10 to 2.3.4.15) ---------------------------------------------

    private static async ValueTask<MemoryStream> DecryptAgileAsync(AgileInfo info, byte[] encrypted, Work work)
    {
        var (data, password) = (info.Data, info.Password);
        var spun = await SpinAsync(password.Hash, password.HashSize, password.Salt, info.SpinCount, work).ConfigureAwait(false);
        byte[] Open(byte[] bytes, byte[] purpose, int length)
        {
            var opened = bytes.ToArray();
            using var aes = IAesDecryptor.Under(Fitted(Digest(password.Hash, spun, purpose), password.KeyLength));
            aes.Cbc(opened, Fitted(password.Salt, BlockSize));
            return opened[..length];
        }
        var input = Open(info.VerifierInput, VerifierInputKey, password.Salt.Length);
        var value = Open(info.VerifierValue, VerifierValueKey, password.HashSize);
        if (!CryptographicOperations.FixedTimeEquals(CryptographicOperations.HashData(password.Hash, input), value))
            throw WrongPassword();
        using var cipher = IAesDecryptor.Under(Open(info.PackageKey, PackageKeyKey, data.KeyLength));
        byte[] Vector(byte[] purpose) => Fitted(Digest(data.Hash, data.Salt, purpose), BlockSize);

        if (info.Integrity is var (integrityKey, integrityValue))
        {
            // Checked over the workbook as it is encrypted, before any of it is decrypted: a file changed since it was saved is
            // refused, not read as something else.
            var key = integrityKey.ToArray();
            cipher.Cbc(key, Vector(IntegrityKeyKey));
            var expected = integrityValue.ToArray();
            cipher.Cbc(expected, Vector(IntegrityValueKey));
            using var hmac = IncrementalHash.CreateHMAC(data.Hash, key.AsSpan(0, data.HashSize));
            for (long at = 0; at < encrypted.Length; at += 16 * SegmentLength)
            {
                hmac.AppendData(encrypted, (int)at, (int)Math.Min(16 * SegmentLength, encrypted.Length - at));
                await work.Pacer.CheckpointAsync(work.At(0)).ConfigureAwait(false);
            }
            if (!CryptographicOperations.FixedTimeEquals(hmac.GetHashAndReset(), expected.AsSpan(0, data.HashSize)))
                throw Damaged("it was changed after it was encrypted.");
        }

        var (blocks, length) = Body(encrypted);
        var number = new byte[4];
        for (var segment = 0; (long)segment * SegmentLength < blocks; segment++)
        {
            var at = segment * SegmentLength;
            BinaryPrimitives.WriteInt32LittleEndian(number, segment);
            cipher.Cbc(encrypted.AsSpan(8 + at, Math.Min(SegmentLength, blocks - at)), Vector(number));
            if (segment % 16 == 15)
                await work.Pacer.CheckpointAsync(work.At(at)).ConfigureAwait(false);
        }
        work.Pacer.Report(work.At(encrypted.Length));
        return new MemoryStream(encrypted, 8, length, writable: false);
    }

    /// <summary>The whole blocks of the encrypted workbook, which follow the eight bytes that say how long it is decrypted, and
    /// that length.</summary>
    private static (int Blocks, int Length) Body(byte[] encrypted)
    {
        if (encrypted.Length < 8)
            throw Damaged("the encrypted workbook is cut short.");
        var length = BinaryPrimitives.ReadUInt64LittleEndian(encrypted);
        var blocks = (encrypted.Length - 8) / BlockSize * BlockSize;
        return length <= (ulong)blocks ? (blocks, (int)length) : throw Damaged("the encrypted workbook is cut short.");
    }

    // ---- Standard ([MS-OFFCRYPTO] 2.3.4.5 to 2.3.4.9) --------------------------------------------

    private static async ValueTask<MemoryStream> DecryptStandardAsync(StandardInfo info, byte[] encrypted, Work work)
    {
        var spun = await SpinAsync(HashAlgorithmName.SHA1, SHA1.HashSizeInBytes, info.Salt, StandardSpinCount, work).ConfigureAwait(false);
        var last = Digest(HashAlgorithmName.SHA1, spun, new byte[4]);
        byte[] Half(byte fill)
        {
            var block = new byte[64];
            block.AsSpan().Fill(fill);
            for (var i = 0; i < last.Length; i++)
                block[i] ^= last[i];
            return CryptographicOperations.HashData(HashAlgorithmName.SHA1, block);
        }
        byte[] key = [.. Half(0x36), .. Half(0x5C)];
        using var cipher = IAesDecryptor.Under(key.AsSpan(0, info.KeyLength));
        var verifier = info.Verifier.ToArray();
        cipher.Ecb(verifier);
        var expected = info.VerifierHash.ToArray();
        cipher.Ecb(expected);
        if (!CryptographicOperations.FixedTimeEquals(CryptographicOperations.HashData(HashAlgorithmName.SHA1, verifier), expected.AsSpan(0, SHA1.HashSizeInBytes)))
            throw WrongPassword();

        var (blocks, length) = Body(encrypted);
        for (long at = 0; at < blocks; at += 16 * SegmentLength)
        {
            cipher.Ecb(encrypted.AsSpan(8 + (int)at, (int)Math.Min(16 * SegmentLength, blocks - at)));
            await work.Pacer.CheckpointAsync(work.At(at)).ConfigureAwait(false);
        }
        work.Pacer.Report(work.At(encrypted.Length));
        return new MemoryStream(encrypted, 8, length, writable: false);
    }
}
