namespace ExSheet.Engine;

/// <summary>
/// What a formatting command sets on the Cell Format of ranges (ADR-0071): every part that is not
/// <see langword="null"/>, each Font emphasis on its own, and every other part left as each cell
/// has it. Its <see cref="Borders"/> are relative to each range it is set on, so several ranges
/// each get their own outline, as in Excel.
/// </summary>
public sealed record CellFormatChange
{
    /// <summary>The Number Format to set; <see cref="Engine.NumberFormat.General"/> sets General.</summary>
    public NumberFormat? NumberFormat { get; init; }

    /// <summary>The horizontal alignment to set; <see cref="HorizontalAlignment.General"/> sets General.</summary>
    public HorizontalAlignment? Alignment { get; init; }

    /// <summary>The Font colour to set; <see cref="CellColour.Automatic"/> sets the Ink.</summary>
    public CellColour? FontColour { get; init; }

    /// <summary>Bold set on, or off.</summary>
    public bool? Bold { get; init; }

    /// <summary>Italic set on, or off.</summary>
    public bool? Italic { get; init; }

    /// <summary>A single underline set on, or off.</summary>
    public bool? Underline { get; init; }

    /// <summary>Strikethrough set on, or off.</summary>
    public bool? Strikethrough { get; init; }

    /// <summary>The typeface to set, by its name (ADR-0875); the Normal Font's own name sets the Normal Font's.</summary>
    /// <exception cref="ArgumentException">Set to a name that is blank, is longer than 31 characters or holds a character a name cannot.</exception>
    public string? FontName { get; init => field = FontParts.CheckName(value); }

    /// <summary>The size to set, in points from 1 to 409 (ADR-0875); the Normal Font's own size sets the Normal Font's.</summary>
    /// <exception cref="ArgumentOutOfRangeException">Set to less than 1 or more than 409 points.</exception>
    /// <exception cref="ArgumentException">Set with <see cref="FontSizeBy"/>.</exception>
    public double? FontSize
    {
        get;
        init => field = value is null || FontSizeBy is null ? FontParts.CheckSize(value) : throw new ArgumentException(SizeOrStep, nameof(FontSize));
    }

    /// <summary>
    /// Steps each cell's own size by this many along the sizes Excel lists (<see cref="CellFont.ListedSizes"/>), as Excel's Increase
    /// and Decrease Font Size do (ADR-0875). Never set with <see cref="FontSize"/>.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">Set to more than 100 steps either way.</exception>
    /// <exception cref="ArgumentException">Set with <see cref="FontSize"/>.</exception>
    public int? FontSizeBy
    {
        get;
        init => field = value switch
        {
            null => null,
            < -MostFontSteps or > MostFontSteps => throw new ArgumentOutOfRangeException(
                nameof(FontSizeBy), value, $"A Font's size is stepped by a whole number from -{MostFontSteps} to {MostFontSteps}."),
            _ => FontSize is null ? value : throw new ArgumentException(SizeOrStep, nameof(FontSizeBy)),
        };
    }

    /// <summary>The most steps one change moves a Font's size by: past every size there is, from either end.</summary>
    private const int MostFontSteps = 100;

    private const string SizeOrStep = "A change sets a Font's size or steps it, never both.";

    /// <summary>The Fill to set; <see cref="CellFill.None"/> takes it away.</summary>
    public CellFill? Fill { get; init; }

    /// <summary>The Borders to set, relative to each range the change is set on.</summary>
    public BorderChange? Borders { get; init; }

    /// <summary>Locked set on, or off (ADR-0650). A Protected Sheet refuses it, as it refuses every other part.</summary>
    public bool? Locked { get; init; }

    /// <summary>The vertical alignment to set; <see cref="VerticalAlignment.Bottom"/> sets the default (ADR-0873).</summary>
    /// <exception cref="ArgumentOutOfRangeException">Set to a value that is no vertical alignment.</exception>
    public VerticalAlignment? VerticalAlignment
    {
        get;
        init => field = value is { } vertical ? TextPlacement.CheckVertical(vertical) : null;
    }

    /// <summary>Wrapping set on, or off (ADR-0873).</summary>
    public bool? Wrap { get; init; }

    /// <summary>
    /// The indent to set, 0 to <see cref="TextPlacement.MaxIndent"/> (ADR-0873). Above 0 it also sets
    /// <see cref="HorizontalAlignment.Left"/> where a cell is aligned neither left nor right, under which it would move
    /// nothing, unless <see cref="Alignment"/> is set.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">Set to less than 0 or more than <see cref="TextPlacement.MaxIndent"/>.</exception>
    public int? Indent
    {
        get;
        init => field = value is not { } indent ? null
            : IndentBy is null ? TextPlacement.CheckIndent(indent)
            : throw new ArgumentException(IndentOrStep, nameof(Indent));
    }

    /// <summary>
    /// Steps each cell's own indent by this many, never under 0 or over <see cref="TextPlacement.MaxIndent"/>, as Excel's Increase
    /// and Decrease Indent do (ADR-0873): cells of different indents keep their difference. A step up also sets
    /// <see cref="HorizontalAlignment.Left"/> where a cell is aligned neither left nor right, unless <see cref="Alignment"/> is
    /// set. Never set with <see cref="Indent"/>.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">Set to more than <see cref="TextPlacement.MaxIndent"/> steps either way.</exception>
    /// <exception cref="ArgumentException">Set with <see cref="Indent"/>.</exception>
    public int? IndentBy
    {
        get;
        init => field = value switch
        {
            null => null,
            < -TextPlacement.MaxIndent or > TextPlacement.MaxIndent => throw new ArgumentOutOfRangeException(
                nameof(IndentBy), value, $"An indent is stepped by a whole number from -{TextPlacement.MaxIndent} to {TextPlacement.MaxIndent}."),
            _ => Indent is null ? value : throw new ArgumentException(IndentOrStep, nameof(IndentBy)),
        };
    }

    private const string IndentOrStep = "A change sets an indent or steps it, never both.";

    /// <summary>Whether the change sets no part at all.</summary>
    public bool IsEmpty =>
        NumberFormat is null && !SetsAlignment && !SetsFont && Fill is null && !SetsBorders && Locked is null && !SetsPlacement;

    /// <summary>Whether the change sets any part of the Font.</summary>
    internal bool SetsFont => FontColour is not null || Bold is not null || Italic is not null || Underline is not null || Strikethrough is not null
        || FontName is not null || FontSize is not null || FontSizeBy is not null;

    /// <summary>Whether the change sets any side.</summary>
    internal bool SetsBorders => Borders is { IsEmpty: false };

    /// <summary>Whether the change sets any part of the Text Placement.</summary>
    internal bool SetsPlacement => VerticalAlignment is not null || Wrap is not null || Indent is not null || IndentBy is not null;

    /// <summary>Whether the change sets Left on a cell aligned neither left nor right, under which the indent it sets or steps up would move nothing.</summary>
    internal bool TurnsLeft => Alignment is null && (Indent ?? IndentBy) > 0;

    /// <summary>Whether the change may set the horizontal alignment.</summary>
    internal bool SetsAlignment => Alignment is not null || TurnsLeft;

    /// <summary>Whether the change sets a part that <paramref name="level"/> records.</summary>
    internal bool Touches(AxisFormat level) =>
        (NumberFormat is not null && level.NumberFormat is not null)
        || (SetsAlignment && level.Alignment is not null)
        || (SetsFont && level.Font is not null)
        || (Fill is not null && level.Fill is not null)
        || (SetsBorders && level.Borders is not null)
        || (Locked is not null && level.Locked is not null)
        || (SetsPlacement && level.Placement is not null);

    /// <summary>What a cell that showed <paramref name="shown"/> shows once the change is set on it, at <paramref name="place"/> in its range, in a Workbook whose Normal Font is <paramref name="normal"/>.</summary>
    internal CellFormat ApplyTo(CellFormat shown, PlaceInRange place, NormalFont normal) => new(
        NumberFormat ?? shown.NumberFormat,
        ApplyTo(shown.Alignment),
        ApplyTo(shown.Font, normal),
        Fill ?? shown.Fill,
        Borders is { } borders ? borders.ApplyTo(shown.Borders, place) : shown.Borders)
    {
        Locked = Locked ?? shown.Locked,
        Placement = ApplyTo(shown.Placement),
    };

    /// <summary><paramref name="placement"/> with the parts the change sets.</summary>
    internal TextPlacement ApplyTo(TextPlacement placement) => new(
        VerticalAlignment ?? placement.VerticalAlignment,
        Wrap ?? placement.Wrap,
        Indent ?? Math.Clamp(placement.Indent + (IndentBy ?? 0), 0, TextPlacement.MaxIndent));

    /// <summary><paramref name="alignment"/> with what the change sets.</summary>
    internal HorizontalAlignment ApplyTo(HorizontalAlignment alignment) =>
        Alignment ?? (TurnsLeft && alignment != HorizontalAlignment.Right ? HorizontalAlignment.Left : alignment);

    /// <summary>
    /// <paramref name="font"/> with the parts of it the change sets, in a Workbook whose Normal Font is <paramref name="normal"/>,
    /// whose own name and size a Font does not record (ADR-0875).
    /// </summary>
    internal CellFont ApplyTo(CellFont font, NormalFont normal) => new CellFont(
        FontColour ?? font.Colour,
        Bold ?? font.Bold,
        Italic ?? font.Italic,
        Underline ?? font.Underline,
        Strikethrough ?? font.Strikethrough)
    {
        Name = FontName ?? font.Name,
        Size = FontSizeBy is { } steps ? FontParts.Stepped(font.Size ?? normal.Size, steps) : FontSize ?? font.Size,
    }.Under(normal);
}

/// <summary>
/// The Borders a change sets, relative to each range it is set on (ADR-0071), as Excel's Format
/// Cells sets them: each edge that is not <see langword="null"/> is set — to a line, or to
/// <see cref="BorderLine.None"/> to take the line away — and every other edge is left as each cell
/// has it. <see cref="Outline"/>, <see cref="Inside"/> and <see cref="None"/> are Excel's presets.
/// </summary>
/// <remarks>
/// As Excel keeps the line between two cells (the twelfth Windows run): an outer edge is recorded on
/// the range's own cells, and the cells beside it lose their record of the same edge, so the line
/// set is the one shown from either side (the eleventh run, cases 7 and 13). An edge on the Sheet's
/// outer edge has no cell beside it. Whole columns have no top or bottom edge, so an outline over
/// them sets their left and right (case 15). Whole rows have no right edge, so an outline over them
/// sets their top and bottom and the left of column A (the twelfth run, case 14), and Inside over
/// them sets every vertical side, the left of column A and the right of column XFD included (the
/// fourteenth run, case 14). The whole Sheet has no outer edge, so an outline over it sets nothing
/// (the twelfth run, case 15), and Inside over it sets every side (the fourteenth run, case 15).
/// </remarks>
public sealed record BorderChange
{
    /// <summary>The range's top edge: the top side of its first row's cells. The cells above them lose their record of it.</summary>
    public BorderLine? Top { get; init; }

    /// <summary>The range's bottom edge: the bottom side of its last row's cells. The cells below them lose their record of it.</summary>
    public BorderLine? Bottom { get; init; }

    /// <summary>The range's left edge: the left side of its first column's cells. The cells to their left lose their record of it.</summary>
    public BorderLine? Left { get; init; }

    /// <summary>The range's right edge: the right side of its last column's cells. The cells to their right lose their record of it.</summary>
    public BorderLine? Right { get; init; }

    /// <summary>Every edge between two of the range's rows: the bottom side of the upper cell and the top side of the lower.</summary>
    public BorderLine? InsideHorizontal { get; init; }

    /// <summary>Every edge between two of the range's columns: the right side of the left cell and the left side of the right.</summary>
    public BorderLine? InsideVertical { get; init; }

    /// <summary>Excel's Outline: <paramref name="line"/> on the range's four outer edges.</summary>
    public static BorderChange Outline(BorderLine line) => new() { Top = line, Bottom = line, Left = line, Right = line };

    /// <summary>Excel's Inside: <paramref name="line"/> on every edge inside the range.</summary>
    public static BorderChange Inside(BorderLine line) => new() { InsideHorizontal = line, InsideVertical = line };

    /// <summary>Excel's None: every edge of the range, outer and inner, without a line.</summary>
    public static BorderChange None { get; } = new()
    {
        Top = BorderLine.None,
        Bottom = BorderLine.None,
        Left = BorderLine.None,
        Right = BorderLine.None,
        InsideHorizontal = BorderLine.None,
        InsideVertical = BorderLine.None,
    };

    /// <summary>Whether the change sets no edge.</summary>
    internal bool IsEmpty =>
        Top is null && Bottom is null && Left is null && Right is null && InsideHorizontal is null && InsideVertical is null;

    /// <summary>The four sides a cell at <paramref name="place"/> in its range shows once the change is set, from <paramref name="borders"/>.</summary>
    internal CellBorders ApplyTo(CellBorders borders, PlaceInRange place) => new(
        (place.FirstRow ? Top : InsideHorizontal) ?? borders.Top,
        (place.LastRow ? Bottom : InsideHorizontal) ?? borders.Bottom,
        (place.FirstColumn ? Left : InsideVertical) ?? borders.Left,
        (place.LastColumn ? Right : InsideVertical) ?? borders.Right);

    /// <summary>
    /// The change as it is set on <paramref name="range"/>. Over whole rows short of the whole
    /// Sheet, the left of column A is the range's left edge, and where the change sets no left edge
    /// of its own it takes the inside vertical line: Inside over whole rows sets every vertical side,
    /// the left of column A included, as it sets the right of column XFD, and Excel records it on
    /// the rows (the fourteenth Windows run, case 14). An outline over them still sets the left of
    /// column A from its left edge (the twelfth run, case 14). Over any other range the change is as
    /// it is.
    /// </summary>
    internal BorderChange On(CellRange range) =>
        Left is null && InsideVertical is not null && range.IsWholeRows && !range.IsWholeColumns ? this with { Left = InsideVertical } : this;

    /// <summary>
    /// The cells beside <paramref name="range"/> across each outer edge the change sets, with the
    /// change that clears their record of it (the twelfth Windows run). An edge on the Sheet's outer
    /// edge has none, which is also why whole columns have none above or below and whole rows none
    /// to either side.
    /// </summary>
    internal IEnumerable<(CellRange Range, BorderChange Borders)> Beside(CellRange range)
    {
        if (Top is not null && range.First.Row > 0)
        {
            yield return (new CellRange(new CellAddress(range.First.Row - 1, range.First.Column), new CellAddress(range.First.Row - 1, range.Last.Column)), new BorderChange { Bottom = BorderLine.None });
        }
        if (Bottom is not null && range.Last.Row < Sheet.RowCount - 1)
        {
            yield return (new CellRange(new CellAddress(range.Last.Row + 1, range.First.Column), new CellAddress(range.Last.Row + 1, range.Last.Column)), new BorderChange { Top = BorderLine.None });
        }
        if (Left is not null && range.First.Column > 0)
        {
            yield return (new CellRange(new CellAddress(range.First.Row, range.First.Column - 1), new CellAddress(range.Last.Row, range.First.Column - 1)), new BorderChange { Right = BorderLine.None });
        }
        if (Right is not null && range.Last.Column < Sheet.ColumnCount - 1)
        {
            yield return (new CellRange(new CellAddress(range.First.Row, range.Last.Column + 1), new CellAddress(range.Last.Row, range.Last.Column + 1)), new BorderChange { Left = BorderLine.None });
        }
    }
}

/// <summary>
/// Where a cell lies in a range a change is set on: which of the range's outer edges its sides are.
/// A side on no outer edge is inside the range.
/// </summary>
internal readonly record struct PlaceInRange(bool FirstRow, bool LastRow, bool FirstColumn, bool LastColumn)
{
    /// <summary>A cell set on its own: all four sides are outer edges.</summary>
    public static PlaceInRange Alone { get; } = new(true, true, true, true);

    /// <summary>A cell none of whose sides is an outer edge.</summary>
    public static PlaceInRange Inside { get; } = new(false, false, false, false);

    /// <summary>
    /// Where <paramref name="at"/> lies in <paramref name="range"/>, as Excel places an outline:
    /// <list type="bullet">
    /// <item>whole columns have no top or bottom edge, so an outline over them sets their left and
    /// right edges (the eleventh Windows run, case 15);</item>
    /// <item>whole rows have no right edge, so an outline over them sets their top and bottom and the
    /// left of column A (the twelfth run, case 14), and an inside vertical line reaches the right of
    /// column XFD — and the left of column A, which <see cref="BorderChange.On"/> gives it (the
    /// fourteenth run, case 14);</item>
    /// <item>the whole Sheet has no outer edge, so an outline over it sets nothing (the twelfth run,
    /// case 15).</item>
    /// </list>
    /// </summary>
    public static PlaceInRange Of(CellRange range, CellAddress at)
    {
        var columns = range.IsWholeColumns;
        var rows = range.IsWholeRows;
        return new(
            !columns && at.Row == range.First.Row,
            !columns && at.Row == range.Last.Row,
            !(columns && rows) && at.Column == range.First.Column,
            !rows && at.Column == range.Last.Column);
    }
}
