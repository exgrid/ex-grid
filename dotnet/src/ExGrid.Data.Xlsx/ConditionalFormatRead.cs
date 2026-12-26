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

    /// <summary>The identifier a data bar of the worksheet's own is joined by to its part of the extension list, beside each rule.</summary>
    private readonly List<string?> joins = [];

    /// <summary>What the extension list says of a data bar whose rule is the worksheet's own, by its identifier; null where it cannot be read.</summary>
    private readonly Dictionary<string, (XlsxDataBar Bar, bool NamesColor)?> extended = new(StringComparer.Ordinal);

    /// <summary>What is read so far.</summary>
    public XlsxConditionalFormatsRead Read
    {
        get
        {
            var read = new List<XlsxConditionalFormat>();
            List<string> skipped = [.. notRead];
            for (var i = 0; i < formats.Count; i++)
            {
                if (joins[i] is not { } id || formats[i].DataBar is not { } own || !extended.TryGetValue(id, out var part))
                {
                    read.Add(formats[i]);
                    continue;
                }
                // The extension's part decides, and leaves the colour to the worksheet's.
                var joined = part is not { } added ? null : formats[i] with { DataBar = added.NamesColor ? added.Bar : added.Bar with { Color = own.Color } };
                if (joined?.WhyNotOne() is null && joined is not null)
                    read.Add(joined);
                else if (!skipped.Contains("dataBar"))
                    skipped.Add("dataBar");
            }
            return new(read, skipped);
        }
    }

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
        {
            if (written == "dataBar" && Attribute("id") is { } id)
                extended[id] = ExtendedDataBar(Child(element, "dataBar"));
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
            DataBar = type == XlsxConditionalFormatType.DataBar ? DataBar(Child(element, "dataBar"), isExtension) : null,
            IconSet = type == XlsxConditionalFormatType.IconSet ? IconSet(Child(element, "iconSet")) : null,
            Format = Format(element, isExtension),
            IsExtension = isExtension,
        };
        if (read.WhyNotOne() is not null)
        {
            Skip(type is XlsxConditionalFormatType.DataBar or XlsxConditionalFormatType.IconSet ? written! : "cfRule");
            return;
        }
        formats.Add(read);
        joins.Add(type == XlsxConditionalFormatType.DataBar && !isExtension ? ExtensionId(element) : null);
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

    /// <summary>The identifier a rule's own extension list gives it (<c>&lt;x14:id&gt;</c>), or null for none.</summary>
    private static string? ExtensionId(WholeElement rule) =>
        Child(rule, "extLst")?.Children.SelectMany(extension => extension.Children).FirstOrDefault(c => c.Name == "id")?.Text;

    /// <summary>Where a <c>&lt;cfvo&gt;</c> stands, or null for a type no file knows.</summary>
    private static XlsxConditionalValue? Value(WholeElement stand)
    {
        if (Named<XlsxConditionalValueType>(stand.Attributes.GetValueOrDefault("type")) is not { } type)
            return null;
        // The worksheet's own writes what it stands at as an attribute, the extension list's as a Formula inside it.
        var written = type is XlsxConditionalValueType.Min or XlsxConditionalValueType.Max or XlsxConditionalValueType.AutoMin or XlsxConditionalValueType.AutoMax ? null
            : stand.Attributes.GetValueOrDefault("val") ?? Child(stand, "f")?.Text;
        return new XlsxConditionalValue(type, written is null ? null : XString.Decode(written),
            stand.Attributes.GetValueOrDefault("gte") is not { } gte || XlsxReader.Bool(gte));
    }

    /// <summary>A rule's data bar: as Excel 2007 wrote it, which shows no axis, or whole in the extension list.</summary>
    private static XlsxDataBar? DataBar(WholeElement? element, bool isExtension)
    {
        if (element is null)
            return null;
        if (isExtension)
            return ExtendedDataBar(element) is { NamesColor: true } whole ? whole.Bar : null;
        return Ends(element) is { } ends && Lengths(element) is { } lengths && Child(element, "color") is { } written && TryColor(written) is { } color
            ? new XlsxDataBar(ends.Min, ends.Max, color)
            {
                MinLength = lengths.Min, MaxLength = lengths.Max, ShowValue = IsShown(element), AxisPosition = XlsxDataBarAxisPosition.None,
            }
            : null;
    }

    /// <summary>What the extension list says of a data bar, and whether it names the colour, which is the worksheet's where it does not.</summary>
    private static (XlsxDataBar Bar, bool NamesColor)? ExtendedDataBar(WholeElement? element)
    {
        if (element is null)
            return null;
        string? Attribute(string name) => element.Attributes.GetValueOrDefault(name);
        var isReadable = true;
        XlsxColor? Colored(string name)
        {
            // A colour the file writes and that cannot be read is not one it leaves out.
            if (Child(element, name) is not { } written)
                return null;
            var color = TryColor(written);
            isReadable &= color is not null;
            return color;
        }
        var (color, border, negative, negativeBorder, axisColor) =
            (Colored("fillColor"), Colored("borderColor"), Colored("negativeFillColor"), Colored("negativeBorderColor"), Colored("axisColor"));
        var axis = Attribute("axisPosition") is { } position ? Named<XlsxDataBarAxisPosition>(position) : XlsxDataBarAxisPosition.Automatic;
        var direction = Attribute("direction") is { } way ? Named<XlsxDataBarDirection>(way) : XlsxDataBarDirection.Context;
        if (!isReadable || axis is null || direction is null || Ends(element) is not { } ends || Lengths(element) is not { } lengths)
            return null;
        if (!XlsxReader.Bool(Attribute("border")))
            border = null;
        var isBorderAlike = Attribute("negativeBarBorderColorSameAsPositive") is not { } alike || XlsxReader.Bool(alike);
        return (new XlsxDataBar(ends.Min, ends.Max, color ?? XlsxColor.Automatic)
        {
            MinLength = lengths.Min,
            MaxLength = lengths.Max,
            ShowValue = IsShown(element),
            Gradient = Attribute("gradient") is not { } gradient || XlsxReader.Bool(gradient),
            BorderColor = border,
            NegativeColor = XlsxReader.Bool(Attribute("negativeBarColorSameAsPositive")) ? null : negative,
            NegativeBorderColor = border is null || isBorderAlike ? null : negativeBorder,
            AxisPosition = axis.Value,
            AxisColor = axis == XlsxDataBarAxisPosition.None ? null : axisColor,
            Direction = direction.Value,
        }, color is not null);
    }

    private static (XlsxConditionalValue Min, XlsxConditionalValue Max)? Ends(WholeElement element) =>
        element.Children.Where(c => c.Name == "cfvo").Select(Value).ToList() is [{ } min, { } max] ? (min, max) : null;

    /// <summary>The shortest and the longest length, 10 and 90 where the file names none; null for one that is no number.</summary>
    private static (int Min, int Max)? Lengths(WholeElement element)
    {
        var min = element.Attributes.TryGetValue("minLength", out var shortest) ? Digits(shortest) : 10;
        var max = element.Attributes.TryGetValue("maxLength", out var longest) ? Digits(longest) : 90;
        return min is { } from && max is { } to ? (from, to) : null;
    }

    private static bool IsShown(WholeElement element) => element.Attributes.GetValueOrDefault("showValue") is not { } written || XlsxReader.Bool(written);

    private static XlsxIconSet? IconSet(WholeElement? element)
    {
        if (element is null)
            return null;
        var set = element.Attributes.TryGetValue("iconSet", out var written) ? IconSetNamed(written) : XlsxIconSetType.ThreeTrafficLights1;
        var values = element.Children.Where(c => c.Name == "cfvo").Select(Value).ToList();
        if (set is null || values.Contains(null))
            return null;
        // A set with icons of its own is in their order, whatever the file says of reversing it.
        var isCustom = XlsxReader.Bool(element.Attributes.GetValueOrDefault("custom"));
        var icons = new List<XlsxIcon?>();
        foreach (var icon in isCustom ? element.Children.Where(c => c.Name == "cfIcon") : [])
        {
            var name = icon.Attributes.GetValueOrDefault("iconSet");
            if (name == "NoIcons")
                icons.Add(null);
            else if (IconSetNamed(name) is { } of && Digits(icon.Attributes.GetValueOrDefault("iconId")) is { } index)
                icons.Add(new XlsxIcon(of, index));
            else
                return null;
        }
        return new XlsxIconSet(set.Value, [.. values.OfType<XlsxConditionalValue>()])
        {
            Reverse = !isCustom && XlsxReader.Bool(element.Attributes.GetValueOrDefault("reverse")),
            ShowValue = IsShown(element),
            Icons = isCustom ? icons : null,
        };
    }

    private static XlsxIconSetType? IconSetNamed(string? written)
    {
        foreach (var set in Enum.GetValues<XlsxIconSetType>())
        {
            if (XlsxIconSet.NameOf(set) == written)
                return set;
        }
        return null;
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
    internal static T? Named<T>(string? written) where T : struct, Enum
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
