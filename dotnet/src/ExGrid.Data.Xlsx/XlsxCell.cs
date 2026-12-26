namespace ExGrid.Data.Xlsx;

/// <summary>What a cell's value is, as its <c>t</c> attribute writes it (ECMA-376 <c>ST_CellType</c>).</summary>
public enum XlsxCellType
{
    /// <summary>A number (<c>t="n"</c>, or no <c>t</c>): the value is its decimal text, invariant. A cell with no value is a number with none.</summary>
    Number,

    /// <summary>Text held in the shared strings (<c>t="s"</c>): the value is its index, and <see cref="XlsxCell.Text"/> the text.</summary>
    SharedString,

    /// <summary>Text written in the cell itself (<c>t="inlineStr"</c>): <see cref="XlsxCell.Text"/> is the text.</summary>
    InlineString,

    /// <summary>A Formula's text result (<c>t="str"</c>): the value is the text.</summary>
    FormulaString,

    /// <summary>A boolean (<c>t="b"</c>): the value is <c>0</c> or <c>1</c>.</summary>
    Boolean,

    /// <summary>An Error Value (<c>t="e"</c>): the value is its text, as <c>#DIV/0!</c>.</summary>
    Error,

    /// <summary>A date in ISO 8601 (<c>t="d"</c>), which Excel itself never writes.</summary>
    Date,
}

/// <summary>How a Formula is written (ECMA-376 <c>ST_CellFormulaType</c>).</summary>
public enum XlsxFormulaKind
{
    /// <summary>A Formula of the cell's own.</summary>
    Normal,

    /// <summary>
    /// A shared formula: the master carries the text, the range it covers (<see cref="XlsxFormula.Reference"/>) and its
    /// index (<see cref="XlsxFormula.SharedIndex"/>); every other cell of the group carries only the index, and its
    /// Formula is the master's moved to it.
    /// </summary>
    Shared,

    /// <summary>
    /// An array formula over <see cref="XlsxFormula.Reference"/>: a dynamic array that spills when
    /// <see cref="XlsxFormula.IsDynamicArray"/>, and a legacy multi-cell array formula otherwise.
    /// </summary>
    Array,

    /// <summary>A What-If data table.</summary>
    DataTable,
}

/// <summary>A cell's Formula as the file writes it: its text, without the leading <c>=</c>, and how it is shared.</summary>
/// <param name="Text">The Formula's text as stored, Excel's <c>_xlfn.</c> and <c>_xlws.</c> prefixes included; empty for a cell
/// that takes a shared formula from its master.</param>
/// <param name="Kind">How it is written.</param>
/// <param name="Reference">The range a shared formula's master or an array formula covers, as <c>A1:A10</c>; otherwise null.</param>
/// <param name="SharedIndex">A shared formula's group (<c>si</c>); otherwise null.</param>
/// <param name="IsDynamicArray">Whether an array formula is a dynamic array that spills (Excel 365), as the
/// workbook's cell metadata marks one; false for any other.</param>
public sealed record XlsxFormula(string Text, XlsxFormulaKind Kind = XlsxFormulaKind.Normal, string? Reference = null, int? SharedIndex = null, bool IsDynamicArray = false);

/// <summary>
/// One cell as a worksheet writes it (ADR-0330 §9): its place, its type, its value as written, its Formula and its
/// style. Nothing is interpreted: a number is its text, a Formula its stored text, a style its index into
/// <see cref="XlsxStyles.CellFormats"/>.
/// </summary>
/// <param name="Row">The cell's row, from zero (row 1 is 0).</param>
/// <param name="Column">The cell's column, from zero (column A is 0).</param>
/// <param name="Type">What the value is.</param>
/// <param name="Value">The value as written (<c>&lt;v&gt;</c>), or null for a cell with none: a cell that carries only a style,
/// or an inline string.</param>
/// <param name="Text">The text of a <see cref="XlsxCellType.SharedString"/> or <see cref="XlsxCellType.InlineString"/>; otherwise null.
/// Writing a shared string takes this text, not <paramref name="Value"/>.</param>
/// <param name="Formula">The Formula, or null.</param>
/// <param name="StyleIndex">The index into <see cref="XlsxStyles.CellFormats"/> (<c>s</c>); 0 when the cell names none.</param>
/// <param name="IsRichText">Whether the text came in runs of their own formatting, which are not carried; the text is.</param>
public readonly record struct XlsxCell(
    int Row, int Column, XlsxCellType Type, string? Value, string? Text = null, XlsxFormula? Formula = null, int StyleIndex = 0, bool IsRichText = false)
{
    /// <summary>The cell's place as <c>B7</c>.</summary>
    public string Reference => XlsxCellReference.Format(Row, Column);
}

/// <summary>A column range's width, as <c>&lt;col&gt;</c> writes it.</summary>
/// <param name="First">The first column of the range, from zero.</param>
/// <param name="Last">The last column of the range, from zero.</param>
/// <param name="Width">The width in Excel's own unit (characters of the default font's widest digit, with padding), or null when
/// the range sets none.</param>
/// <param name="Hidden">Whether the columns are hidden.</param>
/// <param name="StyleIndex">The style the columns' empty cells take, or 0.</param>
/// <param name="BestFit">Whether the width is marked as fitted to what the columns hold (<c>bestFit</c>). Excel marks it both where a
/// typed entry widened the column, which a longer entry widens again, and where the column was fitted on purpose (a double-click
/// on its edge, AutoFit Column Width); the file does not say which.</param>
/// <param name="CustomWidth">Whether the width is one set for the columns (<c>customWidth</c>), rather than the default width written
/// only so that a range that records a style has a width.</param>
public sealed record XlsxColumn(int First, int Last, double? Width, bool Hidden = false, int StyleIndex = 0, bool BestFit = false, bool CustomWidth = true)
{
    /// <summary>How many of the sheet's groups hold the columns (<c>outlineLevel</c>), 0 to 7.</summary>
    public int OutlineLevel { get; init; }

    /// <summary>Whether the group beside the columns is collapsed (<c>collapsed</c>): the mark is on the column that summarises the group.</summary>
    public bool Collapsed { get; init; }
}

/// <summary>
/// The rows and columns a sheet's view freezes (<c>&lt;pane state="frozen"&gt;</c>): the first <paramref name="Rows"/> rows stay
/// at the top and the first <paramref name="Columns"/> columns at the left while the rest scrolls. One of them is at least 1.
/// </summary>
/// <param name="Rows">The rows frozen at the top, from the first: 0 for none.</param>
/// <param name="Columns">The columns frozen at the left, from the first: 0 for none.</param>
public sealed record XlsxFrozenPanes(int Rows, int Columns);

/// <summary>A run of rows, from <paramref name="First"/> to <paramref name="Last"/>, both from zero and both inside it: the rows a sheet hides.</summary>
/// <param name="First">The run's first row, from zero (row 1 is 0).</param>
/// <param name="Last">The run's last row, from zero, not before <paramref name="First"/>.</param>
public sealed record XlsxRowRun(int First, int Last);

/// <summary>A run of rows grouped alike (<c>&lt;row outlineLevel="…" collapsed="…"&gt;</c>), from <paramref name="First"/> to <paramref name="Last"/>, both from zero and both inside it.</summary>
/// <param name="First">The run's first row, from zero (row 1 is 0).</param>
/// <param name="Last">The run's last row, from zero, not before <paramref name="First"/>.</param>
/// <param name="Level">How many of the sheet's groups hold the rows, 0 to 7; 0 for rows in no group that mark one collapsed.</param>
/// <param name="Collapsed">Whether the group beside the rows is collapsed: the mark is on the row that summarises the group.</param>
public sealed record XlsxOutlineRun(int First, int Last, int Level, bool Collapsed = false);

/// <summary>
/// The outline of a sheet to write: the groups of its rows, and on which side of a group its summary stands. The groups of its
/// columns are its column ranges' (<see cref="XlsxColumn.OutlineLevel"/>).
/// </summary>
/// <param name="Rows">The rows grouped, or that mark a group collapsed, as runs in order that do not overlap.</param>
/// <param name="SummaryAbove">Whether the row that summarises a group stands above it (<c>summaryBelow="0"</c>); below it, as Excel's default, otherwise.</param>
/// <param name="SummaryLeft">Whether the column that summarises a group stands left of it (<c>summaryRight="0"</c>); right of it otherwise.</param>
public sealed record XlsxOutline(IReadOnlyList<XlsxOutlineRun> Rows, bool SummaryAbove = false, bool SummaryLeft = false);

/// <summary>A run of rows of one height set by hand, from <paramref name="First"/> to <paramref name="Last"/>, both from zero and both inside it.</summary>
/// <param name="First">The run's first row, from zero (row 1 is 0).</param>
/// <param name="Last">The run's last row, from zero, not before <paramref name="First"/>.</param>
/// <param name="Height">The height, in points (<c>ht</c>, beside <c>customHeight</c>).</param>
public sealed record XlsxRowHeightRun(int First, int Last, double Height);

/// <summary>A Custom AutoFilter's comparison (ECMA-376 Part 1, §18.18.31, ST_FilterOperator); <see cref="Equal"/> when the file names none.</summary>
public enum XlsxFilterOperator
{
    /// <summary>Equal to the value, <c>*</c> and <c>?</c> its wildcards.</summary>
    Equal,

    /// <summary>Not equal to the value.</summary>
    NotEqual,

    /// <summary>Greater than the value.</summary>
    GreaterThan,

    /// <summary>Greater than or equal to the value.</summary>
    GreaterThanOrEqual,

    /// <summary>Less than the value.</summary>
    LessThan,

    /// <summary>Less than or equal to the value.</summary>
    LessThanOrEqual,
}

/// <summary>One condition of a Custom AutoFilter (CT_CustomFilter): what it compares by, and the value, <c>*</c> and <c>?</c> its wildcards.</summary>
/// <param name="Operator">The comparison.</param>
/// <param name="Value">The value compared with, as the file holds it: a number in the file's invariant form, or text.</param>
public sealed record XlsxCustomFilter(XlsxFilterOperator Operator, string Value);

/// <summary>
/// The filter on one column of an AutoFilter (CT_FilterColumn): an <see cref="XlsxValueFilter"/> or
/// <see cref="XlsxCustomFilters"/>. <paramref name="Column"/> counts from the AutoFilter's first column, 0 for it (<c>colId</c>).
/// </summary>
/// <param name="Column">The column, from the AutoFilter's first.</param>
public abstract record XlsxFilterColumn(int Column);

/// <summary>A value list (<c>&lt;filters&gt;</c>): the texts a kept row's cell shows, as Excel lists them, and whether a blank one is kept.</summary>
/// <param name="Column">The column, from the AutoFilter's first.</param>
/// <param name="Values">The texts a kept row's cell shows.</param>
/// <param name="Blanks">Whether a row whose cell is blank is kept.</param>
public sealed record XlsxValueFilter(int Column, IReadOnlyList<string> Values, bool Blanks) : XlsxFilterColumn(Column);

/// <summary>A Custom AutoFilter (<c>&lt;customFilters&gt;</c>): one condition or two, a kept row meeting both or either.</summary>
/// <param name="Column">The column, from the AutoFilter's first.</param>
/// <param name="Conditions">One condition or two.</param>
/// <param name="And">Whether a kept row meets both conditions, where it otherwise meets either.</param>
public sealed record XlsxCustomFilters(int Column, IReadOnlyList<XlsxCustomFilter> Conditions, bool And) : XlsxFilterColumn(Column);

/// <summary>
/// A worksheet's AutoFilter (ECMA-376 Part 1, §18.3.1.2), as <see cref="XlsxSheetWriter.AutoFilter"/> writes it: a range whose
/// first row is its header, and the filters on its columns, each at most once.
/// </summary>
/// <param name="HeaderRow">The header's row, from zero.</param>
/// <param name="FirstColumn">The first column, from zero.</param>
/// <param name="LastRow">The last row, from zero, below the header's.</param>
/// <param name="LastColumn">The last column, from zero, not before the first.</param>
/// <param name="Columns">The filters, by column; none where the AutoFilter only shows its buttons.</param>
public sealed record XlsxAutoFilter(int HeaderRow, int FirstColumn, int LastRow, int LastColumn, IReadOnlyList<XlsxFilterColumn> Columns)
{
    /// <summary>The cells the AutoFilter covers, its header's included, as <c>A1:C7</c>.</summary>
    public string Reference => XlsxCellReference.Format(HeaderRow, FirstColumn) + ":" + XlsxCellReference.Format(LastRow, LastColumn);
}

/// <summary>
/// A Merged Cell of a worksheet (ECMA-376 Part 1, §18.3.1.54, CT_MergeCell): the range shown as one cell, its corners from zero
/// and all inside it. The cell at its first row and column is the one Excel shows; what the others hold is hidden.
/// </summary>
/// <param name="FirstRow">The first row, from zero.</param>
/// <param name="FirstColumn">The first column, from zero.</param>
/// <param name="LastRow">The last row, from zero, not before the first.</param>
/// <param name="LastColumn">The last column, from zero, not before the first.</param>
public sealed record XlsxMergedCell(int FirstRow, int FirstColumn, int LastRow, int LastColumn)
{
    /// <summary>The cells the Merged Cell covers, its first included, as <c>A1:C1</c>.</summary>
    public string Reference => XlsxCellReference.Format(FirstRow, FirstColumn) + ":" + XlsxCellReference.Format(LastRow, LastColumn);
}

/// <summary>
/// A row that records a cell format of its own (<c>&lt;row s="…" customFormat="1"&gt;</c>): the format its cells take where the
/// row holds no cell, in place of their columns'.
/// </summary>
/// <param name="Row">The row, from zero (row 1 is 0).</param>
/// <param name="StyleIndex">The index into <see cref="XlsxStyles.CellFormats"/> its empty cells take; 0 is the default format, which
/// still stands in place of the columns'.</param>
public sealed record XlsxRow(int Row, int StyleIndex);

/// <summary>A worksheet as the workbook part lists it.</summary>
/// <param name="Name">Its name, as its tab shows it.</param>
/// <param name="SheetId">Its <c>sheetId</c>.</param>
/// <param name="Visibility">Whether it is shown.</param>
/// <param name="Part">The package part that holds it, as <c>xl/worksheets/sheet1.xml</c>, or null for a sheet that is not a
/// worksheet (a chart sheet, a dialog sheet, a macro sheet).</param>
/// <param name="Kind">What kind of sheet it is.</param>
public sealed record XlsxSheetInfo(string Name, int SheetId, XlsxSheetVisibility Visibility, string? Part, XlsxSheetKind Kind = XlsxSheetKind.Worksheet);

/// <summary>Whether a sheet is shown.</summary>
public enum XlsxSheetVisibility
{
    /// <summary>Shown.</summary>
    Visible,

    /// <summary>Hidden, and listed in Excel's Unhide.</summary>
    Hidden,

    /// <summary>Hidden, and not listed in Excel's Unhide.</summary>
    VeryHidden,
}

/// <summary>What kind of sheet a workbook lists.</summary>
public enum XlsxSheetKind
{
    /// <summary>A worksheet of cells.</summary>
    Worksheet,

    /// <summary>A chart sheet, or any other sheet that holds no cells.</summary>
    Other,
}

/// <summary>A defined name, as the workbook part writes it.</summary>
/// <param name="Name">The name, as <c>Rate</c>, or a built-in one such as <c>_xlnm.Print_Area</c>.</param>
/// <param name="Text">What it refers to, as a Formula's text.</param>
/// <param name="LocalSheet">The index of the sheet it is local to, or null for a name of the whole workbook.</param>
/// <param name="Hidden">Whether it is hidden.</param>
public sealed record XlsxDefinedName(string Name, string Text, int? LocalSheet = null, bool Hidden = false);

/// <summary>
/// An Excel Table on a worksheet (ECMA-376 Part 1, §18.5), as <see cref="XlsxSheetWriter.AddTable"/> writes it: a header row
/// holding each column's name, its rows of data below, an AutoFilter over them and Excel's default table style. The header's
/// cells are the worksheet's own, written as any others, each holding its column's name as text.
/// </summary>
/// <param name="Name">
/// The name a Formula reads it by (<c>Positions[PV]</c>), as Excel names a Table: a letter, <c>_</c> or <c>\</c>, then letters,
/// digits, <c>_</c> and <c>.</c>; at most 255 characters; not a cell's address or an R1C1 one, <c>R</c> or <c>C</c>, and no
/// other table's or defined name's in the workbook, in any case.
/// </param>
/// <param name="HeaderRow">The header's row, from zero (row 1 is 0).</param>
/// <param name="FirstColumn">The first column, from zero (column A is 0).</param>
/// <param name="Columns">The columns' names, in order: at least one, none empty, no two the same in any case.</param>
/// <param name="DataRows">The rows of data below the header: at least one, as Excel holds a table of none as one empty row.</param>
public sealed partial record XlsxTable(string Name, int HeaderRow, int FirstColumn, IReadOnlyList<string> Columns, int DataRows)
{
    /// <summary>
    /// Whether <paramref name="name"/> is a name Excel gives a Table: a letter, <c>_</c> or <c>\</c>, then letters, digits,
    /// <c>_</c> and <c>.</c>; at most 255 characters; not a cell's address (<c>A1</c>, <c>A01</c>), not an R1C1 one, <c>R</c>
    /// or <c>C</c>, and not <c>TRUE</c> or <c>FALSE</c>. Whether another table or a defined name has it is the workbook's
    /// to say.
    /// </summary>
    /// <param name="name">The name.</param>
    public static bool IsValidName(string? name) =>
        name is { Length: > 0 and <= 255 } && NamePattern().IsMatch(name)
        && !XlsxCellReference.TryParse(name, out _, out _) && !RowColumnPattern().IsMatch(name)
        && !name.Equals("TRUE", StringComparison.OrdinalIgnoreCase) && !name.Equals("FALSE", StringComparison.OrdinalIgnoreCase);

    [System.Text.RegularExpressions.GeneratedRegex(@"^[\p{L}_\\][\p{L}\p{Nd}_.]*$", System.Text.RegularExpressions.RegexOptions.CultureInvariant)]
    private static partial System.Text.RegularExpressions.Regex NamePattern();

    [System.Text.RegularExpressions.GeneratedRegex(@"^[Rr][0-9]*[Cc][0-9]*$|^[RrCc]$", System.Text.RegularExpressions.RegexOptions.CultureInvariant)]
    private static partial System.Text.RegularExpressions.Regex RowColumnPattern();

    /// <summary>Whether the header's cells carry an AutoFilter's buttons, as a table Excel makes does. A table with no header row has none.</summary>
    public bool AutoFilter { get; init; } = true;

    /// <summary>Whether the table has a header row, as one Excel makes does. Without one, <see cref="HeaderRow"/> is its first row of data.</summary>
    public bool HasHeaders { get; init; } = true;

    /// <summary>The totals row below its rows of data: what each column's cell there holds, null for none. Null for no totals row.</summary>
    public IReadOnlyList<XlsxTableTotal?>? Totals { get; init; }

    /// <summary>The Formula each column is calculated by, which Excel gives a row added to the table; null for none.</summary>
    public IReadOnlyList<XlsxTableFormula?>? Calculated { get; init; }

    /// <summary>The filters on its columns, by column from the table's first.</summary>
    public IReadOnlyList<XlsxFilterColumn> FilterColumns { get; init; } = [];

    /// <summary>Its style: <see cref="XlsxTableStyle.Default"/> unless set otherwise, and none when null.</summary>
    public XlsxTableStyle? Style { get; init; } = XlsxTableStyle.Default;

    /// <summary>The table's last row of data.</summary>
    internal int LastDataRow => HeaderRow + DataRows - (HasHeaders ? 0 : 1);

    /// <summary>The table's last row, its totals row's where it has one.</summary>
    internal int LastRow => LastDataRow + (Totals is null ? 0 : 1);

    /// <summary>The cells the table covers, its header's and its totals row's included, as <c>A1:C4</c>.</summary>
    public string Reference =>
        XlsxCellReference.Format(HeaderRow, FirstColumn) + ":" + XlsxCellReference.Format(LastRow, FirstColumn + Columns.Count - 1);
}

/// <summary>
/// A PivotTable of a worksheet (ECMA-376 Part 1, §18.10), as <see cref="XlsxSheetWriter.AddPivotTable"/> writes it: the two
/// parts it is made of, each the text of its root element, which the caller makes. The file layer gives them their parts,
/// their relationships and their place in the workbook; it does not read what they say (ADR-0889).
/// </summary>
/// <param name="Definition">The table's definition: a <c>pivotTableDefinition</c> element, whose <c>cacheId</c> is the
/// workbook's count of PivotTables with this one, 1 for the first.</param>
/// <param name="Cache">The definition of its cache: a <c>pivotCacheDefinition</c> element, with no records part
/// (<c>saveData</c> 0).</param>
public sealed record XlsxPivotTable(string Definition, string Cache);

/// <summary>
/// What a cell of a table's totals row holds, as the table says it beside the cell: a <see cref="Label"/>, one of the
/// functions Excel lists for a column (<see cref="Function"/>), or any other <see cref="Formula"/>.
/// </summary>
public abstract record XlsxTableTotal
{
    private XlsxTableTotal()
    {
    }

    /// <summary>A text.</summary>
    /// <param name="Text">The text.</param>
    public sealed record Label(string Text) : XlsxTableTotal;

    /// <summary>One of the functions Excel lists.</summary>
    /// <param name="Name">The function.</param>
    public sealed record Function(XlsxTotalFunction Name) : XlsxTableTotal;

    /// <summary>Any other Formula.</summary>
    /// <param name="Text">Its text as the file stores it, without its <c>=</c>.</param>
    public sealed record Formula(string Text) : XlsxTableTotal;
}

/// <summary>A function Excel lists for a table's totals row, each a <c>SUBTOTAL</c> over the column's data.</summary>
public enum XlsxTotalFunction
{
    /// <summary>The sum.</summary>
    Sum,

    /// <summary>The smallest number.</summary>
    Min,

    /// <summary>The largest number.</summary>
    Max,

    /// <summary>The average.</summary>
    Average,

    /// <summary>The count of cells that are not empty.</summary>
    Count,

    /// <summary>The count of numbers.</summary>
    CountNums,

    /// <summary>The sample standard deviation.</summary>
    StdDev,

    /// <summary>The sample variance.</summary>
    Var,
}

/// <summary>The Formula of a table's calculated column, as the file stores it.</summary>
/// <param name="Text">Its stored text, without its <c>=</c>.</param>
/// <param name="IsArray">Whether it is computed as an array formula.</param>
public sealed record XlsxTableFormula(string Text, bool IsArray = false);

/// <summary>The look a table names (ECMA-376 Part 1, §18.5.1.5).</summary>
/// <param name="Name">The style's name, such as <c>TableStyleMedium2</c>; null for None.</param>
/// <param name="FirstColumn">Whether the first column is set apart.</param>
/// <param name="LastColumn">Whether the last column is set apart.</param>
/// <param name="RowStripes">Whether the rows are banded.</param>
/// <param name="ColumnStripes">Whether the columns are banded.</param>
public sealed record XlsxTableStyle(string? Name, bool FirstColumn = false, bool LastColumn = false, bool RowStripes = false, bool ColumnStripes = false)
{
    /// <summary>The style Excel gives a new table: <c>TableStyleMedium2</c>, its rows banded.</summary>
    public static XlsxTableStyle Default { get; } = new("TableStyleMedium2", RowStripes: true);
}

/// <summary>An Excel Table as read (<see cref="XlsxReader.ReadTables"/>): its place, its columns and its look, as its part writes them.</summary>
/// <param name="Name">The name Formulas read it by (<c>displayName</c>).</param>
/// <param name="FirstRow">Its first row, from zero: the header's where it has one.</param>
/// <param name="FirstColumn">Its first column, from zero.</param>
/// <param name="LastRow">Its last row, from zero: the totals row where it has one.</param>
/// <param name="LastColumn">Its last column, from zero.</param>
/// <param name="Columns">Its columns' names, in order.</param>
/// <param name="HasHeaders">Whether it has a header row.</param>
/// <param name="HasTotals">Whether it has a totals row.</param>
/// <param name="Style">Its look, or null where its part names none.</param>
/// <param name="AutoFilter">Its AutoFilter, or null where it has none.</param>
public sealed record XlsxTableRead(
    string Name, int FirstRow, int FirstColumn, int LastRow, int LastColumn, IReadOnlyList<string> Columns, bool HasHeaders, bool HasTotals,
    XlsxTableStyle? Style, XlsxAutoFilterRead? AutoFilter);
