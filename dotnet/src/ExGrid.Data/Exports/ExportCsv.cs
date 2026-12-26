using System.Text;
using System.Text.RegularExpressions;

namespace ExGrid.Data;

/// <summary>What a cell's field holds in a CSV (ADR-1004).</summary>
public enum ExportCsvValues
{
    /// <summary>The value: a number in invariant digits and full precision, a date in ISO's form (<c>2026-09-30</c>,
    /// <c>2026-09-30 12:00:00</c>), a boolean <c>TRUE</c> or <c>FALSE</c>, so a program and a spreadsheet read the file alike
    /// whatever their culture.</summary>
    Value,

    /// <summary>The text the column shows.</summary>
    Text,
}

/// <summary>How a CSV is written. A property left as it is takes the default its comment names.</summary>
public sealed class ExportCsvOptions
{
    /// <summary>What a cell's field holds; its value unless set.</summary>
    public ExportCsvValues Values { get; init; }

    /// <summary>What stands between the fields; a comma unless set. An Excel under a culture with a decimal comma opens
    /// semicolons.</summary>
    public CsvSeparator Separator { get; init; }

    /// <summary>Whether the headers stand above the rows, with the table's header tiers over them. True unless set.</summary>
    public bool Headers { get; init; } = true;

    /// <summary>Whether the file begins with a byte order mark, without which Excel reads UTF-8 in the machine's own code page.
    /// True unless set.</summary>
    public bool ByteOrderMark { get; init; } = true;

    /// <summary>
    /// Puts a single quote (<c>'</c>) before every text a spreadsheet would read as a formula: one that begins with <c>=</c>,
    /// <c>+</c>, <c>-</c> or <c>@</c>, their full-width forms, a tab, a carriage return or a line feed, and is not a number in
    /// invariant digits (ADR-0591). A cell whose value is a number, a date or a boolean is never changed, whatever text it
    /// shows. Off unless set: it changes the text the file carries, and a program that reads the file back keeps the quote.
    /// </summary>
    public bool SanitizeFormulas { get; init; }

    /// <summary>Told how far the write has come after every slice of its work, and once at the end.</summary>
    public IProgress<ExportProgress>? Progress { get; init; }
}

/// <summary>
/// Writes an <see cref="ExportTable{TRow}"/> as CSV (ADR-1004). <c>@ex-grid/data</c>'s <c>exportCsv</c> writes the same bytes,
/// held by the shared cases.
/// </summary>
public static partial class ExportCsv
{
    // The characters gathered before they are handed to the stream.
    private const int PieceLength = 32 * 1024;

    /// <summary>
    /// Writes <paramref name="table"/> to <paramref name="stream"/> as CSV (RFC 4180): UTF-8, each line ended by CR LF, a field
    /// quoted where it holds the separator, a quote or a line break.
    /// </summary>
    /// <remarks>Every text is read once before anything is written, so a refused table leaves the stream as it was, and never
    /// a file that ends early and looks whole. The write works in slices, so a browser goes on painting while a large table is
    /// written.</remarks>
    /// <param name="table">What to write.</param>
    /// <param name="stream">The stream the file is written to, left open: a file, a <see cref="MemoryStream"/>, an HTTP
    /// response's body.</param>
    /// <param name="options">How to write it.</param>
    /// <param name="cancellationToken">Cancels the write.</param>
    /// <exception cref="ExportException">A text no file carries; nothing was written.</exception>
    /// <exception cref="OperationCanceledException">The write was cancelled.</exception>
    public static async ValueTask WriteAsync<TRow>(ExportTable<TRow> table, Stream stream, ExportCsvOptions? options = null, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(table);
        ArgumentNullException.ThrowIfNull(stream);
        options ??= new ExportCsvOptions();
        if (options.Values is not (ExportCsvValues.Value or ExportCsvValues.Text))
            throw new ArgumentException($"A field holds a cell's value or its text, not {options.Values}.", nameof(options));
        var separator = options.Separator switch
        {
            CsvSeparator.Comma => ',',
            CsvSeparator.Tab => '\t',
            CsvSeparator.Semicolon => ';',
            CsvSeparator.Pipe => '|',
            _ => throw new ArgumentException($"The separator {options.Separator} is not a comma, a tab, a semicolon or a pipe.", nameof(options)),
        };
        var (columns, rows) = (table.Columns, table.Rows);
        var shown = options.Values == ExportCsvValues.Text;
        var written = 0;
        void Told() => options.Progress?.Report(new ExportProgress(written, rows.Count));
        var slices = new ExportSlices(Told, cancellationToken);
        cancellationToken.ThrowIfCancellationRequested();

        // ---- Every text read, before anything is written ------------------------------------------------
        if (options.Headers)
        {
            foreach (var tier in table.HeaderTiers)
            {
                foreach (var header in tier)
                    Check(header.Label, null, null);
            }
            foreach (var column in columns)
                Check(column.Header, null, column.Name);
        }
        for (var r = 0; r < rows.Count; r++)
        {
            foreach (var column in columns)
            {
                var value = ExportValue.Of(column.Value(rows[r]));
                if (shown && column.Text is { } text && value.Kind != ExportKind.Blank)
                    Check(text(rows[r]), r + 1, column.Name);
                else if (value.Kind == ExportKind.Text)
                    Check(value.Text, r + 1, column.Name);
            }
            if (r % ExportSlices.Batch == ExportSlices.Batch - 1)
                await slices.TurnAsync().ConfigureAwait(false);
        }

        // ---- The write ----------------------------------------------------------------------------------
        var writer = new StreamWriter(stream, new UTF8Encoding(encoderShouldEmitUTF8Identifier: false), leaveOpen: true) { AutoFlush = false };
        await using (writer.ConfigureAwait(false))
        {
            var piece = new StringBuilder(options.ByteOrderMark ? "\uFEFF" : "");
            if (options.Headers)
            {
                foreach (var tier in table.HeaderTiers)
                {
                    var start = piece.Length;
                    // A label stands in the first cell of its span.
                    for (var c = 0; c < columns.Count; c++)
                    {
                        if (c > 0)
                            piece.Append(separator);
                        if (tier.FirstOrDefault(header => header.FirstColumn == c) is { } header)
                            Typed(header.Label);
                    }
                    End(start);
                }
                var line = piece.Length;
                for (var c = 0; c < columns.Count; c++)
                {
                    if (c > 0)
                        piece.Append(separator);
                    Typed(columns[c].Header);
                }
                End(line);
            }
            for (var r = 0; r < rows.Count; r++)
            {
                var start = piece.Length;
                for (var c = 0; c < columns.Count; c++)
                {
                    if (c > 0)
                        piece.Append(separator);
                    var value = ExportValue.Of(columns[c].Value(rows[r]));
                    if (value.Kind == ExportKind.Blank)
                        continue;
                    if (shown && columns[c].Text is { } text)
                    {
                        if (value.Kind == ExportKind.Text)
                            Typed(text(rows[r]));
                        else
                            Quoted(text(rows[r]));
                        continue;
                    }
                    switch (value.Kind)
                    {
                        case ExportKind.Text: Typed(value.Text); break;
                        case ExportKind.Number: piece.Append(value.Text); break;
                        case ExportKind.Boolean: piece.Append(value.Flag ? "TRUE" : "FALSE"); break;
                        default: piece.Append(value.Date.Text); break;
                    }
                }
                End(start);
                written = r + 1;
                if (piece.Length >= PieceLength)
                {
                    await writer.WriteAsync(piece, cancellationToken).ConfigureAwait(false);
                    piece.Clear();
                }
                if (written % ExportSlices.Batch == 0)
                    await slices.TurnAsync().ConfigureAwait(false);
            }
            await writer.WriteAsync(piece, cancellationToken).ConfigureAwait(false);
            await writer.FlushAsync(cancellationToken).ConfigureAwait(false);

            void Typed(string text) => Quoted(options.SanitizeFormulas && FormulaStart().IsMatch(text) && !PlainNumber().IsMatch(text) ? "'" + text : text);

            void Quoted(string text)
            {
                if (text.AsSpan().IndexOfAny('"', '\r', '\n') < 0 && !text.Contains(separator))
                    piece.Append(text);
                else
                    piece.Append('"').Append(text.Replace("\"", "\"\"", StringComparison.Ordinal)).Append('"');
            }

            // A line of one empty field is written as an empty quoted one: a reader takes a line with nothing in it for no row.
            void End(int start) => piece.Append(piece.Length == start ? "\"\"\r\n" : "\r\n");
        }
        Told();
    }

    private static void Check(string text, long? row, string? column)
    {
        if (!ExportValue.IsWhole(text))
            throw new ExportException(ExportRefusal.Text, "the text holds half of a surrogate pair, which a file cannot carry.", row, column);
    }

    // What a spreadsheet reads as the start of a formula, and what is a value whatever its sign: ExPivot's CSV and ExChart's
    // have the same two (ADR-0591).
    [GeneratedRegex(@"\A[=+\-@\uFF1D\uFF0B\uFF0D\uFF20\t\r\n]", RegexOptions.CultureInvariant)]
    private static partial Regex FormulaStart();

    [GeneratedRegex(@"\A[+-]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?\z", RegexOptions.CultureInvariant)]
    private static partial Regex PlainNumber();
}
