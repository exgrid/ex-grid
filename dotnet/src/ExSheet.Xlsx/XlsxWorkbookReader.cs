using System.Globalization;
using ExGrid.Data.Xlsx;
using ExSheet.Engine;

namespace ExSheet.Xlsx;

/// <summary>
/// Reads an <c>.xlsx</c> workbook into a Workbook Document and its Open Report (ADR-0330 §3, §4, §5, §7). Every worksheet
/// becomes a Sheet, in the file's order, and the worksheet shown is the Sheet shown. Constants — numbers, text, booleans,
/// Error Values — and Formulas are carried, never a Value the file stored: opening the document computes every Value
/// again. A cell whose Formula or Number Format ExSheet does not read opens marked, an Unread Cell showing the Value the file
/// saved (ADR-0835), or, where the application asks, refuses the file by name, naming the Sheet, the cell and what it held.
/// What changes only how a Sheet looks, or what else the file held, is listed in the Open Report.
/// </summary>
/// <remarks>
/// Cell Formats cross at the levels the file records them — cell, row and column — with the column widths, in Excel's own
/// unit: the Number Format, horizontal alignment, the Font's colour and emphasis, a solid Fill and the four sides' borders
/// (ADR-0071). A colour that names the theme is the RGB the file's theme gives it (ADR-0330 §8). A Number Format the engine
/// does not read is kept as the file spells it, and its cells are marked.
/// </remarks>
public static class XlsxWorkbookReader
{
    /// <summary>
    /// Reads the workbook in <paramref name="stream"/> into a Workbook Document under <paramref name="culture"/>, with its
    /// Open Report, or refuses it by name (<see cref="XlsxOpenException"/>). The read goes a batch of cells at a time,
    /// reporting progress and yielding between slices as <paramref name="options"/> says, so a browser keeps painting while
    /// a large file is read.
    /// </summary>
    /// <param name="stream">The file, from its current position. The read owns it from here, and disposes it.</param>
    /// <param name="culture">
    /// The Workbook's culture, declared by the application as a CSV's encoding is (ADR-0330 §7): how typing is read and
    /// Values are shown from here on. No Value read from the file depends on it, and nothing in the file is taken for it.
    /// </param>
    /// <param name="options">The file layer's limits, progress and pacing (ADR-0330 §9); null for its defaults.</param>
    /// <param name="cancellationToken">Cancels the read, looked at between slices; a cancelled read opens nothing.</param>
    /// <exception cref="XlsxOpenException">The workbook is refused, and nothing opens.</exception>
    /// <exception cref="ArgumentException">The culture is not one the engine knows by name, so the document could not be opened again.</exception>
    public static ValueTask<XlsxOpenResult> ReadAsync(Stream stream, CultureInfo culture, XlsxReadOptions? options = null, CancellationToken cancellationToken = default)
        => ReadAsync(stream, culture, [], XlsxUnreadCells.Mark, options, cancellationToken);

    /// <summary>
    /// Reads as <see cref="ReadAsync(Stream, CultureInfo, XlsxReadOptions?, CancellationToken)"/> does, for an application
    /// that declares Custom Functions to the Sheet it opens the document in (ADR-0843): a Formula that calls one of them is
    /// not listed in the Open Report as calling a function ExSheet does not support. The document records no function, so
    /// opening it elsewhere still needs them declared there.
    /// </summary>
    /// <param name="stream">The file, from its current position. The read owns it from here, and disposes it.</param>
    /// <param name="culture">The Workbook's culture, declared by the application.</param>
    /// <param name="customFunctions">The names of the Custom Functions the application declares, without regard to case.</param>
    /// <param name="options">The file layer's limits, progress and pacing; null for its defaults.</param>
    /// <param name="cancellationToken">Cancels the read, looked at between slices; a cancelled read opens nothing.</param>
    /// <exception cref="XlsxOpenException">The workbook is refused, and nothing opens.</exception>
    /// <exception cref="ArgumentException">The culture is not one the engine knows by name, so the document could not be opened again.</exception>
    public static ValueTask<XlsxOpenResult> ReadAsync(
        Stream stream, CultureInfo culture, IReadOnlyCollection<string> customFunctions, XlsxReadOptions? options, CancellationToken cancellationToken)
        => ReadAsync(stream, culture, customFunctions, XlsxUnreadCells.Mark, options, cancellationToken);

    /// <summary>
    /// Reads the workbook in <paramref name="stream"/> as the other overloads do, saying what becomes of a cell ExSheet does not
    /// read (ADR-0835).
    /// </summary>
    /// <param name="stream">The file, from its current position. The read owns it from here, and disposes it.</param>
    /// <param name="culture">The Workbook's culture, declared by the application (ADR-0330 §7).</param>
    /// <param name="customFunctions">The names of the Custom Functions the application declares (ADR-0843), without regard to case.</param>
    /// <param name="unreadCells">
    /// What becomes of a cell whose Formula ExSheet does not compute, or whose Number Format it does not read: it is marked, as
    /// the other overloads have it, or the whole file is refused by name.
    /// </param>
    /// <param name="options">The file layer's limits, progress and pacing (ADR-0330 §9); null for its defaults.</param>
    /// <param name="cancellationToken">Cancels the read, looked at between slices; a cancelled read opens nothing.</param>
    /// <exception cref="XlsxOpenException">The workbook is refused, and nothing opens.</exception>
    /// <exception cref="ArgumentException">The culture is not one the engine knows by name, so the document could not be opened again.</exception>
    public static async ValueTask<XlsxOpenResult> ReadAsync(
        Stream stream, CultureInfo culture, IReadOnlyCollection<string> customFunctions, XlsxUnreadCells unreadCells, XlsxReadOptions? options, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(customFunctions);
        ArgumentNullException.ThrowIfNull(stream);
        ArgumentNullException.ThrowIfNull(culture);
        try
        {
            // Refused before the file is read: a document under a culture the engine cannot name could not be opened.
            _ = new WorkbookDocument(culture, "Sheet1", [new SheetDocument(culture, "Sheet1", [])]);
        }
        catch (ArgumentException e)
        {
            await stream.DisposeAsync().ConfigureAwait(false);
            throw new ArgumentException(e.Message, nameof(culture), e);
        }

        XlsxReader reader;
        try
        {
            reader = await XlsxReader.OpenAsync(stream, options, cancellationToken).ConfigureAwait(false);
        }
        catch (XlsxException e)
        {
            throw XlsxOpenException.FromFile(e);
        }
        using (reader)
        {
            try
            {
                var tables = new FileTables(reader, Enumerable.Range(0, reader.Sheets.Count).Where(i => Mapping.IsWorksheet(reader.Sheets[i])));
                return await new Mapping(reader, tables, culture, new HashSet<string>(customFunctions, StringComparer.OrdinalIgnoreCase), unreadCells == XlsxUnreadCells.Refuse, cancellationToken).ReadAsync().ConfigureAwait(false);
            }
            catch (XlsxException e)
            {
                throw XlsxOpenException.FromFile(e);
            }
        }
    }

    /// <summary>One workbook's mapping, Sheet by Sheet.</summary>
    private sealed class Mapping(XlsxReader reader, FileTables fileTables, CultureInfo culture, HashSet<string> customFunctions, bool refusesUnread, CancellationToken cancellationToken)
    {
        private readonly List<NotCarried> notCarried = [];
        private readonly List<UnsupportedFunctionCell> unsupported = [];
        private readonly List<UnreadCellRead> unreadCells = [];
        private readonly Dictionary<int, bool> dateStyles = [];
        private readonly StyleReading styles = new(reader.Styles, reader.Theme);
        private readonly FileNames fileNames = new(reader.DefinedNames, reader.Sheets, IsWorksheet, fileTables);
        private bool namesTheme;

        /// <summary>The index of the sheet being read.</summary>
        private int sheetAt = -1;

        public async ValueTask<XlsxOpenResult> ReadAsync()
        {
            var worksheets = new List<int>();
            var names = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (var i = 0; i < reader.Sheets.Count; i++)
            {
                var info = reader.Sheets[i];
                if (!IsWorksheet(info))
                {
                    notCarried.Add(new(NotCarriedKind.ChartSheet, info.Name, null, $"The sheet '{info.Name}' is not a worksheet (a chart sheet, or another that holds no cells), and is not opened."));
                    continue;
                }
                if (!Sheet.IsValidName(info.Name, out var why))
                    throw new XlsxOpenException(XlsxOpenRefusal.Sheets, $"The worksheet's name is not one a Sheet can have: {why}", info.Name);
                if (!names.TryAdd(info.Name, info.Name))
                {
                    var same = names[info.Name];
                    throw new XlsxOpenException(XlsxOpenRefusal.Sheets,
                        $"The worksheets '{same}' and '{info.Name}' have names that differ only in case, which two Sheets of one Workbook cannot have.", info.Name);
                }
                worksheets.Add(i);
            }
            if (worksheets.Count == 0)
                throw new XlsxOpenException(XlsxOpenRefusal.Sheets, "The workbook holds no worksheet, so it holds no cells to open.");

            WorkbookParts();
            for (var i = 0; i < reader.DefinedNames.Count; i++)
            {
                var name = reader.DefinedNames[i];
                if (fileNames.WhyNotCarried(i) is not { } whyNot) continue;
                // A name local to a worksheet is said with that Sheet's entries; one of the workbook's, or of a chart sheet, here.
                if (name.LocalSheet is { } local && worksheets.Contains(local)) continue;
                if (BuiltInName(name) is not { } shown) continue;
                var sheet = name.LocalSheet is { } other && other >= 0 && other < reader.Sheets.Count ? reader.Sheets[other].Name : null;
                notCarried.Add(new(NotCarriedKind.DefinedName, sheet, shown, DescribeName(name, shown, sheet, whyNot)));
            }
            var workbookEntries = notCarried.Count;
            // The Sheet shown is the file's active one where it is a worksheet not hidden, else the first such; a Workbook shows
            // one, so where every worksheet is hidden, the active one, or the first, opens shown (ADR-0735 §1).
            var shownSheets = worksheets.Where(i => reader.Sheets[i].Visibility == XlsxSheetVisibility.Visible).ToList();
            var shownIndex = shownSheets.Count == 0
                ? (worksheets.Contains(reader.ActiveSheet) ? reader.ActiveSheet : worksheets[0])
                : (shownSheets.Contains(reader.ActiveSheet) ? reader.ActiveSheet : shownSheets[0]);
            var sheets = new List<SheetDocument>(worksheets.Count);
            foreach (var index in worksheets)
            {
                var info = reader.Sheets[index];
                var hidden = info.Visibility != XlsxSheetVisibility.Visible && index != shownIndex;
                if (info.Visibility != XlsxSheetVisibility.Visible && !hidden)
                {
                    notCarried.Add(new(NotCarriedKind.HiddenSheet, info.Name, "allHidden",
                        $"Every worksheet of the file is hidden; a Workbook shows one, so '{info.Name}' opens shown."));
                }
                else if (info.Visibility == XlsxSheetVisibility.VeryHidden)
                {
                    notCarried.Add(new(NotCarriedKind.HiddenSheet, info.Name, "veryHidden",
                        $"The Sheet '{info.Name}' is very hidden in the file, which Excel's Unhide does not offer; it opens hidden, and Unhide offers it."));
                }
                var printNames = false;
                for (var i = 0; i < reader.DefinedNames.Count; i++)
                {
                    var name = reader.DefinedNames[i];
                    if (name.LocalSheet != index || fileNames.WhyNotCarried(i) is not { } whyNot) continue;
                    if (name.Name.Equals(PrintArea, StringComparison.OrdinalIgnoreCase) || name.Name.Equals(PrintTitles, StringComparison.OrdinalIgnoreCase))
                        printNames = true;
                    else if (BuiltInName(name) is { } shown)
                        notCarried.Add(new(NotCarriedKind.DefinedName, info.Name, shown, DescribeName(name, shown, info.Name, whyNot)));
                }
                sheets.Add(await ReadSheetAsync(index, printNames, hidden).ConfigureAwait(false));
            }
            // A table a Formula read before its header was, and that its header then left out.
            if (fileTables.ReadAndLeftOut is { } gone) throw TableRefused(gone.Table, gone.Place);
            if (namesTheme)
            {
                // Said of the whole workbook, with what else it holds, before each Sheet's entries.
                notCarried.Insert(workbookEntries, new(NotCarriedKind.ThemeColours, null, null,
                    "Colours of the workbook name its theme: each is carried as the RGB value the file's theme gives it, and the link to the theme is not, so another theme will not recolour them."));
            }
            var document = new WorkbookDocument(culture, reader.Sheets[shownIndex].Name, sheets) { Names = fileNames.Carried, NormalFont = styles.NormalFont };
            return new XlsxOpenResult(document, new OpenReport(notCarried, unsupported, unreadCells));
        }

        /// <summary>The refusal of a Formula that reads an Excel Table left out.</summary>
        private static XlsxOpenException TableRefused(TableLeftOut table, FormulaPlace at) =>
            new(XlsxOpenRefusal.ExcelTable, $"The Formula reads the Excel Table '{table.Name}', which is not carried: {table.WhyNot}.", at.Sheet, at.Cell, at.Held);

        /// <summary>Whether a sheet of the file is a worksheet, whose cells are opened.</summary>
        public static bool IsWorksheet(XlsxSheetInfo info) => info.Kind == XlsxSheetKind.Worksheet && info.Part is not null;

        private const string FilterDatabase = "_xlnm._FilterDatabase";
        private const string PrintArea = "_xlnm.Print_Area";
        private const string PrintTitles = "_xlnm.Print_Titles";

        /// <summary>
        /// The name a defined name is listed under, or null when it is not listed: <c>_xlnm._FilterDatabase</c> is the range an
        /// AutoFilter keeps, which the AutoFilter's own entry says. A print area or titles is a print setting of its Sheet's.
        /// </summary>
        private static string? BuiltInName(XlsxDefinedName name) => name.Name.Equals(FilterDatabase, StringComparison.OrdinalIgnoreCase) ? null : name.Name;

        private static string DescribeName(XlsxDefinedName name, string shown, string? sheet, string whyNot) => sheet is null
            ? $"The defined name '{shown}' ({name.Text}) is not carried: {whyNot}. No Formula carried reads it."
            : $"The defined name '{shown}' of the sheet '{sheet}' ({name.Text}) is not carried: {whyNot}. No Formula carried reads it.";

        /// <summary>What the workbook as a whole holds, beside its sheets, as its parts say.</summary>
        private void WorkbookParts()
        {
            var parts = reader.Parts.ToList();
            bool Has(string folder) => parts.Any(p => p.StartsWith(folder, StringComparison.OrdinalIgnoreCase));
            if (Has("xl/pivotTables/"))
                notCarried.Add(new(NotCarriedKind.PivotTables, null, null, "The workbook holds PivotTables: the cells they show are carried as constants, the PivotTables are not."));
            if (Has("xl/externalLinks/"))
                notCarried.Add(new(NotCarriedKind.ExternalLinks, null, null, "The workbook holds links to other workbooks, which are not carried."));
            if (Has("xl/connections.xml") || Has("xl/queryTables/"))
                notCarried.Add(new(NotCarriedKind.DataConnections, null, null, "The workbook holds connections to outside data, which are not carried; the cells they filled are carried as constants."));
            if (Has("xl/slicers/") || Has("xl/slicerCaches/") || Has("xl/timelines/") || Has("xl/timelineCaches/"))
                notCarried.Add(new(NotCarriedKind.Slicers, null, null, "The workbook holds slicers or timelines, which are not carried."));
        }

        private async ValueTask<SheetDocument> ReadSheetAsync(int index, bool printNames, bool isHidden)
        {
            sheetAt = index;
            using var sheet = reader.OpenSheet(index);
            var name = sheet.Sheet.Name;
            var cells = new List<SheetDocumentCell>();
            var shared = new Dictionary<int, SharedMaster>();
            // The ranges not yet behind the reader, pruned as each row begins: their cells hold the Values Excel stored, not constants.
            var spills = new List<Spill>();
            var unread = new List<(int At, Func<Entry> Entry)>();
            var spillRow = -1;
            var richCells = 0;
            string? firstRich = null;
            var formats = new List<(NotCarriedKind Kind, string Detail)>();
            ColumnLevels? columns = null;
            var rowRuns = new List<SheetDocumentAxisFormat>();
            var rowLevels = new Dictionary<int, FormatParts>();
            (int Row, FormatParts Level)? lastRow = null;
            while (await sheet.ReadAsync().ConfigureAwait(false))
            {
                cancellationToken.ThrowIfCancellationRequested();
                // The columns come before the cells, complete once the first batch is read.
                columns ??= ReadColumns(name, sheet.Columns, formats);
                // A row is begun in the batch of its first cell or an earlier one; only the last row begun can hold cells of a later batch.
                rowLevels.Clear();
                if (lastRow is { } carried) rowLevels[carried.Row] = carried.Level;
                foreach (var row in sheet.Rows)
                {
                    var level = ReadRow(name, row, columns, formats);
                    rowLevels[row.Row] = level;
                    lastRow = (row.Row, level);
                    AddRun(rowRuns, row.Row, level);
                }
                foreach (var cell in sheet.Cells)
                {
                    if (cell.IsRichText)
                    {
                        richCells++;
                        firstRich ??= cell.Reference;
                    }
                    if (cell.Row != spillRow)
                    {
                        // Cells come row by row: a Spill Range whose last row lies above this one is behind the reader for good.
                        spillRow = cell.Row;
                        if (spills.Count > 0) spills.RemoveAll(s => s.Range.Last.Row < spillRow);
                    }
                    Entry? entry;
                    if (cell.Formula is { } formula)
                    {
                        (entry, var whole) = FormulaEntry(name, cell, formula, shared, spills);
                        // An Unread Cell over several cells is made once those cells are read; until then its own Value stands for it.
                        if (whole is not null) unread.Add((cells.Count, whole));
                    }
                    else if (spills.Find(s => s.Range.Contains(new CellAddress(cell.Row, cell.Column))) is { } inside)
                    {
                        entry = null;
                        if (inside.Saved is { } saved) saved[cell.Row - inside.Range.First.Row][cell.Column - inside.Range.First.Column] = SavedValue(name, cell);
                    }
                    else
                    {
                        entry = Constant(name, cell);
                    }
                    var own = ReadCell(name, cell, columns, rowLevels.TryGetValue(cell.Row, out var rowLevel) ? rowLevel : default, formats);
                    if (entry is not null || !own.IsEmpty)
                        cells.Add(new SheetDocumentCell(new CellAddress(cell.Row, cell.Column), entry, own.NumberFormat, own.Alignment, own.Font, own.Fill, own.Borders) { Locked = own.Locked, Placement = own.Placement });
                }
            }
            foreach (var (at, entry) in unread) cells[at] = cells[at] with { Entry = entry() };
            columns ??= ReadColumns(name, sheet.Columns, formats);
            var heights = HeightsOf(sheet.RowHeights);
            var hidden = HiddenOf([.. sheet.HiddenRowRuns, .. heights.Without], sheet.Columns);
            fileTables.JudgeHeaders(index, cells);
            var tables = fileTables.On(index);
            var carriedTables = tables.Where(t => t.WhyNot is null).ToList();
            var autoFilter = AutoFilterFile.FromFile(FileTables.ChosenFilter(sheet.AutoFilter, carriedTables, out var unfiltered), culture);
            var conditional = ConditionalFormatFile.FromFile(sheet.ConditionalFormats, styles.Rgb, entry => Reads(entry, name));
            namesTheme |= conditional.NamesTheme;
            var validations = DataValidationFile.FromFile(sheet.DataValidations, reader.Date1904, entry => Reads(entry, name));
            var annotations = AnnotationFile.FromFile(reader.ReadComments(index));
            var merged = MergedCellsFile.FromFile(sheet.MergedCells, sheet.MergedCellsNotRead, cells, annotations.Annotations, carriedTables.Select(t => t.Table.Range));
            SheetElements(name, sheet, hidden, heights, autoFilter, conditional, validations, annotations, merged.NotCarried, richCells, firstRich, printNames, formats);
            TablesNotCarried(name, tables, unfiltered);
            var frozen = global::ExSheet.Xlsx.SheetElements.FrozenPanesOf(sheet.OtherElements);
            var rows = AutoFilterFile.SplitHidden(hidden.Rows, autoFilter.Filter);
            var summaries = global::ExSheet.Xlsx.SheetElements.SummariesOf(sheet.OtherElements);
            return new SheetDocument(culture, name, cells)
            {
                Columns = columns.Runs, Rows = rowRuns, ColumnWidths = Widths(sheet.Columns), IsProtected = global::ExSheet.Xlsx.SheetElements.ProtectsSheet(sheet.OtherElements),
                FrozenRows = frozen.Rows, FrozenColumns = frozen.Columns, HiddenRows = rows.Hidden, HiddenColumns = hidden.Columns,
                RowOutline = OutlineFile.OfRows(sheet.RowOutlineRuns, summaries.Above), ColumnOutline = OutlineFile.OfColumns(sheet.Columns, summaries.Left),
                AutoFilter = autoFilter.Filter, FilteredRows = rows.Filtered, TabColour = TabColour(name, sheet.OtherElements), IsHidden = isHidden,
                ConditionalFormats = conditional.Formats, DataValidations = validations.Validations, Annotations = annotations.Annotations,
                Tables = [.. carriedTables.Select(t => t.Table)],
                RowHeights = heights.Set, MergedCells = merged.Merged,
            };
        }

        /// <summary>What of a worksheet's Excel Tables is not carried (ADR-0833): a table, an AutoFilter beside the one a Sheet has, and their look.</summary>
        private void TablesNotCarried(string sheet, IReadOnlyList<FileTable> tables, IReadOnlyList<FileTable> unfiltered)
        {
            foreach (var judged in tables)
            {
                if (judged.WhyNot is { } whyNot)
                {
                    notCarried.Add(new(NotCarriedKind.ExcelTable, sheet, judged.Table.Name,
                        $"'{sheet}' has an Excel Table, '{judged.Table.Name}', that is not carried: {whyNot}. Its cells are carried."));
                }
            }
            foreach (var judged in unfiltered)
            {
                notCarried.Add(new(NotCarriedKind.AutoFilter, sheet, judged.Table.Name,
                    $"The Excel Table '{judged.Table.Name}' of '{sheet}' has an AutoFilter of its own, and a Sheet has one; it is not carried, and the rows it hides open hidden."));
            }
            if (tables.Any(t => t is { WhyNot: null, Table.Style.Name: not null }))
            {
                notCarried.Add(new(NotCarriedKind.TableStyles, sheet, null,
                    $"The Excel Tables of '{sheet}' have a style (header colours, banded rows), which is kept and not drawn."));
            }
        }

        /// <summary>The colour of the Sheet's tab (ADR-0735 §1), or null for none; one the file names but ExSheet cannot show is said.</summary>
        private string? TabColour(string sheet, IEnumerable<XlsxElement> elements)
        {
            if (global::ExSheet.Xlsx.SheetElements.TabColourOf(elements) is not { } color) return null;
            if (styles.TabColour(color) is not { } read)
            {
                notCarried.Add(new(NotCarriedKind.SheetProperties, sheet, null, $"The tab colour of '{sheet}' names no colour the file holds; it opens with none."));
                return null;
            }
            namesTheme |= read.NamesTheme;
            return read.Colour;
        }

        /// <summary>
        /// The formats the columns record, by column, with the parts any of them records: a formatted row records those parts
        /// even at their defaults, because in the file a row's format stands in place of its columns', where in a Sheet each part
        /// of a row's level that records nothing takes the column's.
        /// </summary>
        private sealed record ColumnLevels(Dictionary<int, FormatParts> ByColumn, List<SheetDocumentAxisFormat> Runs, FormatParts Recorded);

        /// <summary>The cell format at <paramref name="style"/>; a Number Format the engine does not read is kept unread and said, or refuses the file (ADR-0835).</summary>
        private ReadFormat Format(string sheet, int style, string place, List<(NotCarriedKind Kind, string Detail)> formats)
        {
            var format = styles[style];
            if (format is { Refusal: { } refusal, Held: { } code })
            {
                if (refusesUnread) throw new XlsxOpenException(XlsxOpenRefusal.NumberFormat, refusal, sheet, place, code);
                if (!formats.Any(f => f.Kind == NotCarriedKind.NumberFormat && f.Detail == code)) formats.Add((NotCarriedKind.NumberFormat, code));
            }
            namesTheme |= format.NamesTheme;
            foreach (var kind in format.NotCarried)
            {
                if (!formats.Any(f => f.Kind == kind)) formats.Add((kind, place));
            }
            return format;
        }

        private ColumnLevels ReadColumns(string sheet, IReadOnlyList<XlsxColumn> columns, List<(NotCarriedKind Kind, string Detail)> formats)
        {
            var byColumn = new Dictionary<int, FormatParts>();
            var runs = new List<SheetDocumentAxisFormat>();
            foreach (var range in columns.OrderBy(c => c.First))
            {
                if (range.StyleIndex == 0) continue;
                var place = CellAddress.ColumnName(range.First) + ":" + CellAddress.ColumnName(range.Last);
                var level = FormatParts.Differing(Format(sheet, range.StyleIndex, place, formats).Format, CellFormat.Default);
                if (level.IsEmpty) continue;
                for (var c = range.First; c <= range.Last; c++) byColumn[c] = level;
                if (runs.Count > 0 && runs[^1] is var last && last.Last == range.First - 1 && Parts(last) == level)
                    runs[^1] = last with { Last = range.Last };
                else
                    runs.Add(new SheetDocumentAxisFormat(range.First, range.Last, level.NumberFormat, level.Alignment, level.Font, level.Fill, level.Borders) { Locked = level.Locked, Placement = level.Placement });
            }
            var recorded = new FormatParts(
                runs.Any(r => r.NumberFormat is not null) ? NumberFormat.General : null,
                runs.Any(r => r.Alignment is not null) ? HorizontalAlignment.General : null,
                runs.Any(r => r.Font is not null) ? CellFont.Default : null,
                runs.Any(r => r.Fill is not null) ? CellFill.None : null,
                runs.Any(r => r.Borders is not null) ? CellBorders.None : null,
                runs.Any(r => r.Locked is not null) ? true : null,
                runs.Any(r => r.Placement is not null) ? TextPlacement.Default : null);
            return new ColumnLevels(byColumn, runs, recorded);
        }

        /// <summary>
        /// A formatted row's level: each part that differs from the default, and each part a column records, so that the row
        /// stands in place of its columns as in the file.
        /// </summary>
        private FormatParts ReadRow(string sheet, XlsxRow row, ColumnLevels columns, List<(NotCarriedKind Kind, string Detail)> formats)
        {
            var number = (row.Row + 1).ToString(CultureInfo.InvariantCulture);
            var format = Format(sheet, row.StyleIndex, number + ":" + number, formats).Format;
            var differing = FormatParts.Differing(format, CellFormat.Default);
            var recorded = columns.Recorded;
            return new FormatParts(
                differing.NumberFormat ?? (recorded.NumberFormat is null ? null : format.NumberFormat),
                differing.Alignment ?? (recorded.Alignment is null ? null : format.Alignment),
                differing.Font ?? (recorded.Font is null ? null : format.Font),
                differing.Fill ?? (recorded.Fill is null ? null : format.Fill),
                differing.Borders ?? (recorded.Borders is null ? null : format.Borders),
                differing.Locked ?? (recorded.Locked is null ? null : format.Locked),
                differing.Placement ?? (recorded.Placement is null ? null : format.Placement));
        }

        /// <summary>A cell's own level: the parts of its format that differ from what its row and column give it. In the file a cell's format stands alone.</summary>
        private FormatParts ReadCell(string sheet, XlsxCell cell, ColumnLevels columns, FormatParts row, List<(NotCarriedKind Kind, string Detail)> formats)
        {
            var format = Format(sheet, cell.StyleIndex, cell.Reference, formats).Format;
            var column = columns.ByColumn.TryGetValue(cell.Column, out var level) ? level : default;
            return FormatParts.Differing(format, row.Over(column.Over(CellFormat.Default)));
        }

        private static FormatParts Parts(SheetDocumentAxisFormat run) => new(run.NumberFormat, run.Alignment, run.Font, run.Fill, run.Borders, run.Locked, run.Placement);

        /// <summary>Adds a formatted row to the runs, joining the run before it when it is the next row, formatted alike.</summary>
        private static void AddRun(List<SheetDocumentAxisFormat> runs, int row, FormatParts level)
        {
            if (level.IsEmpty) return;
            if (runs.Count > 0 && runs[^1] is var last && last.Last == row - 1 && Parts(last) == level)
                runs[^1] = last with { Last = row };
            else
                runs.Add(new SheetDocumentAxisFormat(row, row, level.NumberFormat, level.Alignment, level.Font, level.Fill, level.Borders) { Locked = level.Locked, Placement = level.Placement });
        }

        /// <summary>The heights set by hand on a worksheet's rows (ADR-0873 §6), as a Sheet Document takes them.</summary>
        /// <param name="Set">The heights carried.</param>
        /// <param name="Without">The rows given no height, which Excel hides.</param>
        /// <param name="Outside">The first row given a height no row can have, as <c>5:5</c>, or null for none.</param>
        private sealed record FileRowHeights(SheetRowHeights Set, IReadOnlyList<XlsxRowRun> Without, string? Outside);

        /// <summary>
        /// The heights set by hand as the file layer reads them. A row of no height is a hidden one, as a column of no width is
        /// (ADR-0731 §1). One taller than a row can be is given the most, and one that is no height at all leaves its row to its text.
        /// </summary>
        private static FileRowHeights HeightsOf(IReadOnlyList<XlsxRowHeightRun> runs) => new(
            SheetRowHeights.Of(runs.Where(run => run.Height > 0).Select(run => new SheetRowHeightRun(run.First, run.Last, Math.Min(run.Height, SheetRowHeights.MaxHeight)))),
            [.. runs.Where(run => run.Height == 0).Select(run => new XlsxRowRun(run.First, run.Last))],
            runs.FirstOrDefault(run => !(run.Height >= 0 && run.Height <= SheetRowHeights.MaxHeight)) is { } outside
                ? string.Create(CultureInfo.InvariantCulture, $"{outside.First + 1}:{outside.First + 1}") : null);

        /// <summary>The rows and columns a worksheet hides, as a Sheet Document takes them, and whether it hid every one of either.</summary>
        private sealed record FileHidden(HiddenPositions Rows, HiddenPositions Columns, bool EveryRow, bool EveryColumn);

        /// <summary>
        /// The rows and columns a worksheet hides (ADR-0731 §1): the rows the file layer reads as hidden, and the columns
        /// marked hidden or given no width, as Excel hides a column either way. A Sheet shows at least one row and one
        /// column, so a file that hides every one of either opens with them shown, and the Open Report says so.
        /// </summary>
        private static FileHidden HiddenOf(IReadOnlyList<XlsxRowRun> rowRuns, IReadOnlyList<XlsxColumn> columns)
        {
            var rows = HiddenPositions.Of(rowRuns.Select(run => new HiddenRun(run.First, run.Last)));
            var hiddenColumns = HiddenPositions.Of(columns.Where(c => c.Hidden || c.Width is <= 0).Select(c => new HiddenRun(c.First, c.Last)));
            var everyRow = rows.HasAll(0, Sheet.RowCount - 1);
            var everyColumn = hiddenColumns.HasAll(0, Sheet.ColumnCount - 1);
            return new FileHidden(everyRow ? HiddenPositions.None : rows, everyColumn ? HiddenPositions.None : hiddenColumns, everyRow, everyColumn);
        }

        /// <summary>The columns' widths in the engine's unit (<see cref="ColumnWidthUnit"/>), a run wherever adjacent columns share one; a width fitted to an entry (<c>bestFit</c>) is one an entry widened.</summary>
        private static List<SheetDocumentColumnWidth> Widths(IReadOnlyList<XlsxColumn> columns)
        {
            var runs = new List<SheetDocumentColumnWidth>();
            foreach (var range in columns.OrderBy(c => c.First))
            {
                if (range.Width is not { } width || ColumnWidthUnit.Read(width) is not { } characters) continue;
                var kind = range.BestFit ? SheetColumnWidthKind.WidenedByEntry : SheetColumnWidthKind.SetByUser;
                if (runs.Count > 0 && runs[^1] is var last && last.Last == range.First - 1 && last.Width == characters && last.Kind == kind)
                    runs[^1] = last with { Last = range.Last };
                else
                    runs.Add(new SheetDocumentColumnWidth(range.First, range.Last, characters, kind));
            }
            return runs;
        }

        /// <summary>A shared formula's master: its Entry where it stands, what it names, and for an Unread Cell's why it is not computed, as a sentence.</summary>
        private sealed record SharedMaster(Entry Entry, int Row, int Column, IReadOnlyList<string> Unsupported, string Why = "");

        /// <summary>The cells an array formula fills, and for an Unread Cell's the Values the file saved in them, as the cells are read.</summary>
        private sealed record Spill(CellRange Range, Value?[][]? Saved);

        /// <summary>The most cells of an array formula whose saved Values are kept: as many as one column of a worksheet.</summary>
        private const long MostSavedValues = 1_048_576;

        /// <summary>The reason an Unread Cell keeps for a refusal of its Formula, or null for a refusal it does not take the place of.</summary>
        private static UnreadReason? ReasonOf(XlsxOpenRefusal refusal) => refusal switch
        {
            XlsxOpenRefusal.UnreadableFormula => UnreadReason.Formula,
            XlsxOpenRefusal.DefinedName => UnreadReason.DefinedName,
            XlsxOpenRefusal.OtherWorkbook => UnreadReason.OtherWorkbook,
            XlsxOpenRefusal.ExcelTable => UnreadReason.ExcelTable,
            XlsxOpenRefusal.LegacyArrayFormula => UnreadReason.ArrayFormula,
            _ => null,
        };

        /// <summary>
        /// A Formula's Entry, or where ExSheet does not compute it an Unread Cell's (ADR-0835): <c>Whole</c> makes that one once
        /// the cells an array formula fills are read, and <c>Entry</c> holds its place meanwhile.
        /// </summary>
        private (Entry Entry, Func<Entry>? Whole) FormulaEntry(string sheet, XlsxCell cell, XlsxFormula formula, Dictionary<int, SharedMaster> shared, List<Spill> spills)
        {
            var at = cell.Reference;
            if (formula is { Kind: XlsxFormulaKind.Shared, Text.Length: 0, SharedIndex: { } index } && shared.TryGetValue(index, out var master) && master.Entry.Unread is { } first)
            {
                // The master's text is moved as Excel moves a shared Formula; what the file saved here is this cell's own.
                var moved = master.Entry.MovedBy(cell.Row - master.Row, cell.Column - master.Column);
                return (UnreadEntry(sheet, at, moved.Formula!, first.Reason, master.Why, SavedValue(sheet, cell), UnreadEntered.Cell), null);
            }
            try
            {
                return (ComputedEntry(sheet, cell, formula, shared, spills), null);
            }
            catch (XlsxOpenException e) when (!refusesUnread && ReasonOf(e.Reason) is not null && !IsPastSaving(formula))
            {
                var reason = ReasonOf(e.Reason)!.Value;
                var isTable = formula.Kind == XlsxFormulaKind.DataTable;
                var text = isTable ? "=TABLE()" : "=" + formula.Text;
                var own = SavedValue(sheet, cell);
                if (Filled(formula) is not { } range || range.First != new CellAddress(cell.Row, cell.Column))
                {
                    var entry = UnreadEntry(sheet, at, text, reason, e.Why, own, UnreadEntered.Cell);
                    if (formula is { Kind: XlsxFormulaKind.Shared, SharedIndex: { } si }) shared[si] = new SharedMaster(entry, cell.Row, cell.Column, [], e.Why);
                    return (entry, null);
                }
                var saved = new Value?[range.RowCount][];
                for (var r = 0; r < saved.Length; r++) saved[r] = new Value?[range.ColumnCount];
                saved[0][0] = own;
                spills.Add(new Spill(range, saved));
                var why = isTable ? UnreadReason.DataTable : reason;
                var entered = formula.IsDynamicArray ? UnreadEntered.DynamicArray : UnreadEntered.Array;
                return (UnreadEntry(sheet, at, text, why, e.Why, own, entered), () => Entry.FromUnread(text, new UnreadFormula(why, saved, entered)));
            }
        }

        /// <summary>The cells an array formula or a What-If data table fills, or null for a Formula of its cell alone.</summary>
        private static CellRange? Filled(XlsxFormula formula) =>
            formula is { Kind: XlsxFormulaKind.Array or XlsxFormulaKind.DataTable, Reference: { } reference } ? Range(reference) : null;

        /// <summary>Whether a Formula fills more cells than an Unread Cell keeps the Values of.</summary>
        private static bool IsPastSaving(XlsxFormula formula) => Filled(formula) is { } range && (long)range.RowCount * range.ColumnCount > MostSavedValues;

        /// <summary>An Unread Cell's Entry, said in the Open Report.</summary>
        private Entry UnreadEntry(string sheet, string cell, string formula, UnreadReason reason, string why, Value? value, UnreadEntered entered)
        {
            unreadCells.Add(new(sheet, cell, reason, formula, $"{cell} of '{sheet}' shows the Value the file saved, and does not follow a change. {why}"));
            return Entry.FromUnread(formula, new UnreadFormula(reason, [[value]], entered));
        }

        /// <summary>The Value the file saved in a cell whose Formula is not computed; null where it saved none, or one no cell of ExSheet holds.</summary>
        private Value? SavedValue(string sheet, XlsxCell cell)
        {
            try
            {
                return Constant(sheet, cell)?.Constant;
            }
            catch (XlsxOpenException)
            {
                // A Value no cell holds is none ExSheet can show: the cell is refused, and marked (ADR-0835).
                return null;
            }
        }

        private Entry ComputedEntry(string sheet, XlsxCell cell, XlsxFormula formula, Dictionary<int, SharedMaster> shared, List<Spill> spills)
        {
            var at = cell.Reference;
            switch (formula.Kind)
            {
                case XlsxFormulaKind.DataTable:
                    throw new XlsxOpenException(XlsxOpenRefusal.UnreadableFormula,
                        "The cell is part of a What-If data table, which the engine does not compute.", sheet, at, Held(formula.Text));
                case XlsxFormulaKind.Shared when formula.Text.Length == 0:
                    if (formula.SharedIndex is not { } si || !shared.TryGetValue(si, out var master))
                    {
                        throw new XlsxOpenException(XlsxOpenRefusal.UnreadableFormula,
                            string.Create(CultureInfo.InvariantCulture, $"The cell takes the shared formula {formula.SharedIndex}, whose first cell does not come before it."), sheet, at);
                    }
                    var moved = master.Entry.MovedBy(cell.Row - master.Row, cell.Column - master.Column);
                    Report(sheet, at, master.Unsupported);
                    return moved;
            }
            var (read, names) = Read(sheet, at, formula.Text, cell);
            var entry = Answering(sheet, at, read, formula);
            Report(sheet, at, names);
            if (formula.Kind == XlsxFormulaKind.Shared && formula.SharedIndex is { } index)
                shared[index] = new SharedMaster(entry, cell.Row, cell.Column, names);
            if (formula.Kind == XlsxFormulaKind.Array && formula.Reference is { } range && Range(range) is { } spill)
                spills.Add(new Spill(spill, null));
            return entry;
        }

        /// <summary>The Entry that answers in ExSheet, where every Formula spills, what the file's answers in Excel (ADR-0834).</summary>
        private Entry Answering(string sheet, string at, Entry entry, XlsxFormula formula)
        {
            if (formula.IsDynamicArray) return entry;
            Entry? NameOf(string name, string? sheetName) => fileNames.StandsFor(name, sheetName, sheet);
            if (formula.Kind != XlsxFormulaKind.Array) return entry.WithImplicitIntersection(NameOf);
            return (formula.Reference is { } reference && Range(reference) is { } over ? entry.AsEnteredOver(over.RowCount, over.ColumnCount, NameOf) : null)
                ?? throw new XlsxOpenException(XlsxOpenRefusal.LegacyArrayFormula,
                    "The cell holds an array formula (entered with Ctrl+Shift+Enter) whose text does not show that it fills just its cells, and ExSheet would spill it over others.",
                    sheet, at, "{" + Held(formula.Text) + "}");
        }

        /// <summary>Reads a Formula's stored text into its Entry, refusing what would read wrongly, with the functions it names that ExSheet does not support.</summary>
        private (Entry Entry, IReadOnlyList<string> Unsupported) Read(string sheet, string at, string stored, XlsxCell cell)
        {
            var text = StoredFormula.Read(stored, out var problem);
            switch (problem)
            {
                case StoredFormulaProblem.OtherWorkbook:
                    throw new XlsxOpenException(XlsxOpenRefusal.OtherWorkbook, "The Formula reads another workbook, which ExSheet cannot reach.", sheet, at, text);
                case StoredFormulaProblem.SpillRange:
                    throw new XlsxOpenException(XlsxOpenRefusal.UnreadableFormula, "The Formula reads a Spill Range in a form the engine does not read.", sheet, at, text);
            }
            Entry entry;
            try
            {
                entry = Entry.Parse(text, CultureInfo.InvariantCulture)!;
            }
            catch (FormulaSyntaxException e)
            {
                throw new XlsxOpenException(XlsxOpenRefusal.UnreadableFormula, $"The engine cannot read the Formula: {e.Message}", sheet, at, text, e);
            }
            // One that names no table reads the table its cell stands in, which the Workbook Document names (ADR-0833).
            var own = fileTables.At(sheetAt, new CellAddress(cell.Row, cell.Column));
            if (own is null && entry.TableReferences.Any(r => r.Table.Length == 0))
            {
                throw new XlsxOpenException(XlsxOpenRefusal.UnreadableFormula,
                    "The Formula reads the Excel Table its cell stands in, and it stands in none.", sheet, at, text);
            }
            entry = entry.WithTable(own?.Table.Name);
            var place = new FormulaPlace(sheet, at, text);
            if (fileTables.RefusedIn(entry, place) is { } table) throw TableRefused(table, place);
            if (fileNames.Refused(entry, sheet, out var functions) is { } refused)
                throw new XlsxOpenException(XlsxOpenRefusal.DefinedName, $"The Formula reads the defined name '{refused.File.Name}', which is not carried: {refused.WhyNot}.", sheet, at, text);
            return (entry, functions);
        }

        /// <summary>Whether a Formula of a Conditional Format or a Data Validation of <paramref name="sheet"/> names nothing ExSheet does not have: no defined name left out (ADR-0832), no table, which a rule reads only through a defined name (ADR-0833), no function that neither it nor the application declares (ADR-0843).</summary>
        private bool Reads(Entry entry, string sheet) => fileNames.Refused(entry, sheet, out var functions) is null
            && entry.TableReferences.Count == 0 && entry.UnboundNames.All(fileNames.Defines) && functions.All(customFunctions.Contains);

        private void Report(string sheet, string at, IReadOnlyList<string> named)
        {
            IReadOnlyList<string> functions = [.. named.Where(name => !customFunctions.Contains(name))];
            if (functions.Count > 0) unsupported.Add(new UnsupportedFunctionCell(sheet, at, functions));
        }

        private static string Held(string stored) => "=" + StoredFormula.Strip(stored);

        /// <summary>A constant's Entry, or null for a cell that holds none (a cell with a style only).</summary>
        private Entry? Constant(string sheet, XlsxCell cell)
        {
            var at = cell.Reference;
            switch (cell.Type)
            {
                case XlsxCellType.SharedString or XlsxCellType.InlineString:
                    return Entry.FromValue(Value.FromText(cell.Text ?? ""));
                case XlsxCellType.FormulaString:
                    return cell.Value is null ? null : Entry.FromValue(Value.FromText(cell.Value));
                case XlsxCellType.Number:
                    if (cell.Value is null) return null;
                    if (!double.TryParse(cell.Value, NumberStyles.Float, CultureInfo.InvariantCulture, out var number) || !double.IsFinite(number))
                        throw new XlsxOpenException(XlsxOpenRefusal.UnreadableConstant, "The cell's number cannot be read.", sheet, at, cell.Value);
                    if (reader.Date1904 && ShowsDate(cell.StyleIndex)) number += DateFormats.Days1904;
                    return Entry.FromValue(Value.FromNumber(number));
                case XlsxCellType.Boolean:
                    return cell.Value switch
                    {
                        "1" or "true" => Entry.FromValue(Value.FromBoolean(true)),
                        "0" or "false" => Entry.FromValue(Value.FromBoolean(false)),
                        null => null,
                        _ => throw new XlsxOpenException(XlsxOpenRefusal.UnreadableConstant, "The cell's boolean cannot be read.", sheet, at, cell.Value),
                    };
                case XlsxCellType.Error:
                    if (cell.Value is null) return null;
                    if (Entry.FromErrorText(cell.Value) is { } error) return error;
                    throw new XlsxOpenException(XlsxOpenRefusal.UnreadableConstant, "The cell holds an Error Value a cell of ExSheet cannot hold.", sheet, at, cell.Value);
                case XlsxCellType.Date:
                    if (cell.Value is null) return null;
                    if (IsoDate.Serial(cell.Value) is not { } serial)
                    {
                        throw new XlsxOpenException(XlsxOpenRefusal.UnreadableConstant,
                            "The cell's date is not an ISO 8601 date or time, or lies outside the dates a serial counts.", sheet, at, cell.Value);
                    }
                    return Entry.FromValue(Value.FromNumber(serial));
                default:
                    return null;
            }
        }

        /// <summary>Whether the cell format at <paramref name="style"/> shows a date (its serial moves from 1904's to 1900's).</summary>
        private bool ShowsDate(int style)
        {
            if (dateStyles.TryGetValue(style, out var known)) return known;
            var id = reader.Styles.CellFormats[style].NumberFormatId;
            var shows = DateFormats.ShowsDate(id, reader.Styles.NumberFormats.GetValueOrDefault(id));
            dateStyles[style] = shows;
            return shows;
        }

        /// <summary>A range written <c>A1:B3</c> or <c>A1</c>, or null when it is not one.</summary>
        private static CellRange? Range(string text)
        {
            var colon = text.IndexOf(':', StringComparison.Ordinal);
            var first = colon < 0 ? text : text[..colon];
            var last = colon < 0 ? text : text[(colon + 1)..];
            if (!XlsxCellReference.TryParse(first, out var r1, out var c1) || !XlsxCellReference.TryParse(last, out var r2, out var c2)) return null;
            return new CellRange(new CellAddress(r1, c1), new CellAddress(r2, c2));
        }

        /// <summary>What else a worksheet held, as the file layer reports it, said once per Sheet and kind.</summary>
        private void SheetElements(string sheet, XlsxSheetReader read, FileHidden hidden, FileRowHeights heights, AutoFilterFile.FileAutoFilter autoFilter, ConditionalFormatFile.FileConditionalFormats conditional, DataValidationFile.FileDataValidations validations, AnnotationFile.FileAnnotations annotations, IReadOnlyList<string> mergesNotCarried, int richCells, string? firstRich, bool printNames, List<(NotCarriedKind Kind, string Detail)> formats)
        {
            var kinds = new List<(NotCarriedKind Kind, string? Detail)>();
            void Add(NotCarriedKind kind, string? detail = null)
            {
                if (!kinds.Any(k => k.Kind == kind && k.Detail == detail)) kinds.Add((kind, detail));
            }
            // Row heights are carried (ADR-0873 §6); one no row of Excel's can have is not as it was.
            if (heights.Outside is { } outside) Add(NotCarriedKind.RowHeights, outside);
            // Hidden rows and columns are carried (ADR-0731 §1); a file that hides every one of them opens with them shown.
            if (hidden.EveryRow) Add(NotCarriedKind.HiddenRows);
            if (hidden.EveryColumn) Add(NotCarriedKind.HiddenColumns);
            // Frozen panes are carried (ADR-0730 §5); a split that is not frozen, or frozen panes scrolled from the top, is not as it was.
            if (ExSheet.Xlsx.SheetElements.FrozenPanesOf(read.OtherElements).NotCarried is { } panes) Add(NotCarriedKind.FrozenPanes, panes);
            foreach (var element in read.OtherElements)
            {
                foreach (var (kind, detail) in ExSheet.Xlsx.SheetElements.NotCarried(element)) Add(kind, detail);
            }
            // The AutoFilter is carried (ADR-0733 §1); what is said is what of it is not.
            foreach (var (kind, detail) in autoFilter.NotCarried) Add(kind, detail);
            foreach (var detail in conditional.NotCarried) Add(NotCarriedKind.ConditionalFormatting, detail);
            foreach (var detail in validations.NotCarried) Add(NotCarriedKind.DataValidation, detail);
            foreach (var detail in annotations.NotCarried) Add(NotCarriedKind.NotesAndComments, detail);
            // Merged Cells are carried (ADR-0877 section 7); what is said is why one was not.
            foreach (var detail in mergesNotCarried) Add(NotCarriedKind.MergedCells, detail);
            if (printNames) Add(NotCarriedKind.PrintSettings);
            if (richCells > 0) Add(NotCarriedKind.RichText, firstRich);
            foreach (var (kind, detail) in formats) Add(kind, detail);
            foreach (var (kind, detail) in kinds)
            {
                notCarried.Add(new NotCarried(kind, sheet, detail, Describe(kind, sheet, detail, richCells)));
            }
        }

        /// <summary>What an AutoFilter's criterion that is not carried filters by, as the Open Report names it (ADR-0733 §1).</summary>
        private static string CriterionName(string? detail) => detail switch
        {
            "top10" => "Top 10",
            "colorFilter" => "colour",
            "dynamicFilter" => "a dynamic criterion (dates relative to today, or above or below average)",
            "iconFilter" => "icon",
            "dateGroupItem" => "dates listed by year, month or day",
            "filterColumn" => "a column outside its range, or named twice",
            null => throw new InvalidOperationException("Internal: a criterion that is not carried is always named."),
            _ => "conditions of a kind ExSheet does not have",
        };

        /// <summary>What of a worksheet's conditional formatting is not carried (ADR-0770 section 6); its other rules are.</summary>
        private static string DescribeConditional(string sheet, string? detail) => detail switch
        {
            "dataBar" => $"'{sheet}' has data bars ExSheet has no place for, which are not carried.",
            "iconSet" => $"'{sheet}' has icon sets ExSheet has no place for, which are not carried.",
            "stdDev" => $"Conditional formatting of '{sheet}' marks cells by standard deviations from the average, which is not carried.",
            "formula" => $"Conditional formatting of '{sheet}' judges by a Formula ExSheet does not read, or that names what it does not have, which is not carried.",
            "look" => $"Conditional formatting of '{sheet}' shows a part of its format ExSheet has no place for (a pattern or gradient fill, a diagonal border, a double underline, an automatic colour or the like); its rules are carried without it.",
            "rule" => $"'{sheet}' has conditional formatting of a kind ExSheet has no place for, which is not carried.",
            _ => throw new InvalidOperationException("Internal: what of the conditional formatting is not carried is always named."),
        };

        /// <summary>What of a worksheet's data validation is not carried (ADR-0773 section 8); its other rules are.</summary>
        private static string DescribeValidation(string sheet, string? detail) => detail switch
        {
            "formula" => $"Data validation of '{sheet}' judges by a Formula ExSheet does not read, or that names what it does not have, which is not carried.",
            "rule" => $"'{sheet}' has data validation of a kind ExSheet has no place for, which is not carried.",
            "message" => $"Data validation of '{sheet}' has a message longer than Excel allows, which is not carried; its rules are carried without it.",
            "imeMode" => $"Data validation of '{sheet}' turns an input method on or off for its cells, which is not carried; its rules are carried without it.",
            _ => throw new InvalidOperationException("Internal: what of the data validation is not carried is always named."),
        };

        /// <summary>What of a worksheet's notes and comments is not carried (ADR-0776 section 6); the others are.</summary>
        private static string DescribeAnnotations(string sheet, string? detail) => detail switch
        {
            "look" => $"Notes of '{sheet}' have text with a look of its own (a colour, bold, a slant or the like), which is not carried; they open as plain text.",
            "shown" => $"Notes of '{sheet}' are kept open over it in the file, which is not carried; each opens shown when its cell is rested on.",
            "mention" => $"Comments of '{sheet}' name people by an @; the names stay in the text, and who they were is not carried.",
            "author" => $"Comments of '{sheet}' are by people the file does not name; they open as written by \"Author\".",
            "unread" => $"'{sheet}' has notes or comments that could not be read (on no cell, a second on one cell, a reply to nothing, with no date, longer than a cell's text may be, or in a part of the file that is damaged), which are not carried.",
            _ => throw new InvalidOperationException("Internal: what of the notes and comments is not carried is always named."),
        };

        private static string Describe(NotCarriedKind kind, string sheet, string? detail, int richCells) => kind switch
        {
            // Row heights are carried (ADR-0873 §6); what is said is those that cannot be.
            NotCarriedKind.RowHeights => string.Create(CultureInfo.InvariantCulture,
                $"Rows of '{sheet}', the first {detail}, have a height no row can have (more than 0 and at most {SheetRowHeights.MaxHeight} points); they open as tall as a row can be, or fitted to their text."),
            // Hidden rows and columns are carried (ADR-0731 §1); what is said is that every one was hidden.
            NotCarriedKind.HiddenRows => $"Every row of '{sheet}' is hidden in the file; a Sheet shows at least one, so its rows open shown.",
            NotCarriedKind.HiddenColumns => $"Every column of '{sheet}' is hidden in the file; a Sheet shows at least one, so its columns open shown.",
            // Frozen panes are carried (ADR-0730 §5); what is said is how they were not.
            NotCarriedKind.FrozenPanes when detail == "split" => $"'{sheet}' has its window split into panes, which are not carried; it opens unsplit.",
            NotCarriedKind.FrozenPanes => $"The frozen panes of '{sheet}' begin below its first row or right of its first column; the rows and columns before them open frozen too.",
            // Merged Cells are carried (ADR-0877 section 7); these are the ones that are not.
            NotCarriedKind.MergedCells when detail == "shared" => $"'{sheet}' has merged cells that share a cell, which Excel repairs a file for; it opens with none of its cells merged.",
            NotCarriedKind.MergedCells when detail == "unread" => $"'{sheet}' names merged cells by a reference that is no range of its cells; they open unmerged.",
            NotCarriedKind.MergedCells => $"Merged cells of '{sheet}', the first {detail}, hold values or notes under the one shown, which a formula would count and no reader see, or lie over a table; they open unmerged, each in its own cell.",
            NotCarriedKind.ConditionalFormatting => DescribeConditional(sheet, detail),
            NotCarriedKind.DataValidation => DescribeValidation(sheet, detail),
            NotCarriedKind.NotesAndComments => DescribeAnnotations(sheet, detail),
            NotCarriedKind.Hyperlinks => $"'{sheet}' has hyperlinks; their cells' text is carried, the links are not.",
            NotCarriedKind.PicturesAndCharts => $"'{sheet}' has pictures, charts, shapes or controls, which are not carried.",
            // The protection itself is carried; these are the parts of it ExSheet's has no place for (ADR-0650).
            NotCarriedKind.Protection => detail switch
            {
                "password" => $"'{sheet}' is protected with a password in the file; it opens protected, and the password is not carried.",
                "allowances" => $"The protection of '{sheet}' allows or refuses other things than Excel's defaults (formatting, inserting, sorting, selecting and the like); it opens protected as ExSheet protects a Sheet, and those settings are not carried.",
                _ => $"'{sheet}' has ranges users may edit while it is protected, which are not carried.",
            },
            NotCarriedKind.HiddenFormulas => $"Cells of '{sheet}', the first at {detail}, hide their Formulas while the Sheet is protected, which is not carried; they open showing them.",
            NotCarriedKind.PrintSettings => $"'{sheet}' has print settings beyond Excel's defaults (margins, a header or footer, page breaks, a print area, a scale or the like), which are not carried.",
            NotCarriedKind.View => $"'{sheet}' has view settings (hidden gridlines, headings, zeros or outline symbols, Formulas shown, right to left, a zoom or a page layout), which are not carried.",
            // The AutoFilter is carried (ADR-0733 §1); what is said is what of it, or of a sort, is not.
            NotCarriedKind.AutoFilter => detail switch
            {
                "sortState" => $"'{sheet}' keeps the state of a sort, which is not carried; its rows open in the order the file holds them.",
                "hiddenButton" => $"The AutoFilter of '{sheet}' hides the button of some of its columns, which is not carried; each of its columns shows one.",
                "range" => $"'{sheet}' has an AutoFilter over no rows below its header, which is not carried; the rows the file hides open hidden.",
                null => throw new InvalidOperationException("Internal: what of an AutoFilter is not carried is always named."),
                _ => $"The AutoFilter of '{sheet}' holds {detail} ExSheet has no place for, which is not carried.",
            },
            NotCarriedKind.AutoFilterCriterion =>
                $"A column of the AutoFilter of '{sheet}' filters by {CriterionName(detail)}, which is not carried; the column opens with no criterion.",
            NotCarriedKind.Slicers => $"'{sheet}' has slicers or timelines, which are not carried.",
            NotCarriedKind.RichText => string.Create(CultureInfo.InvariantCulture,
                $"{richCells} cell(s) of '{sheet}', the first {detail}, hold rich text: the text is carried, the runs' own formatting is not."),
            NotCarriedKind.DefaultColumnWidth => $"'{sheet}' has a default column width of its own, which is not carried; its columns without a width of their own open at the default width.",
            NotCarriedKind.FontNamesAndSizes => $"Cells of '{sheet}', the first at {detail}, name a typeface or a size a Font cannot have: a size outside 1 to 409 points opens at the nearest of the two, and a name that is blank or longer than 31 characters in the Workbook's Normal Font.",
            NotCarriedKind.VerticalAlignment => $"Cells of '{sheet}', the first at {detail}, are justified or distributed over their row's height, which is not carried; they open wrapped, at the bottom.",
            NotCarriedKind.TextLayout => string.Create(CultureInfo.InvariantCulture,
                $"Cells of '{sheet}', the first at {detail}, rotate or shrink their text, or indent it by more than {TextPlacement.MaxIndent} steps, which is not carried."),
            NotCarriedKind.HorizontalAlignment => $"Cells of '{sheet}', the first at {detail}, are aligned to fill, justify or distribute, which is not carried; they open aligned as General, wrapped where they were justified or distributed.",
            NotCarriedKind.Underline => $"Cells of '{sheet}', the first at {detail}, are underlined twice or for accounting; they open with a single underline.",
            NotCarriedKind.PatternFills => $"Cells of '{sheet}', the first at {detail}, have a pattern or gradient fill, or a solid fill of no colour, which is not carried; they open with no Fill.",
            NotCarriedKind.DiagonalBorders => $"Cells of '{sheet}', the first at {detail}, have diagonal borders, which are not carried; their four sides are.",
            NotCarriedKind.NumberFormat => $"'{sheet}' has cells in the Number Format '{detail}', which ExSheet does not read; they open in General, marked.",
            _ => $"'{sheet}' holds <{detail}>, which is not carried.",
        };
    }
}
