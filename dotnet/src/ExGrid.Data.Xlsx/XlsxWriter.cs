using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Xml;

namespace ExGrid.Data.Xlsx;

/// <summary>What a written workbook says of itself, beside its sheets.</summary>
public sealed class XlsxWriteOptions
{
    /// <summary>The styles the cells' <see cref="XlsxCell.StyleIndex"/> point into; <see cref="XlsxStyles.Default"/> when null.</summary>
    public XlsxStyles? Styles { get; init; }

    /// <summary>The index of the sheet the workbook shows when it opens.</summary>
    public int ActiveSheet { get; init; }

    /// <summary>Whether the workbook counts dates from 1904. The serials written are the caller's.</summary>
    public bool Date1904 { get; init; }

    /// <summary>
    /// Whether the workbook asks to be calculated in full when Excel opens it (<c>fullCalcOnLoad</c>): every Formula is
    /// written with its Value, and Excel computes them again (ADR-0330 §6).
    /// </summary>
    public bool FullCalculationOnLoad { get; init; }

    /// <summary>The defined names the workbook part writes.</summary>
    public IReadOnlyList<XlsxDefinedName>? DefinedNames { get; init; }

    /// <summary>
    /// The uncompressed bytes the package's parts may hold together. A write that would go past it is refused by name
    /// (<see cref="XlsxException"/>, <see cref="XlsxRefusal.TooLarge"/>), naming the part, and the sheet, it met; the package
    /// is then abandoned, and only what an earlier <see cref="XlsxSheetWriter.FlushAsync"/> handed over has reached the
    /// stream. The default is <see cref="XlsxReadOptions.DefaultMaxUncompressedBytes"/>, the most a file is read with by
    /// default, so that what is written opens again. The package waits in memory between hand-offs, so a writer that never
    /// flushes before <see cref="XlsxWriter.CompleteAsync"/> holds about this much, compressed, at most; it is 1 to
    /// <see cref="XlsxReadOptions.DefaultMaxUncompressedBytes"/>.
    /// </summary>
    public long MaxUncompressedBytes { get; init; } = XlsxReadOptions.DefaultMaxUncompressedBytes;
}

/// <summary>
/// Writes an <c>.xlsx</c> workbook as a stream (ADR-0330 §1): each worksheet's cells go into the package as they are
/// written, row by row, and the parts that need every sheet — the shared strings, the styles, the workbook part, the
/// relationships and the content types — at <see cref="CompleteAsync"/>. The package is assembled in memory a little at
/// a time and handed to the output stream asynchronously by <see cref="XlsxSheetWriter.FlushAsync"/> and
/// <see cref="CompleteAsync"/>, so a response body that refuses synchronous writes takes it.
/// </summary>
public sealed class XlsxWriter : IAsyncDisposable
{
    internal static readonly XmlWriterSettings Settings = new()
    {
        Encoding = new UTF8Encoding(encoderShouldEmitUTF8Identifier: false),
        CloseOutput = true,
    };

    private readonly Stream output;
    private readonly ForwardBuffer buffer = new();
    private readonly ZipArchive zip;
    private readonly XlsxWriteOptions options;
    private readonly XlsxStyles styles;
    private readonly List<(string Name, XlsxSheetVisibility Visibility)> sheets = [];
    private readonly Dictionary<string, int> sharedIndex = new(StringComparer.Ordinal);
    private readonly List<string> shared = [];
    private readonly List<(int Sheet, XlsxTable Table)> tables = [];
    private readonly List<SheetComments> comments = [];
    private readonly HashSet<string> commentIds = new(StringComparer.OrdinalIgnoreCase);
    private readonly List<(int Sheet, XlsxPivotTable Table)> pivots = [];
    private readonly SortedDictionary<int, XlsxAutoFilter> autoFilters = [];
    private readonly List<XlsxDifferentialFormat> differential = [];
    private readonly Dictionary<string, int> differentialAt = new(StringComparer.Ordinal);
    private readonly Dictionary<string, int> numberFormatIds = new(StringComparer.Ordinal);
    private int nextNumberFormat = StylesReader.FirstCustomNumberFormat;

    /// <summary>The defined name Excel gives an AutoFilter's range, local to its sheet and hidden.</summary>
    internal const string FilterDatabase = "_xlnm._FilterDatabase";
    private XlsxSheetWriter? current;
    private bool completed;
    private bool packageClosed;
    private long sharedReferences;

    private XlsxWriter(Stream output, XlsxWriteOptions options)
    {
        this.output = output;
        this.options = options;
        styles = options.Styles ?? XlsxStyles.Default;
        if (options.MaxUncompressedBytes is < 1 or > XlsxReadOptions.DefaultMaxUncompressedBytes)
            throw new ArgumentOutOfRangeException(nameof(options), options.MaxUncompressedBytes, $"MaxUncompressedBytes is 1 to {XlsxReadOptions.DefaultMaxUncompressedBytes:N0}.");
        Validate(styles);
        Validate(options.DefinedNames);
        foreach (var (id, code) in styles.NumberFormats.OrderBy(p => p.Key))
        {
            nextNumberFormat = Math.Max(nextNumberFormat, id + 1);
            // Of two ids the styles give one code, the lower.
            numberFormatIds.TryAdd(code, id);
        }
        zip = new ZipArchive(buffer, ZipArchiveMode.Create, leaveOpen: true);
    }

    /// <summary>A writer of a workbook into <paramref name="stream"/>, which it leaves open.</summary>
    /// <param name="stream">Where the package goes; it need not seek.</param>
    /// <param name="options">What the workbook says of itself; null for the defaults.</param>
    public static XlsxWriter Create(Stream stream, XlsxWriteOptions? options = null)
    {
        ArgumentNullException.ThrowIfNull(stream);
        return new XlsxWriter(stream, options ?? new XlsxWriteOptions());
    }

    /// <summary>
    /// Begins the next worksheet, after the ones before it, ending the one being written. Its cells are then written in
    /// the order of the sheet: row by row, left to right.
    /// </summary>
    /// <param name="name">The sheet's name: 1 to 31 characters, none of <c>[ ] : * ? / \</c> and no control character or
    /// half of a surrogate pair, not beginning or ending with <c>'</c>, and no other sheet's in any case.</param>
    /// <param name="columns">The column widths, or null: ranges that do not overlap, each naming a cell format the styles
    /// hold.</param>
    /// <param name="visibility">Whether the sheet is shown.</param>
    public XlsxSheetWriter AddSheet(string name, IReadOnlyList<XlsxColumn>? columns = null, XlsxSheetVisibility visibility = XlsxSheetVisibility.Visible) =>
        AddSheet(name, columns, visibility, null);

    /// <summary>
    /// Begins the next worksheet as <see cref="AddSheet(string, IReadOnlyList{XlsxColumn}?, XlsxSheetVisibility)"/> does, its
    /// view freezing rows and columns.
    /// </summary>
    /// <param name="name">The sheet's name, as the other overload takes it.</param>
    /// <param name="frozen">The rows and columns the sheet's view freezes.</param>
    /// <param name="columns">The column widths, or null.</param>
    /// <param name="visibility">Whether the sheet is shown.</param>
    public XlsxSheetWriter AddSheet(string name, XlsxFrozenPanes frozen, IReadOnlyList<XlsxColumn>? columns = null,
        XlsxSheetVisibility visibility = XlsxSheetVisibility.Visible)
    {
        ArgumentNullException.ThrowIfNull(frozen);
        return AddSheet(name, columns, visibility, frozen, [], [], null);
    }

    /// <summary>
    /// Begins the next worksheet as <see cref="AddSheet(string, IReadOnlyList{XlsxColumn}?, XlsxSheetVisibility)"/> does,
    /// hiding rows. A hidden row is written whether or not it holds a cell; where more rows are hidden than shown, the
    /// sheet hides its rows by default (<c>zeroHeight</c>) and lists those shown instead, as Excel writes a sheet whose
    /// unused rows are hidden.
    /// </summary>
    /// <param name="name">The sheet's name, as the other overload takes it.</param>
    /// <param name="hiddenRows">The rows the sheet hides, as runs in order that do not overlap.</param>
    /// <param name="frozen">The rows and columns the sheet's view freezes, or null for none.</param>
    /// <param name="columns">The column widths, or null.</param>
    /// <param name="visibility">Whether the sheet is shown.</param>
    public XlsxSheetWriter AddSheet(string name, IReadOnlyList<XlsxRowRun> hiddenRows, XlsxFrozenPanes? frozen = null,
        IReadOnlyList<XlsxColumn>? columns = null, XlsxSheetVisibility visibility = XlsxSheetVisibility.Visible)
    {
        ArgumentNullException.ThrowIfNull(hiddenRows);
        return AddSheet(name, columns, visibility, frozen, hiddenRows, [], null);
    }

    /// <summary>
    /// Begins the next worksheet as <see cref="AddSheet(string, IReadOnlyList{XlsxRowRun}, XlsxFrozenPanes?, IReadOnlyList{XlsxColumn}?, XlsxSheetVisibility)"/>
    /// does, its tab wearing a colour (<c>&lt;sheetPr&gt;&lt;tabColor&gt;</c>).
    /// </summary>
    /// <param name="name">The sheet's name, as the other overload takes it.</param>
    /// <param name="tabColor">The colour of the sheet's tab.</param>
    /// <param name="hiddenRows">The rows the sheet hides, as runs in order that do not overlap, or null for none.</param>
    /// <param name="frozen">The rows and columns the sheet's view freezes, or null for none.</param>
    /// <param name="columns">The column widths, or null.</param>
    /// <param name="visibility">Whether the sheet is shown.</param>
    public XlsxSheetWriter AddSheet(string name, XlsxColor tabColor, IReadOnlyList<XlsxRowRun>? hiddenRows = null, XlsxFrozenPanes? frozen = null,
        IReadOnlyList<XlsxColumn>? columns = null, XlsxSheetVisibility visibility = XlsxSheetVisibility.Visible) =>
        AddSheet(name, columns, visibility, frozen, hiddenRows ?? [], [], tabColor);

    /// <summary>
    /// Begins the next worksheet as <see cref="AddSheet(string, IReadOnlyList{XlsxRowRun}, XlsxFrozenPanes?, IReadOnlyList{XlsxColumn}?, XlsxSheetVisibility)"/>
    /// does, some of its rows of a height set by hand. Each of them is written whether or not it holds a cell; where they
    /// are more than the rest, the height most of them have is written as every row's (<c>sheetFormatPr</c>'s
    /// <c>customHeight</c>), as Excel writes a sheet whose rows are all given one, and a row given none is listed at 15
    /// points without <c>customHeight</c>, one Excel fits to its text again.
    /// </summary>
    /// <param name="name">The sheet's name, as the other overload takes it.</param>
    /// <param name="rowHeights">The rows whose height is set by hand, as runs in order that do not overlap, each with its
    /// height in points, more than 0 and at most 409.5.</param>
    /// <param name="tabColor">The colour of the sheet's tab, or null for none.</param>
    /// <param name="hiddenRows">The rows the sheet hides, as runs in order that do not overlap, or null for none.</param>
    /// <param name="frozen">The rows and columns the sheet's view freezes, or null for none.</param>
    /// <param name="columns">The column widths, or null.</param>
    /// <param name="visibility">Whether the sheet is shown.</param>
    /// <param name="outline">The groups of the sheet's rows, as the overload that takes them alone does, or null for none.</param>
    public XlsxSheetWriter AddSheet(string name, IReadOnlyList<XlsxRowHeightRun> rowHeights, XlsxColor? tabColor = null,
        IReadOnlyList<XlsxRowRun>? hiddenRows = null, XlsxFrozenPanes? frozen = null, IReadOnlyList<XlsxColumn>? columns = null,
        XlsxSheetVisibility visibility = XlsxSheetVisibility.Visible, XlsxOutline? outline = null)
    {
        ArgumentNullException.ThrowIfNull(rowHeights);
        return AddSheet(name, columns, visibility, frozen, hiddenRows ?? [], rowHeights, tabColor, outline);
    }

    /// <summary>
    /// Begins the next worksheet as <see cref="AddSheet(string, IReadOnlyList{XlsxRowRun}, XlsxFrozenPanes?, IReadOnlyList{XlsxColumn}?, XlsxSheetVisibility)"/>
    /// does, its rows in the groups of an outline. A grouped row is written whether or not it holds a cell.
    /// </summary>
    /// <param name="name">The sheet's name, as the other overload takes it.</param>
    /// <param name="outline">The groups of the sheet's rows, and on which side of a group its summary stands; the columns' groups are
    /// <paramref name="columns"/>'s.</param>
    /// <param name="tabColor">The colour of the sheet's tab, or null for none.</param>
    /// <param name="hiddenRows">The rows the sheet hides, as runs in order that do not overlap, or null for none.</param>
    /// <param name="frozen">The rows and columns the sheet's view freezes, or null for none.</param>
    /// <param name="columns">The column widths, or null.</param>
    /// <param name="visibility">Whether the sheet is shown.</param>
    public XlsxSheetWriter AddSheet(string name, XlsxOutline outline, XlsxColor? tabColor = null, IReadOnlyList<XlsxRowRun>? hiddenRows = null,
        XlsxFrozenPanes? frozen = null, IReadOnlyList<XlsxColumn>? columns = null, XlsxSheetVisibility visibility = XlsxSheetVisibility.Visible)
    {
        ArgumentNullException.ThrowIfNull(outline);
        return AddSheet(name, columns, visibility, frozen, hiddenRows ?? [], [], tabColor, outline);
    }

    private XlsxSheetWriter AddSheet(string name, IReadOnlyList<XlsxColumn>? columns, XlsxSheetVisibility visibility, XlsxFrozenPanes? frozen)
        => AddSheet(name, columns, visibility, frozen, [], [], null);

    private XlsxSheetWriter AddSheet(string name, IReadOnlyList<XlsxColumn>? columns, XlsxSheetVisibility visibility, XlsxFrozenPanes? frozen,
        IReadOnlyList<XlsxRowRun> hiddenRows, IReadOnlyList<XlsxRowHeightRun> rowHeights, XlsxColor? tabColor, XlsxOutline? outline = null)
    {
        ObjectDisposedException.ThrowIf(completed, this);
        CheckName(name);
        var hiddenLast = -1;
        foreach (var run in hiddenRows)
        {
            ArgumentNullException.ThrowIfNull(run, nameof(hiddenRows));
            if (run.First < 0 || run.Last < run.First || run.Last >= XlsxCellReference.MaxRows)
                throw new ArgumentException($"The hidden rows {run.First} to {run.Last} lie outside the sheet's rows.", nameof(hiddenRows));
            if (run.First <= hiddenLast)
                throw new ArgumentException($"The hidden rows {run.First} to {run.Last} come before or overlap others, which end at {hiddenLast}.", nameof(hiddenRows));
            hiddenLast = run.Last;
        }
        // A copy, so that a list the caller changes afterwards cannot change what is written.
        XlsxOutlineRun[] grouped = [.. outline?.Rows ?? []];
        var groupedLast = -1;
        foreach (var run in grouped)
        {
            ArgumentNullException.ThrowIfNull(run, nameof(outline));
            if (run.First < 0 || run.Last < run.First || run.Last >= XlsxCellReference.MaxRows)
                throw new ArgumentException($"The grouped rows {run.First} to {run.Last} lie outside the sheet's rows.", nameof(outline));
            if (run.First <= groupedLast)
                throw new ArgumentException($"The grouped rows {run.First} to {run.Last} come before or overlap others, which end at {groupedLast}.", nameof(outline));
            CheckLevel(run.Level, $"The grouped rows {run.First} to {run.Last} are", nameof(outline));
            groupedLast = run.Last;
        }
        var givenLast = -1;
        foreach (var run in rowHeights)
        {
            ArgumentNullException.ThrowIfNull(run, nameof(rowHeights));
            if (run.First < 0 || run.Last < run.First || run.Last >= XlsxCellReference.MaxRows)
                throw new ArgumentException($"The rows given a height {run.First} to {run.Last} lie outside the sheet's rows.", nameof(rowHeights));
            if (run.First <= givenLast)
                throw new ArgumentException($"The rows given a height {run.First} to {run.Last} come before or overlap others, which end at {givenLast}.", nameof(rowHeights));
            givenLast = run.Last;
        }
        foreach (var run in rowHeights)
        {
            if (!(run.Height > 0 && run.Height <= XlsxSheetWriter.MaxRowHeight))
            {
                throw new ArgumentException(string.Create(CultureInfo.InvariantCulture,
                    $"The rows {run.First} to {run.Last} are given the height {run.Height}; a row's is more than 0 and at most {XlsxSheetWriter.MaxRowHeight} points."), nameof(rowHeights));
            }
        }
        if (frozen is not null)
        {
            if (frozen.Rows < 0 || frozen.Columns < 0 || frozen.Rows >= XlsxCellReference.MaxRows || frozen.Columns >= XlsxCellReference.MaxColumns)
                throw new ArgumentException($"The frozen panes, {frozen.Rows} rows and {frozen.Columns} columns, lie outside the sheet.", nameof(frozen));
            if (frozen.Rows == 0 && frozen.Columns == 0)
                throw new ArgumentException("Frozen panes freeze at least one row or one column.", nameof(frozen));
        }
        var last = -1;
        foreach (var c in (columns ?? []).OrderBy(c => c.First))
        {
            ArgumentNullException.ThrowIfNull(c, nameof(columns));
            if (c.First < 0 || c.Last < c.First || c.Last >= XlsxCellReference.MaxColumns)
                throw new ArgumentException($"The column range {c.First} to {c.Last} lies outside the sheet's columns.", nameof(columns));
            if (c.First <= last)
                throw new ArgumentException($"The column range {c.First} to {c.Last} overlaps another, which ends at {last}.", nameof(columns));
            if (c.StyleIndex < 0 || c.StyleIndex >= styles.CellFormats.Count)
                throw new ArgumentException($"The column range {c.First} to {c.Last} names the cell format {c.StyleIndex}, which the styles do not hold.", nameof(columns));
            CheckLevel(c.OutlineLevel, $"The column range {c.First} to {c.Last} is", nameof(columns));
            last = c.Last;
        }
        current?.End();
        var index = sheets.Count;
        sheets.Add((name, visibility));
        var entry = zip.CreateEntry($"xl/worksheets/sheet{index + 1}.xml", CompressionLevel.Optimal);
        current = new XlsxSheetWriter(this, index, name, XmlWriter.Create(new CountedPart(this, entry.Open(), entry.FullName, name), Settings), columns,
            index == options.ActiveSheet, frozen, [.. hiddenRows], [.. rowHeights], tabColor, new XlsxOutline(grouped, outline is { SummaryAbove: true }, outline is { SummaryLeft: true }));
        return current;
    }

    private static void CheckLevel(int level, string what, string parameter)
    {
        if (level is < 0 or > XlsxCellReference.MaxOutlineLevel)
            throw new ArgumentException($"{what} at the outline level {level}; a sheet has the levels 0 to {XlsxCellReference.MaxOutlineLevel}.", parameter);
    }

    /// <summary>
    /// Ends the last worksheet, writes the parts that need every sheet, and hands what is left of the package to the
    /// stream. The workbook needs a sheet, and <see cref="XlsxWriteOptions.ActiveSheet"/> must name one of them.
    /// </summary>
    /// <param name="cancellationToken">Cancels the hand-off to the stream.</param>
    public async ValueTask CompleteAsync(CancellationToken cancellationToken = default)
    {
        ObjectDisposedException.ThrowIf(completed, this);
        if (sheets.Count == 0)
            throw new InvalidOperationException("A workbook holds at least one sheet; add one before completing it.");
        if (options.ActiveSheet < 0 || options.ActiveSheet >= sheets.Count)
            throw new InvalidOperationException($"The active sheet {options.ActiveSheet} is not one of the workbook's {sheets.Count} sheets.");
        // Completed from here, whatever happens: nothing more is written. Should a part fail, the package is still open,
        // and DisposeAsync closes it.
        completed = true;
        current?.End();
        current = null;
        var dynamic = HasDynamicArrays;
        if (shared.Count > 0)
            Part("xl/sharedStrings.xml", WriteSharedStrings);
        Part("xl/styles.xml", w => StylesWriter.Write(w, styles, differential, NumberFormatId));
        if (dynamic)
            Part("xl/metadata.xml", WriteMetadata);
        for (var i = 0; i < tables.Count; i++)
        {
            var (_, table) = tables[i];
            var id = i + 1;
            Part($"xl/tables/table{id}.xml", w => WriteTable(w, table, id));
        }
        for (var i = 0; i < pivots.Count; i++)
        {
            var (_, table) = pivots[i];
            var id = i + 1;
            Part($"xl/pivotCache/pivotCacheDefinition{id}.xml", table.Cache);
            Part($"xl/pivotTables/pivotTable{id}.xml", table.Definition);
            Part($"xl/pivotTables/_rels/pivotTable{id}.xml.rels", w => WriteRelationships(w, [(Names.PivotCacheType, $"../pivotCache/pivotCacheDefinition{id}.xml")]));
        }
        WriteComments();
        foreach (var sheet in tables.Select(t => t.Sheet).Concat(comments.Select(c => c.Sheet)).Concat(pivots.Select(p => p.Sheet)).Distinct())
            Part($"xl/worksheets/_rels/sheet{sheet + 1}.xml.rels", w => WriteSheetRelationships(w, sheet));
        Part("xl/workbook.xml", WriteWorkbook);
        Part("xl/_rels/workbook.xml.rels", w => WriteWorkbookRelationships(w, dynamic));
        Part("_rels/.rels", WriteRootRelationships);
        Part("[Content_Types].xml", w => WriteContentTypes(w, dynamic));
        ClosePackage();
        await buffer.DrainAsync(output, cancellationToken).ConfigureAwait(false);
        await output.FlushAsync(cancellationToken).ConfigureAwait(false);
    }

    /// <summary>Abandons a workbook not completed, writing nothing more; the stream is left open, holding what was handed to it.</summary>
    public ValueTask DisposeAsync()
    {
        completed = true;
        if (!packageClosed)
        {
            current?.Abandon();
            current = null;
            ClosePackage();
        }
        return ValueTask.CompletedTask;
    }

    private void ClosePackage()
    {
        packageClosed = true;
        zip.Dispose();
    }

    /// <summary>Whether the package is closed: by <see cref="CompleteAsync"/>, or by <see cref="DisposeAsync"/>.</summary>
    internal bool PackageClosed => packageClosed;

    // ---- what the sheet writers share ----------------------------------------------------------

    internal XlsxStyles Styles => styles;

    internal bool HasDynamicArrays { get; set; }

    internal int Share(string text)
    {
        sharedReferences++;
        if (!sharedIndex.TryGetValue(text, out var at))
        {
            at = shared.Count;
            shared.Add(text);
            sharedIndex.Add(text, at);
        }
        return at;
    }

    internal ValueTask DrainAsync(CancellationToken cancellationToken) => buffer.DrainAsync(output, cancellationToken);

    /// <summary>
    /// Records a table on the sheet <paramref name="sheet"/>, checked against every other table and defined name of the
    /// workbook: the id of the relationship the sheet's <c>tablePart</c> names.
    /// </summary>
    internal string AddTable(int sheet, XlsxTable table)
    {
        CheckTable(table);
        if (tables.Any(t => string.Equals(t.Table.Name, table.Name, StringComparison.OrdinalIgnoreCase))
            || (options.DefinedNames ?? []).Any(n => string.Equals(n.Name, table.Name, StringComparison.OrdinalIgnoreCase)))
            throw new ArgumentException($"The workbook already has a table or a defined name named '{table.Name}', in some case.", nameof(table));
        var own = tables.Where(t => t.Sheet == sheet).Select(t => t.Table).ToList();
        if (own.FirstOrDefault(t => Overlaps(t, table)) is { } other)
            throw new ArgumentException($"The table '{table.Name}' ({table.Reference}) overlaps the table '{other.Name}' ({other.Reference}).", nameof(table));
        tables.Add((sheet, table));
        return "rId" + (own.Count + 1).ToString(CultureInfo.InvariantCulture);
    }

    /// <summary>Keeps the ids of a thread's comments, or refuses one that another comment of the workbook has, keeping none.</summary>
    internal void TakeCommentIds(IReadOnlyList<string> ids, string at)
    {
        for (var i = 0; i < ids.Count; i++)
        {
            if (commentIds.Contains(ids[i]) || ids.Take(i).Contains(ids[i], StringComparer.OrdinalIgnoreCase))
                throw new ArgumentException($"A comment on {at} has the id {ids[i]}, which another comment of the workbook has.", nameof(ids));
        }
        commentIds.UnionWith(ids);
    }

    /// <summary>Records what a sheet says about its cells, once it ends: the id of the relationship its <c>legacyDrawing</c> names.</summary>
    internal string AddComments(SheetComments said)
    {
        comments.Add(said);
        return "rId" + (tables.Count(t => t.Sheet == said.Sheet) + 1).ToString(CultureInfo.InvariantCulture);
    }

    /// <summary>Records a PivotTable on the sheet <paramref name="sheet"/>. The caller makes its parts' text; one that is
    /// plainly another element's, or that XML cannot carry, is refused.</summary>
    internal void AddPivotTable(int sheet, XlsxPivotTable table)
    {
        CheckPivotPart(table.Definition, "pivotTableDefinition", nameof(table));
        CheckPivotPart(table.Cache, "pivotCacheDefinition", nameof(table));
        pivots.Add((sheet, table));
    }

    private static void CheckPivotPart(string text, string element, string name)
    {
        ArgumentNullException.ThrowIfNull(text, name);
        if (!text.StartsWith($"<{element} ", StringComparison.Ordinal) || !text.EndsWith($"</{element}>", StringComparison.Ordinal))
            throw new ArgumentException($"A PivotTable's part is one {element} element.", name);
        if (!XString.Carries(text, encoded: false))
            throw new ArgumentException($"The PivotTable's {element} holds a character XML cannot carry.", name);
    }

    /// <summary>Records the AutoFilter of the sheet <paramref name="sheet"/>, whose <c>_xlnm._FilterDatabase</c> the workbook part names.</summary>
    internal void AddAutoFilter(int sheet, XlsxAutoFilter filter)
    {
        if ((options.DefinedNames ?? []).Any(n => string.Equals(n.Name, FilterDatabase, StringComparison.OrdinalIgnoreCase) && n.LocalSheet == sheet))
        {
            throw new ArgumentException(string.Create(CultureInfo.InvariantCulture,
                $"The sheet {sheet} is given its own {FilterDatabase}; the writer names the range of its AutoFilter itself."), nameof(filter));
        }
        autoFilters[sheet] = filter;
    }

    /// <summary>The index <paramref name="format"/> has among the styles' differential formats, added where it is new.</summary>
    internal int Differential(XlsxDifferentialFormat format)
    {
        // Two formats written as the same text are one.
        var text = new StringBuilder();
        using (var w = XmlWriter.Create(text, new XmlWriterSettings { ConformanceLevel = ConformanceLevel.Fragment }))
        {
            w.WriteStartElement("dxf", Names.Main);
            ConditionalFormatWrite.WriteDifferentialParts(w, format, NumberFormatId);
            w.WriteEndElement();
        }
        if (!differentialAt.TryGetValue(text.ToString(), out var at))
        {
            at = differential.Count;
            differential.Add(format);
            differentialAt.Add(text.ToString(), at);
        }
        return at;
    }

    /// <summary>The id a differential format's Number Format is written under: the styles' own, or one after theirs.</summary>
    internal int NumberFormatId(string code)
    {
        if (!numberFormatIds.TryGetValue(code, out var id))
        {
            id = nextNumberFormat++;
            numberFormatIds.Add(code, id);
        }
        return id;
    }

    private static string Absolute(int row, int column) =>
        "$" + XlsxCellReference.ColumnName(column) + "$" + (row + 1).ToString(CultureInfo.InvariantCulture);

    private static bool Overlaps(XlsxTable a, XlsxTable b) =>
        a.HeaderRow <= b.LastRow && b.HeaderRow <= a.LastRow
        && a.FirstColumn < b.FirstColumn + b.Columns.Count && b.FirstColumn < a.FirstColumn + a.Columns.Count;

    /// <summary>The uncompressed bytes the parts hold so far.</summary>
    private long uncompressed;

    /// <summary>Whether the parts went past <see cref="XlsxWriteOptions.MaxUncompressedBytes"/>: the package is abandoned.</summary>
    private bool tooLarge;

    /// <summary>Counts <paramref name="count"/> bytes more into a part, or refuses them past the limit; false once refused, and the bytes are dropped.</summary>
    internal bool Count(int count, string part, string? sheet)
    {
        if (tooLarge)
            return false;
        uncompressed += count;
        if (uncompressed <= options.MaxUncompressedBytes)
            return true;
        tooLarge = true;
        throw new XlsxException(XlsxRefusal.TooLarge, string.Create(CultureInfo.InvariantCulture,
            $"The workbook would hold more than the {options.MaxUncompressedBytes:N0} uncompressed bytes a file is written with (XlsxWriteOptions.MaxUncompressedBytes)."),
            part, sheet);
    }

    // ---- the parts -----------------------------------------------------------------------------

    /// <summary>The parts of the sheets' Notes and threads, numbered in the order of the sheets that have any.</summary>
    private void WriteComments()
    {
        if (comments.Count == 0)
            return;
        var parts = new CommentsWrite(comments);
        var block = 1;
        var threads = 0;
        for (var i = 0; i < comments.Count; i++)
        {
            var said = comments[i];
            var first = block;
            block += CommentsWrite.ShapeBlocks(said.Placed.Count);
            Part($"xl/comments{i + 1}.xml", w => parts.WriteComments(w, said));
            // The drawing is the one part Excel writes with no declaration, as it is no part of the format's own.
            Part($"xl/drawings/vmlDrawing{i + 1}.vml", w => parts.WriteDrawing(w, said, first), declared: false);
            if (said.HasThreads)
                Part($"xl/threadedComments/threadedComment{++threads}.xml", w => parts.WriteThreads(w, said));
        }
        if (threads > 0)
            Part("xl/persons/person.xml", parts.WritePersons);
    }

    private static readonly XmlWriterSettings Undeclared = new()
    {
        Encoding = new UTF8Encoding(encoderShouldEmitUTF8Identifier: false),
        CloseOutput = true,
        OmitXmlDeclaration = true,
    };

    private void Part(string name, Action<XmlWriter> write, bool declared = true)
    {
        var entry = zip.CreateEntry(name, CompressionLevel.Optimal);
        using var writer = XmlWriter.Create(new CountedPart(this, entry.Open(), name, null), declared ? Settings : Undeclared);
        writer.WriteStartDocument(standalone: true);
        write(writer);
        writer.WriteEndDocument();
    }

    // A part whose one element is given as text. An XmlWriter does not know that text for a root, so it cannot end
    // the document it wrote it into.
    private void Part(string name, string element)
    {
        using var writer = new StreamWriter(new CountedPart(this, zip.CreateEntry(name, CompressionLevel.Optimal).Open(), name, null), new UTF8Encoding(false));
        writer.Write("<?xml version=\"1.0\" encoding=\"utf-8\" standalone=\"yes\"?>");
        writer.Write(element);
    }

    private void WriteSharedStrings(XmlWriter w)
    {
        w.WriteStartElement("sst", Names.Main);
        w.WriteAttributeString("count", sharedReferences.ToString(CultureInfo.InvariantCulture));
        w.WriteAttributeString("uniqueCount", shared.Count.ToString(CultureInfo.InvariantCulture));
        foreach (var text in shared)
        {
            w.WriteStartElement("si");
            WriteText(w, text);
            w.WriteEndElement();
        }
        w.WriteEndElement();
    }

    internal static void WriteText(XmlWriter w, string text)
    {
        w.WriteStartElement("t");
        if (text.Length > 0 && (char.IsWhiteSpace(text[0]) || char.IsWhiteSpace(text[^1]) || text.Contains('\n') || text.Contains('\t')))
            w.WriteAttributeString("xml", "space", null, "preserve");
        w.WriteString(XString.Encode(text));
        w.WriteEndElement();
    }

    private void WriteMetadata(XmlWriter w)
    {
        const string xda = "http://schemas.microsoft.com/office/spreadsheetml/2017/dynamicarray";
        w.WriteStartElement("metadata", Names.Main);
        w.WriteAttributeString("xmlns", "xda", null, xda);
        w.WriteStartElement("metadataTypes");
        w.WriteAttributeString("count", "1");
        w.WriteStartElement("metadataType");
        foreach (var (name, value) in new[]
        {
            ("name", "XLDAPR"), ("minSupportedVersion", "120000"), ("copy", "1"), ("pasteAll", "1"), ("pasteValues", "1"),
            ("merge", "1"), ("splitFirst", "1"), ("rowColShift", "1"), ("clearFormats", "1"), ("clearComments", "1"),
            ("assign", "1"), ("coerce", "1"), ("cellMeta", "1"),
        })
        {
            w.WriteAttributeString(name, value);
        }
        w.WriteEndElement();
        w.WriteEndElement();
        w.WriteStartElement("futureMetadata");
        w.WriteAttributeString("name", "XLDAPR");
        w.WriteAttributeString("count", "1");
        w.WriteStartElement("bk");
        w.WriteStartElement("extLst");
        w.WriteStartElement("ext");
        w.WriteAttributeString("uri", Names.DynamicArrayExtension);
        w.WriteStartElement("xda", "dynamicArrayProperties", xda);
        w.WriteAttributeString("fDynamic", "1");
        w.WriteAttributeString("fCollapsed", "0");
        w.WriteEndElement();
        w.WriteEndElement();
        w.WriteEndElement();
        w.WriteEndElement();
        w.WriteEndElement();
        w.WriteStartElement("cellMetadata");
        w.WriteAttributeString("count", "1");
        w.WriteStartElement("bk");
        w.WriteStartElement("rc");
        w.WriteAttributeString("t", "1");
        w.WriteAttributeString("v", "0");
        w.WriteEndElement();
        w.WriteEndElement();
        w.WriteEndElement();
        w.WriteEndElement();
    }

    /// <summary>A table part (CT_Table): its range, its AutoFilter, its columns with what each is calculated and totalled by, and its style.</summary>
    private static void WriteTable(XmlWriter w, XlsxTable table, int id)
    {
        w.WriteStartElement("table", Names.Main);
        w.WriteAttributeString("id", id.ToString(CultureInfo.InvariantCulture));
        w.WriteAttributeString("name", table.Name);
        w.WriteAttributeString("displayName", table.Name);
        w.WriteAttributeString("ref", table.Reference);
        if (!table.HasHeaders) w.WriteAttributeString("headerRowCount", "0");
        w.WriteAttributeString(table.Totals is null ? "totalsRowShown" : "totalsRowCount", table.Totals is null ? "0" : "1");
        if (table.AutoFilter && table.HasHeaders)
            XlsxSheetWriter.WriteAutoFilter(w, FilterOf(table));
        w.WriteStartElement("tableColumns");
        w.WriteAttributeString("count", table.Columns.Count.ToString(CultureInfo.InvariantCulture));
        for (var i = 0; i < table.Columns.Count; i++)
        {
            w.WriteStartElement("tableColumn");
            w.WriteAttributeString("id", (i + 1).ToString(CultureInfo.InvariantCulture));
            w.WriteAttributeString("name", XString.Encode(table.Columns[i]));
            var total = table.Totals?[i];
            if (total is XlsxTableTotal.Label label) w.WriteAttributeString("totalsRowLabel", XString.Encode(label.Text));
            else if (total is not null) w.WriteAttributeString("totalsRowFunction", total is XlsxTableTotal.Function { Name: var function } ? FunctionName(function) : "custom");
            if (table.Calculated?[i] is { } calculated)
            {
                w.WriteStartElement("calculatedColumnFormula");
                if (calculated.IsArray) w.WriteAttributeString("array", "1");
                w.WriteString(XString.Encode(calculated.Text));
                w.WriteEndElement();
            }
            if (total is XlsxTableTotal.Formula formula) w.WriteElementString("totalsRowFormula", XString.Encode(formula.Text));
            w.WriteEndElement();
        }
        w.WriteEndElement();
        if (table.Style is { } style)
        {
            w.WriteStartElement("tableStyleInfo");
            if (style.Name is not null) w.WriteAttributeString("name", style.Name);
            w.WriteAttributeString("showFirstColumn", style.FirstColumn ? "1" : "0");
            w.WriteAttributeString("showLastColumn", style.LastColumn ? "1" : "0");
            w.WriteAttributeString("showRowStripes", style.RowStripes ? "1" : "0");
            w.WriteAttributeString("showColumnStripes", style.ColumnStripes ? "1" : "0");
            w.WriteEndElement();
        }
        w.WriteEndElement();
    }

    /// <summary>A totals row's function as a file names it (ST_TotalsRowFunction).</summary>
    private static string FunctionName(XlsxTotalFunction function) => function switch
    {
        XlsxTotalFunction.Sum => "sum",
        XlsxTotalFunction.Min => "min",
        XlsxTotalFunction.Max => "max",
        XlsxTotalFunction.Average => "average",
        XlsxTotalFunction.Count => "count",
        XlsxTotalFunction.CountNums => "countNums",
        XlsxTotalFunction.StdDev => "stdDev",
        XlsxTotalFunction.Var => "var",
        _ => throw new ArgumentOutOfRangeException(nameof(function), function, "This is no function of a totals row."),
    };

    /// <summary>The table's own AutoFilter: its header and its rows of data, never its totals row.</summary>
    private static XlsxAutoFilter FilterOf(XlsxTable table) =>
        new(table.HeaderRow, table.FirstColumn, table.LastDataRow, table.FirstColumn + table.Columns.Count - 1, table.FilterColumns);

    /// <summary>A worksheet's relationships: one to each of its tables, in the order they were added, then to the parts of its Notes
    /// and threads, the drawing first, which the worksheet names by the id after its tables', and then one to each of its
    /// PivotTables.</summary>
    private void WriteSheetRelationships(XmlWriter w, int sheet)
    {
        var targets = new List<(string Type, string Target)>();
        for (var i = 0; i < tables.Count; i++)
        {
            if (tables[i].Sheet == sheet)
                targets.Add((Names.TableType, $"../tables/table{i + 1}.xml"));
        }
        var at = comments.FindIndex(said => said.Sheet == sheet);
        if (at >= 0)
        {
            targets.Add((Names.VmlDrawingType, $"../drawings/vmlDrawing{at + 1}.vml"));
            targets.Add((Names.CommentsType, $"../comments{at + 1}.xml"));
            if (comments[at].HasThreads)
                targets.Add((Names.ThreadedCommentType, $"../threadedComments/threadedComment{comments.Take(at + 1).Count(said => said.HasThreads)}.xml"));
        }
        for (var i = 0; i < pivots.Count; i++)
        {
            if (pivots[i].Sheet == sheet)
                targets.Add((Names.PivotTableType, $"../pivotTables/pivotTable{i + 1}.xml"));
        }
        WriteRelationships(w, targets);
    }

    /// <summary>A part's relationships, in order: <c>rId1</c> the first.</summary>
    private static void WriteRelationships(XmlWriter w, IReadOnlyList<(string Type, string Target)> targets)
    {
        w.WriteStartElement("Relationships", Names.PackageRelationships);
        for (var i = 0; i < targets.Count; i++)
        {
            w.WriteStartElement("Relationship");
            w.WriteAttributeString("Id", "rId" + (i + 1).ToString(CultureInfo.InvariantCulture));
            w.WriteAttributeString("Type", targets[i].Type);
            w.WriteAttributeString("Target", targets[i].Target);
            w.WriteEndElement();
        }
        w.WriteEndElement();
    }

    private void WriteWorkbook(XmlWriter w)
    {
        w.WriteStartElement("workbook", Names.Main);
        w.WriteAttributeString("xmlns", "r", null, Names.Relationships);
        if (options.Date1904)
        {
            w.WriteStartElement("workbookPr");
            w.WriteAttributeString("date1904", "1");
            w.WriteEndElement();
        }
        w.WriteStartElement("bookViews");
        w.WriteStartElement("workbookView");
        if (options.ActiveSheet != 0)
            w.WriteAttributeString("activeTab", options.ActiveSheet.ToString(CultureInfo.InvariantCulture));
        w.WriteEndElement();
        w.WriteEndElement();
        w.WriteStartElement("sheets");
        for (var i = 0; i < sheets.Count; i++)
        {
            w.WriteStartElement("sheet");
            w.WriteAttributeString("name", sheets[i].Name);
            w.WriteAttributeString("sheetId", (i + 1).ToString(CultureInfo.InvariantCulture));
            if (sheets[i].Visibility != XlsxSheetVisibility.Visible)
                w.WriteAttributeString("state", sheets[i].Visibility == XlsxSheetVisibility.Hidden ? "hidden" : "veryHidden");
            w.WriteAttributeString("id", Names.Relationships, "rId" + (i + 1).ToString(CultureInfo.InvariantCulture));
            w.WriteEndElement();
        }
        w.WriteEndElement();
        // An AutoFilter's range is named as Excel names it: a hidden _xlnm._FilterDatabase local to its sheet.
        var names = (options.DefinedNames ?? []).Concat(autoFilters.Select(each => new XlsxDefinedName(
            FilterDatabase,
            "'" + sheets[each.Key].Name.Replace("'", "''", StringComparison.Ordinal) + "'!"
                + Absolute(each.Value.HeaderRow, each.Value.FirstColumn) + ":" + Absolute(each.Value.LastRow, each.Value.LastColumn),
            each.Key, Hidden: true))).ToList();
        if (names.Count > 0)
        {
            w.WriteStartElement("definedNames");
            foreach (var name in names)
            {
                w.WriteStartElement("definedName");
                w.WriteAttributeString("name", name.Name);
                if (name.LocalSheet is { } local)
                    w.WriteAttributeString("localSheetId", local.ToString(CultureInfo.InvariantCulture));
                if (name.Hidden)
                    w.WriteAttributeString("hidden", "1");
                w.WriteString(XString.Encode(name.Text));
                w.WriteEndElement();
            }
            w.WriteEndElement();
        }
        w.WriteStartElement("calcPr");
        w.WriteAttributeString("calcId", "191029");
        if (options.FullCalculationOnLoad)
            w.WriteAttributeString("fullCalcOnLoad", "1");
        w.WriteEndElement();
        if (pivots.Count > 0)
        {
            // The caches' relationships follow every other the workbook part has.
            var first = sheets.Count + 2 + (shared.Count > 0 ? 1 : 0) + (HasDynamicArrays ? 1 : 0);
            w.WriteStartElement("pivotCaches");
            for (var i = 0; i < pivots.Count; i++)
            {
                w.WriteStartElement("pivotCache");
                w.WriteAttributeString("cacheId", (i + 1).ToString(CultureInfo.InvariantCulture));
                w.WriteAttributeString("id", Names.Relationships, "rId" + (first + i).ToString(CultureInfo.InvariantCulture));
                w.WriteEndElement();
            }
            w.WriteEndElement();
        }
        w.WriteEndElement();
    }

    private void WriteWorkbookRelationships(XmlWriter w, bool dynamic)
    {
        var targets = new List<(string Type, string Target)>();
        for (var i = 0; i < sheets.Count; i++)
            targets.Add((Names.WorksheetType, $"worksheets/sheet{i + 1}.xml"));
        targets.Add((Names.StylesType, "styles.xml"));
        if (shared.Count > 0)
            targets.Add((Names.SharedStringsType, "sharedStrings.xml"));
        if (dynamic)
            targets.Add((Names.SheetMetadataType, "metadata.xml"));
        if (comments.Exists(said => said.HasThreads))
            targets.Add((Names.PersonType, "persons/person.xml"));
        for (var i = 0; i < pivots.Count; i++)
            targets.Add((Names.PivotCacheType, $"pivotCache/pivotCacheDefinition{i + 1}.xml"));
        WriteRelationships(w, targets);
    }

    private static void WriteRootRelationships(XmlWriter w)
        => WriteRelationships(w, [(Names.OfficeDocumentType, "xl/workbook.xml")]);

    private void WriteContentTypes(XmlWriter w, bool dynamic)
    {
        w.WriteStartElement("Types", Names.ContentTypes);
        void Default(string extension, string type)
        {
            w.WriteStartElement("Default");
            w.WriteAttributeString("Extension", extension);
            w.WriteAttributeString("ContentType", type);
            w.WriteEndElement();
        }
        void Override(string part, string type)
        {
            w.WriteStartElement("Override");
            w.WriteAttributeString("PartName", part);
            w.WriteAttributeString("ContentType", type);
            w.WriteEndElement();
        }
        Default("rels", Names.RelationshipsContent);
        Default("xml", "application/xml");
        if (comments.Count > 0)
            Default("vml", Names.VmlDrawingContent);
        Override("/xl/workbook.xml", Names.WorkbookContent);
        for (var i = 0; i < sheets.Count; i++)
            Override($"/xl/worksheets/sheet{i + 1}.xml", Names.WorksheetContent);
        Override("/xl/styles.xml", Names.StylesContent);
        if (shared.Count > 0)
            Override("/xl/sharedStrings.xml", Names.SharedStringsContent);
        if (dynamic)
            Override("/xl/metadata.xml", Names.SheetMetadataContent);
        for (var i = 0; i < tables.Count; i++)
            Override($"/xl/tables/table{i + 1}.xml", Names.TableContent);
        for (var i = 0; i < comments.Count; i++)
            Override($"/xl/comments{i + 1}.xml", Names.CommentsContent);
        var threads = comments.Count(said => said.HasThreads);
        for (var i = 0; i < threads; i++)
            Override($"/xl/threadedComments/threadedComment{i + 1}.xml", Names.ThreadedCommentsContent);
        if (threads > 0)
            Override("/xl/persons/person.xml", Names.PersonContent);
        for (var i = 0; i < pivots.Count; i++)
        {
            Override($"/xl/pivotCache/pivotCacheDefinition{i + 1}.xml", Names.PivotCacheContent);
            Override($"/xl/pivotTables/pivotTable{i + 1}.xml", Names.PivotTableContent);
        }
        w.WriteEndElement();
    }

    // ---- checks ----------------------------------------------------------------------------------

    private void CheckName(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        if (name.Length is 0 or > 31)
            throw new ArgumentException($"A sheet's name is 1 to 31 characters; '{name}' is {name.Length}.", nameof(name));
        if (!XString.Carries(name, encoded: false) || name.Any(c => c < 0x20))
            throw new ArgumentException("A sheet's name holds no control character and no half of a surrogate pair, which XML cannot carry.", nameof(name));
        if (name.IndexOfAny(['[', ']', ':', '*', '?', '/', '\\']) >= 0)
            throw new ArgumentException($"A sheet's name holds none of [ ] : * ? / \\; '{name}' does.", nameof(name));
        if (name[0] == '\'' || name[^1] == '\'')
            throw new ArgumentException($"A sheet's name does not begin or end with an apostrophe; '{name}' does.", nameof(name));
        if (sheets.Any(s => string.Equals(s.Name, name, StringComparison.OrdinalIgnoreCase)))
            throw new ArgumentException($"The workbook already has a sheet named '{name}', in some case.", nameof(name));
    }

    /// <summary>A table's own shape: its name as Excel names a Table, its columns, and its range within a sheet.</summary>
    private static void CheckTable(XlsxTable table)
    {
        ArgumentNullException.ThrowIfNull(table);
        if (!XlsxTable.IsValidName(table.Name))
        {
            throw new ArgumentException(
                $"'{table.Name}' is not a name a table can have: a letter, _ or \\, then letters, digits, _ and ., at most 255 characters, and not a cell's address.",
                nameof(table));
        }
        var name = table.Name;
        if (table.Columns is not { Count: > 0 } columns)
            throw new ArgumentException($"The table '{name}' has at least one column.", nameof(table));
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var column in columns)
        {
            if (string.IsNullOrEmpty(column))
                throw new ArgumentException($"A column of the table '{name}' has no name.", nameof(table));
            if (!XString.Carries(column, encoded: true))
                throw new ArgumentException($"A column's name in the table '{name}' holds half of a surrogate pair, which XML cannot carry.", nameof(table));
            if (!seen.Add(column))
                throw new ArgumentException($"The table '{name}' names the column '{column}' twice, in some case.", nameof(table));
        }
        if (table.DataRows < 1)
            throw new ArgumentException($"The table '{name}' has at least one row of data; Excel holds a table of none as one empty row.", nameof(table));
        if (table.HeaderRow < 0 || table.FirstColumn < 0
            || (long)table.HeaderRow + table.DataRows + (table.Totals is null ? 0 : 1) - (table.HasHeaders ? 0 : 1) >= XlsxCellReference.MaxRows
            || (long)table.FirstColumn + columns.Count > XlsxCellReference.MaxColumns)
            throw new ArgumentException($"The table '{name}' lies outside the sheet.", nameof(table));
        if ((table.Totals?.Count ?? columns.Count) != columns.Count || (table.Calculated?.Count ?? columns.Count) != columns.Count)
            throw new ArgumentException($"The table '{name}' says what its totals row, or its columns, are calculated by once for each column.", nameof(table));
        var texts = (table.Totals ?? []).Select(t => t switch { XlsxTableTotal.Label l => l.Text, XlsxTableTotal.Formula f => f.Text, _ => null })
            .Concat((table.Calculated ?? []).Select(c => c?.Text));
        if (!texts.All(text => text is null || XString.Carries(text, encoded: true)) || (table.Style?.Name is { } look && !XString.Carries(look, encoded: false)))
            throw new ArgumentException($"The table '{name}' holds text XML cannot carry.", nameof(table));
        if (table.FilterColumns.Count > 0)
        {
            if (!table.HasHeaders || !table.AutoFilter)
                throw new ArgumentException($"The table '{name}' filters a column and has no AutoFilter: it has no header row, or shows no buttons.", nameof(table));
            XlsxSheetWriter.CheckAutoFilter(FilterOf(table));
        }
    }

    private static void Validate(XlsxStyles styles)
    {
        if (styles.Fonts.Count == 0 || styles.Fills.Count < 2 || styles.Borders.Count == 0 || styles.CellFormats.Count == 0)
        {
            throw new ArgumentException(
                "A styles part has at least one font, two fills (none and gray125, which Excel reserves), one border and one cell format.",
                nameof(styles));
        }
        for (var i = 0; i < styles.CellFormats.Count; i++)
        {
            var f = styles.CellFormats[i];
            if (f.FontId < 0 || f.FontId >= styles.Fonts.Count || f.FillId < 0 || f.FillId >= styles.Fills.Count
                || f.BorderId < 0 || f.BorderId >= styles.Borders.Count || f.NumberFormatId < 0
                || (f.NumberFormatId >= StylesReader.FirstCustomNumberFormat && !styles.NumberFormats.ContainsKey(f.NumberFormatId)))
            {
                throw new ArgumentException($"The cell format {i} names a font, fill, border or Number Format the styles do not hold.", nameof(styles));
            }
        }
        // What the styles part writes as text is checked here, so that completing the workbook cannot fail on it.
        if (styles.NumberFormats.Values.Any(code => code is null || !XString.Carries(code, encoded: true))
            || styles.Fonts.Any(f => f.Name is { } name && !XString.Carries(name, encoded: false))
            || styles.Fills.Any(f => f.Pattern is { } pattern && !XString.Carries(pattern, encoded: false)))
        {
            throw new ArgumentException(
                "A Number Format, a font's name or a fill's pattern holds text XML cannot carry: a control character, or half of a surrogate pair.", nameof(styles));
        }
    }

    private static void Validate(IReadOnlyList<XlsxDefinedName>? names)
    {
        foreach (var name in names ?? [])
        {
            if (name?.Name is not { Length: > 0 } text || name.Text is null)
                throw new ArgumentException("A defined name has a name and a text.", nameof(names));
            if (!XString.Carries(text, encoded: false) || text.Any(c => c < 0x20) || !XString.Carries(name.Text, encoded: true))
            {
                throw new ArgumentException(
                    $"The defined name '{text}' holds a control character or half of a surrogate pair, which XML cannot carry.", nameof(names));
            }
        }
    }
}

/// <summary>
/// One worksheet being written (<see cref="XlsxWriter.AddSheet(string, IReadOnlyList{XlsxColumn}?, XlsxSheetVisibility)"/>): its cells, row by row and left to right. A cell out of
/// that order, or one written twice, is refused.
/// </summary>
public sealed class XlsxSheetWriter
{
    private readonly XlsxWriter owner;
    private readonly XmlWriter xml;
    private readonly int index;
    private readonly List<(XlsxTable Table, string RelationshipId, int[] Header)> tables = [];
    private bool isProtected;
    private XlsxAutoFilter? autoFilter;
    private readonly List<(XlsxConditionalFormat Format, int? Differential)> conditional = [];
    private readonly List<XlsxDataValidation> validations = [];
    private readonly IReadOnlyList<XlsxColumn> columns;
    private readonly List<object> comments = [];
    private readonly HashSet<(int Row, int Column)> commented = [];
    private XlsxMergedCell[]? merged;
    private bool rowOpen;
    private bool ended;
    private int row = -1;
    private int column = -1;
    /// <summary>The rows hidden, as runs in order; where more are hidden than shown, the sheet hides rows by default and lists the rest.</summary>
    private readonly XlsxRowRun[] hidden;
    private readonly bool zeroHeight;
    /// <summary>The most points a row's height takes, as Excel's.</summary>
    internal const double MaxRowHeight = 409.5;
    /// <summary>The height written of a row fitted to its text, which the application that opens the file fits again: Calibri 11's line.</summary>
    private const string FittedHeight = "15";
    /// <summary>The rows whose height is set by hand, as runs in order.</summary>
    private readonly XlsxRowHeightRun[] heights;
    /// <summary>The height written as every row's, where more rows are given one than not; null for none.</summary>
    private readonly double? defaultHeight;
    /// <summary>The first run of each that does not end before the row being begun: rows are begun in order, so they only move on.</summary>
    private int runAt;
    private int heightAt;
    /// <summary>The rows grouped, or that mark a group collapsed, as runs in order.</summary>
    private readonly IReadOnlyList<XlsxOutlineRun> grouped;
    /// <summary>The first of them that does not end before the row being begun.</summary>
    private int groupedAt;

    internal XlsxSheetWriter(XlsxWriter owner, int index, string name, XmlWriter xml, IReadOnlyList<XlsxColumn>? columns, bool active,
        XlsxFrozenPanes? frozen, XlsxRowRun[] hidden, XlsxRowHeightRun[] heights, XlsxColor? tabColor, XlsxOutline outline)
    {
        this.owner = owner;
        this.columns = columns ?? [];
        this.hidden = hidden;
        grouped = outline.Rows;
        var hiddenCount = hidden.Sum(run => (long)run.Last - run.First + 1);
        zeroHeight = hiddenCount > XlsxCellReference.MaxRows - hiddenCount;
        this.heights = heights;
        var heightCount = heights.Sum(run => (long)run.Last - run.First + 1);
        // The height the most rows have; the first met of several alike.
        if (heightCount > XlsxCellReference.MaxRows - heightCount)
            defaultHeight = heights.GroupBy(run => run.Height).MaxBy(rows => rows.Sum(run => (long)run.Last - run.First + 1))!.Key;
        this.xml = xml;
        this.index = index;
        Name = name;
        xml.WriteStartDocument(standalone: true);
        xml.WriteStartElement("worksheet", Names.Main);
        xml.WriteAttributeString("xmlns", "r", null, Names.Relationships);
        if (tabColor is not null || outline.SummaryAbove || outline.SummaryLeft)
        {
            // The sheet's properties come first of its elements (ECMA-376 Part 1, §18.3.1.82).
            xml.WriteStartElement("sheetPr");
            if (tabColor is { } color)
                StylesWriter.WriteColor(xml, "tabColor", color);
            if (outline.SummaryAbove || outline.SummaryLeft)
            {
                xml.WriteStartElement("outlinePr");
                if (outline.SummaryAbove)
                    xml.WriteAttributeString("summaryBelow", "0");
                if (outline.SummaryLeft)
                    xml.WriteAttributeString("summaryRight", "0");
                xml.WriteEndElement();
            }
            xml.WriteEndElement();
        }
        xml.WriteStartElement("sheetViews");
        xml.WriteStartElement("sheetView");
        if (active)
            xml.WriteAttributeString("tabSelected", "1");
        xml.WriteAttributeString("workbookViewId", "0");
        if (frozen is not null)
        {
            // The pane as Excel writes a frozen one: the split in rows and columns, the first cell that scrolls, and the
            // pane that holds it, which is the one selected.
            var pane = frozen.Rows > 0 ? (frozen.Columns > 0 ? "bottomRight" : "bottomLeft") : "topRight";
            xml.WriteStartElement("pane");
            if (frozen.Columns > 0)
                xml.WriteAttributeString("xSplit", frozen.Columns.ToString(CultureInfo.InvariantCulture));
            if (frozen.Rows > 0)
                xml.WriteAttributeString("ySplit", frozen.Rows.ToString(CultureInfo.InvariantCulture));
            xml.WriteAttributeString("topLeftCell", XlsxCellReference.Format(frozen.Rows, frozen.Columns));
            xml.WriteAttributeString("activePane", pane);
            xml.WriteAttributeString("state", "frozen");
            xml.WriteEndElement();
            xml.WriteStartElement("selection");
            xml.WriteAttributeString("pane", pane);
            xml.WriteEndElement();
        }
        xml.WriteEndElement();
        xml.WriteEndElement();
        xml.WriteStartElement("sheetFormatPr");
        xml.WriteAttributeString("defaultRowHeight", defaultHeight is { } every ? every.ToString("R", CultureInfo.InvariantCulture) : FittedHeight);
        if (defaultHeight is not null)
            xml.WriteAttributeString("customHeight", "1");
        if (zeroHeight)
            xml.WriteAttributeString("zeroHeight", "1");
        // The deepest levels, which size the margins Excel draws the outline in.
        if (grouped.Select(run => run.Level).DefaultIfEmpty().Max() is > 0 and var deepestRow)
            xml.WriteAttributeString("outlineLevelRow", deepestRow.ToString(CultureInfo.InvariantCulture));
        if ((columns ?? []).Select(c => c.OutlineLevel).DefaultIfEmpty().Max() is > 0 and var deepestColumn)
            xml.WriteAttributeString("outlineLevelCol", deepestColumn.ToString(CultureInfo.InvariantCulture));
        xml.WriteEndElement();
        if (columns is { Count: > 0 })
        {
            xml.WriteStartElement("cols");
            foreach (var c in columns.OrderBy(c => c.First))
            {
                xml.WriteStartElement("col");
                xml.WriteAttributeString("min", (c.First + 1).ToString(CultureInfo.InvariantCulture));
                xml.WriteAttributeString("max", (c.Last + 1).ToString(CultureInfo.InvariantCulture));
                if (c.Width is { } width)
                {
                    xml.WriteAttributeString("width", width.ToString("R", CultureInfo.InvariantCulture));
                    if (c.CustomWidth)
                        xml.WriteAttributeString("customWidth", "1");
                    if (c.BestFit)
                        xml.WriteAttributeString("bestFit", "1");
                }
                if (c.StyleIndex != 0)
                    xml.WriteAttributeString("style", c.StyleIndex.ToString(CultureInfo.InvariantCulture));
                if (c.Hidden)
                    xml.WriteAttributeString("hidden", "1");
                if (c.OutlineLevel > 0)
                    xml.WriteAttributeString("outlineLevel", c.OutlineLevel.ToString(CultureInfo.InvariantCulture));
                if (c.Collapsed)
                    xml.WriteAttributeString("collapsed", "1");
                xml.WriteEndElement();
            }
            xml.WriteEndElement();
        }
        xml.WriteStartElement("sheetData");
    }

    /// <summary>The sheet's name.</summary>
    public string Name { get; }

    /// <summary>
    /// Protects the sheet, at any time before it ends: it is written with
    /// <c>&lt;sheetProtection sheet="1" objects="1" scenarios="1"/&gt;</c>, as Excel writes a sheet protected with its defaults
    /// and no password. A cell is then locked unless its cell format's protection says otherwise.
    /// </summary>
    /// <exception cref="InvalidOperationException">The sheet is ended.</exception>
    public void Protect()
    {
        if (ended)
            throw new InvalidOperationException($"The sheet '{Name}' is ended: another sheet was begun, or the workbook completed.");
        isProtected = true;
    }

    /// <summary>
    /// Adds an Excel Table over cells of this sheet (<c>tableParts</c>, and a table part of its own), before the first cell of
    /// its header's row is written. Each cell of its header must then be written, as text equal to its column's name
    /// (<see cref="XlsxCellType.SharedString"/> or <see cref="XlsxCellType.InlineString"/>, no Formula), or the cell, or the
    /// sheet's end, is refused; its rows of data hold whatever is written there. A table whose name is another table's or a
    /// defined name's in the workbook, in any case, or that overlaps another table of the sheet, is refused.
    /// </summary>
    /// <param name="table">The table.</param>
    public void AddTable(XlsxTable table)
    {
        if (ended)
            throw new InvalidOperationException($"The sheet '{Name}' is ended: another sheet was begun, or the workbook completed.");
        ArgumentNullException.ThrowIfNull(table);
        ArgumentNullException.ThrowIfNull(table.Columns, nameof(table));
        // A copy of the columns, so that a list the caller changes afterwards cannot make the table part's names differ from
        // the header written.
        table = table with
        {
            Columns = [.. table.Columns], Totals = table.Totals is { } totals ? [.. totals] : null, Calculated = table.Calculated is { } calculated ? [.. calculated] : null,
            FilterColumns = [.. table.FilterColumns],
        };
        if (table.HeaderRow <= row)
        {
            throw new ArgumentException(
                string.Create(CultureInfo.InvariantCulture, $"The table '{table.Name}' is added after row {row + 1} was begun: a table is added before its header's row."),
                nameof(table));
        }
        var id = owner.AddTable(index, table);
        tables.Add((table, id, new int[1]));
    }

    /// <summary>
    /// Adds a PivotTable to this sheet, at any time before it ends: its definition's part, its cache's, and what names them in
    /// the sheet and the workbook. The cells under it are written as any others: a reader that does not compute it shows them.
    /// </summary>
    /// <param name="table">The PivotTable.</param>
    /// <exception cref="InvalidOperationException">The sheet is ended.</exception>
    /// <exception cref="ArgumentException">A part's text is not one element of the kind it is given as, or holds a character
    /// XML cannot carry.</exception>
    public void AddPivotTable(XlsxPivotTable table)
    {
        if (ended)
            throw new InvalidOperationException($"The sheet '{Name}' is ended: another sheet was begun, or the workbook completed.");
        ArgumentNullException.ThrowIfNull(table);
        owner.AddPivotTable(index, table);
    }

    /// <summary>
    /// Gives the sheet its AutoFilter, at any time before it ends (ECMA-376 Part 1, §18.3.1.2): an <c>autoFilter</c> element
    /// after the cells, and the hidden <c>_xlnm._FilterDatabase</c> Excel names its range by. The rows it filters out are the
    /// caller's to write hidden (<see cref="XlsxWriter.AddSheet(string, IReadOnlyList{XlsxRowRun}, XlsxFrozenPanes?, IReadOnlyList{XlsxColumn}?, XlsxSheetVisibility)"/>),
    /// as Excel writes them.
    /// </summary>
    /// <param name="filter">The AutoFilter.</param>
    /// <exception cref="InvalidOperationException">The sheet is ended, or already has an AutoFilter.</exception>
    /// <exception cref="ArgumentException">A range outside the sheet or of one row, a column outside it or filtered twice, a value list or
    /// condition the file cannot carry, or a <c>_xlnm._FilterDatabase</c> the options already give this sheet.</exception>
    public void AutoFilter(XlsxAutoFilter filter)
    {
        if (ended)
            throw new InvalidOperationException($"The sheet '{Name}' is ended: another sheet was begun, or the workbook completed.");
        ArgumentNullException.ThrowIfNull(filter);
        if (autoFilter is not null)
            throw new InvalidOperationException($"The sheet '{Name}' already has an AutoFilter; a sheet has one.");
        // A copy, so that a list the caller changes afterwards cannot change what is written.
        ArgumentNullException.ThrowIfNull(filter.Columns, nameof(filter));
        var copy = filter with
        {
            Columns = [.. filter.Columns.Select(column => column switch
            {
                XlsxValueFilter values => values with { Values = [.. values.Values ?? throw new ArgumentNullException(nameof(filter))] },
                XlsxCustomFilters custom => (XlsxFilterColumn)(custom with { Conditions = [.. custom.Conditions ?? throw new ArgumentNullException(nameof(filter))] }),
                null => throw new ArgumentNullException(nameof(filter)),
                _ => throw new ArgumentException($"'{column.GetType().Name}' is no kind of AutoFilter column.", nameof(filter)),
            })],
        };
        CheckAutoFilter(copy);
        owner.AddAutoFilter(index, copy);
        autoFilter = copy;
    }

    /// <summary>
    /// Adds a conditional format to the sheet, at any time before it ends (ECMA-376 Part 1, §18.3.1.18): the rules are written
    /// after the cells in the order they are added, each judged by its own <see cref="XlsxConditionalFormat.Priority"/>, and one
    /// that is an extension (<see cref="XlsxConditionalFormat.IsExtension"/>, as a rule whose Formula reads another sheet is) into
    /// the worksheet's extension list. What a rule paints with is written among the styles' differential formats.
    /// </summary>
    /// <param name="format">The rule.</param>
    /// <exception cref="InvalidOperationException">The sheet is ended.</exception>
    /// <exception cref="ArgumentException">Ranges outside the sheet, a rule without what its type needs, or text the file cannot
    /// carry.</exception>
    public void AddConditionalFormat(XlsxConditionalFormat format)
    {
        if (ended)
            throw new InvalidOperationException($"The sheet '{Name}' is ended: another sheet was begun, or the workbook completed.");
        var copy = ConditionalFormatWrite.Checked(format, Name);
        // An extension's rule holds its differential format itself.
        conditional.Add((copy, copy.Format is null || copy.IsExtension ? null : owner.Differential(copy.Format)));
    }

    /// <summary>
    /// Adds a data validation to the sheet, at any time before it ends (ECMA-376 Part 1, §18.3.1.32): they are written after the
    /// cells in the order they are added, and one that is an extension (<see cref="XlsxDataValidation.IsExtension"/>, as one whose
    /// Formula reads another sheet is) into the worksheet's extension list. Excel gives a cell at most one, which is the
    /// caller's to keep.
    /// </summary>
    /// <param name="validation">The data validation.</param>
    /// <exception cref="InvalidOperationException">The sheet is ended.</exception>
    /// <exception cref="ArgumentException">Ranges outside the sheet, operands its type and operator do not take, or text the file
    /// cannot carry.</exception>
    public void AddDataValidation(XlsxDataValidation validation)
    {
        if (ended)
            throw new InvalidOperationException($"The sheet '{Name}' is ended: another sheet was begun, or the workbook completed.");
        validations.Add(DataValidationWrite.Checked(validation, Name));
    }

    /// <summary>
    /// Adds a Note to a cell, at any time before the sheet ends (ECMA-376 Part 1, §18.7.3): a comment in the sheet's comments part, and in
    /// its drawing a box beside the cell, as high as the text needs, hidden unless <see cref="XlsxNote.IsOpen"/>. Where the text begins
    /// with the author's name and a colon on a line of their own, that line is in bold, as Excel begins one. A cell has one Note or one
    /// thread.
    /// </summary>
    /// <param name="note">The Note.</param>
    /// <exception cref="InvalidOperationException">The sheet is ended.</exception>
    /// <exception cref="ArgumentException">A second on its cell, a cell outside the sheet, or text the file cannot carry.</exception>
    public void AddNote(XlsxNote note)
    {
        if (ended)
            throw new InvalidOperationException($"The sheet '{Name}' is ended: another sheet was begun, or the workbook completed.");
        Place(CommentsWrite.Checked(note, Name), [], nameof(note));
    }

    /// <summary>
    /// Adds a thread of comments to a cell, at any time before the sheet ends ([MS-XLSX] 2.6.204): in a part of its own, its authors in the
    /// workbook's list of persons, and in the comments part what Excel leaves there for versions that know no threads. A comment with no
    /// <see cref="XlsxComment.Id"/> is given one made from its place.
    /// </summary>
    /// <param name="thread">The thread.</param>
    /// <exception cref="InvalidOperationException">The sheet is ended.</exception>
    /// <exception cref="ArgumentException">A thread with no comment, a comment with no author or no moment, an id that is no GUID in braces or
    /// is another comment's in the workbook, or what <see cref="AddNote"/> refuses.</exception>
    public void AddCommentThread(XlsxCommentThread thread)
    {
        if (ended)
            throw new InvalidOperationException($"The sheet '{Name}' is ended: another sheet was begun, or the workbook completed.");
        var copy = CommentsWrite.Checked(thread, Name);
        Place(copy, [.. copy.Comments.Select(comment => comment.Id).OfType<string>()], nameof(thread));
    }

    /// <summary>Puts a Note or a thread on its cell, which has one at most, and keeps the ids it was given.</summary>
    private void Place(object placed, string[] ids, string parameter)
    {
        var place = CommentsWrite.PlaceOf(placed);
        var at = XlsxCellReference.Format(place.Row, place.Column);
        if (commented.Contains(place))
            throw new ArgumentException($"The cell {at} of the sheet '{Name}' already has a Note or a thread; a cell has one.", parameter);
        owner.TakeCommentIds(ids, $"{at} of the sheet '{Name}'");
        commented.Add(place);
        comments.Add(placed);
    }

    /// <summary>
    /// Gives the sheet its Merged Cells, all of them, at any time before it ends (ECMA-376 Part 1, §18.3.1.55): a
    /// <c>mergeCells</c> element after the cells. What the cells beneath one hold is written as any cell's, and Excel hides it.
    /// </summary>
    /// <param name="cells">The Merged Cells.</param>
    /// <exception cref="InvalidOperationException">The sheet is ended, or already has its Merged Cells.</exception>
    /// <exception cref="ArgumentException">A Merged Cell of one cell or outside the sheet, or two that share a cell: Excel repairs such
    /// a file by dropping them. One over an Excel Table of the sheet is refused as the sheet ends.</exception>
    public void MergeCells(IReadOnlyList<XlsxMergedCell> cells)
    {
        if (ended)
            throw new InvalidOperationException($"The sheet '{Name}' is ended: another sheet was begun, or the workbook completed.");
        ArgumentNullException.ThrowIfNull(cells);
        if (merged is not null)
            throw new InvalidOperationException($"The sheet '{Name}' already has its Merged Cells; they are given at once.");
        XlsxMergedCell[] copy = [.. cells.Select(cell => cell ?? throw new ArgumentNullException(nameof(cells)))];
        MergedCellsPart.Check(copy, nameof(cells));
        merged = copy;
    }

    internal static void CheckAutoFilter(XlsxAutoFilter filter)
    {
        if (filter.HeaderRow < 0 || filter.FirstColumn < 0 || filter.LastRow >= XlsxCellReference.MaxRows || filter.LastColumn >= XlsxCellReference.MaxColumns
            || filter.LastRow <= filter.HeaderRow || filter.LastColumn < filter.FirstColumn)
        {
            throw new ArgumentException(string.Create(CultureInfo.InvariantCulture,
                $"The AutoFilter's range, rows {filter.HeaderRow} to {filter.LastRow} and columns {filter.FirstColumn} to {filter.LastColumn}, is not a header row and the rows below it inside the sheet."), nameof(filter));
        }
        var seen = new HashSet<int>();
        foreach (var column in filter.Columns)
        {
            if (column.Column < 0 || column.Column > filter.LastColumn - filter.FirstColumn)
                throw new ArgumentException(string.Create(CultureInfo.InvariantCulture, $"The AutoFilter over {filter.Reference} has no column {column.Column}."), nameof(filter));
            if (!seen.Add(column.Column))
                throw new ArgumentException(string.Create(CultureInfo.InvariantCulture, $"The AutoFilter over {filter.Reference} filters its column {column.Column} twice."), nameof(filter));
            switch (column)
            {
                case XlsxValueFilter values:
                    if (values.Values.Any(v => v is null || !XString.Carries(v, true)))
                        throw new ArgumentException("An AutoFilter's value holds a character XML cannot carry: half of a surrogate pair.", nameof(filter));
                    break;
                case XlsxCustomFilters custom:
                    if (custom.Conditions.Count is < 1 or > 2)
                        throw new ArgumentException("A Custom AutoFilter holds one condition or two.", nameof(filter));
                    if (custom.Conditions.Any(c => c is null || !Enum.IsDefined(c.Operator) || c.Value is null || !XString.Carries(c.Value, true)))
                        throw new ArgumentException("A Custom AutoFilter's condition names no operator a file knows, or holds a character XML cannot carry.", nameof(filter));
                    break;
            }
        }
    }

    /// <summary>An AutoFilter as Excel writes one: its range, then each filtered column, a value list or a Custom AutoFilter.</summary>
    internal static void WriteAutoFilter(XmlWriter xml, XlsxAutoFilter filter)
    {
        xml.WriteStartElement("autoFilter");
        xml.WriteAttributeString("ref", filter.Reference);
        foreach (var column in filter.Columns)
        {
            xml.WriteStartElement("filterColumn");
            xml.WriteAttributeString("colId", column.Column.ToString(CultureInfo.InvariantCulture));
            switch (column)
            {
                case XlsxValueFilter values:
                    xml.WriteStartElement("filters");
                    if (values.Blanks)
                        xml.WriteAttributeString("blank", "1");
                    foreach (var value in values.Values)
                    {
                        xml.WriteStartElement("filter");
                        xml.WriteAttributeString("val", XString.Encode(value));
                        xml.WriteEndElement();
                    }
                    xml.WriteEndElement();
                    break;
                case XlsxCustomFilters custom:
                    xml.WriteStartElement("customFilters");
                    if (custom.And)
                        xml.WriteAttributeString("and", "1");
                    foreach (var condition in custom.Conditions)
                    {
                        xml.WriteStartElement("customFilter");
                        // Equal is the operator a file names by naming none, as Excel writes it.
                        if (condition.Operator != XlsxFilterOperator.Equal)
                            xml.WriteAttributeString("operator", OperatorName(condition.Operator));
                        xml.WriteAttributeString("val", XString.Encode(condition.Value));
                        xml.WriteEndElement();
                    }
                    xml.WriteEndElement();
                    break;
            }
            xml.WriteEndElement();
        }
        xml.WriteEndElement();
    }

    private static string OperatorName(XlsxFilterOperator op) => op switch
    {
        XlsxFilterOperator.NotEqual => "notEqual",
        XlsxFilterOperator.GreaterThan => "greaterThan",
        XlsxFilterOperator.GreaterThanOrEqual => "greaterThanOrEqual",
        XlsxFilterOperator.LessThan => "lessThan",
        XlsxFilterOperator.LessThanOrEqual => "lessThanOrEqual",
        _ => "equal",
    };

    /// <summary>
    /// Begins <paramref name="row"/> with the cell format of its own that its empty cells take (<c>customFormat</c>), after
    /// every row written before it; the row's cells, if any, are then written as any others. A row written before, or one
    /// that already holds a cell, is refused.
    /// </summary>
    /// <param name="row">The row and its format.</param>
    public void WriteRow(XlsxRow row)
    {
        ArgumentNullException.ThrowIfNull(row);
        if (ended)
            throw new InvalidOperationException($"The sheet '{Name}' is ended: another sheet was begun, or the workbook completed.");
        if (row.Row < 0 || row.Row >= XlsxCellReference.MaxRows)
            throw new ArgumentException($"The row {row.Row} lies outside the sheet.", nameof(row));
        if (row.Row <= this.row)
        {
            throw new ArgumentException(
                string.Create(CultureInfo.InvariantCulture, $"The row {row.Row + 1} is begun after row {this.row + 1}: a sheet's rows are written in order, each once."),
                nameof(row));
        }
        if (row.StyleIndex < 0 || row.StyleIndex >= owner.Styles.CellFormats.Count)
            throw new ArgumentException($"The row {row.Row + 1} names the cell format {row.StyleIndex}, which the styles do not hold.", nameof(row));
        FillTo(row.Row);
        xml.WriteStartElement("row");
        xml.WriteAttributeString("r", (row.Row + 1).ToString(CultureInfo.InvariantCulture));
        xml.WriteAttributeString("s", row.StyleIndex.ToString(CultureInfo.InvariantCulture));
        xml.WriteAttributeString("customFormat", "1");
        RowState(row.Row);
        rowOpen = true;
        this.row = row.Row;
        column = -1;
    }

    /// <summary>
    /// Writes <paramref name="cell"/>, after every cell written before it in the sheet's order. A
    /// <see cref="XlsxCellType.SharedString"/> is written from its <see cref="XlsxCell.Text"/> into the workbook's shared
    /// strings, whatever its <see cref="XlsxCell.Value"/> says.
    /// </summary>
    /// <param name="cell">The cell.</param>
    public void Write(in XlsxCell cell)
    {
        if (ended)
            throw new InvalidOperationException($"The sheet '{Name}' is ended: another sheet was begun, or the workbook completed.");
        if (cell.Row < 0 || cell.Row >= XlsxCellReference.MaxRows || cell.Column < 0 || cell.Column >= XlsxCellReference.MaxColumns)
            throw new ArgumentException($"The cell at row {cell.Row}, column {cell.Column} lies outside the sheet.", nameof(cell));
        if (cell.Row < row || (cell.Row == row && cell.Column <= column))
        {
            throw new ArgumentException(
                $"The cell {cell.Reference} is written after {(column < 0 ? string.Create(CultureInfo.InvariantCulture, $"row {row + 1}") : XlsxCellReference.Format(row, column))}: a sheet's cells are written row by row, left to right, each once.",
                nameof(cell));
        }
        if (cell.StyleIndex < 0 || cell.StyleIndex >= owner.Styles.CellFormats.Count)
            throw new ArgumentException($"The cell {cell.Reference} names the cell format {cell.StyleIndex}, which the styles do not hold.", nameof(cell));
        // Every argument is checked before anything is written, so that a refused cell leaves the sheet as it was.
        if (cell.Formula is { Kind: XlsxFormulaKind.Shared, SharedIndex: null })
            throw new ArgumentException($"The cell {cell.Reference}'s shared formula names no group.", nameof(cell));
        if (cell.Formula is { } f && (f.Text is null || !XString.Carries(f.Text, encoded: true) || (f.Reference is { } fr && !XString.Carries(fr, encoded: false))))
            throw new ArgumentException($"The cell {cell.Reference}'s Formula holds text XML cannot carry.", nameof(cell));
        var carried = cell.Type switch
        {
            XlsxCellType.SharedString or XlsxCellType.InlineString => cell.Text is null || XString.Carries(cell.Text, encoded: true),
            XlsxCellType.FormulaString => cell.Value is null || XString.Carries(cell.Value, encoded: true),
            _ => cell.Value is null || XString.Carries(cell.Value, encoded: false),
        };
        if (!carried)
            throw new ArgumentException($"The cell {cell.Reference} holds text XML cannot carry: a control character, or half of a surrogate pair.", nameof(cell));
        var header = HeaderOf(cell);
        if (cell.Row != row)
        {
            FillTo(cell.Row);
            xml.WriteStartElement("row");
            xml.WriteAttributeString("r", (cell.Row + 1).ToString(CultureInfo.InvariantCulture));
            RowState(cell.Row);
            rowOpen = true;
            row = cell.Row;
        }
        column = cell.Column;
        if (header is { } counted)
            counted[0]++;
        xml.WriteStartElement("c");
        xml.WriteAttributeString("r", cell.Reference);
        if (cell.StyleIndex != 0)
            xml.WriteAttributeString("s", cell.StyleIndex.ToString(CultureInfo.InvariantCulture));
        var type = cell.Type switch
        {
            XlsxCellType.SharedString => "s",
            XlsxCellType.InlineString => "inlineStr",
            XlsxCellType.FormulaString => "str",
            XlsxCellType.Boolean => "b",
            XlsxCellType.Error => "e",
            XlsxCellType.Date => "d",
            _ => null,
        };
        if (type is not null)
            xml.WriteAttributeString("t", type);
        if (cell.Formula is { IsDynamicArray: true })
        {
            xml.WriteAttributeString("cm", "1");
            owner.HasDynamicArrays = true;
        }
        if (cell.Formula is { } formula)
            WriteFormula(formula, cell);
        switch (cell.Type)
        {
            case XlsxCellType.SharedString:
                xml.WriteElementString("v", owner.Share(cell.Text ?? "").ToString(CultureInfo.InvariantCulture));
                break;
            case XlsxCellType.InlineString:
                xml.WriteStartElement("is");
                XlsxWriter.WriteText(xml, cell.Text ?? "");
                xml.WriteEndElement();
                break;
            case XlsxCellType.FormulaString when cell.Value is not null:
                xml.WriteElementString("v", XString.Encode(cell.Value));
                break;
            default:
                if (cell.Value is not null)
                    xml.WriteElementString("v", cell.Value);
                break;
        }
        xml.WriteEndElement();
    }

    private void WriteFormula(XlsxFormula formula, in XlsxCell cell)
    {
        xml.WriteStartElement("f");
        switch (formula.Kind)
        {
            case XlsxFormulaKind.Shared:
                xml.WriteAttributeString("t", "shared");
                break;
            case XlsxFormulaKind.Array:
                xml.WriteAttributeString("t", "array");
                break;
            case XlsxFormulaKind.DataTable:
                xml.WriteAttributeString("t", "dataTable");
                break;
        }
        if (formula.Reference is not null)
            xml.WriteAttributeString("ref", formula.Reference);
        else if (formula.Kind == XlsxFormulaKind.Array)
            xml.WriteAttributeString("ref", cell.Reference);
        if (formula.SharedIndex is { } si)
            xml.WriteAttributeString("si", si.ToString(CultureInfo.InvariantCulture));
        if (formula.Text.Length > 0)
            xml.WriteString(XString.Encode(formula.Text));
        xml.WriteEndElement();
    }

    /// <summary>Writes every cell of <paramref name="cells"/> in turn, handing the package to the stream between batches.</summary>
    /// <param name="cells">The cells, in the sheet's order.</param>
    /// <param name="cancellationToken">Cancels the write.</param>
    public async ValueTask WriteAsync(IEnumerable<XlsxCell> cells, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(cells);
        var n = 0;
        foreach (var cell in cells)
        {
            Write(cell);
            if (++n % XlsxSheetReader.BatchSize == 0)
                await FlushAsync(cancellationToken).ConfigureAwait(false);
        }
    }

    /// <summary>
    /// Hands what the package holds so far to the stream, asynchronously. What is written stays in memory until then:
    /// call it between batches of a large sheet.
    /// </summary>
    /// <param name="cancellationToken">Cancels the hand-off.</param>
    public ValueTask FlushAsync(CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (!ended)
            xml.Flush();
        return owner.DrainAsync(cancellationToken);
    }

    /// <summary>
    /// The count of header cells written of the table whose header holds <paramref name="cell"/>, or null when none does; a
    /// header's cell that does not hold its column's name as text is refused.
    /// </summary>
    private int[]? HeaderOf(in XlsxCell cell)
    {
        foreach (var (table, _, written) in tables)
        {
            if (!table.HasHeaders || cell.Row != table.HeaderRow || cell.Column < table.FirstColumn || cell.Column >= table.FirstColumn + table.Columns.Count)
                continue;
            var name = table.Columns[cell.Column - table.FirstColumn];
            if (cell.Type is not (XlsxCellType.SharedString or XlsxCellType.InlineString) || cell.Formula is not null
                || !string.Equals(cell.Text, name, StringComparison.Ordinal))
            {
                throw new ArgumentException(
                    $"The cell {cell.Reference} is in the header of the table '{table.Name}', and holds its column's name, '{name}', as text, with no Formula.",
                    nameof(cell));
            }
            return written;
        }
        return null;
    }

    /// <summary>The first hidden run that does not end before <paramref name="row"/>, which is not before any row asked of it before.</summary>
    private XlsxRowRun? RunFrom(int row)
    {
        while (runAt < hidden.Length && hidden[runAt].Last < row)
            runAt++;
        return runAt < hidden.Length ? hidden[runAt] : null;
    }

    /// <summary>The first grouped run that does not end before <paramref name="row"/>, as <see cref="RunFrom"/> finds a hidden one.</summary>
    private XlsxOutlineRun? OutlineFrom(int row)
    {
        while (groupedAt < grouped.Count && grouped[groupedAt].Last < row)
            groupedAt++;
        return groupedAt < grouped.Count ? grouped[groupedAt] : null;
    }

    /// <summary>The first run of rows of a height set by hand that does not end before <paramref name="row"/>, which is not before any row asked of it before.</summary>
    private XlsxRowHeightRun? HeightFrom(int row)
    {
        while (heightAt < heights.Length && heights[heightAt].Last < row)
            heightAt++;
        return heightAt < heights.Length ? heights[heightAt] : null;
    }

    /// <summary>
    /// Writes on the row element open what of <paramref name="row"/> is the sheet's and no cell's: whether it is hidden, its height,
    /// one set by hand or, where the sheet gives every row one, that this row's is fitted, and how it is grouped.
    /// </summary>
    private void RowState(int row)
    {
        if (RunFrom(row) is { } run && run.First <= row)
            xml.WriteAttributeString("hidden", "1");
        if (HeightFrom(row) is { } given && given.First <= row)
        {
            xml.WriteAttributeString("ht", given.Height.ToString("R", CultureInfo.InvariantCulture));
            xml.WriteAttributeString("customHeight", "1");
        }
        else if (defaultHeight is not null)
        {
            xml.WriteAttributeString("ht", FittedHeight);
        }
        if (OutlineFrom(row) is not { } outline || outline.First > row)
            return;
        if (outline.Level > 0)
            xml.WriteAttributeString("outlineLevel", outline.Level.ToString(CultureInfo.InvariantCulture));
        if (outline.Collapsed)
            xml.WriteAttributeString("collapsed", "1");
    }

    /// <summary>
    /// Ends the row open, and writes the rows after the last one begun and before <paramref name="end"/> that hold no cell
    /// but must be listed, each being other than what the sheet says of every row: the hidden ones, or, where the sheet
    /// hides rows by default, the shown ones; those of a height set by hand, or, where the sheet gives every row one,
    /// those of another or of none; and those grouped.
    /// </summary>
    private void FillTo(int end)
    {
        if (rowOpen)
            xml.WriteEndElement();
        rowOpen = false;
        var next = row + 1;
        while (next < end)
        {
            // The rows from here to where a run begins or ends are all listed, or none of them is.
            var run = RunFrom(next);
            var heightRun = HeightFrom(next);
            var outline = OutlineFrom(next);
            var inHidden = run is not null && run.First <= next;
            var height = heightRun is not null && heightRun.First <= next ? heightRun.Height : (double?)null;
            var inGrouped = outline is not null && outline.First <= next;
            var until = Math.Min(Math.Min(end, run is null ? XlsxCellReference.MaxRows : inHidden ? run.Last + 1 : run.First), Math.Min(
                heightRun is null ? XlsxCellReference.MaxRows : height is null ? heightRun.First : heightRun.Last + 1,
                outline is null ? XlsxCellReference.MaxRows : inGrouped ? outline.Last + 1 : outline.First));
            if (inHidden != zeroHeight || height != defaultHeight || inGrouped)
            {
                for (; next < until; next++)
                    ListRow(next);
            }
            next = until;
        }
    }

    /// <summary>Writes <paramref name="row"/> with no cell, for what is the sheet's of it.</summary>
    private void ListRow(int row)
    {
        xml.WriteStartElement("row");
        xml.WriteAttributeString("r", (row + 1).ToString(CultureInfo.InvariantCulture));
        RowState(row);
        xml.WriteEndElement();
    }

    internal void End()
    {
        if (ended)
            return;
        // A table whose header was not written whole would be repaired by Excel: the sheet is not ended, and the caller
        // abandons the workbook (DisposeAsync).
        foreach (var (table, _, written) in tables)
        {
            if (table.HasHeaders && written[0] != table.Columns.Count)
            {
                throw new InvalidOperationException(string.Create(CultureInfo.InvariantCulture,
                    $"The sheet '{Name}' ends with {written[0]} of the {table.Columns.Count} cells of the header of the table '{table.Name}' written; each holds its column's name."));
            }
        }
        if (autoFilter is { } filter && tables.FirstOrDefault(each => filter.HeaderRow <= each.Table.LastRow
            && each.Table.HeaderRow <= filter.LastRow && filter.FirstColumn < each.Table.FirstColumn + each.Table.Columns.Count
            && each.Table.FirstColumn <= filter.LastColumn).Table is { } covered)
        {
            throw new InvalidOperationException($"The AutoFilter of the sheet '{Name}' ({filter.Reference}) covers the table '{covered.Name}' ({covered.Reference}), which has its own.");
        }
        foreach (var (table, _, _) in tables)
        {
            if (merged?.FirstOrDefault(cell => cell.FirstRow <= table.HeaderRow + table.DataRows && table.HeaderRow <= cell.LastRow
                && cell.FirstColumn < table.FirstColumn + table.Columns.Count && table.FirstColumn <= cell.LastColumn) is { } over)
            {
                throw new InvalidOperationException($"The Merged Cell {over.Reference} of the sheet '{Name}' covers cells of the table '{table.Name}' ({table.Reference}), which holds none.");
            }
        }
        ended = true;
        FillTo(XlsxCellReference.MaxRows);
        xml.WriteEndElement();
        if (isProtected)
        {
            // After the cells and before everything else that follows them (CT_Worksheet's sequence), with Excel's defaults.
            xml.WriteStartElement("sheetProtection");
            xml.WriteAttributeString("sheet", "1");
            xml.WriteAttributeString("objects", "1");
            xml.WriteAttributeString("scenarios", "1");
            xml.WriteEndElement();
        }
        if (autoFilter is not null)
            WriteAutoFilter(xml, autoFilter);
        ConditionalFormatWrite.Write(xml, index, conditional);
        DataValidationWrite.Write(xml, validations);
        if (comments.Count > 0)
        {
            xml.WriteStartElement("legacyDrawing");
            xml.WriteAttributeString("id", Names.Relationships, owner.AddComments(new SheetComments(index, comments, columns, hidden)));
            xml.WriteEndElement();
        }
        if (merged is { Length: > 0 })
            MergedCellsPart.Write(xml, merged);
        if (tables.Count > 0)
        {
            xml.WriteStartElement("tableParts");
            xml.WriteAttributeString("count", tables.Count.ToString(CultureInfo.InvariantCulture));
            foreach (var (_, id, _) in tables)
            {
                xml.WriteStartElement("tablePart");
                xml.WriteAttributeString("id", Names.Relationships, id);
                xml.WriteEndElement();
            }
            xml.WriteEndElement();
        }
        // The extension list is left out where nothing stands in it.
        if (ConditionalFormatWrite.HasExtensions(conditional) || validations.Exists(v => v.IsExtension))
        {
            xml.WriteStartElement("extLst");
            ConditionalFormatWrite.WriteExtension(xml, index, conditional, owner.NumberFormatId);
            DataValidationWrite.WriteExtension(xml, validations);
            xml.WriteEndElement();
        }
        xml.WriteEndElement();
        xml.WriteEndDocument();
        xml.Dispose();
    }

    internal void Abandon()
    {
        ended = true;
        try
        {
            xml.Dispose();
        }
        catch (InvalidOperationException)
        {
            // A document left open: it is abandoned whole.
        }
    }
}

/// <summary>
/// A part's stream, counting what is written into it against <see cref="XlsxWriteOptions.MaxUncompressedBytes"/>. Past it,
/// the first write is refused by name and every later one dropped, so that closing the abandoned part throws nothing more.
/// </summary>
internal sealed class CountedPart(XlsxWriter owner, Stream inner, string part, string? sheet) : Stream
{
    public override void Write(byte[] buffer, int offset, int count) => Write(buffer.AsSpan(offset, count));

    public override void Write(ReadOnlySpan<byte> buffer)
    {
        if (owner.Count(buffer.Length, part, sheet))
            inner.Write(buffer);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
            inner.Dispose();
        base.Dispose(disposing);
    }

    public override bool CanRead => false;
    public override bool CanSeek => false;
    public override bool CanWrite => true;
    public override long Length => throw new NotSupportedException();
    public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
    public override void Flush() => inner.Flush();
    public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
    public override void SetLength(long value) => throw new NotSupportedException();
}

/// <summary>
/// Where the zip writes: memory, handed to the output stream asynchronously in <see cref="DrainAsync"/>. The archive writes
/// synchronously; this keeps every write to the caller's stream asynchronous.
/// </summary>
internal sealed class ForwardBuffer : Stream
{
    private MemoryStream pending = new();
    private long position;

    public async ValueTask DrainAsync(Stream output, CancellationToken cancellationToken)
    {
        if (pending.Length == 0)
            return;
        var full = pending;
        pending = new MemoryStream();
        // A memory stream holds less than 2 GiB, and the parts at most XlsxReadOptions.DefaultMaxUncompressedBytes (1 GiB)
        // together, which no compression enlarges past it: the length is an int.
        await output.WriteAsync(full.GetBuffer().AsMemory(0, (int)full.Length), cancellationToken).ConfigureAwait(false);
    }

    public override void Write(byte[] buffer, int offset, int count)
    {
        pending.Write(buffer, offset, count);
        position += count;
    }

    public override void Write(ReadOnlySpan<byte> buffer)
    {
        pending.Write(buffer);
        position += buffer.Length;
    }

    public override bool CanRead => false;
    public override bool CanSeek => false;
    public override bool CanWrite => true;
    public override long Length => throw new NotSupportedException();
    public override long Position { get => position; set => throw new NotSupportedException(); }
    public override void Flush() { }
    public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
    public override void SetLength(long value) => throw new NotSupportedException();
}
