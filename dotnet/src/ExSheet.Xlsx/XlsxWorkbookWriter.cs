using System.Globalization;
using System.Text.RegularExpressions;
using ExGrid.Data.Xlsx;
using ExSheet.Engine;

namespace ExSheet.Xlsx;

/// <summary>
/// Writes a Workbook as it stands to an <c>.xlsx</c> (ADR-0330 §6): every Sheet, in order, as a worksheet of its name, the
/// Sheet shown shown; every constant; every Formula with the Value it shows, Excel's stored prefixes put back; the cells an
/// array spills into with their Values; the Cell Formats at cell, row and column level and the column widths in Excel's
/// unit. Each Linked Table is written after the Sheets as an Excel Table of its name, on a worksheet of its name, holding
/// its rows as they stand, so that a Formula that reads it (<c>Positions[PV]</c>) reads it in Excel too. The workbook is
/// marked to be calculated in full when Excel opens it, and a program that does not calculate reads the Values the user saw,
/// <c>RAND()</c>'s included. What cannot be written faithfully is refused by name, and nothing reaches the stream.
/// </summary>
/// <remarks>
/// <para>
/// Every Formula is written as a dynamic array (<c>t="array"</c>, marked by the workbook's cell metadata as Excel 365 marks
/// one), over the cells it spills into or its own cell alone. The engine computes every Formula as Excel 365 does
/// (ADR-0125), and a Formula written plainly is read by Excel as one of an earlier version, where a range an operator or a
/// function's argument takes is implicitly intersected (<c>=SUM(A1:A3*2)</c> would read as <c>=SUM(@A1:A3*2)</c>) and its
/// Value would change. A Formula with <c>@</c> that Excel shows so without one written is stored without it, plainly, as
/// Excel stores it (ADR-0834).
/// </para>
/// <para>
/// Text is written into the shared strings, as Excel writes it; a Formula's text result is written in its cell
/// (<c>t="str"</c>). Fonts are the workbook's own, Calibri 11, and colours their RGB values (ADR-0330 §8).
/// </para>
/// <para>
/// A Linked Table's worksheet is written for Excel, and is not read back as a Linked Table (ADR-0330 §6, X1): opened again by
/// <see cref="XlsxWorkbookReader"/>, it is a worksheet that holds the table's cells as a Sheet Table, which the Formulas
/// that read it read (ADR-0833). Its header, at A1, holds the columns' names, and its rows follow.
/// </para>
/// </remarks>
public static partial class XlsxWorkbookWriter
{
    /// <summary>The longest Formula Excel holds, in characters, without its <c>=</c>.</summary>
    public const int MaxFormulaLength = 8_192;

    /// <summary>The longest text a cell of Excel holds, in characters.</summary>
    public const int MaxTextLength = 32_767;

    /// <summary>The most rows a Linked Table written as an Excel Table holds: a worksheet's 1,048,576, less its header's.</summary>
    public const int MaxLinkedTableRows = XlsxCellReference.MaxRows - 1;

    /// <summary>
    /// Writes <paramref name="workbook"/> as it stands into <paramref name="stream"/> as an <c>.xlsx</c>, or refuses it by name
    /// (<see cref="XlsxSaveException"/>) with nothing written to the stream.
    /// </summary>
    /// <param name="workbook">
    /// The Workbook. Its snapshot is taken before this method first yields — every Sheet's document, every Value it shows,
    /// its spills and each Linked Table's rows — and the file is built from that snapshot while yielding (ADR-0330 §9): the
    /// file is the Workbook as it stood when the call was made, and the Workbook may change once the returned task is under
    /// way. The package is held in memory, compressed, until it is built, and then handed to the stream asynchronously.
    /// </param>
    /// <param name="stream">Where the file goes; it need not seek, and is left open.</param>
    /// <param name="options">What the write may produce, and how it paces itself; null for the defaults.</param>
    /// <param name="cancellationToken">
    /// Cancels the write, between slices while the file is built, and while it is handed to the stream. Cancelled while it is
    /// built, nothing reaches the stream.
    /// </param>
    /// <exception cref="XlsxSaveException">The Workbook is refused, and nothing was written.</exception>
    /// <exception cref="OperationCanceledException">The write was cancelled.</exception>
    public static async ValueTask WriteAsync(Workbook workbook, Stream stream, XlsxSaveOptions? options = null, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(workbook);
        ArgumentNullException.ThrowIfNull(stream);
        cancellationToken.ThrowIfCancellationRequested();
        options ??= new XlsxSaveOptions();
        if (options.MaxUncompressedBytes is < 1 or > XlsxReadOptions.DefaultMaxUncompressedBytes)
        {
            throw new ArgumentOutOfRangeException(nameof(options), options.MaxUncompressedBytes,
                string.Create(CultureInfo.InvariantCulture, $"MaxUncompressedBytes is 1 to {XlsxReadOptions.DefaultMaxUncompressedBytes:N0}."));
        }

        // Everything the file says is taken here, synchronously, before the write first yields; the rest reads only this.
        var snapshot = Snapshot.Of(workbook);
        var pacer = new SavePacer(options, cancellationToken);
        XlsxWriter writer;
        try
        {
            writer = await BuildAsync(snapshot, stream, options, pacer).ConfigureAwait(false);
        }
        catch (XlsxException e) when (e.Reason == XlsxRefusal.TooLarge)
        {
            throw TooLarge(e, options);
        }
        await using (writer.ConfigureAwait(false))
        {
            // The parts written last are written here, before anything is handed to the stream.
            try
            {
                await writer.CompleteAsync(cancellationToken).ConfigureAwait(false);
            }
            catch (XlsxException e) when (e.Reason == XlsxRefusal.TooLarge)
            {
                throw TooLarge(e, options);
            }
        }
    }

    private static XlsxSaveException TooLarge(XlsxException e, XlsxSaveOptions options) =>
        new(XlsxSaveRefusal.TooLarge, string.Create(CultureInfo.InvariantCulture,
            $"The workbook would hold more than the {options.MaxUncompressedBytes:N0} uncompressed bytes a file is written with, and read with by default; the part '{e.Part}' went past it."),
            e.Sheet);

    /// <summary>
    /// The Workbook as it stood when the write was called: all the write reads, taken synchronously, in time that grows with
    /// the cells holding a Value and not with what the file writes for them.
    /// </summary>
    private sealed record Snapshot(
        CultureInfo Culture, NormalFont NormalFont, int Shown, IReadOnlyList<SheetSnapshot> Sheets, Dictionary<string, string> SheetNames,
        IReadOnlyList<(LinkedTable Table, IReadOnlyList<IReadOnlyList<Value?>>? Columns)> Tables,
        IReadOnlyList<DefinedName> Names)
    {
        public static Snapshot Of(Workbook workbook)
        {
            var document = workbook.ToDocument();
            var sheets = new List<SheetSnapshot>(workbook.Sheets.Count);
            var names = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (var i = 0; i < workbook.Sheets.Count; i++)
            {
                var sheet = workbook.Sheets[i];
                var values = new Dictionary<CellAddress, Value>();
                var spilledFrom = new Dictionary<CellAddress, CellAddress>();
                foreach (var at in sheet.ValueAddresses)
                {
                    if (sheet.GetValue(at) is { } value) values[at] = value;
                    if (sheet.SpilledFrom(at) is { } anchor) spilledFrom[at] = anchor;
                }
                sheets.Add(new SheetSnapshot(sheet.Name, document.Sheets[i], values, spilledFrom));
                names.TryAdd(sheet.Name, sheet.Name);
            }
            // A table's rows are read-only, and replaced whole by a later snapshot: holding the reference holds them as they are.
            var tables = workbook.LinkedTables.Select(t => (t, t.IsWaiting ? null : workbook.LinkedTableColumns(t.Name))).ToList();
            return new Snapshot(workbook.Culture, workbook.NormalFont, IndexOf(workbook, workbook.Shown), sheets, names, tables, document.Names);
        }
    }

    /// <summary>A Sheet as it stood: its document, the Value of every cell holding one, and the Anchor each spilled cell spills from.</summary>
    private sealed record SheetSnapshot(string Name, SheetDocument Document, Dictionary<CellAddress, Value> Values, Dictionary<CellAddress, CellAddress> SpilledFrom)
    {
        public Value? ValueAt(CellAddress at) => Values.TryGetValue(at, out var value) ? value : null;
    }

    /// <summary>One cell element a Sheet writes of its own: an Entry, a spilled Value, or a format.</summary>
    private readonly record struct Recorded(CellAddress At, Entry? Entry, int Style);

    private sealed record Planned(SheetSnapshot Sheet, SheetFormatPlan Plan, List<(CellAddress At, Entry? Entry, FormatParts Own)> Cells);

    /// <summary>A Linked Table to write as an Excel Table: its declaration, and its snapshot column by column.</summary>
    private sealed record PlannedTable(LinkedTable Table, IReadOnlyList<IReadOnlyList<Value?>> Columns);

    /// <summary>
    /// The snapshot written into a package held in memory, every part but those written on completion: first every element
    /// counted against the limit, then written, yielding between slices.
    /// </summary>
    private static async ValueTask<XlsxWriter> BuildAsync(Snapshot snapshot, Stream stream, XlsxSaveOptions options, SavePacer pacer)
    {
        pacer.Sheets = snapshot.Sheets.Count + snapshot.Tables.Count;
        var tables = await TablesAsync(snapshot, pacer).ConfigureAwait(false);
        var planned = new List<Planned>(snapshot.Sheets.Count);
        long cells = 0;
        foreach (var sheet in snapshot.Sheets)
        {
            if (!Carries(sheet.Name, inName: true))
            {
                throw new XlsxSaveException(XlsxSaveRefusal.Text,
                    "The Sheet's name holds a character a file cannot carry in a worksheet's name: a control character below U+0020, U+FFFE or U+FFFF, or half of a surrogate pair.", sheet.Name);
            }
            var own = Own(sheet);
            var plan = SheetFormatPlan.For(sheet.Document);
            var crossings = plan.Crossings(own.Select(c => c.At));
            var rows = plan.FormattedRows;
            cells += own.Count + crossings + rows;
            if (cells > options.MaxCells)
            {
                throw new XlsxSaveException(XlsxSaveRefusal.TooManyCells, string.Create(CultureInfo.InvariantCulture,
                    $"The workbook would write more than the {options.MaxCells:N0} elements it may (XlsxSaveOptions.MaxCells, which counts the cells written and each row a row format writes; by default the cells a file is read with): this Sheet writes {own.Count:N0} cells of its own, {crossings:N0} where its formatted rows cross its formatted columns, and {rows:N0} rows its row formats write."),
                    sheet.Name);
            }
            planned.Add(new Planned(sheet, plan, own));
            await pacer.CheckpointAsync().ConfigureAwait(false);
        }
        foreach (var (table, columns) in tables)
        {
            cells += table.Columns.Count + columns.Sum(c => (long)c.Count(v => v is not null));
            if (cells > options.MaxCells)
            {
                throw new XlsxSaveException(XlsxSaveRefusal.TooManyCells, string.Create(CultureInfo.InvariantCulture,
                    $"The workbook would write more than the {options.MaxCells:N0} elements it may (XlsxSaveOptions.MaxCells, which counts the cells written and each row a row format writes; by default the cells a file is read with): the Linked Table '{table.Name}' writes {table.RowCount:N0} rows of {table.Columns.Count:N0} columns under its header."),
                    table.Name);
            }
        }

        var styles = new StyleTable(snapshot.Culture, snapshot.NormalFont);
        var sheets = new List<(SheetSnapshot Sheet, SheetFormatPlan Plan, List<Recorded> Cells, Dictionary<CellAddress, CellAddress> Spills)>(planned.Count);
        foreach (var (sheet, plan, own) in planned)
        {
            plan.Build(styles);
            var recorded = new List<Recorded>(own.Count);
            foreach (var (at, entry, parts) in own)
            {
                recorded.Add(new Recorded(at, entry, plan.Style(styles, parts, at)));
                await pacer.StepAsync(0).ConfigureAwait(false);
            }
            sheets.Add((sheet, plan, recorded, Spills(sheet)));
        }

        var layouts = tables.ConvertAll(t => LinkedTableLayout.Of(t.Table, t.Columns, options.LinkedTableFormat, styles, snapshot.Culture));
        pacer.Total = cells;
        pacer.Sheet = 0;
        var declared = snapshot.Tables.ToDictionary(t => t.Table.Name, t => t.Table.Columns, StringComparer.OrdinalIgnoreCase);
        var sheetTables = snapshot.Sheets.SelectMany(s => s.Document.Tables).ToDictionary(t => t.Name, StringComparer.OrdinalIgnoreCase);
        var written = new WrittenTables(declared.GetValueOrDefault, sheetTables.GetValueOrDefault, NameReading(snapshot.Names),
            name => snapshot.Names.Any(n => n.Name.Equals(name, StringComparison.OrdinalIgnoreCase)) || sheetTables.ContainsKey(name) || declared.ContainsKey(name),
            options.UnreadFormulas == XlsxUnreadFormulas.Values);
        var writer = XlsxWriter.Create(stream, new XlsxWriteOptions
        {
            Styles = styles.Build(),
            DefinedNames = [.. snapshot.Names.Select(name => Named(name, snapshot, written))],
            ActiveSheet = snapshot.Shown,
            FullCalculationOnLoad = true,
            MaxUncompressedBytes = options.MaxUncompressedBytes,
        });
        var commentIds = new AnnotationFile.IdsGiven();
        try
        {
            foreach (var (sheet, plan, recorded, spills) in sheets)
            {
                var document = sheet.Document;
                var frozen = document.FrozenRows > 0 || document.FrozenColumns > 0 ? new XlsxFrozenPanes(document.FrozenRows, document.FrozenColumns) : null;
                // The rows an AutoFilter leaves out are written hidden, as Excel writes them (ADR-0733 §1).
                var hidden = AutoFilterFile.HiddenInFile(document.HiddenRows, document.FilteredRows);
                // A hidden Sheet is written hidden, and a tab's colour as its RGB (ADR-0735 §1).
                var visibility = document.IsHidden ? XlsxSheetVisibility.Hidden : XlsxSheetVisibility.Visible;
                XlsxRowRun[] runs = [.. hidden.Runs.Select(run => new XlsxRowRun(run.First, run.Last))];
                XlsxColor? tab = document.TabColour is { } colour
                    ? new XlsxColor(XlsxColorKind.Rgb, 0xFF000000 | uint.Parse(colour.AsSpan(1), NumberStyles.HexNumber, CultureInfo.InvariantCulture))
                    : null;
                // A row in a group keeps its level, and a collapsed group its mark (ADR-0820 §2).
                var outline = new XlsxOutline(
                    [.. OutlineFile.MarksInFile(document.RowOutline, hidden).Runs.Select(run => new XlsxOutlineRun(run.First, run.Last, run.Level, run.Collapsed))],
                    document.RowOutline.SummaryBefore, document.ColumnOutline.SummaryBefore);
                // The heights set by hand; a row with none is Excel's to fit as it opens the file (ADR-0873 §6).
                XlsxRowHeightRun[] heights = [.. document.RowHeights.Runs.Select(run => new XlsxRowHeightRun(run.First, run.Last, run.Height))];
                var added = writer.AddSheet(sheet.Name, new XlsxSheetOptions
                {
                    Columns = plan.Columns, Visibility = visibility, Frozen = frozen, HiddenRows = runs, RowHeights = heights, TabColor = tab, Outline = outline,
                });
                if (sheet.Document.IsProtected) added.Protect();
                foreach (var table in SheetTables(sheet, snapshot, spills, written)) added.AddTable(table);
                if (document.AutoFilter is { } autoFilter && !document.Tables.Any(t => FileTables.IsFilterOf(autoFilter, t))) added.AutoFilter(AutoFilterFile.ToFile(autoFilter, snapshot.Culture));
                if (!document.MergedCells.IsEmpty) added.MergeCells(MergedCellsFile.ToFile(document.MergedCells));
                await WriteSheetAsync(added, sheet, snapshot, plan, recorded, spills, written, pacer).ConfigureAwait(false);
                (string Text, bool NamesSheet) OfRule(string formula, CellAddress corner) =>
                    (Stored(RuleParts.FormulaEntry(formula), snapshot, written, "The Formula", sheet.Name, corner.ToString(), out var namesSheet), namesSheet);
                foreach (var rule in ConditionalFormatFile.ToFile(document.ConditionalFormats, snapshot.Culture, OfRule))
                {
                    added.AddConditionalFormat(rule);
                }
                foreach (var validation in DataValidationFile.ToFile(document.DataValidations, sheet.Name, OfRule))
                {
                    added.AddDataValidation(validation);
                }
                AnnotationFile.Write(document.Annotations, sheet.Name, commentIds, added);
                pacer.Sheet++;
            }
            foreach (var (table, layout) in tables.Zip(layouts))
            {
                await WriteTableAsync(writer, table, layout, pacer).ConfigureAwait(false);
                pacer.Sheet++;
            }
            pacer.Sheet = Math.Max(0, pacer.Sheets - 1);
            pacer.Report();
            return writer;
        }
        catch
        {
            await writer.DisposeAsync().ConfigureAwait(false);
            throw;
        }
    }

    /// <summary>
    /// Each Linked Table with its snapshot, in the order they were declared, or the refusal of the first that cannot be written
    /// as an Excel Table on a worksheet of its name (ADR-0330 §6).
    /// </summary>
    private static async ValueTask<List<PlannedTable>> TablesAsync(Snapshot snapshot, SavePacer pacer)
    {
        var tables = new List<PlannedTable>(snapshot.Tables.Count);
        foreach (var (table, held) in snapshot.Tables)
        {
            var name = table.Name;
            if (table.IsWaiting || held is not { } columns)
            {
                throw new XlsxSaveException(XlsxSaveRefusal.LinkedTable,
                    $"The Linked Table '{name}' has not answered: it holds no rows yet, or its last snapshot was refused, and every Formula that reads it shows #GETTING_DATA. Its rows are written as they stand, and it has none to write.", name);
            }
            if (snapshot.SheetNames.TryGetValue(name, out var sheet))
            {
                throw new XlsxSaveException(XlsxSaveRefusal.LinkedTable,
                    $"The Linked Table '{name}' is written on a worksheet of its name, and the Sheet '{sheet}' already has it.", name);
            }
            if (!XlsxTable.IsValidName(name))
            {
                // The engine takes some names Excel gives no Table, such as A01, which a file reads as the cell A1.
                throw new XlsxSaveException(XlsxSaveRefusal.LinkedTable,
                    $"The Linked Table '{name}' is written as an Excel Table of its name, and Excel gives a Table no such name: it reads as a cell's address, or holds a character a Table's name does not.", name);
            }
            if (!Sheet.IsValidName(name, out var why))
            {
                throw new XlsxSaveException(XlsxSaveRefusal.LinkedTable,
                    $"The Linked Table '{name}' is written on a worksheet of its name, and a worksheet cannot have it: {why}", name);
            }
            if (table.Columns.Count > XlsxCellReference.MaxColumns)
            {
                throw new XlsxSaveException(XlsxSaveRefusal.LinkedTable, string.Create(CultureInfo.InvariantCulture,
                    $"The Linked Table '{name}' has {table.Columns.Count:N0} columns, and a worksheet of Excel holds {XlsxCellReference.MaxColumns:N0}."), name);
            }
            if (table.RowCount == 0)
            {
                // ROWS(Positions[PV]) is 0 in ExSheet, and 1 in Excel, which holds a table of no rows as one empty row.
                throw new XlsxSaveException(XlsxSaveRefusal.LinkedTable,
                    $"The Linked Table '{name}' holds no rows, and an Excel Table holds at least one: written with one empty row, its Formulas would answer otherwise in Excel (ROWS gives 1, COUNTBLANK 1, the column itself 0 where ExSheet shows #VALUE!).", name);
            }
            if (table.RowCount > MaxLinkedTableRows)
            {
                throw new XlsxSaveException(XlsxSaveRefusal.LinkedTable, string.Create(CultureInfo.InvariantCulture,
                    $"The Linked Table '{name}' holds {table.RowCount:N0} rows, and a worksheet of Excel holds {XlsxCellReference.MaxRows:N0}, its header's included."), name);
            }
            for (var c = 0; c < columns.Count; c++)
            {
                CheckTableText(name, table.Columns[c], 0, c, "as a column's name");
                for (var r = 0; r < columns[c].Count; r++)
                {
                    if (columns[c][r] is { Kind: ValueKind.Text } value)
                        CheckTableText(name, value.Text, r + 1, c, string.Create(CultureInfo.InvariantCulture, $"in its column '{table.Columns[c]}', row {r + 1:N0},"));
                    await pacer.StepAsync(0).ConfigureAwait(false);
                }
            }
            tables.Add(new PlannedTable(table, columns));
        }
        return tables;
    }

    /// <summary>Refuses text of a Linked Table that a cell of Excel cannot hold: longer than 32,767 characters, or holding half of a surrogate pair.</summary>
    /// <param name="table">The table's name, which its worksheet has.</param>
    /// <param name="text">The text.</param>
    /// <param name="row">The worksheet's row it is written in, from zero: the header's is 0.</param>
    /// <param name="column">The worksheet's column it is written in, from zero.</param>
    /// <param name="at">Where the table holds it, in words.</param>
    private static void CheckTableText(string table, string text, int row, int column, string at)
    {
        var cell = XlsxCellReference.Format(row, column);
        if (text.Length > MaxTextLength)
        {
            throw new XlsxSaveException(XlsxSaveRefusal.Text, string.Create(CultureInfo.InvariantCulture,
                $"The Linked Table '{table}' holds, {at} text {text.Length:N0} characters long, and a cell of Excel holds at most {MaxTextLength:N0}."), table, cell);
        }
        if (!Carries(text, inName: false))
            throw new XlsxSaveException(XlsxSaveRefusal.Text, $"The Linked Table '{table}' holds, {at} text with half of a surrogate pair, which a file cannot carry.", table, cell);
    }

    /// <summary>The tables the Workbook's Formulas read, without regard to case.</summary>
    /// <param name="ColumnsOf">The columns of the Linked Table of a name; null for none.</param>
    /// <param name="SheetTable">The Sheet Table of a name; null for none.</param>
    /// <param name="StandsFor">What a Defined Name read from a Sheet, the last argument, stands for: that Sheet's own before the Workbook's, or that of the Sheet written before it.</param>
    /// <param name="HoldsName">Whether the file holds a defined name, or an Excel Table, of this name.</param>
    /// <param name="UnreadAsValues">Whether an Unread Cell whose Formula the file cannot hold is written as the Value it shows (<see cref="XlsxSaveOptions.UnreadFormulas"/>).</param>
    private sealed record WrittenTables(Func<string, IReadOnlyList<string>?> ColumnsOf, Func<string, SheetTable?> SheetTable, Func<string, string?, string, Entry?> StandsFor,
        Func<string, bool> HoldsName, bool UnreadAsValues);

    private static Func<string, string?, string, Entry?> NameReading(IReadOnlyList<DefinedName> names)
    {
        // A name's key: its Sheet's and its own, ! between them, which no name holds.
        static string Key(string name, string? sheet) => $"{sheet}!{name}";
        var byName = names.ToDictionary(n => Key(n.Name, n.Sheet), n => Entry.Parse(n.RefersTo, CultureInfo.InvariantCulture), StringComparer.OrdinalIgnoreCase);
        return (name, written, sheet) => byName.GetValueOrDefault(Key(name, written ?? sheet)) ?? byName.GetValueOrDefault(Key(name, null));
    }

    /// <summary>The longest name Excel gives a Table's column, a cell's text of a Table's header.</summary>
    private const int MaxColumnName = 255;

    /// <summary>
    /// A Sheet's tables as the file holds them (ADR-0833), or the refusal of the first that cannot be: each with its style,
    /// what its totals row holds, the Formula each column is calculated by and, where it is over the table, the Sheet's
    /// AutoFilter.
    /// </summary>
    private static List<XlsxTable> SheetTables(SheetSnapshot sheet, Snapshot snapshot, Dictionary<CellAddress, CellAddress> spills, WrittenTables tables)
    {
        var written = new List<XlsxTable>(sheet.Document.Tables.Count);
        if (sheet.Document.Tables.Count == 0) return written;
        var filter = sheet.Document.AutoFilter;
        var entries = sheet.Document.Cells.Where(c => c.Entry is not null).ToDictionary(c => c.Address, c => c.Entry!);
        foreach (var table in sheet.Document.Tables)
        {
            var range = table.Range;
            if (!XlsxTable.IsValidName(table.Name))
            {
                throw new XlsxSaveException(XlsxSaveRefusal.SheetTable,
                    $"Excel gives a Table no name such as '{table.Name}': it reads as a cell's address, or holds a character a Table's name does not.", sheet.Name);
            }
            if (table.Columns.Any(c => c.Length > MaxColumnName))
            {
                throw new XlsxSaveException(XlsxSaveRefusal.SheetTable, string.Create(CultureInfo.InvariantCulture,
                    $"The table '{table.Name}' has a column whose name is longer than the {MaxColumnName} characters Excel gives one."), sheet.Name);
            }
            var filters = filter is not null && FileTables.IsFilterOf(filter, table);
            if (filter is not null && !filters && FileTables.ShareCells(filter.Range, range))
            {
                throw new XlsxSaveException(XlsxSaveRefusal.SheetTable,
                    $"The Sheet's AutoFilter, over {filter.Range}, covers cells of the table '{table.Name}' ({range}), and Excel filters a Table over its header and its data alone.", sheet.Name);
            }
            string TextOf(CellAddress at, Entry entry) => Stored(entry, snapshot, tables, "The Formula", sheet.Name, at.ToString(), out _);
            var firstData = range.First.Row + (table.HasHeaders ? 1 : 0);
            var lastData = range.Last.Row - (table.HasTotals ? 1 : 0);
            var calculated = table.Columns.Select((_, i) =>
            {
                var at = new CellAddress(firstData, range.First.Column + i);
                // One Formula in every row and the same text in each is what the file can say once: a relative Reference is not.
                if (entries.GetValueOrDefault(at) is not { IsFormula: true, Unread: null } entry || !entry.MovedBy(1, 1).Equals(entry)) return null;
                for (var row = firstData + 1; row <= lastData; row++)
                {
                    if (!entry.Equals(entries.GetValueOrDefault(new CellAddress(row, at.Column)))) return null;
                }
                if (entry.WithoutImplicitIntersection((name, on) => tables.StandsFor(name, on, sheet.Name)) is { } plain) return new XlsxTableFormula(TextOf(at, plain), false);
                return new XlsxTableFormula(TextOf(at, entry),
                    !entry.TableReferences.All(r => r.IsOwnRow && r.Columns.Count == 1) || entry.UnboundNames.Count > 0 || spills.ContainsKey(at));
            }).ToList();
            var totals = !table.HasTotals ? null : table.Columns.Select((column, i) =>
            {
                var at = new CellAddress(range.Last.Row, range.First.Column + i);
                return entries.GetValueOrDefault(at) is { Unread: null } entry ? TotalOf(entry, table.Name, column, () => TextOf(at, entry)) : null;
            }).ToList();
            written.Add(new XlsxTable(table.Name, range.First.Row, range.First.Column, table.Columns, lastData - firstData + 1)
            {
                HasHeaders = table.HasHeaders, AutoFilter = filters,
                Style = table.Style is { } s ? new XlsxTableStyle(s.Name, s.FirstColumn, s.LastColumn, s.RowStripes, s.ColumnStripes) : null,
                Calculated = calculated.Exists(c => c is not null) ? calculated : null, Totals = totals,
                FilterColumns = filters ? AutoFilterFile.ToFile(filter!, snapshot.Culture).Columns : [],
            });
        }
        return written;
    }

    /// <summary>What a cell of a table's totals row holds, as the table says it: a text, one of Excel's own <c>SUBTOTAL</c>s over its column, or any other Formula.</summary>
    private static XlsxTableTotal TotalOf(Entry entry, string table, string column, Func<string> stored)
    {
        if (entry.Constant is { } constant)
        {
            return constant.Kind switch
            {
                ValueKind.Text => new XlsxTableTotal.Label(constant.Text),
                ValueKind.Number => new XlsxTableTotal.Formula(constant.Number.ToString("R", CultureInfo.InvariantCulture)),
                _ => new XlsxTableTotal.Formula(constant.ToString()),
            };
        }
        var text = stored();
        if (ListedTotal().Match(text) is { Success: true } total && TotalFunction(total.Groups[1].Value) is { } function
            && entry.TableReferences is [{ IsColumnAlone: true } reads] && reads.Table == total.Groups[2].Value
            && string.Equals(reads.Table, table, StringComparison.OrdinalIgnoreCase) && reads.Columns.All(c => string.Equals(c, column, StringComparison.OrdinalIgnoreCase)))
        {
            return new XlsxTableTotal.Function(function);
        }
        return new XlsxTableTotal.Formula(text);
    }

    [GeneratedRegex(@"^SUBTOTAL\((1[01][0-9]),([^[(),]+)\[.*\]\)\z", RegexOptions.IgnoreCase | RegexOptions.Singleline | RegexOptions.CultureInvariant)]
    private static partial Regex ListedTotal();

    /// <summary>What Excel lists for a table's totals row, by the number <c>SUBTOTAL</c> knows it by.</summary>
    private static XlsxTotalFunction? TotalFunction(string number) => number switch
    {
        "101" => XlsxTotalFunction.Average,
        "102" => XlsxTotalFunction.CountNums,
        "103" => XlsxTotalFunction.Count,
        "104" => XlsxTotalFunction.Max,
        "105" => XlsxTotalFunction.Min,
        "107" => XlsxTotalFunction.StdDev,
        "109" => XlsxTotalFunction.Sum,
        "110" => XlsxTotalFunction.Var,
        _ => null,
    };

    /// <summary>A Linked Table's worksheet: its header at A1, each column's name, and its rows below as they stand, as an Excel Table of its name.</summary>
    private static async ValueTask WriteTableAsync(XlsxWriter writer, PlannedTable planned, LinkedTableLayout layout, SavePacer pacer)
    {
        var (table, columns) = planned;
        var sheet = writer.AddSheet(table.Name, layout.Columns);
        sheet.AddTable(new XlsxTable(table.Name, 0, 0, table.Columns, table.RowCount));
        for (var c = 0; c < table.Columns.Count; c++)
        {
            sheet.Write(new XlsxCell(0, c, XlsxCellType.SharedString, null) { Text = table.Columns[c] });
            await pacer.StepAsync().ConfigureAwait(false);
        }
        for (var r = 0; r < table.RowCount; r++)
        {
            for (var c = 0; c < columns.Count; c++)
            {
                if (columns[c][r] is not { } value) continue;
                var cell = new XlsxCell(r + 1, c, XlsxCellType.Number, null);
                sheet.Write(value.Kind switch
                {
                    ValueKind.Number => cell with { StyleIndex = layout.Styles[c], Value = value.Number.ToString("R", CultureInfo.InvariantCulture) },
                    ValueKind.Text => cell with { Type = XlsxCellType.SharedString, Text = value.Text },
                    ValueKind.Boolean => cell with { Type = XlsxCellType.Boolean, Value = value.Boolean ? "1" : "0" },
                    _ => cell with { Type = XlsxCellType.Error, Value = value.ToString() },
                });
                await pacer.StepAsync().ConfigureAwait(false);
            }
        }
    }

    private static int IndexOf(Workbook workbook, Sheet sheet)
    {
        for (var i = 0; i < workbook.Sheets.Count; i++)
        {
            if (ReferenceEquals(workbook.Sheets[i], sheet)) return i;
        }
        return 0;
    }

    /// <summary>
    /// The cells a Sheet writes of its own, in the sheet's order: each the document records (an Entry, or a format of its own),
    /// and each an array spills into.
    /// </summary>
    private static List<(CellAddress At, Entry? Entry, FormatParts Own)> Own(SheetSnapshot sheet)
    {
        var cells = new Dictionary<CellAddress, (Entry? Entry, FormatParts Own)>(sheet.Document.Cells.Count);
        foreach (var cell in sheet.Document.Cells)
            cells[cell.Address] = (cell.Entry, new FormatParts(cell.NumberFormat, cell.Alignment, cell.Font, cell.Fill, cell.Borders, cell.Locked, cell.Placement));
        foreach (var at in sheet.SpilledFrom.Keys) cells.TryAdd(at, (null, default));
        var ordered = new List<(CellAddress, Entry?, FormatParts)>(cells.Count);
        foreach (var (at, (entry, own)) in cells.OrderBy(c => c.Key)) ordered.Add((at, entry, own));
        return ordered;
    }

    /// <summary>Each spilling Anchor, with the last cell of its Spill Range.</summary>
    private static Dictionary<CellAddress, CellAddress> Spills(SheetSnapshot sheet)
    {
        var spills = new Dictionary<CellAddress, CellAddress>();
        foreach (var (at, anchor) in sheet.SpilledFrom)
        {
            spills[anchor] = spills.TryGetValue(anchor, out var last)
                ? new CellAddress(Math.Max(last.Row, at.Row), Math.Max(last.Column, at.Column))
                : at;
        }
        return spills;
    }

    /// <summary>A Sheet's rows, in order: each formatted row with its format, and every cell element in it, its own and its crossings'.</summary>
    private static async ValueTask WriteSheetAsync(
        XlsxSheetWriter writer, SheetSnapshot sheet, Snapshot snapshot, SheetFormatPlan plan, List<Recorded> cells,
        Dictionary<CellAddress, CellAddress> spills, WrittenTables tables, SavePacer pacer)
    {
        var runs = plan.Rows;
        var run = 0;
        var runRow = runs.Count > 0 ? runs[0].First : int.MaxValue;
        var next = 0;
        while (next < cells.Count || run < runs.Count)
        {
            var cellRow = next < cells.Count ? cells[next].At.Row : int.MaxValue;
            var row = Math.Min(cellRow, runRow);
            var end = next;
            while (end < cells.Count && cells[end].At.Row == row) end++;
            if (row == runRow)
            {
                var formatted = runs[run];
                writer.WriteRow(new XlsxRow(row, formatted.Style));
                await pacer.StepAsync().ConfigureAwait(false);
                var at = next;
                foreach (var crossing in formatted.Crossings)
                {
                    for (var column = crossing.First; column <= crossing.Last; column++)
                    {
                        while (at < end && cells[at].At.Column < column)
                        {
                            WriteCell(writer, sheet, snapshot, cells[at++], spills, tables);
                            await pacer.StepAsync().ConfigureAwait(false);
                        }
                        if (at < end && cells[at].At.Column == column) continue;
                        writer.Write(new XlsxCell(row, column, XlsxCellType.Number, null, StyleIndex: crossing.Style));
                        await pacer.StepAsync().ConfigureAwait(false);
                    }
                }
                while (at < end)
                {
                    WriteCell(writer, sheet, snapshot, cells[at++], spills, tables);
                    await pacer.StepAsync().ConfigureAwait(false);
                }
                runRow++;
                if (runRow > formatted.Last)
                {
                    run++;
                    runRow = run < runs.Count ? runs[run].First : int.MaxValue;
                }
            }
            else
            {
                for (var at = next; at < end; at++)
                {
                    WriteCell(writer, sheet, snapshot, cells[at], spills, tables);
                    await pacer.StepAsync().ConfigureAwait(false);
                }
            }
            next = end;
        }
    }

    /// <summary>One cell of the Sheet's own: its constant, or its Formula with the Value it shows, or a spilled Value, or its format alone.</summary>
    private static void WriteCell(
        XlsxSheetWriter writer, SheetSnapshot sheet, Snapshot snapshot, Recorded cell, Dictionary<CellAddress, CellAddress> spills,
        WrittenTables tables)
    {
        var at = cell.At;
        var empty = new XlsxCell(at.Row, at.Column, XlsxCellType.Number, null, StyleIndex: cell.Style);
        if (cell.Entry is { Constant: { } constant })
        {
            writer.Write(constant.Kind == ValueKind.Text ? Shared(sheet, at, constant.Text, empty) : Valued(sheet, at, constant, empty, null));
            return;
        }
        var value = sheet.ValueAt(at);
        if (cell.Entry is { Unread: { } unread, Formula: { } text })
        {
            writer.Write(UnreadCell(sheet, at, unread, text, value, empty, tables));
            return;
        }
        if (cell.Entry is { Formula: { } formula } entry)
        {
            var plain = entry.WithoutImplicitIntersection((name, on) => tables.StandsFor(name, on, sheet.Name));
            // An array's first Value is an array formula of one cell, which versions of Excel before SINGLE read too (ADR-0836).
            var array = plain is null ? entry.AsArrayFormula((name, on) => tables.StandsFor(name, on, sheet.Name)) : null;
            var stored = Stored(plain ?? array ?? entry, snapshot, tables, "The Formula", sheet.Name, at.ToString(), out _);
            var range = spills.TryGetValue(at, out var last) ? $"{at}:{last}" : at.ToString();
            var written = plain is null ? new XlsxFormula(stored, XlsxFormulaKind.Array, range, IsDynamicArray: array is null) : new XlsxFormula(stored);
            writer.Write(value is { } v ? Valued(sheet, at, v, empty, formula) with { Formula = written } : empty with { Formula = written });
            return;
        }
        writer.Write(value is { } spilled ? Valued(sheet, at, spilled, empty, null) : empty);
    }

    /// <summary>
    /// A Formula's text as the file stores it, or its refusal by name, which says <paramref name="what"/> cannot be written: a
    /// cell's Formula, one of a Conditional Format or a Data Validation, said of the corner it is written for, or what a Defined
    /// Name stands for.
    /// </summary>
    private static string Stored(
        Entry entry, Snapshot snapshot, WrittenTables tables, string what, string? sheet, string? cell, out bool namesSheet)
    {
        var formula = entry.Formula!;
        if (formula.Length - 1 > MaxFormulaLength)
        {
            throw new XlsxSaveException(XlsxSaveRefusal.Formula, string.Create(CultureInfo.InvariantCulture,
                $"{what} is {formula.Length - 1:N0} characters long, and Excel holds at most {MaxFormulaLength:N0}."), sheet, cell);
        }
        if (!Carries(formula, inName: false))
        {
            throw new XlsxSaveException(XlsxSaveRefusal.Formula,
                $"{what} holds half of a surrogate pair, which a file cannot carry.", sheet, cell, formula);
        }
        foreach (var read in entry.TableReferences)
        {
            if (tables.SheetTable(read.Table) is { } table && read.Columns.FirstOrDefault(c => !table.Columns.Contains(c, StringComparer.OrdinalIgnoreCase)) is { } missing)
            {
                throw new XlsxSaveException(XlsxSaveRefusal.Formula,
                    $"{what} reads a column '{missing}' the table '{read.Table}' does not have, which ExSheet shows as #REF! and Excel would not read.", sheet, cell, formula);
            }
        }
        var stored = WrittenFormula.Write(entry, snapshot.SheetNames.ContainsKey, out var problem, out namesSheet, tables.ColumnsOf, name => tables.SheetTable(name)?.Name);
        switch (problem)
        {
            case WrittenFormulaProblem.BoundCall:
                throw new XlsxSaveException(XlsxSaveRefusal.Formula,
                    $"{what} calls a name a LET binds inside that name's own value, and how Excel stores such a call has not been seen.", sheet, cell, formula);
            case WrittenFormulaProblem.LongText:
                throw new XlsxSaveException(XlsxSaveRefusal.Formula, string.Create(CultureInfo.InvariantCulture,
                    $"{what} holds a text constant longer than the {WrittenFormula.MaxText} characters Excel takes in one."), sheet, cell, formula);
            case WrittenFormulaProblem.TooDeep:
                throw new XlsxSaveException(XlsxSaveRefusal.Formula, string.Create(CultureInfo.InvariantCulture,
                    $"{what} nests its calls deeper than the {WrittenFormula.MaxDepth} levels Excel takes."), sheet, cell, formula);
            case WrittenFormulaProblem.TooManyArguments:
                throw new XlsxSaveException(XlsxSaveRefusal.Formula, string.Create(CultureInfo.InvariantCulture,
                    $"{what} makes a call with more than the {WrittenFormula.MaxArguments} arguments Excel takes."), sheet, cell, formula);
            case WrittenFormulaProblem.MissingSheet:
                throw new XlsxSaveException(XlsxSaveRefusal.Formula,
                    $"{what} reads a Sheet the Workbook does not have, which Excel would read as another workbook's.", sheet, cell, formula);
            case WrittenFormulaProblem.StructuredReference:
                throw new XlsxSaveException(XlsxSaveRefusal.Formula,
                    $"{what} reads, by a structured reference, a Linked Table or a column the Workbook does not declare; the file would hold no Excel Table of it for Excel to read.", sheet, cell, formula);
            case WrittenFormulaProblem.ColumnName:
                throw new XlsxSaveException(XlsxSaveRefusal.Formula,
                    $"{what} reads a Linked Table's column whose name begins or ends with a space, which a structured reference in Excel does not keep, or holds @ or one of , : . \" {{ }} $ ^ & * + = - < > / or a tab or line break, whose form in a structured reference Excel has not been seen to write.", sheet, cell, formula);
            case WrittenFormulaProblem.TableName:
                throw new XlsxSaveException(XlsxSaveRefusal.Formula,
                    $"{what} reads a Linked Table's name as a name of its own, which ExSheet shows as #NAME? and Excel would read as the Excel Table written.", sheet, cell, formula);
            case WrittenFormulaProblem.Unreadable:
                throw new XlsxSaveException(XlsxSaveRefusal.Formula,
                    $"{what} cannot be written as Excel stores it: its names do not bind as the engine binds them.", sheet, cell, formula);
        }
        return stored;
    }

    /// <summary>A Defined Name as the file holds it, or its refusal by name (ADR-0832).</summary>
    private static XlsxDefinedName Named(DefinedName name, Snapshot snapshot, WrittenTables tables)
    {
        var entry = Entry.Parse(name.RefersTo, CultureInfo.InvariantCulture)!;
        var stored = StoredFormula.NameText(Stored(entry, snapshot, tables, $"The Defined Name '{name.Name}'", name.Sheet, null, out _));
        int? local = name.Sheet is null ? null : snapshot.Sheets.ToList().FindIndex(s => s.Name.Equals(name.Sheet, StringComparison.OrdinalIgnoreCase));
        return new XlsxDefinedName(name.Name, stored, local, name.IsHidden);
    }

    /// <summary>
    /// An Unread Cell (ADR-0835): its Formula as the file it came from spells it, entered as it was there, with the Value it
    /// shows; or where this file does not hold what the Formula reads, that Value alone, or the refusal.
    /// </summary>
    private static XlsxCell UnreadCell(SheetSnapshot sheet, CellAddress at, UnreadFormula unread, string formula, Value? value, XlsxCell empty, WrittenTables tables)
    {
        var (rows, columns) = (unread.Values.Count, unread.Values[0].Count);
        var (names, read, readsOtherWorkbook) = Entry.NamesInUnread(formula);
        var why = unread.Reason == UnreadReason.DataTable ? "is part of a What-If data table, whose input cells ExSheet does not keep"
            : readsOtherWorkbook ? "reads another workbook, and the file would hold no link to it"
            : names.FirstOrDefault(n => !tables.HoldsName(n)) is { } name ? $"reads '{name}', a defined name the Workbook does not have"
            : read.FirstOrDefault(t => !tables.HoldsName(t)) is { } table ? $"reads '{table}', an Excel Table the Workbook does not have"
            : unread.Entered == UnreadEntered.Array && rows * columns > 1 && value is { IsError: true, Error: ErrorValue.Spill } ? "fills cells that now hold something else"
            : null;
        var savedNone = unread.Values.Any(row => row.Any(v => v is null));
        if (why is null)
        {
            var range = rows * columns == 1 ? at.ToString() : $"{at}:{new CellAddress(at.Row + rows - 1, at.Column + columns - 1)}";
            var written = unread.Entered == UnreadEntered.Cell
                ? new XlsxFormula(formula[1..])
                : new XlsxFormula(formula[1..], XlsxFormulaKind.Array, range, IsDynamicArray: unread.Entered == UnreadEntered.DynamicArray);
            return (value is { } shown ? Valued(sheet, at, shown, empty, formula) : empty) with { Formula = written };
        }
        if (tables.UnreadAsValues && !savedNone && value is { } constant) return Valued(sheet, at, constant, empty, null);
        throw new XlsxSaveException(XlsxSaveRefusal.UnreadFormula,
            $"The Formula, which ExSheet keeps and does not compute, {why}.{(savedNone ? " The file saved no Value for it either." : " Asked to save unread Formulas as Values, the save writes the Value it shows in its place.")}",
            sheet.Name, at.ToString(), formula);
    }

    /// <summary>A cell holding <paramref name="value"/>: a number, a boolean or an Error Value in the cell, text in the cell as a Formula's result.</summary>
    private static XlsxCell Valued(SheetSnapshot sheet, CellAddress at, Value value, XlsxCell cell, string? formula)
    {
        switch (value.Kind)
        {
            case ValueKind.Number:
                return cell with { Value = value.Number.ToString("R", CultureInfo.InvariantCulture) };
            case ValueKind.Boolean:
                return cell with { Type = XlsxCellType.Boolean, Value = value.Boolean ? "1" : "0" };
            case ValueKind.Text:
                CheckText(sheet, at, value.Text, formula);
                return cell with { Type = XlsxCellType.FormulaString, Value = value.Text };
        }
        switch (value.Error)
        {
            case ErrorValue.Circ:
                throw new XlsxSaveException(XlsxSaveRefusal.CircularReference,
                    "The cell shows #CIRC!: it is part of a circular reference, or depends on one. A file holds no such Error Value, and Excel shows 0 there; no Value it can hold is the one shown.",
                    sheet.Name, at.ToString(), formula);
            case ErrorValue.GettingData:
                throw new XlsxSaveException(XlsxSaveRefusal.LinkedTable,
                    "The cell shows #GETTING_DATA: it waits on a Linked Table that has not answered.", sheet.Name, at.ToString(), formula);
        }
        return cell with { Type = XlsxCellType.Error, Value = value.ToString() };
    }

    private static XlsxCell Shared(SheetSnapshot sheet, CellAddress at, string text, XlsxCell cell)
    {
        CheckText(sheet, at, text, null);
        return cell with { Type = XlsxCellType.SharedString, Text = text };
    }

    /// <summary>
    /// Whether a file carries <paramref name="text"/>, as the file layer writes it: no half of a surrogate pair anywhere, and in
    /// a worksheet's name, which is written as it is, no control character below U+0020 and no U+FFFE or U+FFFF. Elsewhere the
    /// file layer escapes those (<c>_x0001_</c>).
    /// </summary>
    internal static bool Carries(string text, bool inName)
    {
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            if (char.IsHighSurrogate(c) && i + 1 < text.Length && char.IsLowSurrogate(text[i + 1]))
            {
                i++;
                continue;
            }
            if (char.IsSurrogate(c)) return false;
            if (inName && (c < 0x20 || c is '\uFFFE' or '\uFFFF')) return false;
        }
        return true;
    }

    private static void CheckText(SheetSnapshot sheet, CellAddress at, string text, string? formula)
    {
        if (text.Length > MaxTextLength)
        {
            throw new XlsxSaveException(XlsxSaveRefusal.Text, string.Create(CultureInfo.InvariantCulture,
                $"The cell's text is {text.Length:N0} characters long, and a cell of Excel holds at most {MaxTextLength:N0}."), sheet.Name, at.ToString(), formula);
        }
        for (var i = 0; i < text.Length; i++)
        {
            if (char.IsHighSurrogate(text[i]) && i + 1 < text.Length && char.IsLowSurrogate(text[i + 1]))
            {
                i++;
                continue;
            }
            if (char.IsSurrogate(text[i]))
                throw new XlsxSaveException(XlsxSaveRefusal.Text, "The cell's text holds half of a surrogate pair, which a file cannot carry.", sheet.Name, at.ToString(), formula);
        }
    }
}
