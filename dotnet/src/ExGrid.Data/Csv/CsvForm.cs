namespace ExGrid.Data.Csv;

/// <summary>How a file's bytes are cut into records (ADR-1001): the bytes that part them, <see langword="null"/>
/// for a quote or a comment the file does not have.</summary>
internal readonly record struct CsvForm(byte Separator, byte? Quote, byte? Comment, bool SkipEmptyLines)
{
    public static CsvForm Of(CsvSeparator separator, CsvQuote quote, char? comment, bool skipEmptyLines) => new(
        SeparatorByte(separator),
        quote switch
        {
            CsvQuote.Double => (byte)'"',
            CsvQuote.Single => (byte)'\'',
            _ => null,
        },
        (byte?)comment,
        skipEmptyLines);

    public static byte SeparatorByte(CsvSeparator separator) => separator switch
    {
        CsvSeparator.Comma => (byte)',',
        CsvSeparator.Tab => (byte)'\t',
        CsvSeparator.Semicolon => (byte)';',
        _ => (byte)'|',
    };

    /// <summary>Why <paramref name="comment"/> cannot tell a comment from a record of a file separated by
    /// <paramref name="separator"/>, when it is known; <see langword="null"/> when it can.</summary>
    public static string? CommentRefusal(char? comment, CsvSeparator? separator)
    {
        if (comment is not { } mark)
            return null;
        // What begins a word, a number or a quoted field begins a record as well.
        var begins = mark is <= ' ' or >= (char)0x7F or '"' or '\'' or '+' or '-' or '.' or '(' || char.IsAsciiLetterOrDigit(mark);
        return begins || (separator is { } known && mark == SeparatorByte(known))
            ? $"The comment character '{mark}' is not one that tells a comment from a record: it is one punctuation character of ASCII, such as '#', other than the separator, a quote and what a number begins with."
            : null;
    }

    /// <summary>A quoted field's content with each quote written twice made one, into <paramref name="room"/>,
    /// which is as long as the content; answers the bytes written.</summary>
    public int Undouble(ReadOnlySpan<byte> content, Span<byte> room)
    {
        var written = 0;
        for (var i = 0; i < content.Length; i++)
        {
            room[written++] = content[i];
            if (content[i] == Quote)
                i++;
        }
        return written;
    }
}
