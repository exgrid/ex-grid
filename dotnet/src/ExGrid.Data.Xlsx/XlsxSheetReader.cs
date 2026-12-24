using System.Globalization;
using System.Text;
using System.Xml;

namespace ExGrid.Data.Xlsx;

/// <summary>
/// One worksheet's cells read as a stream (ADR-0330 §9): <see cref="ReadAsync"/> reads the next batch into
/// <see cref="Cells"/>, row by row as the file holds them, and between batches the read reports its progress and yields
/// once a slice has spent its budget. The worksheet is never held as a document; only the batch at hand is.
/// </summary>
public sealed class XlsxSheetReader : IDisposable
{
    /// <summary>The cells a batch holds at most.</summary>
    public const int BatchSize = 4096;

    private readonly XlsxReader owner;
    private readonly int index;
    private readonly Stream stream;
    private readonly XmlReader xml;
    private readonly string part;
    private readonly List<XlsxCell> batch = new(BatchSize);
    private readonly List<XlsxColumn> columns = [];
    private readonly List<XlsxRow> rows = [];
    private readonly List<XlsxElement> other = [];
    private readonly List<XlsxRowRun> hiddenRuns = [];
    private readonly List<XlsxOutlineRun> outlineRuns = [];
    private readonly ConditionalFormatRead conditional;
    private readonly DataValidationRead validations = new();
    private readonly List<XlsxRowHeightRun> heightRuns = [];
    /// <summary>The height every row takes that says none of its own; null where such a row is fitted to its text.</summary>
    private double? defaultHeight;
    private bool zeroHeight;
    private State state;
    private int row = -1;
    private int column = -1;
    private long reported;

    private enum State { Start, Cells, Done }

    internal XlsxSheetReader(XlsxReader owner, int index, XlsxSheetInfo sheet, Stream stream)
    {
        this.owner = owner;
        this.index = index;
        this.stream = stream;
        conditional = new ConditionalFormatRead(owner.DifferentialFormats);
        Sheet = sheet;
        part = sheet.Part!;
        xml = XmlReader.Create(stream, Package.Settings);
    }

    /// <summary>The sheet as the workbook lists it.</summary>
    public XlsxSheetInfo Sheet { get; }

    /// <summary>The cells of the batch the last <see cref="ReadAsync"/> read, in the file's order.</summary>
    public IReadOnlyList<XlsxCell> Cells => batch;

    /// <summary>
    /// The rows the last <see cref="ReadAsync"/> began that record a cell format of their own (<c>customFormat</c>), in the
    /// file's order. A row comes in the batch that holds its first cell, or in an earlier one.
    /// </summary>
    public IReadOnlyList<XlsxRow> Rows => rows;

    /// <summary>The worksheet's column widths, complete once the first <see cref="ReadAsync"/> has returned: they come before the cells.</summary>
    public IReadOnlyList<XlsxColumn> Columns => columns;

    /// <summary>
    /// Every element of the worksheet the reader does not read, beside its cells and columns, in the file's order, complete
    /// once <see cref="ReadAsync"/> has returned false: <c>dimension</c>, <c>sheetViews</c> (of which only
    /// <see cref="FrozenPanes"/> is read), <c>sheetFormatPr</c>, <c>hyperlinks</c>,
    /// <c>drawing</c>, <c>legacyDrawing</c> (notes), <c>tableParts</c>, <c>sheetProtection</c>, <c>pageMargins</c>,
    /// <c>pageSetup</c>, <c>extLst</c> (of which only <see cref="ConditionalFormats"/> and <see cref="DataValidations"/> are read) and the rest, each with its
    /// attributes, its text and its children as far as <see cref="XlsxElement"/> keeps them. None of it is judged here: whether an
    /// element holds anything that matters is for the reader of the file to say.
    /// </summary>
    public IReadOnlyList<XlsxElement> OtherElements => other;

    /// <summary>Whether a row read so far sets a height of its own.</summary>
    public bool CustomRowHeights { get; private set; }

    /// <summary>Whether a row read so far is hidden.</summary>
    public bool HiddenRows { get; private set; }

    /// <summary>
    /// The runs of rows hidden, read so far, in order and none touching the next: the rows marked hidden, and, where the
    /// sheet hides its rows by default (<c>zeroHeight</c>), every row it does not list. Complete once
    /// <see cref="ReadAsync"/> has returned false.
    /// </summary>
    public IReadOnlyList<XlsxRowRun> HiddenRowRuns => hiddenRuns;

    /// <summary>
    /// The rows read so far that are in a group (<c>outlineLevel</c>) or mark one collapsed (<c>collapsed</c>), as runs in order,
    /// two that touch differing in one or the other. On which side of a group its summary stands is <c>sheetPr</c>'s
    /// <c>outlinePr</c>, among <see cref="OtherElements"/>.
    /// </summary>
    public IReadOnlyList<XlsxOutlineRun> RowOutlineRuns => outlineRuns;

    /// <summary>
    /// The runs of rows whose height is set by hand (<c>customHeight</c>), read so far, in order, each with its height in
    /// points: the rows that set one, and, where the sheet gives every row a height by default (<c>sheetFormatPr</c>'s
    /// <c>customHeight</c>), every row that says none of its own. A height the file only notes, fitted to the row's text by
    /// the application that wrote it (<c>ht</c> without <c>customHeight</c>), is not one. Complete once
    /// <see cref="ReadAsync"/> has returned false.
    /// </summary>
    public IReadOnlyList<XlsxRowHeightRun> RowHeights => heightRuns;

    /// <summary>Whether the sheet's view freezes panes; known once the first <see cref="ReadAsync"/> has returned.</summary>
    public bool FrozenPanes { get; private set; }

    /// <summary>
    /// The worksheet's AutoFilter, read whole, or null where it has none; complete once <see cref="ReadAsync"/> has returned
    /// false. Its <c>&lt;autoFilter&gt;</c> is not among <see cref="OtherElements"/>.
    /// </summary>
    public XlsxAutoFilterRead? AutoFilter { get; private set; }

    /// <summary>The worksheet's <c>&lt;mergeCells&gt;</c> as read, or null where none is read yet.</summary>
    private (IReadOnlyList<XlsxMergedCell> Cells, IReadOnlyList<string> NotRead)? merged;

    /// <summary>
    /// The worksheet's Merged Cells, every one, in the file's order, each of two cells or more; complete once
    /// <see cref="ReadAsync"/> has returned false. Two may share a cell: that is for the reader of the file to judge.
    /// <c>&lt;mergeCells&gt;</c> is not among <see cref="OtherElements"/>.
    /// </summary>
    public IReadOnlyList<XlsxMergedCell> MergedCells => merged?.Cells ?? [];

    /// <summary>
    /// The references of <c>&lt;mergeCells&gt;</c> that name no range of the sheet's cells, as the file writes them (empty for one it
    /// leaves out); complete once <see cref="ReadAsync"/> has returned false.
    /// </summary>
    public IReadOnlyList<string> MergedCellsNotRead => merged?.NotRead ?? [];

    /// <summary>
    /// The worksheet's conditional formats, its own and its extension list's, complete once <see cref="ReadAsync"/> has returned
    /// false. Its <c>&lt;conditionalFormatting&gt;</c> elements are not among <see cref="OtherElements"/>.
    /// </summary>
    public XlsxConditionalFormatsRead ConditionalFormats => conditional.Read;

    /// <summary>
    /// The worksheet's data validations, its own and its extension list's, complete once <see cref="ReadAsync"/> has returned false.
    /// Its <c>&lt;dataValidations&gt;</c> is not among <see cref="OtherElements"/>.
    /// </summary>
    public XlsxDataValidationsRead DataValidations => validations.Read;

    /// <summary>
    /// Reads the next batch of cells into <see cref="Cells"/>; false when the worksheet has no more. Refuses the file by name
    /// (<see cref="XlsxException"/>) on a cell it cannot read, or past <see cref="XlsxReadOptions.MaxCells"/>.
    /// </summary>
    public async ValueTask<bool> ReadAsync()
    {
        batch.Clear();
        rows.Clear();
        if (state == State.Done)
            return false;
        await owner.CheckpointAsync(index).ConfigureAwait(false);
        try
        {
            if (state == State.Start)
                ReadHead();
            if (state == State.Cells)
                ReadCells();
            if (state == State.Done)
                ReadTail();
        }
        catch (XmlException e)
        {
            throw owner.Package.Refuse(e, part, Sheet.Name);
        }
        finally
        {
            var now = stream.Position;
            owner.CountBytes(now - reported);
            reported = now;
        }
        if (state == State.Done)
            owner.Report(index);
        // A last batch of formatted rows with no cell is still a batch: their formats are read.
        return batch.Count > 0 || rows.Count > 0 || state != State.Done;
    }

    /// <summary>Reads up to the cells: the root, and the children before <c>&lt;sheetData&gt;</c>.</summary>
    private void ReadHead()
    {
        xml.MoveToContent();
        if (xml.NamespaceURI.StartsWith(Names.StrictPrefix, StringComparison.Ordinal))
            throw new XlsxException(XlsxRefusal.StrictOpenXml, "The worksheet is saved as Strict Open XML, which is not read.", part, Sheet.Name);
        if (xml.LocalName != "worksheet")
            throw new XlsxException(XlsxRefusal.Malformed, $"The worksheet part's root is <{xml.LocalName}>, not <worksheet>.", part, Sheet.Name);
        if (xml.IsEmptyElement)
        {
            state = State.Done;
            return;
        }
        var depth = xml.Depth;
        xml.Read();
        while (!xml.EOF && !(xml.NodeType == XmlNodeType.EndElement && xml.Depth == depth))
        {
            if (xml.NodeType != XmlNodeType.Element)
            {
                xml.Read();
                continue;
            }
            switch (xml.LocalName)
            {
                case "sheetData":
                    if (xml.IsEmptyElement)
                    {
                        xml.Read();
                        state = State.Done;
                        EndRows();
                    }
                    else
                    {
                        xml.Read();
                        state = State.Cells;
                    }
                    return;
                case "cols":
                    ReadColumns();
                    break;
                case "sheetViews":
                    var views = ReadElement(0);
                    other.Add(views);
                    FrozenPanes = views.Children.Any(view => view.Children.Any(pane => pane.Name == "pane" && pane.Attribute("state") is "frozen" or "frozenSplit"));
                    break;
                case "sheetFormatPr":
                    var format = ReadElement(0);
                    other.Add(format);
                    // Rows hidden by default: every row the sheet does not list is hidden (ECMA-376 Part 1, §18.3.1.81).
                    zeroHeight = XlsxReader.Bool(format.Attribute("zeroHeight"));
                    // A height set on every row of the sheet: a row that says none of its own takes it.
                    if (XlsxReader.Bool(format.Attribute("customHeight")) && format.Attribute("defaultRowHeight") is { } everyHeight)
                        defaultHeight = XlsxReader.Double(everyHeight, part);
                    break;
                default:
                    other.Add(ReadElement(0));
                    break;
            }
        }
        state = State.Done;
        EndRows();
    }

    /// <summary>Hides the rows from <paramref name="first"/> to <paramref name="last"/>, joining the run before where they touch it.</summary>
    private void Hide(int first, int last)
    {
        HiddenRows = true;
        if (hiddenRuns.Count > 0 && hiddenRuns[^1].Last + 1 >= first)
            hiddenRuns[^1] = hiddenRuns[^1] with { Last = last };
        else
            hiddenRuns.Add(new XlsxRowRun(first, last));
    }

    /// <summary>An outline level as the file writes it, 0 when it writes none: a whole number from 0 to 7 (ECMA-376 Part 1, §18.3.1.73).</summary>
    private int LevelOf(string? text, string what)
    {
        if (text is null)
            return 0;
        var level = XlsxReader.Int(text, part, Sheet.Name);
        if (level is < 0 or > XlsxCellReference.MaxOutlineLevel)
        {
            throw new XlsxException(XlsxRefusal.Malformed, string.Create(CultureInfo.InvariantCulture,
                $"{what} at the outline level {level}, and a worksheet has the levels 0 to {XlsxCellReference.MaxOutlineLevel}."), part, Sheet.Name);
        }
        return level;
    }

    /// <summary>Records how <paramref name="row"/> is grouped, joining the run before where the two touch and are grouped alike.</summary>
    private void Group(int row, int level, bool collapsed)
    {
        if (level == 0 && !collapsed)
            return;
        if (outlineRuns.Count > 0 && outlineRuns[^1] is var before && before.Last == row - 1 && before.Level == level && before.Collapsed == collapsed)
            outlineRuns[^1] = before with { Last = row };
        else
            outlineRuns.Add(new XlsxOutlineRun(row, row, level, collapsed));
    }

    /// <summary>Gives the rows from <paramref name="first"/> to <paramref name="last"/> a height set by hand, joining the run before where they touch it at the same height.</summary>
    private void Heighten(int first, int last, double height)
    {
        if (heightRuns.Count > 0 && heightRuns[^1].Last + 1 == first && heightRuns[^1].Height == height)
            heightRuns[^1] = heightRuns[^1] with { Last = last };
        else
            heightRuns.Add(new XlsxRowHeightRun(first, last, height));
    }

    /// <summary>Takes the rows after the last one listed and before <paramref name="end"/>, which the sheet does not list: hidden, and of a height set by hand, where it says so of every row.</summary>
    private void SkipRows(int end)
    {
        if (row + 1 >= end)
            return;
        if (zeroHeight)
            Hide(row + 1, end - 1);
        if (defaultHeight is { } height)
            Heighten(row + 1, end - 1, height);
    }

    /// <summary>Ends the rows: what the sheet says of every row it says of those after the last it lists.</summary>
    private void EndRows() => SkipRows(XlsxCellReference.MaxRows);

    private void ReadColumns()
    {
        if (xml.IsEmptyElement)
        {
            xml.Read();
            return;
        }
        var depth = xml.Depth;
        xml.Read();
        while (!xml.EOF && !(xml.NodeType == XmlNodeType.EndElement && xml.Depth == depth))
        {
            if (xml.NodeType == XmlNodeType.Element && xml.LocalName == "col")
            {
                var min = xml.GetAttribute("min") is { } a ? XlsxReader.Int(a, part, Sheet.Name) : 0;
                var max = xml.GetAttribute("max") is { } b ? XlsxReader.Int(b, part, Sheet.Name) : min;
                if (min < 1 || max < min || max > XlsxCellReference.MaxColumns)
                    throw new XlsxException(XlsxRefusal.Malformed, $"A column range {min} to {max} lies outside the sheet's columns.", part, Sheet.Name);
                double? width = xml.GetAttribute("width") is { } w ? XlsxReader.Double(w, part) : null;
                var hidden = XlsxReader.Bool(xml.GetAttribute("hidden"));
                var outlineLevel = LevelOf(xml.GetAttribute("outlineLevel"), string.Create(CultureInfo.InvariantCulture, $"The columns {min} to {max} are"));
                var style = xml.GetAttribute("style") is { } s ? XlsxReader.Int(s, part, Sheet.Name) : 0;
                if (style < 0 || style >= owner.Styles.CellFormats.Count)
                {
                    throw new XlsxException(XlsxRefusal.Malformed, string.Create(CultureInfo.InvariantCulture,
                        $"The columns {min} to {max} name the cell format {style}, which the styles do not hold."), part, Sheet.Name);
                }
                columns.Add(new XlsxColumn(min - 1, max - 1, width, hidden, style, XlsxReader.Bool(xml.GetAttribute("bestFit")),
                    width is null || XlsxReader.Bool(xml.GetAttribute("customWidth")))
                {
                    OutlineLevel = outlineLevel,
                    Collapsed = XlsxReader.Bool(xml.GetAttribute("collapsed")),
                });
            }
            if (xml.NodeType == XmlNodeType.Element)
                xml.Skip();
            else
                xml.Read();
        }
        xml.Read();
    }

    /// <summary>
    /// The element at the reader, kept as <see cref="XlsxElement"/> keeps it, <paramref name="depth"/> levels below the
    /// worksheet's element; the reader is left past its end.
    /// </summary>
    private XlsxElement ReadElement(int depth)
    {
        var name = xml.LocalName;
        var attributes = new Dictionary<string, string>(StringComparer.Ordinal);
        if (xml.MoveToFirstAttribute())
        {
            do
            {
                if (xml.NamespaceURI != "http://www.w3.org/2000/xmlns/") attributes.TryAdd(xml.LocalName, xml.Value);
            }
            while (xml.MoveToNextAttribute());
            xml.MoveToElement();
        }
        if (xml.IsEmptyElement)
        {
            xml.Read();
            return new XlsxElement(name, attributes, [], null, false);
        }
        var children = new List<XlsxElement>();
        StringBuilder? text = null;
        var cut = false;
        var end = xml.Depth;
        xml.Read();
        while (!xml.EOF && !(xml.NodeType == XmlNodeType.EndElement && xml.Depth == end))
        {
            switch (xml.NodeType)
            {
                case XmlNodeType.Element when depth < XlsxElement.MaxDepth && children.Count < XlsxElement.MaxChildren:
                    children.Add(ReadElement(depth + 1));
                    break;
                case XmlNodeType.Element:
                    cut = true;
                    xml.Skip();
                    break;
                case XmlNodeType.Text or XmlNodeType.CDATA or XmlNodeType.SignificantWhitespace:
                    text ??= new StringBuilder();
                    var value = xml.Value;
                    text.Append(value, 0, Math.Min(value.Length, XlsxElement.MaxText - text.Length));
                    xml.Read();
                    break;
                default:
                    xml.Read();
                    break;
            }
        }
        xml.Read();
        return new XlsxElement(name, attributes, children, text?.ToString(), cut);
    }

    /// <summary>Reads cells until the batch is full or <c>&lt;sheetData&gt;</c> ends.</summary>
    private void ReadCells()
    {
        // Formatted rows count toward the batch, so that rows formatted with no cell are not gathered without end.
        while (batch.Count + rows.Count < BatchSize)
        {
            if (xml.EOF)
                throw new XlsxException(XlsxRefusal.Malformed, "The worksheet ends inside its cells.", part, Sheet.Name);
            switch (xml.NodeType)
            {
                case XmlNodeType.Element when xml.LocalName == "row":
                    StartRow();
                    if (xml.IsEmptyElement)
                        xml.Skip();
                    else
                        xml.Read();
                    break;
                case XmlNodeType.Element when xml.LocalName == "c":
                    ReadCell();
                    break;
                case XmlNodeType.Element:
                    xml.Skip();
                    break;
                case XmlNodeType.EndElement when xml.LocalName == "sheetData":
                    xml.Read();
                    state = State.Done;
                    EndRows();
                    return;
                default:
                    xml.Read();
                    break;
            }
        }
    }

    private void StartRow()
    {
        var r = row + 1;
        string? style = null;
        var customFormat = false;
        var hidden = false;
        string? outlineLevel = null;
        var collapsed = false;
        var customHeight = false;
        string? height = null;
        if (xml.MoveToFirstAttribute())
        {
            do
            {
                switch (xml.LocalName)
                {
                    case "r":
                        r = XlsxReader.Int(xml.Value, part, Sheet.Name) - 1;
                        break;
                    case "customHeight":
                        customHeight = XlsxReader.Bool(xml.Value);
                        break;
                    case "ht":
                        height = xml.Value;
                        break;
                    case "hidden":
                        hidden = XlsxReader.Bool(xml.Value);
                        break;
                    case "outlineLevel":
                        outlineLevel = xml.Value;
                        break;
                    case "collapsed":
                        collapsed = XlsxReader.Bool(xml.Value);
                        break;
                    case "s":
                        style = xml.Value;
                        break;
                    case "customFormat":
                        customFormat = XlsxReader.Bool(xml.Value);
                        break;
                }
            }
            while (xml.MoveToNextAttribute());
            xml.MoveToElement();
        }
        if (r < 0 || r >= XlsxCellReference.MaxRows)
            throw new XlsxException(XlsxRefusal.Malformed, string.Create(CultureInfo.InvariantCulture, $"Row {r + 1} lies outside the sheet's rows."), part, Sheet.Name);
        if (r <= row)
        {
            throw new XlsxException(XlsxRefusal.Malformed, string.Create(CultureInfo.InvariantCulture,
                $"Row {r + 1} comes after row {row + 1}: a worksheet's rows are in order, each once."), part, Sheet.Name);
        }
        // Where rows are hidden by default, those the sheet skips are; a row it lists is hidden where it says so.
        SkipRows(r);
        if (hidden)
            Hide(r, r);
        Group(r, LevelOf(outlineLevel, string.Create(CultureInfo.InvariantCulture, $"Row {r + 1} is")), collapsed);
        if (customHeight)
            CustomRowHeights = true;
        // A height without customHeight is one the application that wrote the file fitted to the row's text, for its own font.
        var set = height is null ? defaultHeight : customHeight ? XlsxReader.Double(height, part) : (double?)null;
        if (set is { } given)
            Heighten(r, r, given);
        row = r;
        column = -1;
        if (!customFormat)
            return;
        // A row's s counts only beside customFormat (ECMA-376 Part 1, §18.3.1.73); without it the row records no format.
        var index = style is null ? 0 : XlsxReader.Int(style, part, Sheet.Name);
        if (index < 0 || index >= owner.Styles.CellFormats.Count)
        {
            throw new XlsxException(XlsxRefusal.Malformed, string.Create(CultureInfo.InvariantCulture,
                $"Row {r + 1} names the cell format {index}, which the styles do not hold."), part, Sheet.Name);
        }
        rows.Add(new XlsxRow(r, index));
    }

    private void ReadCell()
    {
        string? reference = null, type = null, style = null, metadata = null;
        if (xml.MoveToFirstAttribute())
        {
            do
            {
                switch (xml.LocalName)
                {
                    case "r":
                        reference = xml.Value;
                        break;
                    case "t":
                        type = xml.Value;
                        break;
                    case "s":
                        style = xml.Value;
                        break;
                    case "cm":
                        metadata = xml.Value;
                        break;
                }
            }
            while (xml.MoveToNextAttribute());
            xml.MoveToElement();
        }
        int r, c;
        if (reference is null)
        {
            r = row < 0 ? 0 : row;
            c = column + 1;
            if (c >= XlsxCellReference.MaxColumns)
                throw new XlsxException(XlsxRefusal.Malformed, "A cell lies past the sheet's last column.", part, Sheet.Name);
        }
        else if (!XlsxCellReference.TryParse(reference, out r, out c))
        {
            throw new XlsxException(XlsxRefusal.Malformed, $"'{reference}' is not a cell of the sheet.", part, Sheet.Name);
        }
        else if (row >= 0 && r != row)
        {
            throw new XlsxException(XlsxRefusal.Malformed, string.Create(CultureInfo.InvariantCulture, $"The cell is written inside row {row + 1}, not its own."),
                part, Sheet.Name, reference);
        }
        else if (c <= column)
        {
            throw new XlsxException(XlsxRefusal.Malformed,
                $"The cell comes after {XlsxCellReference.Format(r, column)}: a row's cells are in order, each once.", part, Sheet.Name, reference);
        }
        row = r;
        column = c;
        owner.CountCell(Sheet, r, c);
        var cellType = type switch
        {
            null or "n" => XlsxCellType.Number,
            "s" => XlsxCellType.SharedString,
            "inlineStr" => XlsxCellType.InlineString,
            "str" => XlsxCellType.FormulaString,
            "b" => XlsxCellType.Boolean,
            "e" => XlsxCellType.Error,
            "d" => XlsxCellType.Date,
            _ => throw new XlsxException(XlsxRefusal.Malformed, $"'{type}' is not a cell type.", part, Sheet.Name, XlsxCellReference.Format(r, c)),
        };
        var styleIndex = style is null ? 0 : XlsxReader.Int(style, part, Sheet.Name, XlsxCellReference.Format(r, c));
        if (styleIndex < 0 || styleIndex >= owner.Styles.CellFormats.Count)
        {
            throw new XlsxException(XlsxRefusal.Malformed, string.Create(CultureInfo.InvariantCulture,
                $"The cell names the cell format {styleIndex}, which the styles do not hold."), part, Sheet.Name, XlsxCellReference.Format(r, c));
        }
        string? value = null, text = null;
        XlsxFormula? formula = null;
        var rich = false;
        if (xml.IsEmptyElement)
        {
            xml.Read();
        }
        else
        {
            var depth = xml.Depth;
            xml.Read();
            while (!xml.EOF && !(xml.NodeType == XmlNodeType.EndElement && xml.Depth == depth))
            {
                if (xml.NodeType != XmlNodeType.Element)
                {
                    xml.Read();
                    continue;
                }
                switch (xml.LocalName)
                {
                    case "v":
                        value = xml.ReadElementContentAsString();
                        break;
                    case "f":
                        formula = ReadFormula(metadata, r, c);
                        break;
                    case "is":
                        (text, rich) = XlsxReader.ReadText(xml);
                        xml.Read();
                        break;
                    default:
                        xml.Skip();
                        break;
                }
            }
            xml.Read();
        }
        switch (cellType)
        {
            case XlsxCellType.SharedString:
                if (value is null || !int.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out var at) || at >= owner.SharedStrings.Count)
                {
                    throw new XlsxException(XlsxRefusal.Malformed, $"The cell names the shared string '{value}', which the workbook does not hold.",
                        part, Sheet.Name, XlsxCellReference.Format(r, c));
                }
                text = owner.SharedStrings[at];
                rich = owner.SharedStrings.IsRich(at);
                break;
            case XlsxCellType.InlineString:
                text ??= "";
                break;
            case XlsxCellType.FormulaString when value is not null:
                value = XString.Decode(value);
                break;
        }
        batch.Add(new XlsxCell(r, c, cellType, value, text, formula, styleIndex, rich));
    }

    private XlsxFormula ReadFormula(string? metadata, int r, int c)
    {
        string? kind = null, reference = null, shared = null;
        if (xml.MoveToFirstAttribute())
        {
            do
            {
                switch (xml.LocalName)
                {
                    case "t":
                        kind = xml.Value;
                        break;
                    case "ref":
                        reference = xml.Value;
                        break;
                    case "si":
                        shared = xml.Value;
                        break;
                }
            }
            while (xml.MoveToNextAttribute());
            xml.MoveToElement();
        }
        var formulaKind = kind switch
        {
            null or "normal" => XlsxFormulaKind.Normal,
            "shared" => XlsxFormulaKind.Shared,
            "array" => XlsxFormulaKind.Array,
            "dataTable" => XlsxFormulaKind.DataTable,
            _ => throw new XlsxException(XlsxRefusal.Malformed, $"'{kind}' is not a kind of Formula.", part, Sheet.Name, XlsxCellReference.Format(r, c)),
        };
        int? si = shared is null ? null : XlsxReader.Int(shared, part, Sheet.Name, XlsxCellReference.Format(r, c));
        if (formulaKind == XlsxFormulaKind.Shared && si is null)
            throw new XlsxException(XlsxRefusal.Malformed, "A shared formula names no group (si).", part, Sheet.Name, XlsxCellReference.Format(r, c));
        var dynamic = formulaKind == XlsxFormulaKind.Array && metadata is not null
            && int.TryParse(metadata, NumberStyles.None, CultureInfo.InvariantCulture, out var cm) && owner.IsDynamicArray(cm);
        var text = XString.Decode(xml.ReadElementContentAsString());
        return new XlsxFormula(text, formulaKind, reference, si, dynamic);
    }

    private void ReadTail()
    {
        while (!xml.EOF)
        {
            if (xml.NodeType == XmlNodeType.Element)
            {
                // The AutoFilter and the Merged Cells are read whole: each may list more than an XlsxElement keeps.
                if (xml.LocalName == "autoFilter" && AutoFilter is null)
                {
                    AutoFilter = AutoFilterRead.Of(WholeElement.Read(xml));
                }
                else if (xml.LocalName == "conditionalFormatting")
                {
                    conditional.Formatting(WholeElement.Read(xml));
                }
                else if (xml.LocalName == "dataValidations")
                {
                    validations.Validations(WholeElement.Read(xml), isExtension: false);
                }
                else if (xml.LocalName == "extLst")
                {
                    var extensions = WholeElement.Read(xml);
                    conditional.Extensions(extensions);
                    validations.Extensions(extensions);
                    other.Add(extensions.Kept(0));
                }
                else if (xml.LocalName == "mergeCells" && merged is null)
                {
                    merged = MergedCellsPart.Read(WholeElement.Read(xml));
                }
                else
                {
                    other.Add(ReadElement(0));
                }
            }
            else
            {
                xml.Read();
            }
        }
    }

    /// <summary>Closes the worksheet's part.</summary>
    public void Dispose() => xml.Dispose();
}
