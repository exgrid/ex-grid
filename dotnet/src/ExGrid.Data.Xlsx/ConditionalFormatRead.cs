using System.Globalization;

namespace ExGrid.Data.Xlsx;

/// <summary>A differential format as read, and whether every part of it that a conditional format can change was.</summary>
internal sealed record DifferentialFormatRead(XlsxDifferentialFormat Format, bool IsWhole);

/// <summary>
/// A worksheet's conditional formatting read as its elements come, and the differential formats it paints with, as the TypeScript
/// file layer's conditional-format-read.ts reads them. It changes how cells look and no Value, so a rule the model has no place for
/// is named and left out, and never refuses the file.
/// </summary>
internal sealed class ConditionalFormatRead(IReadOnlyList<DifferentialFormatRead> differential)
{
    private readonly List<XlsxConditionalFormat> formats = [];
    private readonly List<string> notRead = [];

    /// <summary>What is read so far.</summary>
    public XlsxConditionalFormatsRead Read => new(formats, notRead);

    /// <summary>A <c>&lt;conditionalFormatting&gt;</c> of the worksheet's own.</summary>
    public void Formatting(WholeElement element)
    {
        var reference = element.Attributes.GetValueOrDefault("sqref");
        foreach (var rule in element.Children.Where(c => c.Name == "cfRule"))
            Rule(rule, reference, isExtension: false);
    }

    /// <summary>The conditional formats of the worksheet's extension list (<c>x14:conditionalFormattings</c>), where it has any.</summary>
    public void Extensions(WholeElement extLst)
    {
        foreach (var formatting in extLst.Children.SelectMany(extension => extension.Children)
            .Where(e => e.Name == "conditionalFormattings").SelectMany(e => e.Children).Where(e => e.Name == "conditionalFormatting"))
        {
            var reference = Child(formatting, "sqref")?.Text;
            foreach (var rule in formatting.Children.Where(c => c.Name == "cfRule"))
                Rule(rule, reference, isExtension: true);
        }
    }

    private void Skip(string name)
    {
        if (!notRead.Contains(name))
            notRead.Add(name);
    }

    private void Rule(WholeElement element, string? sqref, bool isExtension)
    {
        string? Attribute(string name) => element.Attributes.GetValueOrDefault(name);
        int? Count(string name) => Digits(Attribute(name));
        var written = Attribute("type");
        // What the extension list holds of a data bar whose rule is the worksheet's own: it has no priority, and is no rule.
        if (isExtension && Attribute("priority") is null)
            return;
        if (written is "dataBar" or "iconSet")
        {
            Skip(written);
            return;
        }
        if (Named<XlsxConditionalFormatType>(written) is not { } type || Count("priority") is not { } priority || sqref is null)
        {
            Skip("cfRule");
            return;
        }
        var read = new XlsxConditionalFormat(string.Join(' ', sqref.Split([' ', '\t', '\r', '\n'], StringSplitOptions.RemoveEmptyEntries)), type, priority)
        {
            StopIfTrue = XlsxReader.Bool(Attribute("stopIfTrue")),
            Operator = type == XlsxConditionalFormatType.CellIs ? Named<XlsxConditionalOperator>(Attribute("operator")) : null,
            Formulas = [.. element.Children.Where(c => c.Name == (isExtension ? "f" : "formula")).Select(c => XString.Decode(c.Text))],
            Text = Attribute("text") is { } text ? XString.Decode(text) : null,
            TimePeriod = Named<XlsxTimePeriod>(Attribute("timePeriod")),
            Rank = Count("rank"),
            Percent = XlsxReader.Bool(Attribute("percent")),
            Bottom = XlsxReader.Bool(Attribute("bottom")),
            AboveAverage = Attribute("aboveAverage") is not { } above || XlsxReader.Bool(above),
            EqualAverage = XlsxReader.Bool(Attribute("equalAverage")),
            StdDev = Count("stdDev"),
            ColorScale = Points(Child(element, "colorScale")),
            Format = Format(element, isExtension),
            IsExtension = isExtension,
        };
        if (read.WhyNotOne() is null)
            formats.Add(read);
        else
            Skip("cfRule");
    }

    /// <summary>The differential format a rule paints with: the styles' own, by its index, or the one an extension's rule holds.</summary>
    private XlsxDifferentialFormat? Format(WholeElement rule, bool isExtension)
    {
        var held = isExtension ? Child(rule, "dxf") : null;
        var written = rule.Attributes.GetValueOrDefault("dxfId");
        if (held is null && written is null)
            return null;
        var read = held is not null ? Differential(held)
            : Digits(written) is { } index && index < differential.Count ? differential[index] : null;
        if (read is not { IsWhole: true })
            Skip("dxf");
        return read?.Format;
    }

    /// <summary>A colour scale's points, each <c>&lt;cfvo&gt;</c> with the <c>&lt;color&gt;</c> of its place; none where they do not
    /// pair, or cannot be read.</summary>
    private static IReadOnlyList<XlsxColorScalePoint> Points(WholeElement? scale)
    {
        if (scale is null)
            return [];
        var stands = scale.Children.Where(c => c.Name == "cfvo").ToList();
        var colors = scale.Children.Where(c => c.Name == "color").Select(TryColor).ToList();
        if (stands.Count != colors.Count)
            return [];
        var points = new List<XlsxColorScalePoint>();
        for (var i = 0; i < stands.Count; i++)
        {
            if (Named<XlsxColorScalePointType>(stands[i].Attributes.GetValueOrDefault("type")) is not { } type || colors[i] is not { } color)
                return [];
            // The worksheet's own writes what a point stands at as an attribute, the extension list's as a Formula inside it.
            var value = type is XlsxColorScalePointType.Min or XlsxColorScalePointType.Max ? null
                : stands[i].Attributes.GetValueOrDefault("val") ?? Child(stands[i], "f")?.Text;
            points.Add(new XlsxColorScalePoint(type, color, value is null ? null : XString.Decode(value)));
        }
        return points;
    }

    /// <summary>A differential format (<c>&lt;dxf&gt;</c>), and whether every part of it was read.</summary>
    public static DifferentialFormatRead Differential(WholeElement element)
    {
        var isWhole = true;
        XlsxColor? ColorOf(WholeElement? from)
        {
            if (from is null)
                return null;
            var color = TryColor(from);
            if (color is null)
                isWhole = false;
            return color;
        }
        XlsxDifferentialFont FontOf(WholeElement font)
        {
            // An element with no `val` sets its part, as <b/> does; <b val="0"/> takes it away.
            bool? Flag(string name) => Child(font, name) is not { } part ? null
                : !part.Attributes.TryGetValue("val", out var value) || XlsxReader.Bool(value);
            XlsxUnderline? underline = null;
            if (Child(font, "u") is { } u)
            {
                underline = u.Attributes.TryGetValue("val", out var written) ? Named<XlsxUnderline>(written) : XlsxUnderline.Single;
                if (underline is null)
                    isWhole = false;
            }
            return new XlsxDifferentialFont(Flag("b"), Flag("i"), underline, Flag("strike"), ColorOf(Child(font, "color")));
        }
        XlsxBorderEdge Edge(WholeElement border, string name, string? also = null)
        {
            var side = border.Children.FirstOrDefault(c => c.Name == name || c.Name == also);
            if (side is null || side.Attributes.GetValueOrDefault("style") is not { } written || written == "none")
                return XlsxBorderEdge.None;
            var style = Array.IndexOf(StylesReader.BorderStyleNames, written);
            var color = ColorOf(Child(side, "color"));
            if (style < 0)
                isWhole = false;
            return style < 0 ? XlsxBorderEdge.None : new XlsxBorderEdge((XlsxBorderStyle)style, color);
        }
        var code = Child(element, "numFmt")?.Attributes.GetValueOrDefault("formatCode");
        var fill = Child(element, "fill");
        var pattern = fill is null ? null : Child(fill, "patternFill");
        var format = new XlsxDifferentialFormat(
            code is null ? null : XString.Decode(code),
            Child(element, "font") is { } font ? FontOf(font) : null,
            fill is null || (pattern is null && Child(fill, "gradientFill") is null) ? null
                : pattern is null ? new XlsxFill(null, IsGradient: true)
                : new XlsxFill(pattern.Attributes.GetValueOrDefault("patternType"), ColorOf(Child(pattern, "fgColor")), ColorOf(Child(pattern, "bgColor"))),
            Child(element, "border") is not { } border ? null : new XlsxBorder(
                Edge(border, "left", "start"), Edge(border, "right", "end"), Edge(border, "top"), Edge(border, "bottom"), Edge(border, "diagonal"),
                XlsxReader.Bool(border.Attributes.GetValueOrDefault("diagonalUp")), XlsxReader.Bool(border.Attributes.GetValueOrDefault("diagonalDown"))));
        return new DifferentialFormatRead(format, isWhole);
    }

    /// <summary>The colour an element writes (<c>CT_Color</c>), or null for one that cannot be read.</summary>
    private static XlsxColor? TryColor(WholeElement element)
    {
        var tint = 0d;
        if (element.Attributes.GetValueOrDefault("tint") is { } written
            && !(double.TryParse(written, NumberStyles.Float, CultureInfo.InvariantCulture, out tint) && tint is >= -1 and <= 1))
            return null;
        if (XlsxReader.Bool(element.Attributes.GetValueOrDefault("auto")))
            return XlsxColor.Automatic with { Tint = tint };
        if (element.Attributes.GetValueOrDefault("rgb") is { } rgb)
        {
            if (rgb.Length is not (6 or 8) || !uint.TryParse(rgb, NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out var value))
                return null;
            return XlsxColor.FromArgb(rgb.Length == 6 ? 0xFF000000 | value : value) with { Tint = tint };
        }
        if (Digits(element.Attributes.GetValueOrDefault("theme")) is { } theme)
            return XlsxColor.FromTheme(theme, tint);
        return Digits(element.Attributes.GetValueOrDefault("indexed")) is { } indexed ? XlsxColor.FromIndexed(indexed) with { Tint = tint } : null;
    }

    private static WholeElement? Child(WholeElement element, string name) => element.Children.FirstOrDefault(c => c.Name == name);

    private static int? Digits(string? text) => int.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out var n) ? n : null;

    /// <summary>The member of <typeparamref name="T"/> a file names <paramref name="written"/>, or null.</summary>
    private static T? Named<T>(string? written) where T : struct, Enum
    {
        foreach (var value in Enum.GetValues<T>())
        {
            if (NameOf(value) == written)
                return value;
        }
        return null;
    }

    /// <summary>How a file names a member: as the model does, its first letter small.</summary>
    internal static string NameOf<T>(T value) where T : struct, Enum
    {
        var name = value.ToString();
        return char.ToLowerInvariant(name[0]) + name[1..];
    }
}
