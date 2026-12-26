using System.Globalization;
using ExGrid.Data;
using ExGrid.Data.Xlsx;
using ExGrid.Exports;
using ExSheet.Engine;

namespace ExSheet.Xlsx;

/// <summary>How a CSV is opened as a Workbook (ADR-1003): how its records are cut, and what of its fields is read.</summary>
/// <remarks><see cref="CsvRecordOptions.Culture"/> is the culture the file's numbers and dates are written in (de-DE for
/// <c>1.234,56</c>); the Workbook's own when <see langword="null"/>.</remarks>
public sealed class CsvOpenOptions : CsvRecordOptions
{
    /// <summary>The name of the Sheet; <c>Sheet1</c> by default. Excel gives it the file's name.</summary>
    public string SheetName { get; init; } = "Sheet1";

    /// <summary>Whether every field is text, as written. False by default.</summary>
    public bool AllText { get; init; }

    /// <summary>The columns whose every field is text as written, counted from 0: those a user names as codes.</summary>
    public IReadOnlyCollection<int> TextColumns { get; init; } = [];

    /// <summary>The fields that hold something the file may have; by default the most cells an <c>.xlsx</c> is read with,
    /// 10,000,000.</summary>
    public long MaxCells { get; init; } = XlsxReadOptions.DefaultMaxCells;
}

/// <summary>The fields of one column that stayed text for one reason, though typing would have read them as values
/// (ADR-1003).</summary>
/// <param name="Column">The column, counted from 0.</param>
/// <param name="Reason">Why they are text.</param>
/// <param name="Count">How many there are.</param>
/// <param name="FirstCell">The first of them.</param>
/// <param name="FirstText">What it holds.</param>
public sealed record CsvKeptAsText(int Column, KeptAsText Reason, int Count, CellAddress FirstCell, string FirstText);

/// <summary>A CSV opened as a Workbook (ADR-1003).</summary>
/// <param name="Document">The Workbook Document: one Sheet, its first record in row 1.</param>
/// <param name="KeptAsText">The fields kept as text that typing would have read as values, or that look like a number of
/// another culture; by column, then in the order the file has them. An application tells its user.</param>
/// <param name="Separator">The character the fields were parted at.</param>
/// <param name="Encoding">The encoding the file was read in.</param>
public sealed record CsvOpenResult(WorkbookDocument Document, IReadOnlyList<CsvKeptAsText> KeptAsText, CsvSeparator Separator, CsvEncoding Encoding);

/// <summary>
/// Opens a CSV as a Workbook of one Sheet (ADR-1003): every field in the cell its record and its place in it give, a constant or
/// text and never a Formula. What Excel changes without a word as it opens a CSV (a code's leading zeros, a card number's last
/// digits, <c>3-4</c> made a day in March) stays the text the file holds, and is counted for the user to be told.
/// </summary>
public static class CsvWorkbookReader
{
    /// <summary>The widest a column opens, in characters: a longer text runs on over the empty cells beside it, or is cut as
    /// Excel cuts it.</summary>
    private const int WidestColumn = 60;

    /// <summary>
    /// Opens the CSV in <paramref name="stream"/> as a Workbook Document of one Sheet. A field is read as typing reads it only
    /// where nothing written is lost, and stays text otherwise, with the reason (<see cref="ConstantReading.Read"/>); one that
    /// begins with <c>=</c> is text. A record may have fewer or more fields than another, and an empty field is an empty cell.
    /// Columns are as wide as their longest field, to 60 characters.
    /// </summary>
    /// <param name="stream">The file, from its current position, packed with gzip or not. It stays the caller's to dispose.</param>
    /// <param name="culture">The Workbook's culture: how its Values are shown, and typing is read, from here on.</param>
    /// <param name="options">How the file is cut and read; <see langword="null"/> for the defaults.</param>
    /// <param name="load">How the read paces itself and reports its progress; <see langword="null"/> for the defaults.</param>
    /// <param name="cancellationToken">Cancels the read, looked at between slices; a cancelled read opens nothing.</param>
    /// <exception cref="SnapshotException">The file is refused whole, naming the line: a quote left open or out of place, text
    /// not valid in the encoding, or more rows, columns or fields than a Sheet or <see cref="CsvOpenOptions.MaxCells"/>
    /// holds.</exception>
    /// <exception cref="ArgumentException">The options contradict themselves, the Sheet's name is not one a Sheet can have, or
    /// the culture is not one the engine knows by name.</exception>
    public static async ValueTask<CsvOpenResult> ReadAsync(Stream stream, CultureInfo culture, CsvOpenOptions? options = null, SnapshotLoadOptions? load = null, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(stream);
        ArgumentNullException.ThrowIfNull(culture);
        options ??= new CsvOpenOptions();
        foreach (var column in options.TextColumns)
        {
            if (column < 0)
                throw new ArgumentException($"A text column is counted from 0, not {column}.", nameof(options));
        }
        var asText = options.TextColumns.ToHashSet();
        var written = options.Culture ?? culture;
        // Refused before the file is read.
        _ = new SheetDocument(culture, options.SheetName, []);

        using var reader = await CsvRecordReader.OpenAsync(stream, new CsvRecordOptions
        {
            Separator = options.Separator,
            Encoding = options.Encoding,
            Quote = options.Quote,
            Comment = options.Comment,
            SkipLines = options.SkipLines,
            SkipEmptyLines = options.SkipEmptyLines,
            Culture = written,
        }, load, cancellationToken).ConfigureAwait(false);
        var cells = new List<SheetDocumentCell>();
        var widths = new List<int>();
        var kept = new SortedDictionary<int, List<CsvKeptAsText>>();
        var row = 0;
        while (await reader.ReadAsync().ConfigureAwait(false) is { } records)
        {
            foreach (var record in records)
            {
                if (row == Sheet.RowCount)
                    throw new SnapshotException(string.Create(CultureInfo.InvariantCulture, $"The file holds more than the {Sheet.RowCount:N0} rows of a Sheet."));
                if (record.Count > Sheet.ColumnCount)
                    throw new SnapshotException(string.Create(CultureInfo.InvariantCulture, $"Row {row + 1:N0} has {record.Count:N0} fields, more than the {Sheet.ColumnCount:N0} columns of a Sheet."));
                while (widths.Count < record.Count)
                    widths.Add(0);
                for (var column = 0; column < record.Count; column++)
                {
                    var field = record[column];
                    if (field.Length == 0)
                        continue;
                    if (cells.Count >= options.MaxCells)
                        throw new SnapshotException(string.Create(CultureInfo.InvariantCulture, $"The file holds more than the {options.MaxCells:N0} fields it is opened with."));
                    var address = new CellAddress(row, column);
                    widths[column] = Math.Max(widths[column], TextWidth.Of(field));
                    if (options.AllText || asText.Contains(column))
                    {
                        cells.Add(Cell(address, Value.FromText(field), null));
                        continue;
                    }
                    var (value, numberFormat, keptAsText) = ConstantReading.Read(field, written);
                    cells.Add(Cell(address, value, numberFormat));
                    if (keptAsText is not { } reason)
                        continue;
                    if (!kept.TryGetValue(column, out var reasons))
                        kept.Add(column, reasons = []);
                    var at = reasons.FindIndex(each => each.Reason == reason);
                    if (at < 0)
                        reasons.Add(new CsvKeptAsText(column, reason, 1, address, field));
                    else
                        reasons[at] = reasons[at] with { Count = reasons[at].Count + 1 };
                }
                row++;
            }
        }

        var sheet = new SheetDocument(culture, options.SheetName, cells) { ColumnWidths = ColumnWidths(widths) };
        return new CsvOpenResult(new WorkbookDocument(culture, options.SheetName, [sheet]), [.. kept.Values.SelectMany(each => each)], reader.Separator, reader.Encoding);
    }

    private static SheetDocumentCell Cell(CellAddress address, Value value, NumberFormat? numberFormat)
        => new(address, Entry.FromValue(value), numberFormat, null, null, null, null);

    /// <summary>The widths of the columns whose longest field is wider than a column is: that field's, and room for a format's
    /// own characters.</summary>
    private static List<SheetDocumentColumnWidth> ColumnWidths(List<int> widths)
    {
        var runs = new List<SheetDocumentColumnWidth>();
        for (var column = 0; column < widths.Count; column++)
        {
            if (widths[column] + 1 <= Sheet.DefaultColumnWidth)
                continue;
            var width = Math.Min(widths[column] + 1, WidestColumn);
            if (runs.Count > 0 && runs[^1].Last == column - 1 && runs[^1].Width == width)
                runs[^1] = runs[^1] with { Last = column };
            else
                runs.Add(new SheetDocumentColumnWidth(column, column, width, SheetColumnWidthKind.WidenedByEntry));
        }
        return runs;
    }
}
