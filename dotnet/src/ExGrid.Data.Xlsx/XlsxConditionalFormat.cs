namespace ExGrid.Data.Xlsx;

/// <summary>What a conditional format's rule judges by (ECMA-376 <c>ST_CfType</c>).</summary>
public enum XlsxConditionalFormatType
{
    /// <summary>The cell's value against one operand, or two, by <see cref="XlsxConditionalFormat.Operator"/>.</summary>
    CellIs,
    /// <summary>A Formula that is true.</summary>
    Expression,
    /// <summary>A colour between the points of <see cref="XlsxConditionalFormat.ColorScale"/>.</summary>
    ColorScale,
    /// <summary>A bar as long as the value is large, by <see cref="XlsxConditionalFormat.DataBar"/>.</summary>
    DataBar,
    /// <summary>The icon of the step the value has reached, by <see cref="XlsxConditionalFormat.IconSet"/>.</summary>
    IconSet,
    /// <summary>The top (or <see cref="XlsxConditionalFormat.Bottom"/>) <see cref="XlsxConditionalFormat.Rank"/> values, or as many
    /// <see cref="XlsxConditionalFormat.Percent"/> of them.</summary>
    Top10,
    /// <summary>Above (or not <see cref="XlsxConditionalFormat.AboveAverage"/>) the average, or <see cref="XlsxConditionalFormat.StdDev"/>
    /// standard deviations from it.</summary>
    AboveAverage,
    /// <summary>A value no other cell of the ranges holds.</summary>
    UniqueValues,
    /// <summary>A value another cell of the ranges holds too.</summary>
    DuplicateValues,
    /// <summary>Text that holds <see cref="XlsxConditionalFormat.Text"/>.</summary>
    ContainsText,
    /// <summary>Text that does not hold <see cref="XlsxConditionalFormat.Text"/>.</summary>
    NotContainsText,
    /// <summary>Text that begins with <see cref="XlsxConditionalFormat.Text"/>.</summary>
    BeginsWith,
    /// <summary>Text that ends with <see cref="XlsxConditionalFormat.Text"/>.</summary>
    EndsWith,
    /// <summary>A blank cell, or one of spaces.</summary>
    ContainsBlanks,
    /// <summary>A cell not blank.</summary>
    NotContainsBlanks,
    /// <summary>An Error Value.</summary>
    ContainsErrors,
    /// <summary>No Error Value.</summary>
    NotContainsErrors,
    /// <summary>A date in <see cref="XlsxConditionalFormat.TimePeriod"/>.</summary>
    TimePeriod,
}

/// <summary>What a <see cref="XlsxConditionalFormatType.CellIs"/> rule compares by (ECMA-376
/// <c>ST_ConditionalFormattingOperator</c>).</summary>
public enum XlsxConditionalOperator
{
    /// <summary>Less than the operand.</summary>
    LessThan,
    /// <summary>Less than the operand, or equal to it.</summary>
    LessThanOrEqual,
    /// <summary>Equal to the operand.</summary>
    Equal,
    /// <summary>Not equal to the operand.</summary>
    NotEqual,
    /// <summary>Greater than the operand, or equal to it.</summary>
    GreaterThanOrEqual,
    /// <summary>Greater than the operand.</summary>
    GreaterThan,
    /// <summary>Between the two operands, or equal to one.</summary>
    Between,
    /// <summary>Outside the two operands.</summary>
    NotBetween,
}

/// <summary>The dates a <see cref="XlsxConditionalFormatType.TimePeriod"/> rule names, relative to the day (ECMA-376
/// <c>ST_TimePeriod</c>).</summary>
public enum XlsxTimePeriod
{
    /// <summary>The day.</summary>
    Today,
    /// <summary>The day before it.</summary>
    Yesterday,
    /// <summary>The day after it.</summary>
    Tomorrow,
    /// <summary>The day and the six before it.</summary>
    Last7Days,
    /// <summary>The day's month.</summary>
    ThisMonth,
    /// <summary>The month before it.</summary>
    LastMonth,
    /// <summary>The month after it.</summary>
    NextMonth,
    /// <summary>The day's week, from Sunday.</summary>
    ThisWeek,
    /// <summary>The week before it.</summary>
    LastWeek,
    /// <summary>The week after it.</summary>
    NextWeek,
}

/// <summary>What a colour scale's point stands at (ECMA-376 <c>ST_CfvoType</c>).</summary>
public enum XlsxColorScalePointType
{
    /// <summary>A number.</summary>
    Num,
    /// <summary>A percentage of the way from the lowest value to the highest.</summary>
    Percent,
    /// <summary>The highest value.</summary>
    Max,
    /// <summary>The lowest value.</summary>
    Min,
    /// <summary>What a Formula gives.</summary>
    Formula,
    /// <summary>A percentile of the values.</summary>
    Percentile,
}

/// <summary>One point of a colour scale (<c>&lt;cfvo&gt;</c> and its <c>&lt;color&gt;</c>): where it stands, and the colour there.</summary>
/// <param name="Type">What it stands at.</param>
/// <param name="Color">The colour at it.</param>
/// <param name="Value">The number, or the Formula, it stands at, as the file writes it; null for
/// <see cref="XlsxColorScalePointType.Min"/> and <see cref="XlsxColorScalePointType.Max"/>. A number, a percentage or a percentile may
/// hold a Formula too, which Excel writes where a Reference is typed for one.</param>
public sealed record XlsxColorScalePoint(XlsxColorScalePointType Type, XlsxColor Color, string? Value = null);

/// <summary>What of a font a differential format changes (<c>&lt;font&gt;</c> of a <c>&lt;dxf&gt;</c>), each part null where it
/// changes none. A typeface and a size, which Excel does not let a conditional format change, are not read.</summary>
/// <param name="Bold">Whether it is bold.</param>
/// <param name="Italic">Whether it is italic.</param>
/// <param name="Underline">How it is underlined; <see cref="XlsxUnderline.None"/> takes an underline away.</param>
/// <param name="Strike">Whether it is struck through.</param>
/// <param name="Color">Its colour.</param>
public sealed record XlsxDifferentialFont(bool? Bold = null, bool? Italic = null, XlsxUnderline? Underline = null, bool? Strike = null,
    XlsxColor? Color = null);

/// <summary>A differential format (<c>&lt;dxf&gt;</c>; ECMA-376 Part 1, §18.8.14): the parts of a cell's format a conditional format
/// changes, each null where it changes none.</summary>
/// <param name="NumberFormat">The Number Format's code.</param>
/// <param name="Font">The font's parts.</param>
/// <param name="Fill">The fill, as the file writes it: Excel paints a solid one, or one whose <see cref="XlsxFill.Pattern"/> is null
/// because the file names none, in its <see cref="XlsxFill.Background"/>, not in its <see cref="XlsxFill.Foreground"/> as a cell
/// format's.</param>
/// <param name="Border">The borders; an edge of no style changes none.</param>
public sealed record XlsxDifferentialFormat(string? NumberFormat = null, XlsxDifferentialFont? Font = null, XlsxFill? Fill = null,
    XlsxBorder? Border = null);

/// <summary>
/// One rule of a worksheet's conditional formatting (<c>&lt;cfRule&gt;</c>), as <see cref="XlsxSheetReader.ConditionalFormats"/> gives
/// it and <see cref="XlsxSheetWriter.AddConditionalFormat"/> writes it. What a rule of its <paramref name="Type"/> does not take is
/// left at its default.
/// </summary>
/// <param name="Reference">The ranges it covers, as <c>sqref</c> writes them: <c>A1:B7 D4</c>.</param>
/// <param name="Type">What it judges by.</param>
/// <param name="Priority">Its place in the order the sheet's rules are judged, from 1: where two rules set one part, the lower
/// number's stands.</param>
public sealed record XlsxConditionalFormat(string Reference, XlsxConditionalFormatType Type, int Priority)
{
    /// <summary>Whether the rules after it are not judged for a cell it holds on.</summary>
    public bool StopIfTrue { get; init; }

    /// <summary>What a <see cref="XlsxConditionalFormatType.CellIs"/> rule compares by.</summary>
    public XlsxConditionalOperator? Operator { get; init; }

    /// <summary>Its Formulas as stored, without the leading <c>=</c>, written for the first cell of its ranges: a
    /// <see cref="XlsxConditionalFormatType.CellIs"/> rule's operands, an <see cref="XlsxConditionalFormatType.Expression"/>'s
    /// Formula, and the Formula Excel writes beside a rule about text, a date, a blank or an Error Value.</summary>
    public IReadOnlyList<string> Formulas { get; init; } = [];

    /// <summary>The text a rule about text looks for; null where the file writes only its Formula.</summary>
    public string? Text { get; init; }

    /// <summary>The dates a <see cref="XlsxConditionalFormatType.TimePeriod"/> rule names.</summary>
    public XlsxTimePeriod? TimePeriod { get; init; }

    /// <summary>How many values, or how many percent of them, a <see cref="XlsxConditionalFormatType.Top10"/> rule takes.</summary>
    public int? Rank { get; init; }

    /// <summary>Whether <see cref="Rank"/> is a percentage.</summary>
    public bool Percent { get; init; }

    /// <summary>Whether a <see cref="XlsxConditionalFormatType.Top10"/> rule takes the lowest values.</summary>
    public bool Bottom { get; init; }

    /// <summary>Whether an <see cref="XlsxConditionalFormatType.AboveAverage"/> rule holds above the average, rather than below it.</summary>
    public bool AboveAverage { get; init; } = true;

    /// <summary>Whether an <see cref="XlsxConditionalFormatType.AboveAverage"/> rule holds at the average too.</summary>
    public bool EqualAverage { get; init; }

    /// <summary>How many standard deviations from the average an <see cref="XlsxConditionalFormatType.AboveAverage"/> rule holds past.</summary>
    public int? StdDev { get; init; }

    /// <summary>A <see cref="XlsxConditionalFormatType.ColorScale"/> rule's points, two or three, from the lowest; empty for any other.</summary>
    public IReadOnlyList<XlsxColorScalePoint> ColorScale { get; init; } = [];

    /// <summary>A <see cref="XlsxConditionalFormatType.DataBar"/> rule's data bar; null for any other.</summary>
    public XlsxDataBar? DataBar { get; init; }

    /// <summary>An <see cref="XlsxConditionalFormatType.IconSet"/> rule's icon set; null for any other.</summary>
    public XlsxIconSet? IconSet { get; init; }

    /// <summary>What it paints a cell with where it holds; null for a rule that only stops the ones after it.</summary>
    public XlsxDifferentialFormat? Format { get; init; }

    /// <summary>Whether it stands in the worksheet's extension list (<c>extLst</c>), where Excel writes a rule whose Formula reads
    /// another sheet.</summary>
    public bool IsExtension { get; init; }

    /// <summary>Whether it is written in the worksheet's extension list: one marked so, and an icon set Excel 2007 does not have.</summary>
    internal bool StandsInExtension => IsExtension || IconSet is { IsExtension: true };

    /// <summary>
    /// How the rule's shape is wrong for its type, or null where it is right: an operator and one operand, or two, for
    /// <see cref="XlsxConditionalFormatType.CellIs"/>; two or three points for a colour scale, and so on.
    /// </summary>
    internal string? WhyNotOne()
    {
        if (!IsRanges(Reference))
            return "covers no ranges of the sheet";
        if (Priority < 1)
            return "has no priority from 1";
        switch (Type)
        {
            case XlsxConditionalFormatType.CellIs:
                if (Operator is not { } op || !Enum.IsDefined(op))
                    return "compares by no operator a file knows";
                var operands = op is XlsxConditionalOperator.Between or XlsxConditionalOperator.NotBetween ? 2 : 1;
                return Formulas.Count == operands ? null : string.Create(System.Globalization.CultureInfo.InvariantCulture,
                    $"has {Formulas.Count} operands where its operator takes {operands}");
            case XlsxConditionalFormatType.Expression:
                return Formulas.Count == 1 ? null : "has no one Formula";
            case XlsxConditionalFormatType.ColorScale:
                if (ColorScale.Count is < 2 or > 3)
                    return "has not two points or three";
                return ColorScale.All(p => Enum.IsDefined(p.Type) && (p.Type is XlsxColorScalePointType.Min or XlsxColorScalePointType.Max || p.Value is not null))
                    ? null : "has a point that stands nowhere";
            case XlsxConditionalFormatType.DataBar:
                return DataBar is null ? "has no data bar" : DataBar.WhyNotOne();
            case XlsxConditionalFormatType.IconSet:
                return IconSet is null ? "has no icon set" : IconSet.WhyNotOne();
            case XlsxConditionalFormatType.Top10:
                return Rank >= 1 ? null : "has no rank from 1";
            case XlsxConditionalFormatType.AboveAverage:
                return StdDev is null or >= 0 ? null : "has no whole number of standard deviations";
            case XlsxConditionalFormatType.ContainsText or XlsxConditionalFormatType.NotContainsText
                or XlsxConditionalFormatType.BeginsWith or XlsxConditionalFormatType.EndsWith:
                return Formulas.Count > 0 || Text is not null ? null : "names no text";
            case XlsxConditionalFormatType.TimePeriod:
                return TimePeriod is { } period && Enum.IsDefined(period) ? null : "names no period a file knows";
            default:
                return Enum.IsDefined(Type) ? null : "is of no type a file is written with";
        }
    }

    /// <summary>Whether <paramref name="reference"/> is ranges of a sheet as <c>sqref</c> writes them: <c>A1</c>, or <c>A1:B7 D4</c>.</summary>
    internal static bool IsRanges(string reference) => reference.Length > 0 && reference.Split(' ').All(range =>
    {
        var corners = range.Split(':');
        if (corners.Length > 2 || !Cell(corners[0], out var firstRow, out var firstColumn))
            return false;
        return corners.Length == 1 || (Cell(corners[1], out var lastRow, out var lastColumn) && lastRow >= firstRow && lastColumn >= firstColumn);
    });

    private static bool Cell(string text, out int row, out int column) => XlsxCellReference.TryParse(text, out row, out column)
        && row < XlsxCellReference.MaxRows && column < XlsxCellReference.MaxColumns;
}

/// <summary>
/// A worksheet's conditional formats as read (<see cref="XlsxSheetReader.ConditionalFormats"/>): the rules the model holds, in the
/// file's order, and the names of what else the file holds, each once: <c>dataBar</c> and <c>iconSet</c> (a rule of that type
/// whose ends, steps, colours or lengths are not ones the model has), <c>dxf</c> (a rule whose differential format the styles do not hold, or hold a part of that cannot be read), and <c>cfRule</c> (a
/// rule whose type, ranges, priority, operands or points are not ones the model has).
/// </summary>
/// <param name="Formats">The rules, in the file's order, those of the extension list last.</param>
/// <param name="NotRead">What the file holds that <paramref name="Formats"/> does not.</param>
public sealed record XlsxConditionalFormatsRead(IReadOnlyList<XlsxConditionalFormat> Formats, IReadOnlyList<string> NotRead);
