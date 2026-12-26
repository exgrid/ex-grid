using ExSheet.Engine;

namespace ExSheet.Xlsx;

/// <summary>
/// What reading an <c>.xlsx</c> returns beside the Workbook Document (CONTEXT.md, ADR-0330 §5): what the file held that
/// ExSheet did not carry, and the cells whose Formulas name a function ExSheet does not support, each with its Sheet and
/// place. The package shows nothing; the application decides how to tell the user.
/// </summary>
public sealed class OpenReport
{
    internal OpenReport(IReadOnlyList<NotCarried> notCarried, IReadOnlyList<UnsupportedFunctionCell> unsupportedFunctions, IReadOnlyList<UnreadCellRead> unreadCells)
    {
        NotCarried = notCarried;
        UnsupportedFunctions = unsupportedFunctions;
        UnreadCells = unreadCells;
    }

    /// <summary>
    /// What the file held that changes how a Sheet looks, or what else the file held, and that ExSheet did not carry
    /// (ADR-0330 §4's "Not carried"), in the workbook's order: what the workbook holds first, then each Sheet's in turn.
    /// Saving the Workbook again will not keep any of it.
    /// </summary>
    public IReadOnlyList<NotCarried> NotCarried { get; }

    /// <summary>
    /// The cells whose Formula names a function outside ExSheet's declared set (<see cref="DeclaredFunction"/>), in
    /// Sheet order and then row by row: each is carried, and shows <c>#NAME?</c> (ADR-0047, ADR-0330 §4).
    /// </summary>
    public IReadOnlyList<UnsupportedFunctionCell> UnsupportedFunctions { get; }

    /// <summary>The Unread Cells, in Sheet order and then row by row (ADR-0835).</summary>
    public IReadOnlyList<UnreadCellRead> UnreadCells { get; }

    /// <summary>Whether the file was carried whole: nothing left behind, every function it names supported, and no cell unread.</summary>
    public bool IsEmpty => NotCarried.Count == 0 && UnsupportedFunctions.Count == 0 && UnreadCells.Count == 0;
}

/// <summary>What kind of thing an <see cref="OpenReport"/> says was not carried (ADR-0330 §4).</summary>
public enum NotCarriedKind
{
    /// <summary>
    /// A worksheet hidden in a way ExSheet's is not; hidden worksheets themselves are carried (ADR-0735). <c>Detail</c> says
    /// which: <c>veryHidden</c> (hidden so that Excel's Unhide does not offer it: it opens hidden, and Unhide offers it) or
    /// <c>allHidden</c> (every worksheet hidden: a Workbook shows one, so the active one, or the first, opens shown).
    /// </summary>
    HiddenSheet,

    /// <summary>A sheet that is not a worksheet — a chart sheet, a dialog or macro sheet — which holds no cells.</summary>
    ChartSheet,

    /// <summary>
    /// A defined name that is not carried (ADR-0832); <see cref="NotCarried.Detail"/> is its name, and
    /// <see cref="NotCarried.Sheet"/> the sheet it is local to, or null for a name of the whole workbook.
    /// </summary>
    DefinedName,

    /// <summary>
    /// A row's height outside what Excel gives one, more than 0 and at most 409.5 points: the row opens as tall as a row can
    /// be, or fitted to its text. Row heights themselves are carried (ADR-0873). The detail is the first of them, as <c>5:5</c>.
    /// </summary>
    RowHeights,

    /// <summary>Every row hidden: a Sheet shows at least one, so they open shown. Hidden rows themselves are carried (ADR-0731).</summary>
    HiddenRows,

    /// <summary>Every column hidden: a Sheet shows at least one, so they open shown. Hidden columns themselves are carried (ADR-0731).</summary>
    HiddenColumns,

    /// <summary>
    /// Panes not carried as they were: split and not frozen (<c>split</c>), or frozen from below row 1 or right of column A
    /// (<c>scrolled</c>). Frozen panes themselves are carried (ADR-0730).
    /// </summary>
    FrozenPanes,

    /// <summary>
    /// Merged cells ExSheet does not open merged; the rest are carried (ADR-0877). The detail says why: the range of the first that
    /// holds values under the one shown, as <c>A2:A4</c> (each opens in its own cell), <c>shared</c> (two share a cell: none opens
    /// merged) or <c>unread</c> (one is named by no range of the Sheet's cells).
    /// </summary>
    MergedCells,

    /// <summary>
    /// What of the Sheet's conditional formatting is not carried; its rules themselves are (ADR-0770).
    /// <see cref="NotCarried.Detail"/> says which: <c>dataBar</c>, <c>iconSet</c>, <c>stdDev</c> (a rule about standard deviations
    /// from the average), <c>formula</c> (a rule whose Formula ExSheet cannot read, or that names what it does not have),
    /// <c>rule</c> (any other rule it has no place for), or <c>look</c> (a part of a rule's look, as a pattern fill: the rule is
    /// carried without it).
    /// </summary>
    ConditionalFormatting,

    /// <summary>
    /// What of the Sheet's data validation is not carried; its rules themselves are (ADR-0773). <see cref="NotCarried.Detail"/> says
    /// which: <c>formula</c> (a rule whose Formula ExSheet cannot read, or that names what it does not have), <c>rule</c> (any
    /// other rule it has no place for, as a list with an item that holds a comma), <c>message</c> (a title or a text longer than
    /// Excel's limit) or <c>imeMode</c> (the input method a rule turns on): the rules of the last two are carried without it.
    /// </summary>
    DataValidation,

    /// <summary>
    /// What of the Sheet's Notes and Comments is not carried; they themselves are (ADR-0776). <see cref="NotCarried.Detail"/> says
    /// which: <c>look</c> (a Note's text with a colour, a slant or the like, which opens plain), <c>shown</c> (a Note kept open over the
    /// Sheet, which opens shown when rested on), <c>mention</c> (whom an <c>@</c> names; the name stays in the text), <c>author</c> (a
    /// Comment whose writer the file does not name, who opens as "Author"), or <c>unread</c> (one that could not be read, which is left out).
    /// </summary>
    NotesAndComments,

    /// <summary>Hyperlinks: the cells' text is carried.</summary>
    Hyperlinks,

    /// <summary>Pictures, charts, shapes and controls drawn over the Sheet.</summary>
    PicturesAndCharts,

    /// <summary>
    /// What of the Sheet's protection ExSheet's has no place for (ADR-0650); the protection itself and Locked are carried.
    /// <see cref="NotCarried.Detail"/> says which: <c>password</c>, <c>allowances</c> (settings other than Excel's defaults) or
    /// <c>ranges</c> (ranges users may edit).
    /// </summary>
    Protection,

    /// <summary>Print settings beyond Excel's defaults: margins, a page set-up of its own, headers and footers with text, page breaks, printed gridlines or headings, a fit to pages, a print area or print titles.</summary>
    PrintSettings,

    /// <summary>
    /// What of an AutoFilter, or of a sort, is not carried; the AutoFilter itself is (ADR-0733). <see cref="NotCarried.Detail"/>
    /// says which: <c>sortState</c> (the state of a sort), <c>hiddenButton</c> (a column's button hidden), <c>range</c> (an
    /// AutoFilter over no rows below its header, which opens as none), or the name of another element it holds.
    /// </summary>
    AutoFilter,

    /// <summary>An Excel Table left out, with why: its cells are carried. <see cref="NotCarried.Detail"/> names it (ADR-0833).</summary>
    ExcelTable,

    /// <summary>
    /// A tab colour that names no colour the file holds (<c>auto</c>, or a theme slot or palette index it does not have): the
    /// tab opens with none. A tab colour itself is carried (ADR-0735).
    /// </summary>
    SheetProperties,

    /// <summary>Rich-text runs inside cells: the text is carried, the runs' own formatting is not.</summary>
    RichText,

    /// <summary>A PivotTable: the cells it shows are carried as constants, the PivotTable is not.</summary>
    PivotTables,

    /// <summary>Links to other workbooks; a Formula that reads one is an Unread Cell (ADR-0835).</summary>
    ExternalLinks,

    /// <summary>Connections to outside data, and the queries that read through them.</summary>
    DataConnections,

    /// <summary>Slicers and timelines.</summary>
    Slicers,

    /// <summary>View settings that change how the Sheet looks: hidden gridlines, headings, zeros or outline symbols, Formulas shown, right to left, a zoom, a page layout.</summary>
    View,

    /// <summary>Anything else a worksheet holds; <see cref="NotCarried.Detail"/> names its element, as <c>customSheetViews</c>.</summary>
    Other,

    /// <summary>
    /// Colours that name the workbook's theme: each is carried as the RGB value the file's theme gives it, and the link to the
    /// theme is not, so another theme does not recolour them (ADR-0330 §8). Said once, of the whole workbook.
    /// </summary>
    ThemeColours,

    /// <summary>
    /// A size outside 1 to 409 points, which opens at the nearest of the two, or a typeface's name that is blank or longer
    /// than 31 characters, which opens in the Workbook's Normal Font. Typefaces and sizes themselves are carried (ADR-0875).
    /// </summary>
    FontNamesAndSizes,

    /// <summary>
    /// Text justified or distributed over its row's height: the cells open wrapped, at the bottom. Top, centre and bottom are
    /// carried (ADR-0873).
    /// </summary>
    VerticalAlignment,

    /// <summary>Rotated or shrunk text, or an indent past the most Excel gives. Wrapping and indents are carried (ADR-0873).</summary>
    TextLayout,

    /// <summary>A horizontal alignment a Sheet does not have — fill, justify, distributed: the cells open aligned as General.</summary>
    HorizontalAlignment,

    /// <summary>A double or accounting underline: the cells open with a single underline.</summary>
    Underline,

    /// <summary>A pattern or gradient fill, or a solid one of no colour: the cells open with no Fill.</summary>
    PatternFills,

    /// <summary>Diagonal borders: the cells keep their four sides.</summary>
    DiagonalBorders,

    /// <summary>A default column width of the Sheet's own: its columns without a width of their own open at the default width.</summary>
    DefaultColumnWidth,

    /// <summary>Formulas hidden while the Sheet is protected: the cells open showing them (ADR-0650).</summary>
    HiddenFormulas,

    /// <summary>
    /// A criterion of an AutoFilter's column that ExSheet has no place for: the column opens with no criterion (ADR-0733).
    /// <see cref="NotCarried.Detail"/> names it as the file does: <c>top10</c>, <c>colorFilter</c>, <c>dynamicFilter</c>,
    /// <c>iconFilter</c>, <c>dateGroupItem</c> (dates listed by year, month or day), <c>customFilters</c> (conditions of another
    /// kind) or <c>filterColumn</c> (a column outside the range, or named twice).
    /// </summary>
    AutoFilterCriterion,

    /// <summary>
    /// The look of a Sheet's Excel Tables (header colours, banded rows): the Tables open as Sheet Tables, drawn as their cells
    /// are formatted (ADR-0833).
    /// </summary>
    TableStyles,

    /// <summary>
    /// A Number Format the engine does not read: its cells open in General, marked, and saving writes the format back
    /// (ADR-0835). <see cref="NotCarried.Detail"/> is its code as the file spells it, or <c>Number Format N</c>, naming the id of
    /// a built-in whose code the file does not spell out.
    /// </summary>
    NumberFormat,

    /// <summary>
    /// The workbook's macros (ADR-1005): the file opens without them, and saving writes none. The buttons that ran them are
    /// <see cref="PicturesAndCharts"/>, and a Formula that calls a function written in VBA is among
    /// <see cref="OpenReport.UnsupportedFunctions"/>.
    /// </summary>
    Macros,
}

/// <summary>One thing the file held that was not carried (ADR-0330 §4).</summary>
/// <param name="Kind">What it is.</param>
/// <param name="Sheet">The Sheet it was on, or <see langword="null"/> for what the workbook as a whole held.</param>
/// <param name="Detail">What names it more closely, where something does: a defined name, the first cell of rich text or of a
/// format not carried (a cell as <c>B7</c>, columns as <c>B:C</c>, rows as <c>5:5</c>), an element's name; otherwise
/// <see langword="null"/>.</param>
/// <param name="Description">One sentence an application can show as it stands.</param>
public sealed record NotCarried(NotCarriedKind Kind, string? Sheet, string? Detail, string Description);

/// <summary>
/// A cell whose Formula names a function ExSheet does not support (ADR-0330 §4, §5): the Formula is carried, and shows
/// <c>#NAME?</c>.
/// </summary>
/// <param name="Sheet">The Sheet's name.</param>
/// <param name="Cell">The cell, as <c>B7</c>.</param>
/// <param name="Functions">The functions it names that are not supported, in the Formula's order.</param>
public sealed record UnsupportedFunctionCell(string Sheet, string Cell, IReadOnlyList<string> Functions);

/// <summary>
/// An Unread Cell (ADR-0835): a cell whose Formula ExSheet does not compute, which opens marked, showing the Value the file saved.
/// </summary>
/// <param name="Sheet">The Sheet's name.</param>
/// <param name="Cell">The cell, as <c>B7</c>: the first of those an array formula or a What-If data table fills.</param>
/// <param name="Reason">Why ExSheet does not compute it.</param>
/// <param name="Formula">The Formula as the file spells it, with its <c>=</c>.</param>
/// <param name="Description">One sentence an application can show as it stands.</param>
public sealed record UnreadCellRead(string Sheet, string Cell, UnreadReason Reason, string Formula, string Description);

/// <summary>What becomes of a cell ExSheet does not read as a workbook opens (ADR-0835).</summary>
public enum XlsxUnreadCells
{
    /// <summary>The workbook opens with that cell marked, showing the Value the file saved, or its Value in General.</summary>
    Mark,

    /// <summary>The whole file is refused by name (<see cref="XlsxOpenException"/>), and nothing opens.</summary>
    Refuse,
}

/// <summary>A Workbook Document read from an <c>.xlsx</c>, and its Open Report (ADR-0330 §5).</summary>
/// <param name="Document">The Workbook Document: every worksheet a Sheet, in the file's order, the one shown shown.</param>
/// <param name="Report">What was not carried, the cells naming functions ExSheet does not support, and the Unread Cells.</param>
public sealed record XlsxOpenResult(WorkbookDocument Document, OpenReport Report);
