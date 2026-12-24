using System.Globalization;
using ExGrid.Data.Xlsx;
using ExSheet.Engine;

namespace ExSheet.Xlsx;

/// <summary>
/// The parts of a Cell Format one level records — a cell, a row or a column (ADR-0047, ADR-0071) — each null where the level
/// takes it from the level beneath.
/// </summary>
internal readonly record struct FormatParts(NumberFormat? NumberFormat, HorizontalAlignment? Alignment, CellFont? Font, CellFill? Fill, CellBorders? Borders, bool? Locked, TextPlacement? Placement)
{
    public bool IsEmpty => NumberFormat is null && Alignment is null && Font is null && Fill is null && Borders is null && Locked is null && Placement is null;

    /// <summary>This level over <paramref name="under"/>, part by part.</summary>
    public CellFormat Over(CellFormat under) => new(
        NumberFormat ?? under.NumberFormat, Alignment ?? under.Alignment, Font ?? under.Font, Fill ?? under.Fill, Borders ?? under.Borders)
    {
        Locked = Locked ?? under.Locked,
        Placement = Placement ?? under.Placement,
    };

    /// <summary>The parts of <paramref name="format"/> that differ from <paramref name="under"/>: what a level records so that it shows <paramref name="format"/> over it.</summary>
    public static FormatParts Differing(CellFormat format, CellFormat under) => new(
        format.NumberFormat.Equals(under.NumberFormat) ? null : format.NumberFormat,
        format.Alignment == under.Alignment ? null : format.Alignment,
        format.Font == under.Font ? null : format.Font,
        format.Fill == under.Fill ? null : format.Fill,
        format.Borders == under.Borders ? null : format.Borders,
        format.Locked == under.Locked ? null : format.Locked,
        format.Placement == under.Placement ? null : format.Placement);
}

/// <summary>A cell format of the file read into the engine's Cell Format: what crosses, what cannot, and what is not carried.</summary>
/// <param name="Format">The Cell Format, every part the file's, or its default where the part cannot cross.</param>
/// <param name="Refusal">Why its Number Format cannot cross, or null; it is then kept unread, and its cells marked, or refuses the file (ADR-0835).</param>
/// <param name="Held">What the refusal names as held: the code, or the id.</param>
/// <param name="NotCarried">What it holds that is not carried, each kind once.</param>
/// <param name="NamesTheme">Whether a colour it carries names a theme slot: carried as the theme's RGB, the link not.</param>
internal sealed record ReadFormat(CellFormat Format, string? Refusal, string? Held, IReadOnlyList<NotCarriedKind> NotCarried, bool NamesTheme);

/// <summary>
/// Reads the styles part's cell formats into the engine's Cell Formats (ADR-0330 §4, §8, ADR-0071), each once. Carried: the
/// Number Format, horizontal alignment (General, left, centre, right, centred across the selection), the Font's colour, bold, italic, underline and
/// strikethrough, its typeface and size where they are not the workbook's own, which are the Workbook's Normal Font
/// (ADR-0875), a solid Fill, the four sides' borders in Excel's thirteen line styles, and the Text Placement: top, centre
/// or bottom, wrapping and the indent (ADR-0873). A colour is the RGB the file's theme or palette gives it; the default font's
/// own colour, where it is black, is Automatic, the Ink, as a plain Excel workbook shows its text. Not carried, and said:
/// a typeface's name or a size a Font cannot have, rotation and shrinking, the other horizontal and vertical alignments (a
/// justified or distributed text opens wrapped, as those show it), double and accounting underlines (a single one is
/// carried), pattern and gradient fills, and diagonal borders.
/// </summary>
internal sealed class StyleReading(XlsxStyles styles, XlsxTheme theme)
{
    private readonly Dictionary<int, ReadFormat> read = [];
    private readonly XlsxFont workbookFont = styles.Fonts[0];

    /// <summary>
    /// The Workbook's Normal Font: the file's first font, which is its Normal style's as Excel writes it. A part it does not
    /// name, or names as no Font can, is Excel's own default (ADR-0875 §6).
    /// </summary>
    public NormalFont NormalFont { get; } = new(
        styles.Fonts[0].Name is { } name && CellFont.IsName(name) ? name : NormalFont.Default.Name,
        styles.Fonts[0].Size is { } size ? NearestSize(size) : NormalFont.Default.Size);

    /// <summary>
    /// A tab's colour as a Sheet Document records it, <c>#RRGGBB</c>, resolved with the file's theme and palette (ADR-0735 §1),
    /// and whether it names the theme; null for one that resolves to no colour (<c>auto</c>, or a slot or index the file does
    /// not have).
    /// </summary>
    public (string Colour, bool NamesTheme)? TabColour(XlsxColor color) =>
        Rgb(color) is { } argb
            ? ("#" + (argb & 0xFFFFFF).ToString("X6", CultureInfo.InvariantCulture), color.Kind == XlsxColorKind.Theme)
            : null;

    /// <summary>The ARGB the file's theme and palette give a colour, or null for one that names none.</summary>
    public uint? Rgb(XlsxColor color) => theme.Resolve(color, styles.IndexedColors);

    /// <summary>The cell format at <paramref name="index"/> of the styles' cell formats, read once.</summary>
    public ReadFormat this[int index]
    {
        get
        {
            if (!read.TryGetValue(index, out var format))
            {
                format = Read(styles.CellFormats[index]);
                read[index] = format;
            }
            return format;
        }
    }

    private ReadFormat Read(XlsxCellFormat xf)
    {
        var notCarried = new List<NotCarriedKind>();
        var namesTheme = false;
        void Note(NotCarriedKind kind)
        {
            if (!notCarried.Contains(kind)) notCarried.Add(kind);
        }
        CellColour Colour(XlsxColor? color)
        {
            if (color is not { } c || theme.Resolve(c, styles.IndexedColors) is not { } argb) return CellColour.Automatic;
            namesTheme |= c.Kind == XlsxColorKind.Theme;
            return CellColour.FromRgb((int)(argb & 0xFFFFFF));
        }

        string? refusal = null, held = null;
        var numberFormat = NumberFormat.General;
        if (XlsxNumberFormats.TryRead(xf.NumberFormatId, styles.NumberFormats.GetValueOrDefault(xf.NumberFormatId), out var parsed, out var why, out var what))
            numberFormat = parsed;
        else
            (numberFormat, refusal, held) = (NumberFormat.Unread(what), why, what);

        var a = xf.EffectiveAlignment;
        var alignment = a.Horizontal switch
        {
            XlsxHorizontalAlignment.General => HorizontalAlignment.General,
            XlsxHorizontalAlignment.Left => HorizontalAlignment.Left,
            XlsxHorizontalAlignment.Center => HorizontalAlignment.Center,
            XlsxHorizontalAlignment.Right => HorizontalAlignment.Right,
            XlsxHorizontalAlignment.CenterContinuous => HorizontalAlignment.CenterAcross,
            _ => (HorizontalAlignment?)null,
        };
        if (alignment is null) Note(NotCarriedKind.HorizontalAlignment);
        var vertical = a.Vertical switch
        {
            XlsxVerticalAlignment.Top => VerticalAlignment.Top,
            XlsxVerticalAlignment.Center => VerticalAlignment.Center,
            XlsxVerticalAlignment.Bottom => VerticalAlignment.Bottom,
            _ => (VerticalAlignment?)null,
        };
        if (vertical is null) Note(NotCarriedKind.VerticalAlignment);
        // Justified and distributed text goes on over lines whether or not wrapText says so.
        var wrap = a.WrapText || vertical is null || a.Horizontal is XlsxHorizontalAlignment.Justify or XlsxHorizontalAlignment.Distributed;
        var indent = Math.Clamp(a.Indent, 0, TextPlacement.MaxIndent);
        if (a.TextRotation != 0 || a.ShrinkToFit || indent != a.Indent) Note(NotCarriedKind.TextLayout);
        var placement = new TextPlacement(vertical ?? VerticalAlignment.Bottom, wrap, indent);

        var f = styles.Fonts[xf.FontId];
        if ((f.Name is { } named && !CellFont.IsName(named)) || (f.Size is { } sized && !CellFont.IsSize(sized))) Note(NotCarriedKind.FontNamesAndSizes);
        if (f.Underline is not (XlsxUnderline.None or XlsxUnderline.Single)) Note(NotCarriedKind.Underline);
        var font = new CellFont(FontColour(f.Color, Colour), f.Bold, f.Italic, f.Underline != XlsxUnderline.None, f.Strike)
        {
            Name = NameOf(f),
            Size = SizeOf(f),
        };

        var fill = CellFill.None;
        var x = styles.Fills[xf.FillId];
        if (x.IsGradient || x.Pattern is not ("none" or "solid"))
        {
            Note(NotCarriedKind.PatternFills);
        }
        else if (x.Pattern == "solid")
        {
            // A solid fill whose colour is automatic, or names no colour the palette holds, has no RGB to carry.
            var colour = Colour(x.Foreground);
            if (colour.IsAutomatic) Note(NotCarriedKind.PatternFills);
            else fill = CellFill.Solid(colour);
        }

        var b = styles.Borders[xf.BorderId];
        if ((b.DiagonalUp || b.DiagonalDown) && b.Diagonal.Style != XlsxBorderStyle.None) Note(NotCarriedKind.DiagonalBorders);
        BorderLine Line(XlsxBorderEdge edge) => edge.Style == XlsxBorderStyle.None ? BorderLine.None : new BorderLine(LineStyle(edge.Style), Colour(edge.Color));
        var borders = new CellBorders(Line(b.Top), Line(b.Bottom), Line(b.Left), Line(b.Right));

        // Locked is carried (ADR-0650); a Formula hidden on a protected sheet is not, and is said.
        var locked = xf.Protection is not { Locked: false };
        if (xf.Protection is { Hidden: true }) Note(NotCarriedKind.HiddenFormulas);

        return new ReadFormat(new CellFormat(numberFormat, alignment ?? HorizontalAlignment.General, font, fill, borders) { Locked = locked, Placement = placement }, refusal, held, notCarried, namesTheme);
    }

    /// <summary>
    /// A Font's colour: the workbook font's own colour, where it paints black, is Automatic, the Ink, as Excel's own default
    /// text (Text 1 of the Office theme) is; any other is the RGB it resolves to.
    /// </summary>
    private CellColour FontColour(XlsxColor? color, Func<XlsxColor?, CellColour> colour)
    {
        if (color is { } c && c == workbookFont.Color && theme.Resolve(c, styles.IndexedColors) is null or 0xFF000000 or 0x00000000)
            return CellColour.Automatic;
        return colour(color);
    }

    /// <summary>The typeface a font names that is not the Normal Font's; null for one that names none, which takes the Normal Font's, or none a Font can have.</summary>
    private string? NameOf(XlsxFont font) =>
        font.Name is { } name && CellFont.IsName(name) && !string.Equals(name, NormalFont.Name, StringComparison.OrdinalIgnoreCase) ? name : null;

    /// <summary>The size a font names that is not the Normal Font's; null for one that names none, which takes the Normal Font's.</summary>
    private double? SizeOf(XlsxFont font) => font.Size is { } size && NearestSize(size) is var nearest && nearest != NormalFont.Size ? nearest : null;

    /// <summary>The size a Font can have that is nearest to <paramref name="size"/> (ADR-0875 §6).</summary>
    private static double NearestSize(double size) => CellFont.IsSize(size) ? size : size < 1 ? 1 : 409;

    /// <summary>The engine's line style for the file's: the same thirteen (ADR-0071).</summary>
    public static BorderLineStyle LineStyle(XlsxBorderStyle style) => style switch
    {
        XlsxBorderStyle.Thin => BorderLineStyle.Thin,
        XlsxBorderStyle.Medium => BorderLineStyle.Medium,
        XlsxBorderStyle.Dashed => BorderLineStyle.Dashed,
        XlsxBorderStyle.Dotted => BorderLineStyle.Dotted,
        XlsxBorderStyle.Thick => BorderLineStyle.Thick,
        XlsxBorderStyle.Double => BorderLineStyle.Double,
        XlsxBorderStyle.Hair => BorderLineStyle.Hair,
        XlsxBorderStyle.MediumDashed => BorderLineStyle.MediumDashed,
        XlsxBorderStyle.DashDot => BorderLineStyle.DashDot,
        XlsxBorderStyle.MediumDashDot => BorderLineStyle.MediumDashDot,
        XlsxBorderStyle.DashDotDot => BorderLineStyle.DashDotDot,
        XlsxBorderStyle.MediumDashDotDot => BorderLineStyle.MediumDashDotDot,
        XlsxBorderStyle.SlantDashDot => BorderLineStyle.SlantedDashDot,
        _ => BorderLineStyle.None,
    };

    /// <summary>The file's line style for the engine's.</summary>
    public static XlsxBorderStyle FileStyle(BorderLineStyle style) => style switch
    {
        BorderLineStyle.Thin => XlsxBorderStyle.Thin,
        BorderLineStyle.Medium => XlsxBorderStyle.Medium,
        BorderLineStyle.Dashed => XlsxBorderStyle.Dashed,
        BorderLineStyle.Dotted => XlsxBorderStyle.Dotted,
        BorderLineStyle.Thick => XlsxBorderStyle.Thick,
        BorderLineStyle.Double => XlsxBorderStyle.Double,
        BorderLineStyle.Hair => XlsxBorderStyle.Hair,
        BorderLineStyle.MediumDashed => XlsxBorderStyle.MediumDashed,
        BorderLineStyle.DashDot => XlsxBorderStyle.DashDot,
        BorderLineStyle.MediumDashDot => XlsxBorderStyle.MediumDashDot,
        BorderLineStyle.DashDotDot => XlsxBorderStyle.DashDotDot,
        BorderLineStyle.MediumDashDotDot => XlsxBorderStyle.MediumDashDotDot,
        BorderLineStyle.SlantedDashDot => XlsxBorderStyle.SlantDashDot,
        _ => XlsxBorderStyle.None,
    };
}
