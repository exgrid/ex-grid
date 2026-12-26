namespace ExGrid.Data.Csv;

/// <summary>
/// The text of a CSV as the tokenizer reads it, out of the file as it is (ADR-1001): unpacked when it is packed
/// with gzip, past its byte-order mark, and rewritten as UTF-8 when it is in UTF-16 or Windows-1252. A file in
/// UTF-8 or Shift-JIS that is not packed is read as its bytes stand.
/// </summary>
internal sealed class CsvBytes : IDisposable
{
    private readonly FileBytes file;
    private readonly UnpackedStream? unpacked;

    private CsvBytes(FileBytes file, UnpackedStream? unpacked, Stream text, CsvEncoding encoding, bool asItIs)
    {
        this.file = file;
        this.unpacked = unpacked;
        Text = text;
        Encoding = encoding;
        IsAsItIs = asItIs;
    }

    /// <summary>The text, in UTF-8, or in Shift-JIS as it is.</summary>
    public Stream Text { get; }

    /// <summary>The encoding the file is in, which its mark or its Schema says.</summary>
    public CsvEncoding Encoding { get; }

    /// <summary>Whether the text is the file's own bytes.</summary>
    public bool IsAsItIs { get; }

    /// <summary>The bytes of the file read so far.</summary>
    public long Read => file.Count;

    /// <summary>Opens <paramref name="stream"/>, which has <paramref name="length"/> bytes left when that is known.</summary>
    public static async ValueTask<CsvBytes> OpenAsync(Stream stream, CsvEncoding declared, long? length, long maxUnpackedBytes, CancellationToken cancellationToken)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(maxUnpackedBytes, 1);
        var file = new FileBytes(stream);
        var head = await file.PeekAsync(cancellationToken).ConfigureAwait(false);
        UnpackedStream? unpacked = null;
        var bytes = file;
        try
        {
            if (UnpackedStream.Is(head.Span))
            {
                unpacked = new UnpackedStream(file, maxUnpackedBytes);
                bytes = new FileBytes(unpacked);
                head = await bytes.PeekAsync(cancellationToken).ConfigureAwait(false);
            }
            var mark = Mark(head.Span, declared, out var encoding);
            bytes.Skip(mark);
            const int Room = 1 << 20;
            Stream text = encoding.IsRewritten
                ? new Utf8Stream(bytes, encoding, unpacked is null && length < Room ? Math.Max(4, (int)length.Value) : Room)
                : bytes;
            return new CsvBytes(file, unpacked, text, encoding, unpacked is null && !encoding.IsRewritten);
        }
        catch
        {
            unpacked?.Dispose();
            throw;
        }
    }

    public void Dispose() => unpacked?.Dispose();

    /// <summary>
    /// The length of the byte-order mark the text begins with, and the encoding it is read in: the mark's, which
    /// is the file's own declaration and wins over the Schema's, and the declared one otherwise.
    /// </summary>
    private static int Mark(ReadOnlySpan<byte> head, CsvEncoding declared, out CsvEncoding encoding)
    {
        if (head.StartsWith((ReadOnlySpan<byte>)[0xEF, 0xBB, 0xBF]))
        {
            encoding = CsvEncoding.Utf8;
            return 3;
        }
        if (head.StartsWith((ReadOnlySpan<byte>)[0xFF, 0xFE]))
        {
            encoding = CsvEncoding.Utf16LittleEndian;
            return 2;
        }
        if (head.StartsWith((ReadOnlySpan<byte>)[0xFE, 0xFF]))
        {
            encoding = CsvEncoding.Utf16BigEndian;
            return 2;
        }
        encoding = declared;
        return 0;
    }
}
