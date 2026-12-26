using System.Globalization;
using ExGrid.Data;
using ExGrid.Workbooks;
using ExSheet.Engine;

namespace ExSheet.Xlsx;

/// <summary>How a Sheet is written as a CSV (ADR-1003).</summary>
public sealed class CsvSaveOptions
{
    /// <summary>The Sheet written; the Sheet shown when <see langword="null"/>. A CSV holds one.</summary>
    public string? Sheet { get; init; }

    /// <summary>What a field holds: the cell's Value, by default, or the text it shows, whatever its column's width. A Value is
    /// written in full and without its format, a date in ISO's form (<c>2026-09-30</c>, <c>2026-09-30 18:00:00</c>), so that
    /// opening the file gives the same numbers and days back.</summary>
    public ExportCsvValues Values { get; init; }

    /// <summary>The culture whose decimal separator a number is written with; the Workbook's own when <see langword="null"/>, as
    /// Excel writes the computer's.</summary>
    public CultureInfo? Culture { get; init; }

    /// <summary>What stands between the fields. When <see langword="null"/>, a semicolon where the decimal separator is a comma,
    /// as in Excel, and otherwise a comma.</summary>
    public CsvSeparator? Separator { get; init; }

    /// <summary>Whether the file begins with a byte order mark, without which Excel reads UTF-8 in the machine's own code page.
    /// True by default.</summary>
    public bool ByteOrderMark { get; init; } = true;

    /// <summary>Puts a single quote before every text a spreadsheet would read as a formula (ADR-0591), as
    /// <see cref="ExportCsvOptions.SanitizeFormulas"/> says it. Off unless asked.</summary>
    public bool SanitizeFormulas { get; init; }

    /// <summary>Told how far the write has come after every slice of its work, and once at the end.</summary>
    public IProgress<ExportProgress>? Progress { get; init; }
}

/// <summary>
/// Writes one Sheet of a Workbook as a CSV (ADR-1003), through the CSV writer the whole family has (ADR-1004): the Values as they
/// stand, from <c>A1</c> to the last row and the last column that hold one.
/// </summary>
public static class CsvWorkbookWriter
{
    /// <summary>
    /// Writes one Sheet of <paramref name="workbook"/> to <paramref name="stream"/>: UTF-8, RFC 4180, a record for each row from
    /// the first to the last that holds a Value, each with a field for every column to the last that does. A Formula's field is
    /// its Value, an Error Value's its text; hidden rows and columns are written, as Excel writes them. The other Sheets, the
    /// Formulas and the formats are not in a CSV, which <see cref="XlsxWorkbookWriter"/> writes. The Values are taken before the
    /// write first yields.
    /// </summary>
    /// <param name="workbook">The Workbook.</param>
    /// <param name="stream">Where the file is written. It stays the caller's to dispose.</param>
    /// <param name="options">How it is written; <see langword="null"/> for the defaults.</param>
    /// <param name="cancellationToken">Cancels the write, looked at between slices.</param>
    /// <exception cref="ExportException">A text holds half of a surrogate pair, which a file cannot carry; nothing was
    /// written.</exception>
    /// <exception cref="ArgumentException">The Workbook has no such Sheet, or the options are not ones a CSV is written
    /// with.</exception>
    public static async ValueTask WriteAsync(Workbook workbook, Stream stream, CsvSaveOptions? options = null, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(workbook);
        ArgumentNullException.ThrowIfNull(stream);
        options ??= new CsvSaveOptions();
        cancellationToken.ThrowIfCancellationRequested();
        var sheet = options.Sheet is { } name ? workbook.Find(name) ?? throw new ArgumentException($"The Workbook has no Sheet named '{name}'.", nameof(options)) : workbook.Shown;
        // Checked by the writer itself, but for a Sheet that holds nothing.
        if (!Enum.IsDefined(options.Values))
            throw new ArgumentException($"A field holds a cell's value or its text, not {options.Values}.", nameof(options));
        var culture = options.Culture ?? workbook.Culture;
        var point = HeldCultures.Of(culture).NumberFormat.NumberDecimalSeparator;

        var columnCount = 0;
        var rows = new List<List<Field?>>();
        foreach (var address in sheet.ValueAddresses)
        {
            if (sheet.GetValue(address) is not { } value)
                continue;
            while (rows.Count <= address.Row)
                rows.Add([]);
            var row = rows[address.Row];
            while (row.Count <= address.Column)
                row.Add(null);
            columnCount = Math.Max(columnCount, address.Column + 1);
            row[address.Column] = new Field(Held(value), options.Values == ExportCsvValues.Text
                ? ShownText(sheet.GetDisplayIn(address, culture), value, point)
                : ValueText(value, sheet.GetNumberFormat(address), point));
        }
        if (columnCount == 0)
        {
            if (options.ByteOrderMark)
                await stream.WriteAsync((ReadOnlyMemory<byte>)new byte[] { 0xEF, 0xBB, 0xBF }, cancellationToken).ConfigureAwait(false);
            return;
        }

        static Field? At(List<Field?> row, int column) => column < row.Count ? row[column] : null;
        var columns = Enumerable.Range(0, columnCount).Select(at => new ExportColumn<List<Field?>>(
            new CellAddress(0, at).ToString()[..^1], row => At(row, at)?.Value, text: row => At(row, at)!.Value.Text));
        await ExportCsv.WriteAsync(new ExportTable<List<Field?>>([.. columns], rows), stream, new ExportCsvOptions
        {
            Values = ExportCsvValues.Text,
            Separator = options.Separator ?? (point == "," ? CsvSeparator.Semicolon : CsvSeparator.Comma),
            Headers = false,
            ByteOrderMark = options.ByteOrderMark,
            SanitizeFormulas = options.SanitizeFormulas,
            Progress = options.Progress,
        }, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>A cell's field: what it holds, which says whether it may be read as a formula, and the text written.</summary>
    private readonly record struct Field(object Value, string Text);

    private static object Held(Value value) => value.Kind switch
    {
        ValueKind.Number => value.Number,
        ValueKind.Boolean => value.Boolean,
        ValueKind.Text => value.Text,
        // An Error Value is no text a user wrote: #N/A begins no formula.
        _ => value.ToString(),
    };

    /// <summary>What the cell shows, and the number itself where its format cannot show it: <c>####</c> says nothing in a
    /// file.</summary>
    private static string ShownText(CellDisplay display, Value value, string point)
        => display.CannotShow ? ValueText(value, null, point) : display.Text;

    /// <summary>The Value in full, as opening the file reads it back (ADR-1003).</summary>
    private static string ValueText(Value value, NumberFormat? format, string point)
    {
        if (value.Kind != ValueKind.Number)
            return value.Kind switch { ValueKind.Boolean => value.Boolean ? "TRUE" : "FALSE", ValueKind.Text => value.Text, _ => value.ToString() };
        var number = value.Number;
        if (format is { IsDate: true } && (DateFormats.CodeShowsDate(format.Code) ? IsoDate.DayText(number) : IsoDate.TimeOfDayText(number)) is { } date)
            return date;
        return NumberText(number).Replace(".", point, StringComparison.Ordinal);
    }

    /// <summary>The number in the fewest digits that read back as it (<c>0.1</c>, <c>1E+300</c>). A whole number of sixteen
    /// digits or more has its exponent (<c>1.234E+15</c>), because one written out opens as text, as a card's number does;
    /// adding zero makes a negative zero the zero it reads as.</summary>
    private static string NumberText(double number)
    {
        var text = (number + 0.0).ToString("R", CultureInfo.InvariantCulture);
        if (Math.Abs(number) < 1e15 || text.Contains('E', StringComparison.Ordinal))
            return text;
        var sign = number < 0 ? "-" : "";
        var digits = text[sign.Length..];
        var fraction = digits[1..].TrimEnd('0');
        return string.Create(CultureInfo.InvariantCulture, $"{sign}{digits[0]}{(fraction == "" ? "" : ".")}{fraction}E+{digits.Length - 1}");
    }
}
