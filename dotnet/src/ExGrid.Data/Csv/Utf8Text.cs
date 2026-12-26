namespace ExGrid.Data.Csv;

/// <summary>
/// Text in UTF-16 or Windows-1252 rewritten as UTF-8, a piece of any length at a time (ADR-1001), so that the
/// tokenizer and the field readers read UTF-8 and Shift-JIS alone. What the file's encoding does not hold is
/// rewritten as a byte UTF-8 does not hold either, so it is refused where it is read, by row and column, as an
/// invalid byte of a UTF-8 file is.
/// </summary>
internal sealed class Utf8Text(CsvEncoding encoding)
{
    /// <summary>A byte no UTF-8 text holds.</summary>
    private const byte Invalid = 0xFF;

    /// <summary>What Windows-1252 writes from 0x80 to 0x9F. The five bytes that write nothing are U+FFFF.</summary>
    private const string Upper1252 =
        "\u20AC\uFFFF\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\uFFFF\u017D\uFFFF"
        + "\uFFFF\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\uFFFF\u017E\u0178";

    private readonly bool windows = encoding == CsvEncoding.Windows1252;
    private readonly bool highFirst = encoding == CsvEncoding.Utf16BigEndian;

    /// <summary>The byte of a UTF-16 unit whose other byte the next piece begins with, or -1.</summary>
    private int odd = -1;

    /// <summary>The first half of a surrogate pair whose other half the next piece holds, or 0.</summary>
    private int lead;

    /// <summary>The bytes a piece of <paramref name="length"/> takes at most once rewritten: a byte of
    /// Windows-1252 three, a unit of UTF-16 three, and what was held back six.</summary>
    public static int Room(int length) => (length * 3) + 6;

    /// <summary>Rewrites <paramref name="piece"/> into <paramref name="output"/> and answers the bytes written;
    /// <paramref name="last"/> when the text ends with it.</summary>
    public int Rewrite(ReadOnlySpan<byte> piece, Span<byte> output, bool last)
        => windows ? Windows1252(piece, output) : Utf16(piece, output, last);

    private int Utf16(ReadOnlySpan<byte> piece, Span<byte> output, bool last)
    {
        var n = 0;
        var i = 0;
        while (i < piece.Length)
        {
            int unit;
            if (odd >= 0)
            {
                unit = highFirst ? (odd << 8) | piece[i] : (piece[i] << 8) | odd;
                odd = -1;
                i++;
            }
            else if (i + 1 < piece.Length)
            {
                unit = highFirst ? (piece[i] << 8) | piece[i + 1] : (piece[i + 1] << 8) | piece[i];
                i += 2;
            }
            else
            {
                odd = piece[i];
                break;
            }
            if (lead != 0)
            {
                if (unit is >= 0xDC00 and <= 0xDFFF)
                {
                    var point = 0x10000 + ((lead - 0xD800) << 10) + (unit - 0xDC00);
                    output[n++] = (byte)(0xF0 | (point >> 18));
                    output[n++] = (byte)(0x80 | ((point >> 12) & 0x3F));
                    output[n++] = (byte)(0x80 | ((point >> 6) & 0x3F));
                    output[n++] = (byte)(0x80 | (point & 0x3F));
                    lead = 0;
                    continue;
                }
                output[n++] = Invalid;
                lead = 0;
            }
            if (unit < 0x80)
                output[n++] = (byte)unit;
            else if (unit is >= 0xD800 and <= 0xDBFF)
                lead = unit;
            else if (unit is >= 0xDC00 and <= 0xDFFF)
                output[n++] = Invalid;
            else
                n = Write(unit, output, n);
        }
        if (last)
        {
            if (lead != 0)
                output[n++] = Invalid;
            if (odd >= 0)
                output[n++] = Invalid;
            lead = 0;
            odd = -1;
        }
        return n;
    }

    private static int Windows1252(ReadOnlySpan<byte> piece, Span<byte> output)
    {
        var n = 0;
        foreach (var b in piece)
        {
            if (b < 0x80)
            {
                output[n++] = b;
                continue;
            }
            var point = b < 0xA0 ? Upper1252[b - 0x80] : (char)b;
            if (point == '\uFFFF')
                output[n++] = Invalid;
            else
                n = Write(point, output, n);
        }
        return n;
    }

    /// <summary>Writes a character of the Basic Multilingual Plane past ASCII at <paramref name="n"/>; answers
    /// where the next goes.</summary>
    private static int Write(int point, Span<byte> output, int n)
    {
        if (point < 0x800)
        {
            output[n] = (byte)(0xC0 | (point >> 6));
            output[n + 1] = (byte)(0x80 | (point & 0x3F));
            return n + 2;
        }
        output[n] = (byte)(0xE0 | (point >> 12));
        output[n + 1] = (byte)(0x80 | ((point >> 6) & 0x3F));
        output[n + 2] = (byte)(0x80 | (point & 0x3F));
        return n + 3;
    }
}

/// <summary>A stream of UTF-16 or Windows-1252 read as UTF-8 (<see cref="Utf8Text"/>).</summary>
internal sealed class Utf8Stream : ReadOnlyStream
{
    private readonly Stream source;
    private readonly Utf8Text text;
    private readonly byte[] input;
    private readonly byte[] output;
    private int at;
    private int end;
    private bool ended;

    /// <summary>Reads <paramref name="source"/>, <paramref name="room"/> bytes of it at a time.</summary>
    public Utf8Stream(Stream source, CsvEncoding encoding, int room)
    {
        this.source = source;
        text = new Utf8Text(encoding);
        input = new byte[room];
        output = new byte[Utf8Text.Room(room)];
    }

    public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
    {
        if (buffer.IsEmpty)
            return 0;
        while (at == end)
        {
            if (ended)
                return 0;
            var read = await source.ReadAsync(input, cancellationToken).ConfigureAwait(false);
            ended = read == 0;
            at = 0;
            end = text.Rewrite(input.AsSpan(0, read), output, ended);
        }
        var given = Math.Min(buffer.Length, end - at);
        output.AsMemory(at, given).CopyTo(buffer);
        at += given;
        return given;
    }
}
