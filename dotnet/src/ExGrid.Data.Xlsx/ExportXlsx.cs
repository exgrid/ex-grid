using System.Globalization;
using System.Text.RegularExpressions;

namespace ExGrid.Data.Xlsx;

/// <summary>How a table is written to a workbook. A property left as it is takes the default its comment names.</summary>
public sealed class ExportXlsxOptions
{
    /// <summary>The worksheet's name, as Excel names a sheet: 1 to 31 characters, none of <c>[ ] : * ? / \</c>. <c>Sheet1</c>
    /// unless set.</summary>
    public string SheetName { get; init; } = "Sheet1";

    /// <summary>
    /// Excel's format code for the numbers and the dates of a column, by the column's name: <c>#,##0.00</c>,
    /// <c>dd/mm/yyyy</c>. A column without one shows a number as Excel shows any, and a date as <c>yyyy-mm-dd</c>, with
    /// <c>hh:mm:ss</c> where it has a time and its offset where it has one. A name no column has is ignored, so a column the
    /// user hides needs no second list.
    /// </summary>
    public IReadOnlyDictionary<string, string>? NumberFormats { get; init; }

    /// <summary>
    /// Makes the rows an Excel Table of this name, which gives them filter buttons and banded rows. The headers must then
    /// differ, in any case, and none be empty. A table of no rows is written as its headers alone, because Excel has no Table
    /// without a row. No Table unless set.
    /// </summary>
    public string? TableName { get; init; }

    /// <summary>Told how far the write has come after every slice of its work, and once at the end.</summary>
    public IProgress<ExportProgress>? Progress { get; init; }
}

/// <summary>
/// Writes an <see cref="ExportTable{TRow}"/> as an <c>.xlsx</c> workbook of one sheet (ADR-1004). It is planned whole (its
/// styles, its widths, and whether every cell is one a sheet holds) and then written. <c>@ex-grid/data-xlsx</c>'s
/// <c>exportXlsx</c> writes the same cells, held by the shared cases.
/// </summary>
public static partial class ExportXlsx
{
    // The rows and the columns a worksheet has, and the characters a cell of Excel holds.
    private const int MaxRows = 1_048_576;
    private const int MaxColumns = 16_384;
    private const int MaxTextLength = 32_767;

    // The characters a number without a format code takes at most, as Excel shows it.
    private const int GeneralWidth = 11;

    // The widest a text makes its column: a longer one is read in the cell.
    private const int MaxTextWidth = 60;

    /// <summary>
    /// Writes <paramref name="table"/> to <paramref name="stream"/>: a number is a number Excel sums, a date a date it sorts, a
    /// boolean a boolean, and text is text, which Excel never evaluates whatever it begins with. The headers are bold and stay
    /// in sight, and each column is as wide as what it holds. A date before 1900, which Excel has none of, is written as its
    /// text, and a number that is not finite as <c>#NUM!</c>.
    /// </summary>
    /// <remarks>Every cell is read once before anything is written, so a refused table leaves the stream as it was. The write
    /// works in slices, so a browser goes on painting while a large table is written.</remarks>
    /// <param name="table">What to write.</param>
    /// <param name="stream">The stream the file is written to, left open: a file, a <see cref="MemoryStream"/>, an HTTP
    /// response's body.</param>
    /// <param name="options">How to write it.</param>
    /// <param name="cancellationToken">Cancels the write.</param>
    /// <exception cref="ExportException">A text no cell holds, or more rows or columns than a worksheet has; nothing was
    /// written.</exception>
    /// <exception cref="ArgumentException">The sheet's or the Table's name is one Excel would not take, or two headers of the
    /// Table are the same.</exception>
    /// <exception cref="OperationCanceledException">The write was cancelled.</exception>
    public static async ValueTask WriteAsync<TRow>(ExportTable<TRow> table, Stream stream, ExportXlsxOptions? options = null, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(table);
        ArgumentNullException.ThrowIfNull(stream);
        options ??= new ExportXlsxOptions();
        var (rows, tiers) = (table.Rows, table.HeaderTiers);
        var firstRow = tiers.Count + 1;
        if (rows.Count > MaxRows - firstRow)
        {
            throw new ExportException(ExportRefusal.TooManyRows, string.Create(CultureInfo.InvariantCulture,
                $"The table has {rows.Count} rows, which with its headers is more than a worksheet's {MaxRows}."));
        }
        if (table.Columns.Count > MaxColumns)
        {
            throw new ExportException(ExportRefusal.TooManyColumns, string.Create(CultureInfo.InvariantCulture,
                $"The table has {table.Columns.Count} columns, which is more than a worksheet's {MaxColumns}."));
        }

        var written = 0;
        void Told() => options.Progress?.Report(new ExportProgress(written, rows.Count));
        var slices = new ExportSlices(Told, cancellationToken);
        cancellationToken.ThrowIfCancellationRequested();
        var plan = new StylePlan();
        var columns = table.Columns.Select(column => new PlannedColumn<TRow>(column, options.NumberFormats?.GetValueOrDefault(column.Name))).ToArray();
        bool IsBold(TRow row) => table.Emphasised is { } emphasised && emphasised(row);

        // ---- The plan: every cell checked, its style met and its width known ----------------------------
        foreach (var (label, first, count) in tiers.SelectMany(tier => tier))
        {
            var width = TextWidth.Of(CellText(label, null, null));
            foreach (var column in columns.AsSpan(first, count))
                column.Widen((width + count - 1) / count);
        }
        foreach (var column in columns)
            column.Widen(TextWidth.Of(CellText(column.Column.Header, null, column.Column.Name)));
        for (var r = 0; r < rows.Count; r++)
        {
            var bold = IsBold(rows[r]);
            foreach (var column in columns)
            {
                if (column.Cell(rows[r], r + 1) is not { } cell)
                    continue;
                plan.Style(cell.Format, bold);
                column.Widen(cell.Width);
            }
            if (r % ExportSlices.Batch == ExportSlices.Batch - 1)
                await slices.TurnAsync().ConfigureAwait(false);
        }
        var headerStyle = plan.Style(null, bold: true);

        // ---- The write ----------------------------------------------------------------------------------
        var writer = XlsxWriter.Create(stream, new XlsxWriteOptions { Styles = plan.Styles() });
        await using (writer.ConfigureAwait(false))
        {
            var sheet = writer.AddSheet(options.SheetName, new XlsxFrozenPanes(firstRow, 0),
                [.. columns.Select((column, at) => new XlsxColumn(at, at, column.Width + 2, BestFit: true))]);
            if (options.TableName is { } name && rows.Count > 0)
                sheet.AddTable(new XlsxTable(name, firstRow - 1, 0, [.. columns.Select(column => column.Column.Header)], rows.Count));
            for (var t = 0; t < tiers.Count; t++)
            {
                foreach (var header in tiers[t])
                    Write(sheet, t, header.FirstColumn, new PlannedCell(XlsxCellType.SharedString, Text: header.Label), headerStyle);
            }
            for (var c = 0; c < columns.Length; c++)
                Write(sheet, firstRow - 1, c, new PlannedCell(XlsxCellType.SharedString, Text: columns[c].Column.Header), headerStyle);
            for (var r = 0; r < rows.Count; r++)
            {
                var bold = IsBold(rows[r]);
                for (var c = 0; c < columns.Length; c++)
                {
                    if (columns[c].Cell(rows[r], r + 1) is { } cell)
                        Write(sheet, firstRow + r, c, cell, plan.Style(cell.Format, bold));
                }
                written = r + 1;
                if (written % ExportSlices.Batch == 0)
                {
                    await sheet.FlushAsync(cancellationToken).ConfigureAwait(false);
                    await slices.TurnAsync().ConfigureAwait(false);
                }
            }
            await writer.CompleteAsync(cancellationToken).ConfigureAwait(false);
        }
        Told();
    }

    private static void Write(XlsxSheetWriter sheet, int row, int column, in PlannedCell cell, int style)
    {
        if (cell.Text is not "")
            sheet.Write(new XlsxCell(row, column, cell.Type, cell.Value, cell.Text, StyleIndex: style));
    }

    // A text a cell holds, or the refusal that names it.
    private static string CellText(string text, long? row, string? column)
    {
        if (text.Length > MaxTextLength)
        {
            throw new ExportException(ExportRefusal.Text, string.Create(CultureInfo.InvariantCulture,
                $"the text is {text.Length} characters long, and a cell of Excel holds at most {MaxTextLength}."), row, column);
        }
        if (!ExportValue.IsWhole(text))
            throw new ExportException(ExportRefusal.Text, "the text holds half of a surrogate pair, which a file cannot carry.", row, column);
        return text;
    }

    // What one cell of a row is in the sheet: its format code, none for Excel's General, and the characters it takes.
    private readonly record struct PlannedCell(XlsxCellType Type, string? Value = null, string? Text = null, string? Format = null, int Width = 0);

    private sealed class PlannedColumn<TRow>(ExportColumn<TRow> column, string? format)
    {
        private readonly Func<string, int>? measure = format is null ? null : WidthUnder(format);

        public ExportColumn<TRow> Column => column;

        public int Width { get; private set; }

        public void Widen(int width) => Width = Math.Max(Width, width);

        // The row's cell; null for a Blank, which is no cell.
        public PlannedCell? Cell(TRow row, int number)
        {
            var value = ExportValue.Of(column.Value(row));
            return value.Kind switch
            {
                ExportKind.Blank => null,
                ExportKind.Text => TextCell(value.Text, number),
                ExportKind.Boolean => new(XlsxCellType.Boolean, value.Flag ? "1" : "0", Width: 5),
                ExportKind.Number when !value.Flag => new(XlsxCellType.Error, "#NUM!", Width: 5),
                ExportKind.Number => new(XlsxCellType.Number, value.Text, Format: format,
                    Width: measure is null ? Math.Min(GeneralWidth, value.Text.Length) : measure(value.Text)),
                _ => SerialOf(value.Date.Clock) is { } serial
                    ? new(XlsxCellType.Number, serial.ToString("R", CultureInfo.InvariantCulture), Format: format ?? DateCode(value.Date), Width: (format ?? DateCode(value.Date)).Length)
                    : TextCell(value.Date.Text, number),
            };
        }

        private PlannedCell TextCell(string text, int row) =>
            new(XlsxCellType.SharedString, Text: CellText(text, row, column.Name), Width: Math.Min(MaxTextWidth, TextWidth.Of(text)));
    }

    // The format code a date is shown under: as the grid shows one, its offset said after it, because Excel's dates have none.
    private static string DateCode(ExportDate date) =>
        (date.Timed ? "yyyy-mm-dd hh:mm:ss" : "yyyy-mm-dd") + (date.Offset is null ? "" : $" \"{date.OffsetText}\"");

    // The serial Excel counts a date by, or null for one before its calendar, which begins on 1900-01-01.
    private static double? SerialOf(DateTime clock)
    {
        if (clock.Year < 1900)
            return null;
        var days = DateOnly.FromDateTime(clock).DayNumber - new DateOnly(1899, 12, 30).DayNumber;
        // Excel counts a 29 February 1900 that never was, so the days before it are one less.
        return (days < 61 ? days - 1 : days) + clock.TimeOfDay.Ticks * 100.0 / 86_400_000_000_000;
    }

    /// <summary>How wide a number is under a format code, from its digits: an estimate made of whole numbers, so that both
    /// writers make the same one. The digits before the point, grouped where the code groups them, the places it shows, a
    /// sign, and everything the code writes as it stands.</summary>
    private static Func<string, int> WidthUnder(string code)
    {
        // A colour or a condition is not shown, a character after `_` is a space of its width, and one after `*` fills the cell.
        var plain = Written().Replace(NotShown().Replace(code, ""), match => new string('x', match.Groups[1].Length + match.Groups[2].Length));
        var section = plain.Split(';')[0];
        var point = section.IndexOf('.');
        var places = point < 0 ? 0 : 1 + section.AsSpan(point + 1).IndexOfAnyExcept('0', '#', '?') is var run and > 0 ? run : section.Length - point;
        var groups = Grouped().IsMatch(section);
        var percent = section.Contains('%');
        var written = section.Count(c => c is not ('0' or '#' or '?' or '.' or ','));
        return digits =>
        {
            var left = Math.Abs(double.Parse(digits, CultureInfo.InvariantCulture)) * (percent ? 100 : 1);
            var count = 1;
            while (left >= 10)
            {
                left /= 10;
                count++;
            }
            return (digits.StartsWith('-') ? 1 : 0) + count + (groups ? (count - 1) / 3 : 0) + places + written;
        };
    }

    [GeneratedRegex(@"\[[^\]]*\]|\*.", RegexOptions.CultureInvariant)]
    private static partial Regex NotShown();

    [GeneratedRegex(@"""([^""]*)""|[\\_](.)", RegexOptions.CultureInvariant)]
    private static partial Regex Written();

    [GeneratedRegex("[0#?],[0#?]", RegexOptions.CultureInvariant)]
    private static partial Regex Grouped();

    // The cell formats the sheet's cells point at, made as the plan meets them: a format code, and bold or not.
    private sealed class StylePlan
    {
        // The first id a file's own Number Formats take.
        private const int FirstCustomNumberFormat = 164;

        private readonly List<XlsxCellFormat> formats = [.. XlsxStyles.Default.CellFormats];
        private readonly Dictionary<(string Code, bool Bold), int> byKey = new() { [("", false)] = 0 };
        private readonly Dictionary<string, int> codes = new(StringComparer.Ordinal);

        // The index of the cell format with this format code, null for General, and weight.
        public int Style(string? code, bool bold)
        {
            if (byKey.TryGetValue((code ?? "", bold), out var met))
                return met;
            var id = 0;
            if (code is not null && !codes.TryGetValue(code, out id))
            {
                id = FirstCustomNumberFormat + codes.Count;
                codes.Add(code, id);
            }
            var index = formats.Count;
            formats.Add(new XlsxCellFormat(id, FontId: bold ? 1 : 0));
            byKey.Add((code ?? "", bold), index);
            return index;
        }

        public XlsxStyles Styles()
        {
            var font = XlsxStyles.Default.Fonts[0];
            return XlsxStyles.Default with
            {
                NumberFormats = codes.ToDictionary(code => code.Value, code => code.Key),
                Fonts = [font, font with { Bold = true }],
                CellFormats = [.. formats],
            };
        }
    }
}
