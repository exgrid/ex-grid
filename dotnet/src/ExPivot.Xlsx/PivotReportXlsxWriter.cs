using System.Globalization;
using ExGrid.Data.Xlsx;
using ExPivot.Engine;

namespace ExPivot.Xlsx;

/// <summary>
/// Writes a Pivot Report to an <c>.xlsx</c> file as the cells it shows (ADR-0640): the report filters said above the
/// report, one row per header tier, each row's labels and values, the header rows and the label columns frozen. The
/// report is asked of a report source as one Window of the whole report, so the file is one Report Version; it is
/// planned whole (its styles and widths) and then written, or refused by name with nothing written.
/// <c>@ex-grid/pivot-xlsx</c>'s <c>writePivotReportXlsx</c> writes the same file, held by the shared cases.
/// </summary>
public static class PivotReportXlsxWriter
{
    // The characters a cell of Excel holds.
    private const int MaxTextLength = 32_767;

    // The widest column Excel has, in characters.
    private const int MaxColumnWidth = 255;

    // The characters a number in General takes at most, as a PivotTable shows it (ADR-0060).
    private const int GeneralWidth = 11;

    // The rows between two looks at the cancellation token.
    private const int RowBatch = 256;

    // The first id a file's own Number Formats take.
    private const int FirstCustomNumberFormat = 164;

    /// <summary>
    /// Writes the report <paramref name="layout"/> makes of <paramref name="source"/>'s data to <paramref name="stream"/>.
    /// </summary>
    /// <remarks>
    /// The source is asked for one Window of the whole report, so the file is one Report Version: the source's data as it
    /// stands when written. The report filters come first, one row each, then the header's tiers, then the report's rows:
    /// labels as the text the report shows, values as numbers, Error Values as errors. The header rows and the label
    /// columns are frozen. A Value Field's number format is written as the Excel format code that shows the same, and one
    /// Excel has no code for is listed in the answer's <see cref="PivotXlsxResult.NotCarried"/>, its cells written in
    /// General.
    /// </remarks>
    /// <param name="source">The report source: <see cref="PivotReportSource.From"/> over a Pivot Source, or a server's.</param>
    /// <param name="layout">The Pivot Layout the report is made under.</param>
    /// <param name="stream">The stream the file is written to, left open.</param>
    /// <param name="options">The settings, the sheet's name and the cap on leaves.</param>
    /// <param name="cancellationToken">Cancels the write.</param>
    /// <exception cref="PivotXlsxException">The source refused, the report has more rows or columns than a worksheet, or a
    /// label is text a cell cannot hold; nothing was written.</exception>
    /// <exception cref="ArgumentException">The sheet's name is one Excel would not take; nothing was written.</exception>
    /// <exception cref="OperationCanceledException">The write was cancelled.</exception>
    public static async ValueTask<PivotXlsxResult> WriteAsync(PivotReportSource source, PivotLayout layout, Stream stream,
        PivotXlsxOptions? options = null, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(source);
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(stream);
        options ??= new PivotXlsxOptions();
        cancellationToken.ThrowIfCancellationRequested();
        var settings = options.Settings ?? PivotReportSettings.From(new PivotOptions());
        var asked = new PivotReportRequest("xlsx", layout, settings, new PivotReportWindow(0, XlsxCellReference.MaxRows)) { MarkChanges = false };
        if (options.MaxLeaves is { } maxLeaves)
            asked = asked with { MaxLeaves = maxLeaves };
        var update = await source.WindowAsync(asked, cancellationToken).ConfigureAwait(false);
        if (update.Refusal is { } refusal)
            throw new PivotXlsxException(PivotXlsxRefusal.Source, refusal.Message, refusal);
        var metadata = update.Metadata ?? throw new InvalidOperationException("Internal: a Window not refused has its metadata.");
        var rows = update.Rows ?? throw new InvalidOperationException("Internal: a Window asked with no baseline has its rows.");
        string Word(string id) => PivotWords.Resolve(id, word => metadata.Settings.Words.TryGetValue(word, out var own) ? own : null);

        // ---- The sheet's shape -------------------------------------------------------------------------
        var filters = metadata.Layout.Filters;
        var filterRows = filters.Count == 0 ? 0 : filters.Count + 1;
        var headerRows = metadata.HeaderTierCount + 1;
        var labelCount = metadata.LabelColumns.Count;
        var columnCount = Math.Max(labelCount + metadata.ValueColumns.Count, filters.Count == 0 ? 0 : 2);
        var firstRow = filterRows + headerRows;
        if (metadata.RowCount > rows.Count || firstRow + (long)metadata.RowCount > XlsxCellReference.MaxRows)
        {
            throw new PivotXlsxException(PivotXlsxRefusal.TooManyRows, string.Create(CultureInfo.InvariantCulture,
                $"The report has {metadata.RowCount} rows, which with its {firstRow} rows of filters and headers is more than a worksheet's {XlsxCellReference.MaxRows}."));
        }
        if (columnCount > XlsxCellReference.MaxColumns)
        {
            throw new PivotXlsxException(PivotXlsxRefusal.TooManyColumns, string.Create(CultureInfo.InvariantCulture,
                $"The report has {columnCount} columns, its label columns counted, which is more than a worksheet's {XlsxCellReference.MaxColumns}."));
        }

        // ---- The plan: each Value Field's format, every cell's style and each column's width -----------
        var plan = new StylePlan();
        var widths = new int[columnCount];
        void Widen(int column, int width)
        {
            if (width > widths[column])
                widths[column] = width;
        }

        var numbers = metadata.Culture.NumberFormat;
        var notCarried = new List<PivotXlsxNotCarried>();
        // Per Value Field: the number format's id, and whether Excel shows it as the report does.
        var valueFormats = new (int Id, bool Carried)[metadata.Layout.Values.Count];
        for (var index = 0; index < valueFormats.Length; index++)
        {
            var value = metadata.Layout.Values[index];
            if (value.NumberFormat is not { } format)
            {
                valueFormats[index] = value.ShowValuesAs.IsPercentage() ? (plan.NumberFormat("0.00%"), true) : (0, true);
            }
            else if (ExcelFormatCode.Of(format, numbers) is { } code)
            {
                valueFormats[index] = (plan.NumberFormat(code), true);
            }
            else
            {
                notCarried.Add(new PivotXlsxNotCarried(index, metadata.ValueCaptions[index], format));
                valueFormats[index] = (0, false);
            }
        }

        var filterCells = new List<(string Caption, string Shows)>();
        foreach (var placement in filters)
        {
            var caption = Text(source.Fields.FirstOrDefault(candidate => candidate.Name == placement.Field)?.Caption ?? placement.Field,
                $"The caption of the report filter '{placement.Field}'");
            var shows = Text(await FilterShowsAsync(source, metadata, placement, Word, cancellationToken).ConfigureAwait(false),
                $"What the report filter '{placement.Field}' shows");
            filterCells.Add((caption, shows));
            Widen(0, TextWidth(caption));
            Widen(1, TextWidth(shows));
            cancellationToken.ThrowIfCancellationRequested();
        }

        var headerStyle = plan.Style(0, bold: true, 0);
        for (var index = 0; index < labelCount; index++)
        {
            var column = metadata.LabelColumns[index];
            Widen(index, TextWidth(Text(column.Header, $"The header of the label column '{column.Name}'")));
        }
        for (var index = 0; index < metadata.ValueColumns.Count; index++)
        {
            var column = metadata.ValueColumns[index];
            Widen(labelCount + index, TextWidth(Text(column.Header, $"The header of the value column '{column.Name}'")));
        }
        foreach (var span in metadata.HeaderSpans)
        {
            var width = TextWidth(Text(span.Label, $"The header '{(span.Label.Length > 40 ? span.Label[..40] : span.Label)}'"));
            var share = (width + span.ColumnCount - 1) / span.ColumnCount;
            for (var i = 0; i < span.ColumnCount; i++)
                Widen(labelCount + span.FirstColumn + i, share);
        }

        // Each row's styles are found again when it is written; the plan only has to have met them, and the widths.
        (int Id, bool Carried) FormatOf(PivotDisplayRow row, int column)
        {
            // The Value Field a cell shows: its row's, its column's, or the one Value Field.
            var own = metadata.ValueColumns[column].ValueField;
            var field = row.ValueField >= 0 ? row.ValueField : own >= 0 ? own : valueFormats.Length == 1 ? 0 : -1;
            return field >= 0 ? valueFormats[field] : (0, true);
        }
        var empty = metadata.Layout.EmptyCells is { } shown ? Text(shown, "What an empty cell shows") : null;
        for (var index = 0; index < rows.Count; index++)
        {
            var row = rows[index];
            if (row.Labels.Count != labelCount || row.Values.Count != metadata.ValueColumns.Count)
                throw new InvalidOperationException("Internal: a row of the Window is not a row of the report's columns.");
            for (var column = 0; column < labelCount; column++)
            {
                var cell = row.Labels[column];
                if (cell.Text is not { } label)
                    continue;
                Text(label, string.Create(CultureInfo.InvariantCulture, $"The label of row {index + 1}"));
                plan.Style(0, IsBold(row), cell.Indent);
                Widen(column, TextWidth(label) + 2 * cell.Indent);
            }
            for (var column = 0; column < row.Values.Count; column++)
            {
                if (row.Values[column] is not { } value)
                {
                    // What the report shows in an empty cell, as text (ADR-0885).
                    if (!row.CarriesValues || empty is null)
                        continue;
                    plan.Style(0, IsBold(row), 0);
                    Widen(labelCount + column, TextWidth(empty));
                    continue;
                }
                var format = FormatOf(row, column);
                plan.Style(format.Id, IsBold(row), 0);
                Widen(labelCount + column, value.Error is not null || format.Carried ? TextWidth(value.Text) : GeneralWidth);
            }
            if (index % RowBatch == RowBatch - 1)
                cancellationToken.ThrowIfCancellationRequested();
        }

        // ---- The file ----------------------------------------------------------------------------------
        var columns = new XlsxColumn[columnCount];
        for (var index = 0; index < columnCount; index++)
            columns[index] = new XlsxColumn(index, index, Math.Min(MaxColumnWidth, widths[index] + 2), BestFit: true);
        var writer = XlsxWriter.Create(stream, new XlsxWriteOptions { Styles = plan.Styles() });
        await using (writer.ConfigureAwait(false))
        {
            var sheet = writer.AddSheet(options.SheetName, new XlsxFrozenPanes(firstRow, labelCount), columns);
            static XlsxCell Shared(int row, int column, string value, int styleIndex)
                => new(row, column, XlsxCellType.SharedString, null, Text: value, StyleIndex: styleIndex);
            for (var index = 0; index < filterCells.Count; index++)
            {
                sheet.Write(Shared(index, 0, filterCells[index].Caption, 0));
                sheet.Write(Shared(index, 1, filterCells[index].Shows, 0));
            }
            // A span's tier is its top one, counted up from the leaf row (1 sits directly above it, ADR-0032): the
            // highest tier is the sheet's first header row.
            for (var tier = metadata.HeaderTierCount; tier >= 1; tier--)
            {
                foreach (var span in metadata.HeaderSpans.Where(span => span.Tier == tier).OrderBy(span => span.FirstColumn))
                {
                    if (span.Label.Length > 0)
                        sheet.Write(Shared(filterRows + metadata.HeaderTierCount - tier, labelCount + span.FirstColumn, span.Label, headerStyle));
                }
            }
            var leaf = firstRow - 1;
            for (var index = 0; index < labelCount; index++)
            {
                if (metadata.LabelColumns[index].Header is { Length: > 0 } header)
                    sheet.Write(Shared(leaf, index, header, headerStyle));
            }
            for (var index = 0; index < metadata.ValueColumns.Count; index++)
            {
                if (metadata.ValueColumns[index].Header is { Length: > 0 } header)
                    sheet.Write(Shared(leaf, labelCount + index, header, headerStyle));
            }
            for (var index = 0; index < rows.Count; index++)
            {
                var row = rows[index];
                var at = firstRow + index;
                for (var column = 0; column < labelCount; column++)
                {
                    var cell = row.Labels[column];
                    if (cell.Text is { Length: > 0 } label)
                        sheet.Write(Shared(at, column, label, plan.Style(0, IsBold(row), cell.Indent)));
                }
                for (var column = 0; column < row.Values.Count; column++)
                {
                    if (row.Values[column] is not { } value)
                    {
                        if (row.CarriesValues && empty is not null)
                            sheet.Write(Shared(at, labelCount + column, empty, plan.Style(0, IsBold(row), 0)));
                        continue;
                    }
                    var styleIndex = plan.Style(FormatOf(row, column).Id, IsBold(row), 0);
                    sheet.Write(value.Error is { } error
                        ? new XlsxCell(at, labelCount + column, XlsxCellType.Error, error, StyleIndex: styleIndex)
                        : new XlsxCell(at, labelCount + column, XlsxCellType.Number, NumberText(value), StyleIndex: styleIndex));
                }
                if (index % RowBatch == RowBatch - 1)
                {
                    cancellationToken.ThrowIfCancellationRequested();
                    await sheet.FlushAsync(cancellationToken).ConfigureAwait(false);
                }
            }
            // The parts written last are written here, before anything is handed to the stream.
            await writer.CompleteAsync(cancellationToken).ConfigureAwait(false);
        }
        return new PivotXlsxResult(metadata.SourceVersion, metadata.RowCount, columnCount, notCarried.AsReadOnly());
    }

    // A text a cell holds, or the refusal that names it.
    private static string Text(string value, string what)
    {
        if (value.Length > MaxTextLength)
        {
            throw new PivotXlsxException(PivotXlsxRefusal.Text, string.Create(CultureInfo.InvariantCulture,
                $"{what} is {value.Length} characters long, and a cell of Excel holds at most {MaxTextLength}."));
        }
        if (!Carried(value))
            throw new PivotXlsxException(PivotXlsxRefusal.Text, $"{what} holds half of a surrogate pair, which a file cannot carry.");
        return value;
    }

    // How wide a text is, in characters of the default font: a UTF-16 unit counts one, a wide East Asian character and a
    // character outside the Basic Multilingual Plane two. It is an estimate (Excel measures in its own font), made of
    // whole numbers so that both writers make the same one.
    private static int TextWidth(string text)
    {
        var width = 0;
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            if (c is >= '\uD800' and <= '\uDBFF')
            {
                width += 2;
                i++;
            }
            else if (c is (>= 'ᄀ' and <= 'ᅟ') or (>= '⺀' and <= '꓏') or (>= '가' and <= '힣') or (>= '豈' and <= '﫿')
                or (>= '︰' and <= '﹏') or (>= '＀' and <= '｠') or (>= '￠' and <= '￦'))
            {
                width += 2;
            }
            else
            {
                width++;
            }
        }
        return width;
    }

    // Whether a file carries the text in a cell: no half of a surrogate pair without the other.
    private static bool Carried(string text)
    {
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            if (char.IsHighSurrogate(c))
            {
                if (i + 1 >= text.Length || !char.IsLowSurrogate(text[i + 1]))
                    return false;
                i++;
            }
            else if (char.IsLowSurrogate(c))
            {
                return false;
            }
        }
        return true;
    }

    // What a report filter shows, as Excel shows a page field above a PivotTable: (All) while it hides nothing, the one
    // Item shown, or (Multiple Items). Asking for two Items more than are hidden shows two that are not, where there are two.
    private static async ValueTask<string> FilterShowsAsync(PivotReportSource source, PivotReportMetadata metadata, PivotFieldPlacement placement,
        Func<string, string> word, CancellationToken cancellationToken)
    {
        if (placement.HiddenItems.Count == 0)
            return word(PivotWords.All);
        var listed = await source.ItemsAsync(new PivotReportItemsQuery(metadata.Version, placement.Field, Max: placement.HiddenItems.Count + 2), cancellationToken)
            .ConfigureAwait(false);
        if (listed.Refusal is { } refusal)
            throw new PivotXlsxException(PivotXlsxRefusal.Source, refusal.Message, refusal);
        var shown = listed.Items.Where(item => !item.IsHidden).ToArray();
        // None shown, over data that no longer holds the one Item shown, is said as the report's own band says it.
        return shown.Length == 1 ? shown[0].Label : word(PivotWords.MultipleItems);
    }

    // A value's number as a file holds it: an exact one from its own digits, any other as the shortest text that reads
    // back as the same double.
    private static string NumberText(PivotDisplayValue value)
    {
        if (value.Exact is { } exact)
            return exact.ToString(CultureInfo.InvariantCulture);
        if (!double.IsFinite(value.Number))
            throw new InvalidOperationException(string.Create(CultureInfo.InvariantCulture, $"Internal: the report holds {value.Number} as a value, which no cell holds."));
        return value.Number.ToString("R", CultureInfo.InvariantCulture);
    }

    // The rows the grid paints in a heavier weight (Row Kind Group and Total, ADR-0024): a group row, a subtotal and a
    // grand total.
    private static bool IsBold(PivotDisplayRow row) => row.Role != PivotRowRole.Item;

    // The cell formats the sheet's cells point at, made as the plan meets them: a number format, bold or not, and a
    // label's indent.
    private sealed class StylePlan
    {
        private readonly List<XlsxCellFormat> _formats = [.. XlsxStyles.Default.CellFormats];
        private readonly Dictionary<(int NumberFormat, bool Bold, int Indent), int> _byKey = new() { [(0, false, 0)] = 0 };
        private readonly Dictionary<string, int> _codes = new(StringComparer.Ordinal);
        private readonly List<string> _codesInOrder = [];

        // The id of a format code, the styles' own from 164.
        public int NumberFormat(string code)
        {
            if (!_codes.TryGetValue(code, out var id))
            {
                id = FirstCustomNumberFormat + _codes.Count;
                _codes.Add(code, id);
                _codesInOrder.Add(code);
            }
            return id;
        }

        // The index of the cell format with this number format, weight and indent.
        public int Style(int numberFormatId, bool bold, int indent)
        {
            if (!_byKey.TryGetValue((numberFormatId, bold, indent), out var index))
            {
                index = _formats.Count;
                _formats.Add(new XlsxCellFormat(numberFormatId, FontId: bold ? 1 : 0,
                    Alignment: indent > 0 ? new XlsxAlignment() with { Horizontal = XlsxHorizontalAlignment.Left, Indent = indent } : null));
                _byKey.Add((numberFormatId, bold, indent), index);
            }
            return index;
        }

        public XlsxStyles Styles()
        {
            var font = XlsxStyles.Default.Fonts[0];
            return XlsxStyles.Default with
            {
                NumberFormats = _codesInOrder.ToDictionary(code => _codes[code], code => code),
                Fonts = [font, font with { Bold = true }],
                CellFormats = [.. _formats],
            };
        }
    }
}
