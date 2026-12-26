namespace ExSheet.Engine;

/// <summary>
/// Where a cell's text stands in the height of its row (ADR-0873), as Excel names it:
/// <see cref="Bottom"/> where no level records one.
/// </summary>
public enum VerticalAlignment
{
    /// <summary>At the row's bottom edge, Excel's default.</summary>
    Bottom,

    /// <summary>At the row's top edge.</summary>
    Top,

    /// <summary>In the middle of the row.</summary>
    Center,
}

/// <summary>
/// A cell's Text Placement (<c>CONTEXT.md</c>; ADR-0873): where its text stands in the height of its row, whether it
/// wraps, and how far it is indented. Text wraps; a number, a date, a boolean and an Error Value never do. An indent
/// moves text aligned left or right, and nothing else. The default value is <see cref="Default"/>.
/// </summary>
/// <param name="VerticalAlignment">Where the text stands in the height of its row.</param>
/// <param name="Wrap">Whether text too long for its column goes on over more lines.</param>
/// <param name="Indent">
/// How many steps the text stands in from the side it is aligned to, 0 to <see cref="MaxIndent"/>: a step is three
/// spaces of the font, as in Excel's file.
/// </param>
/// <exception cref="ArgumentOutOfRangeException">The vertical alignment is not one, or the indent is not 0 to <see cref="MaxIndent"/>.</exception>
public readonly record struct TextPlacement(VerticalAlignment VerticalAlignment = VerticalAlignment.Bottom, bool Wrap = false, int Indent = 0)
{
    /// <summary>The most steps a cell's text is indented by, Excel's own (ADR-0873).</summary>
    public const int MaxIndent = 250;

    /// <summary>Where a cell's text stands where no level records it: at the bottom, on one line, not indented.</summary>
    public static TextPlacement Default => default;

    /// <summary>Where the text stands in the height of its row.</summary>
    public VerticalAlignment VerticalAlignment { get; init => field = CheckVertical(value); } = CheckVertical(VerticalAlignment);

    /// <summary>
    /// How many steps the text stands in from the side it is aligned to, 0 to <see cref="MaxIndent"/>: a step is three
    /// spaces of the font, as in Excel's file.
    /// </summary>
    public int Indent { get; init => field = CheckIndent(value); } = CheckIndent(Indent);

    internal static VerticalAlignment CheckVertical(VerticalAlignment vertical) =>
        Enum.IsDefined(vertical) ? vertical : throw new ArgumentOutOfRangeException(nameof(vertical), vertical, "Not a vertical alignment.");

    internal static int CheckIndent(int indent) =>
        indent is >= 0 and <= MaxIndent ? indent
            : throw new ArgumentOutOfRangeException(nameof(indent), indent, $"An indent is a whole number from 0 to {MaxIndent}.");
}
