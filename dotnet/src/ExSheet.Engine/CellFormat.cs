namespace ExSheet.Engine;

/// <summary>
/// A cell's Cell Format as it shows (<c>CONTEXT.md</c>; ADR-0047, ADR-0071): each part from the
/// level that records it, cell over row over column, and the part's default where no level does.
/// Its sixth part, <see cref="Locked"/>, is no part of how the cell shows: it decides what a
/// Protected Sheet refuses (ADR-0650). Its seventh, <see cref="Placement"/>, is where the text stands in
/// its row (ADR-0873).
/// </summary>
/// <param name="NumberFormat">The Number Format; <see cref="Engine.NumberFormat.General"/> where no level records one.</param>
/// <param name="Alignment">The horizontal alignment setting; <see cref="HorizontalAlignment.General"/> where no level records one.</param>
/// <param name="Font">The Font; <see cref="CellFont.Default"/> where no level records one.</param>
/// <param name="Fill">The Fill; <see cref="CellFill.None"/> where no level records one.</param>
/// <param name="Borders">The four sides; <see cref="CellBorders.None"/> where no level records them.</param>
public sealed record CellFormat(NumberFormat NumberFormat, HorizontalAlignment Alignment, CellFont Font, CellFill Fill, CellBorders Borders)
{
    /// <summary>What a cell shows where no level records anything: General, General alignment, the default Font, no Fill and no Borders, Locked, and text on one line at the bottom, not indented.</summary>
    public static CellFormat Default { get; } = new(NumberFormat.General, HorizontalAlignment.General, CellFont.Default, CellFill.None, CellBorders.None);

    /// <summary>
    /// Whether the cell is Locked (<c>CONTEXT.md</c>; ADR-0650): <see langword="true"/> where no level
    /// records it, as in Excel. It changes nothing until the cell's Sheet is protected.
    /// </summary>
    public bool Locked { get; init; } = true;

    /// <summary>Where the cell's text stands in its row's height, whether it wraps, and its indent (ADR-0873).</summary>
    public TextPlacement Placement { get; init; }
}

/// <summary>
/// A cell's Font (<c>CONTEXT.md</c>; ADR-0071): the colour and emphasis of its text, and its typeface and size where they
/// are not the Workbook's Normal Font's (ADR-0875). The default value is <see cref="Default"/>.
/// </summary>
/// <param name="Colour">The text's colour; <see cref="CellColour.Automatic"/> is the Ink.</param>
/// <param name="Bold">Bold.</param>
/// <param name="Italic">Italic.</param>
/// <param name="Underline">A single underline.</param>
/// <param name="Strikethrough">Strikethrough.</param>
public readonly record struct CellFont(CellColour Colour = default, bool Bold = false, bool Italic = false, bool Underline = false, bool Strikethrough = false)
{
    /// <summary>What a cell's text shows where no level records a Font: Automatic, with no emphasis, in the Normal Font.</summary>
    public static CellFont Default => default;

    /// <summary>The sizes Excel's Font Size box lists, in points, which Increase and Decrease Font Size step along (ADR-0875).</summary>
    public static IReadOnlyList<double> ListedSizes => FontParts.ListedSizes;

    /// <summary>
    /// Whether <paramref name="name"/> can be a typeface's name (ADR-0875): one to 31 characters, not all of them spaces and
    /// none a control character.
    /// </summary>
    public static bool IsName(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        return FontParts.WhyNotAName(name) is null;
    }

    /// <summary>Whether <paramref name="size"/> is a size a Font has, in points: from 1 to 409, as in Excel (ADR-0875).</summary>
    public static bool IsSize(double size) => FontParts.IsSize(size);

    /// <summary>The typeface's name, 1 to 31 characters; <see langword="null"/> for the Normal Font's (ADR-0875).</summary>
    /// <exception cref="ArgumentException">Set to a name that is blank, is longer than 31 characters or holds a character a name cannot.</exception>
    public string? Name { get; init => field = FontParts.CheckName(value); }

    /// <summary>The size in points, from 1 to 409; <see langword="null"/> for the Normal Font's (ADR-0875).</summary>
    /// <exception cref="ArgumentOutOfRangeException">Set to less than 1 or more than 409 points.</exception>
    public double? Size { get; init => field = FontParts.CheckSize(value); }

    /// <summary>This Font in a Workbook whose Normal Font is <paramref name="normal"/>: it names neither that typeface nor that size (ADR-0875).</summary>
    internal CellFont Under(NormalFont normal) => this with
    {
        Name = string.Equals(Name, normal.Name, StringComparison.OrdinalIgnoreCase) ? null : Name,
        Size = Size == normal.Size ? null : Size,
    };
}

/// <summary>
/// A cell's Fill (<c>CONTEXT.md</c>; ADR-0071): the one solid colour behind its text, or
/// <see cref="None"/>, where the Paper shows. No patterns and no gradients. The default value is
/// <see cref="None"/>.
/// </summary>
public readonly record struct CellFill
{
    private CellFill(CellColour colour) => Colour = colour;

    /// <summary>No Fill: the Paper shows. Recorded on a cell, it hides a Fill its row or column records.</summary>
    public static CellFill None => default;

    /// <summary>A solid Fill in <paramref name="colour"/>.</summary>
    /// <exception cref="ArgumentException">
    /// The colour is Automatic. A Fill is an RGB value: Excel's Fill offers No Color and colours,
    /// never Automatic, so there is nothing an Automatic Fill would mean.
    /// </exception>
    public static CellFill Solid(CellColour colour) =>
        colour.IsAutomatic ? throw new ArgumentException("A Fill's colour is an RGB value, not Automatic.", nameof(colour)) : new(colour);

    /// <summary>The Fill's colour, always an RGB value; <see langword="null"/> for <see cref="None"/>.</summary>
    public CellColour? Colour { get; }

    /// <summary>Whether this is <see cref="None"/>.</summary>
    public bool IsNone => Colour is null;
}
