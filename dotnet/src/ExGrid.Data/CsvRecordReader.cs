using System.Globalization;
using ExGrid.Data.Csv;
using ExGrid.Data.Storage;

namespace ExGrid.Data;

/// <summary>How a <see cref="CsvRecordReader"/> cuts a CSV's records.</summary>
public class CsvRecordOptions
{
    /// <summary>The character between fields. When <see langword="null"/>, it is the one the file declares in a first line
    /// of its own, as Excel reads one (<c>sep=;</c>, which is then no record), or else the one that parts the file's first
    /// records best.</summary>
    public CsvSeparator? Separator { get; init; }

    /// <summary>The encoding of a file that does not begin with a byte-order mark; UTF-8 by default.</summary>
    public CsvEncoding Encoding { get; init; } = CsvEncoding.Utf8;

    /// <summary>The character a field is quoted with, as <see cref="CsvSchema.Quote"/> says it. A double quote by
    /// default.</summary>
    public CsvQuote Quote { get; init; } = CsvQuote.Double;

    /// <summary>The character a comment line begins with, as <see cref="CsvSchema.Comment"/> says it. None by
    /// default.</summary>
    public char? Comment { get; init; }

    /// <summary>The lines at the top of the file that are skipped, whatever they hold. None by default.</summary>
    public int SkipLines { get; init; }

    /// <summary>Whether an empty line is skipped. By default it is not, and is a record of one empty field.</summary>
    public bool SkipEmptyLines { get; init; }

    /// <summary>The culture whose list separator is taken where the file's first records are parted alike by more than
    /// one. The invariant culture when <see langword="null"/>.</summary>
    public CultureInfo? Culture { get; init; }
}

/// <summary>
/// Reads a CSV's records as the texts written in them, under no Schema (ADR-1003): every field as written, a leading zero
/// kept, and nothing read as a number or a date. A record may have more or fewer fields than another, and a line break
/// after the last begins no other. It is what a spreadsheet opens a CSV from, and what an application shows the first lines
/// of a file with; <see cref="CsvSchema"/> reads a file whose columns are known.
/// </summary>
public sealed class CsvRecordReader : IDisposable
{
    /// <summary>The records handed over at a time.</summary>
    private const int Batch = 1024;

    /// <summary>The bytes a separator nobody declared is looked for in.</summary>
    private const int SampleBytes = 1 << 20;

    private readonly CsvBytes file;
    private readonly CsvTokenizer tokenizer;
    private readonly CsvForm form;
    private readonly Pacer pacer;
    private readonly long? total;
    private readonly long ownStart;
    private readonly CancellationToken cancellationToken;
    private byte[] buffer;
    private int start;
    private int end;
    private bool eof;

    /// <summary>The bytes of the text before the buffer's first.</summary>
    private long before;

    /// <summary>The line of the file the next record begins on, from one.</summary>
    private long line;
    private long rows;
    private bool ended;
    private char[] chars = new char[256];

    private CsvRecordReader(CsvBytes file, CsvForm form, CsvSeparator separator, Pacer pacer, long? total, long ownStart, CancellationToken cancellationToken)
    {
        this.file = file;
        this.form = form;
        this.pacer = pacer;
        this.total = total;
        this.ownStart = ownStart;
        this.cancellationToken = cancellationToken;
        tokenizer = new CsvTokenizer(form, file.Encoding);
        buffer = [];
        Separator = separator;
    }

    /// <summary>The character the fields are parted at: the one declared, or the one found.</summary>
    public CsvSeparator Separator { get; }

    /// <summary>The encoding the file is read in: its byte-order mark's, or the one declared.</summary>
    public CsvEncoding Encoding => file.Encoding;

    /// <summary>
    /// Opens the CSV in <paramref name="stream"/>, from its current position, and finds its separator when none is declared.
    /// A file packed with gzip is unpacked as it is read, to at most <see cref="SnapshotLoadOptions.MaxUnpackedBytes"/>.
    /// The stream stays the caller's to dispose, once the reader is done with it.
    /// </summary>
    /// <param name="stream">The file.</param>
    /// <param name="options">How its records are cut; <see langword="null"/> for the defaults.</param>
    /// <param name="load">How the read paces itself and reports its progress; <see langword="null"/> for the defaults.</param>
    /// <param name="cancellationToken">Cancels the open, and every read after it.</param>
    /// <exception cref="ArgumentException">The options contradict themselves; nothing was read.</exception>
    /// <exception cref="SnapshotException">The file is packed, and damaged.</exception>
    public static ValueTask<CsvRecordReader> OpenAsync(Stream stream, CsvRecordOptions? options = null, SnapshotLoadOptions? load = null, CancellationToken cancellationToken = default)
        => OpenAsync(stream, options, load, CsvLoad.DefaultBufferSize, cancellationToken);

    internal static async ValueTask<CsvRecordReader> OpenAsync(Stream stream, CsvRecordOptions? options, SnapshotLoadOptions? load, int bufferSize, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(stream);
        options ??= new CsvRecordOptions();
        if (options.Encoding is null)
            throw new ArgumentException("The options declare no encoding.", nameof(options));
        if (options.Separator is { } declared && !Enum.IsDefined(declared))
            throw new ArgumentException($"The separator {(int)declared} is not one a CSV is read with: a comma, a tab, a semicolon or a pipe.", nameof(options));
        if (!Enum.IsDefined(options.Quote))
            throw new ArgumentException($"The quote {(int)options.Quote} is not one a CSV is read with: a double quote, a single one or none.", nameof(options));
        if (CsvForm.CommentRefusal(options.Comment, options.Separator) is { } comment)
            throw new ArgumentException(comment, nameof(options));
        if (options.SkipLines < 0)
            throw new ArgumentException($"The lines skipped at the top of the file are counted from 0, not {options.SkipLines}.", nameof(options));
        cancellationToken.ThrowIfCancellationRequested();

        var pacer = new Pacer(load, cancellationToken);
        var total = CsvLoad.Remaining(stream);
        var file = await CsvBytes.OpenAsync(stream, options.Encoding, total, load?.MaxUnpackedBytes ?? SnapshotLoadOptions.DefaultMaxUnpackedBytes, cancellationToken).ConfigureAwait(false);
        try
        {
            // A stream that knows its length gets no larger a buffer than it needs, and a byte more, so that the read that
            // fills it finds the end too.
            var ownStart = file.Read;
            var window = new Window(new byte[Math.Max(4, file.IsAsItIs && total is { } known && known < bufferSize ? (int)known + 1 : bufferSize)], file.Text);
            await window.FillAsync(8, cancellationToken).ConfigureAwait(false);
            long line = 1;
            var separator = options.Separator;
            if (separator is null && Declared(window.Data, out var after) is { } own)
            {
                separator = own;
                window.Start = after;
                line = 2;
            }
            for (var i = 0; i < options.SkipLines; i++, line++)
            {
                int next;
                while (!CsvTokenizer.LineAfter(window.Data, 0, window.Eof, out next))
                    await window.FillAsync(window.Data.Length + 1, cancellationToken).ConfigureAwait(false);
                if (window.Data.Length == 0)
                    break;
                window.Start += next;
            }
            if (separator is null)
            {
                await window.FillAsync(SampleBytes + 1, cancellationToken).ConfigureAwait(false);
                var whole = window.Data.Length <= SampleBytes;
                separator = CsvSuggester.SeparatorFound(whole ? window.Data : window.Data[..SampleBytes], file.Encoding, whole, options.Quote, options.Comment, options.Culture);
            }
            var form = CsvForm.Of(separator.Value, options.Quote, options.Comment, options.SkipEmptyLines);
            return new CsvRecordReader(file, form, separator.Value, pacer, total, ownStart, cancellationToken)
            {
                buffer = window.Buffer,
                start = window.Start,
                end = window.End,
                eof = window.Eof,
                line = line,
            };
        }
        catch
        {
            file.Dispose();
            throw;
        }
    }

    /// <summary>
    /// The next records, each its fields' texts as written between their quotes; <see langword="null"/> once the file has
    /// ended. A batch holds at most 1,024.
    /// </summary>
    /// <exception cref="SnapshotException">A record breaks RFC 4180, or a text is not valid in the encoding; the message
    /// names the line.</exception>
    public async ValueTask<IReadOnlyList<IReadOnlyList<string>>?> ReadAsync()
    {
        cancellationToken.ThrowIfCancellationRequested();
        var records = new List<IReadOnlyList<string>>();
        while (!ended && records.Count < Batch)
        {
            if (Cut(records))
                continue;
            if (start > 0)
            {
                Buffer.BlockCopy(buffer, start, buffer, 0, end - start);
                before += start;
                end -= start;
                start = 0;
            }
            if (end == buffer.Length)
            {
                if (buffer.Length >= CsvLoad.MaxRecordBytes)
                    throw Refused($"the record is longer than {CsvLoad.MaxRecordBytes >> 20} MiB, which no spreadsheet writes; a quote may be left open.");
                Array.Resize(ref buffer, (int)Math.Min(CsvLoad.MaxRecordBytes, buffer.Length * 2L));
            }
            (end, eof) = await CsvLoad.FillAsync(file.Text, buffer, end, cancellationToken).ConfigureAwait(false);
        }
        rows += records.Count;
        if (records.Count == 0)
            return null;
        var read = file.IsAsItIs ? ownStart + before + start : file.Read;
        if (ended)
            pacer.Report(new SnapshotProgress(rows, rows, total ?? read, total ?? read));
        else if (pacer.Due)
            await pacer.EndSliceAsync(new SnapshotProgress(rows, null, read, total)).ConfigureAwait(false);
        return records;
    }

    /// <summary>Lets go of what the read holds of the file; the stream is the caller's.</summary>
    public void Dispose() => file.Dispose();

    /// <summary>Cuts records from the bytes at hand into <paramref name="records"/>; false when they end inside one.</summary>
    private bool Cut(List<IReadOnlyList<string>> records)
    {
        var data = buffer.AsSpan(0, end);
        while (records.Count < Batch)
        {
            var whole = tokenizer.Skip(data, start, eof, out start, out var skipped);
            line += skipped;
            if (!whole)
                return false;
            switch (tokenizer.Cut(data, start, eof, out var next))
            {
                case CutResult.NeedMore:
                    return false;
                case CutResult.End:
                    ended = true;
                    return true;
                case CutResult.Malformed:
                    throw Malformed(data);
            }
            var fields = new string[tokenizer.FieldCount];
            for (var f = 0; f < fields.Length; f++)
                fields[f] = Text(data.Slice(tokenizer.Start(f), tokenizer.Length(f)), f);
            records.Add(fields);
            line += 1 + tokenizer.Breaks;
            start = next;
        }
        return true;
    }

    private string Text(ReadOnlySpan<byte> field, int at)
    {
        if (field.IsEmpty)
            return "";
        if (!CsvText.TryDecode(Encoding, field, ref chars, out var length))
        {
            throw Refused($"field {at + 1} is not valid {Encoding}: {CsvText.Show(Encoding, field)}. "
                + "If the file is in another encoding, say which.");
        }
        var text = new string(chars, 0, length);
        if ((tokenizer.Flags(at) & CsvTokenizer.Doubled) == 0)
            return text;
        var quote = ((char)form.Quote!.Value).ToString();
        return text.Replace(quote + quote, quote, StringComparison.Ordinal);
    }

    private SnapshotException Malformed(ReadOnlySpan<byte> data)
    {
        var reason = tokenizer.Error switch
        {
            CsvFault.Unclosed => "a quoted field is not closed before the file ends",
            CsvFault.QuoteInside => "a quote stands inside a field that does not begin with one",
            _ => $"a quoted field's closing quote is followed by {CsvText.Show(Encoding, data.Slice(tokenizer.ErrorAt, 1))} rather than a separator or a line end",
        };
        return Refused($"in field {tokenizer.ErrorField + 1}, {reason}.");
    }

    private SnapshotException Refused(string reason) => new(string.Create(CultureInfo.InvariantCulture, $"Line {line:N0}: {reason}"));

    /// <summary>The separator a file declares in a first line that says nothing else, <c>sep=;</c>, and where the line
    /// after it begins.</summary>
    private static CsvSeparator? Declared(ReadOnlySpan<byte> data, out int next)
    {
        next = 0;
        if (data.Length < 5 || !System.Text.Ascii.EqualsIgnoreCase(data[..4], "sep="u8))
            return null;
        CsvSeparator? separator = data[4] switch
        {
            (byte)',' => CsvSeparator.Comma,
            (byte)'\t' => CsvSeparator.Tab,
            (byte)';' => CsvSeparator.Semicolon,
            (byte)'|' => CsvSeparator.Pipe,
            _ => null,
        };
        if (data.Length > 5 && data[5] is not (CsvTokenizer.Cr or CsvTokenizer.Lf))
            return null;
        next = Math.Min(data.Length, data.Length > 6 && data[5] == CsvTokenizer.Cr && data[6] == CsvTokenizer.Lf ? 7 : 6);
        return separator;
    }

    /// <summary>The first bytes of the text, as many as were asked for.</summary>
    private sealed class Window(byte[] buffer, Stream text)
    {
        public byte[] Buffer { get; private set; } = buffer;

        public int Start { get; set; }

        public int End { get; private set; }

        public bool Eof { get; private set; }

        public ReadOnlySpan<byte> Data => Buffer.AsSpan(Start, End - Start);

        /// <summary>Holds <paramref name="length"/> bytes from the start, or all there are.</summary>
        public async ValueTask FillAsync(int length, CancellationToken cancellationToken)
        {
            while (!Eof && End - Start < length)
            {
                if (End == Buffer.Length)
                {
                    var grown = new byte[Math.Max(Start + length, Buffer.Length * 2)];
                    Buffer.AsSpan(0, End).CopyTo(grown);
                    Buffer = grown;
                }
                (End, Eof) = await CsvLoad.FillAsync(text, Buffer, End, cancellationToken).ConfigureAwait(false);
            }
        }
    }
}
