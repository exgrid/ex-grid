using System.Globalization;
using System.Xml;

namespace ExGrid.Data.Xlsx;

/// <summary>
/// A worksheet's conditional formats and the differential formats they paint with, written as the TypeScript file layer's
/// conditional-format-write.ts writes them: a <c>&lt;conditionalFormatting&gt;</c> a rule after the sheet's AutoFilter, and the rules
/// Excel 2007 does not read in the worksheet's extension list.
/// </summary>
internal static class ConditionalFormatWrite
{
    /// <summary>A copy of <paramref name="format"/> that a list the caller changes afterwards cannot change, checked for what the file
    /// could not carry.</summary>
    public static XlsxConditionalFormat Checked(XlsxConditionalFormat format, string sheet)
    {
        ArgumentNullException.ThrowIfNull(format);
        ArgumentNullException.ThrowIfNull(format.Reference, nameof(format));
        ArgumentNullException.ThrowIfNull(format.Formulas, nameof(format));
        ArgumentNullException.ThrowIfNull(format.ColorScale, nameof(format));
        var copy = format with
        {
            Formulas = [.. format.Formulas],
            ColorScale = [.. format.ColorScale],
            IconSet = format.IconSet is { } set ? set with { Values = [.. set.Values], Icons = set.Icons is { } icons ? [.. icons] : null } : null,
        };
        if (copy.WhyNotOne() is { } wrong)
        {
            var over = XlsxConditionalFormat.IsRanges(copy.Reference) ? $" over {copy.Reference}" : "";
            throw new ArgumentException($"A conditional format of the sheet '{sheet}'{over} {wrong}.", nameof(format));
        }
        string?[] texts = [.. copy.Formulas.Select(f => f ?? throw new ArgumentNullException(nameof(format))), copy.Text, .. copy.ColorScale.Select(p => p.Value),
            copy.DataBar?.Min.Value, copy.DataBar?.Max.Value, .. (copy.IconSet?.Values ?? []).Select(v => v.Value), copy.Format?.NumberFormat];
        if (texts.Any(text => text is not null && !XString.Carries(text, encoded: true))
            || (copy.Format?.Fill?.Pattern is { } pattern && !XString.Carries(pattern, encoded: false)))
        {
            throw new ArgumentException(
                $"A conditional format of the sheet '{sheet}' over {copy.Reference} holds a character XML cannot carry: half of a surrogate pair.", nameof(format));
        }
        return copy;
    }

    /// <summary>The rules that stand in the worksheet's extension list, whole or, for a data bar of the worksheet's own, in what Excel
    /// 2010 added to it, each with its identity: the same workbook written twice is the same text.</summary>
    private static List<(XlsxConditionalFormat Format, string Id)> Extended(int sheet, IEnumerable<(XlsxConditionalFormat Format, int? Differential)> placed) =>
        [.. placed.Select(p => p.Format).Where(format => format.StandsInExtension || format.DataBar is not null)
            .Select((format, i) => (format, string.Create(CultureInfo.InvariantCulture, $"{{00000000-0000-4000-8000-{sheet + 1:X4}{i + 1:X8}}}")))];

    /// <summary>The rules of the worksheet's own, each in a <c>&lt;conditionalFormatting&gt;</c> of its own, with the index its
    /// differential format has in the styles.</summary>
    public static void Write(XmlWriter w, int sheet, IReadOnlyList<(XlsxConditionalFormat Format, int? Differential)> placed)
    {
        var ids = new Dictionary<XlsxConditionalFormat, string>(Extended(sheet, placed).Select(e => KeyValuePair.Create(e.Format, e.Id)), ReferenceEqualityComparer.Instance);
        foreach (var (format, differential) in placed.Where(p => !p.Format.StandsInExtension))
        {
            w.WriteStartElement("conditionalFormatting");
            w.WriteAttributeString("sqref", format.Reference);
            w.WriteStartElement("cfRule");
            WriteRuleAttributes(w, format, differential);
            foreach (var formula in format.Formulas)
                w.WriteElementString("formula", XString.Encode(formula));
            if (format.ColorScale.Count > 0)
            {
                w.WriteStartElement("colorScale");
                foreach (var point in format.ColorScale)
                {
                    w.WriteStartElement("cfvo");
                    w.WriteAttributeString("type", ConditionalFormatRead.NameOf(point.Type));
                    if (point.Value is { } value)
                        w.WriteAttributeString("val", XString.Encode(value));
                    w.WriteEndElement();
                }
                foreach (var point in format.ColorScale)
                    StylesWriter.WriteColor(w, "color", point.Color);
                w.WriteEndElement();
            }
            if (format.DataBar is { } bar)
                WriteDataBar2007(w, bar);
            if (format.IconSet is { } set)
                WriteIconSet(w, isExtension: false, set);
            if (ids.TryGetValue(format, out var id))
            {
                w.WriteStartElement("extLst");
                w.WriteStartElement("ext");
                w.WriteAttributeString("uri", Names.ConditionalFormatIdExtension);
                w.WriteAttributeString("xmlns", "x14", null, Names.Spreadsheet2009);
                w.WriteElementString("x14", "id", Names.Spreadsheet2009, id);
                w.WriteEndElement();
                w.WriteEndElement();
            }
            w.WriteEndElement();
            w.WriteEndElement();
        }
    }

    /// <summary>Begins an element of the worksheet's own, or of its extension list.</summary>
    private static void Start(XmlWriter w, bool isExtension, string name)
    {
        if (isExtension)
            w.WriteStartElement("x14", name, Names.Spreadsheet2009);
        else
            w.WriteStartElement(name);
    }

    /// <summary>Where a <c>&lt;cfvo&gt;</c> stands: the worksheet's own as an attribute, the extension list's as a Formula inside it.</summary>
    private static void WriteValue(XmlWriter w, bool isExtension, XlsxConditionalValue value)
    {
        Start(w, isExtension, "cfvo");
        w.WriteAttributeString("type", ConditionalFormatRead.NameOf(value.Type));
        if (value.Value is { } at && !isExtension)
            w.WriteAttributeString("val", XString.Encode(at));
        if (!value.GreaterOrEqual)
            w.WriteAttributeString("gte", "0");
        if (value.Value is { } formula && isExtension)
            w.WriteElementString("xm", "f", Names.SpreadsheetFormula, XString.Encode(formula));
        w.WriteEndElement();
    }

    /// <summary>A data bar as Excel 2007 reads it: an automatic end is the lowest, or the highest, value.</summary>
    private static void WriteDataBar2007(XmlWriter w, XlsxDataBar bar)
    {
        w.WriteStartElement("dataBar");
        // Beside the lengths Excel 2010 gives a new data bar, 0 and 100, the 2007 rule keeps its own, 10 and 90 (MS-XLSX, CT_DataBar).
        var isNew = bar is { MinLength: 0, MaxLength: 100 };
        if (!isNew && bar.MinLength != 10)
            w.WriteAttributeString("minLength", Text(bar.MinLength));
        if (!isNew && bar.MaxLength != 90)
            w.WriteAttributeString("maxLength", Text(bar.MaxLength));
        if (!bar.ShowValue)
            w.WriteAttributeString("showValue", "0");
        WriteValue(w, false, bar.Min.Type == XlsxConditionalValueType.AutoMin ? new XlsxConditionalValue(XlsxConditionalValueType.Min) : bar.Min);
        WriteValue(w, false, bar.Max.Type == XlsxConditionalValueType.AutoMax ? new XlsxConditionalValue(XlsxConditionalValueType.Max) : bar.Max);
        StylesWriter.WriteColor(w, "color", bar.Color);
        w.WriteEndElement();
    }

    /// <summary>A data bar whole, or the part of it Excel 2010 added, which leaves the colour to the worksheet's own rule.</summary>
    private static void WriteExtendedDataBar(XmlWriter w, XlsxDataBar bar, bool isWhole)
    {
        void Colored(string name, XlsxColor color)
        {
            Start(w, true, name);
            StylesWriter.WriteColorAttributes(w, color);
            w.WriteEndElement();
        }
        var negativeBorder = bar.BorderColor is null ? null : bar.NegativeBorderColor;
        Start(w, true, "dataBar");
        w.WriteAttributeString("minLength", Text(bar.MinLength));
        w.WriteAttributeString("maxLength", Text(bar.MaxLength));
        if (!bar.ShowValue)
            w.WriteAttributeString("showValue", "0");
        if (bar.BorderColor is not null)
            w.WriteAttributeString("border", "1");
        if (!bar.Gradient)
            w.WriteAttributeString("gradient", "0");
        if (bar.Direction != XlsxDataBarDirection.Context)
            w.WriteAttributeString("direction", ConditionalFormatRead.NameOf(bar.Direction));
        if (bar.NegativeColor is null)
            w.WriteAttributeString("negativeBarColorSameAsPositive", "1");
        if (negativeBorder is not null)
            w.WriteAttributeString("negativeBarBorderColorSameAsPositive", "0");
        if (bar.AxisPosition != XlsxDataBarAxisPosition.Automatic)
            w.WriteAttributeString("axisPosition", ConditionalFormatRead.NameOf(bar.AxisPosition));
        WriteValue(w, true, bar.Min);
        WriteValue(w, true, bar.Max);
        if (isWhole)
            Colored("fillColor", bar.Color);
        if (bar.BorderColor is { } border)
            Colored("borderColor", border);
        if (bar.NegativeColor is { } negative)
            Colored("negativeFillColor", negative);
        if (negativeBorder is { } outline)
            Colored("negativeBorderColor", outline);
        if (bar.AxisPosition != XlsxDataBarAxisPosition.None)
            Colored("axisColor", bar.AxisColor ?? XlsxColor.FromArgb(0xFF000000));
        w.WriteEndElement();
    }

    private static void WriteIconSet(XmlWriter w, bool isExtension, XlsxIconSet set)
    {
        Start(w, isExtension, "iconSet");
        if (set.Set != XlsxIconSetType.ThreeTrafficLights1)
            w.WriteAttributeString("iconSet", XlsxIconSet.NameOf(set.Set));
        if (!set.ShowValue)
            w.WriteAttributeString("showValue", "0");
        if (set.Reverse)
            w.WriteAttributeString("reverse", "1");
        if (set.Icons is not null)
            w.WriteAttributeString("custom", "1");
        foreach (var value in set.Values)
            WriteValue(w, isExtension, value);
        foreach (var icon in set.Icons ?? [])
        {
            Start(w, true, "cfIcon");
            w.WriteAttributeString("iconSet", icon is { } shown ? XlsxIconSet.NameOf(shown.Set) : "NoIcons");
            w.WriteAttributeString("iconId", icon is { } one ? Text(one.Index) : "0");
            w.WriteEndElement();
        }
        w.WriteEndElement();
    }

    /// <summary>Whether a rule has a part in the worksheet's extension list.</summary>
    public static bool HasExtensions(IEnumerable<(XlsxConditionalFormat Format, int? Differential)> placed) => Extended(0, placed).Count > 0;

    /// <summary>The rules that stand in the worksheet's extension list, in an <c>&lt;ext&gt;</c> of their own; nothing where there are none.</summary>
    public static void WriteExtension(XmlWriter w, int sheet, IReadOnlyList<(XlsxConditionalFormat Format, int? Differential)> placed, Func<string, int> numberFormatId)
    {
        const string x14 = "x14", xm = "xm";
        var extensions = Extended(sheet, placed);
        if (extensions.Count == 0)
            return;
        w.WriteStartElement("ext");
        w.WriteAttributeString("uri", Names.ConditionalFormatsExtension);
        w.WriteAttributeString("xmlns", x14, null, Names.Spreadsheet2009);
        w.WriteStartElement(x14, "conditionalFormattings", Names.Spreadsheet2009);
        foreach (var (format, id) in extensions)
        {
            var isWhole = format.StandsInExtension;
            w.WriteStartElement(x14, "conditionalFormatting", Names.Spreadsheet2009);
            w.WriteAttributeString("xmlns", xm, null, Names.SpreadsheetFormula);
            w.WriteStartElement(x14, "cfRule", Names.Spreadsheet2009);
            // What a data bar of the worksheet's own adds has no priority: it is no rule, and joins its rule by its identity.
            if (isWhole)
                WriteRuleAttributes(w, format, null);
            else
                w.WriteAttributeString("type", ConditionalFormatRead.NameOf(format.Type));
            w.WriteAttributeString("id", id);
            foreach (var formula in format.Formulas)
                w.WriteElementString(xm, "f", Names.SpreadsheetFormula, XString.Encode(formula));
            if (format.ColorScale.Count > 0)
            {
                w.WriteStartElement(x14, "colorScale", Names.Spreadsheet2009);
                foreach (var point in format.ColorScale)
                {
                    w.WriteStartElement(x14, "cfvo", Names.Spreadsheet2009);
                    w.WriteAttributeString("type", ConditionalFormatRead.NameOf(point.Type));
                    if (point.Value is { } value)
                        w.WriteElementString(xm, "f", Names.SpreadsheetFormula, XString.Encode(value));
                    w.WriteEndElement();
                }
                foreach (var point in format.ColorScale)
                {
                    w.WriteStartElement(x14, "color", Names.Spreadsheet2009);
                    StylesWriter.WriteColorAttributes(w, point.Color);
                    w.WriteEndElement();
                }
                w.WriteEndElement();
            }
            if (format.DataBar is { } bar)
                WriteExtendedDataBar(w, bar, isWhole);
            if (format.IconSet is { } set)
                WriteIconSet(w, isExtension: true, set);
            if (format.Format is { } differential)
            {
                w.WriteStartElement(x14, "dxf", Names.Spreadsheet2009);
                WriteDifferentialParts(w, differential, numberFormatId);
                w.WriteEndElement();
            }
            w.WriteEndElement();
            w.WriteElementString(xm, "sqref", Names.SpreadsheetFormula, format.Reference);
            w.WriteEndElement();
        }
        w.WriteEndElement();
        w.WriteEndElement();
    }

    /// <summary>A rule's attributes, in the schema's order (<c>CT_CfRule</c>), each where it is not the schema's default.</summary>
    private static void WriteRuleAttributes(XmlWriter w, XlsxConditionalFormat format, int? differential)
    {
        w.WriteAttributeString("type", ConditionalFormatRead.NameOf(format.Type));
        if (differential is { } index)
            w.WriteAttributeString("dxfId", Text(index));
        w.WriteAttributeString("priority", Text(format.Priority));
        if (format.StopIfTrue)
            w.WriteAttributeString("stopIfTrue", "1");
        if (!format.AboveAverage)
            w.WriteAttributeString("aboveAverage", "0");
        if (format.Percent)
            w.WriteAttributeString("percent", "1");
        if (format.Bottom)
            w.WriteAttributeString("bottom", "1");
        // A rule about text names an operator beside its type, as Excel writes both.
        var named = format.Type switch
        {
            XlsxConditionalFormatType.CellIs when format.Operator is { } op => ConditionalFormatRead.NameOf(op),
            XlsxConditionalFormatType.ContainsText => "containsText",
            XlsxConditionalFormatType.NotContainsText => "notContains",
            XlsxConditionalFormatType.BeginsWith => "beginsWith",
            XlsxConditionalFormatType.EndsWith => "endsWith",
            _ => null,
        };
        if (named is not null)
            w.WriteAttributeString("operator", named);
        if (format.Text is { } text)
            w.WriteAttributeString("text", XString.Encode(text));
        if (format.TimePeriod is { } period)
            w.WriteAttributeString("timePeriod", ConditionalFormatRead.NameOf(period));
        if (format.Rank is { } rank)
            w.WriteAttributeString("rank", Text(rank));
        if (format.StdDev is { } deviations)
            w.WriteAttributeString("stdDev", Text(deviations));
        if (format.EqualAverage)
            w.WriteAttributeString("equalAverage", "1");
    }

    /// <summary>What a differential format holds, inside its element, each Number Format under the id
    /// <paramref name="numberFormatId"/> gives its code.</summary>
    public static void WriteDifferentialParts(XmlWriter w, XlsxDifferentialFormat format, Func<string, int> numberFormatId)
    {
        if (format.Font is { } font)
            WriteFont(w, font);
        if (format.NumberFormat is { } code)
        {
            w.WriteStartElement("numFmt", Names.Main);
            w.WriteAttributeString("numFmtId", Text(numberFormatId(code)));
            w.WriteAttributeString("formatCode", XString.Encode(code));
            w.WriteEndElement();
        }
        if (format.Fill is { } fill)
            WriteFill(w, fill);
        if (format.Border is { } border)
            WriteBorder(w, border);
    }

    private static void WriteFont(XmlWriter w, XlsxDifferentialFont font)
    {
        void Flag(string name, bool? value)
        {
            if (value is null)
                return;
            w.WriteStartElement(name, Names.Main);
            // Excel writes <b val="0"/> to take a cell's own bold away.
            if (value == false)
                w.WriteAttributeString("val", "0");
            w.WriteEndElement();
        }
        w.WriteStartElement("font", Names.Main);
        Flag("b", font.Bold);
        Flag("i", font.Italic);
        Flag("strike", font.Strike);
        if (font.Underline is { } underline)
        {
            w.WriteStartElement("u", Names.Main);
            if (underline != XlsxUnderline.Single)
                w.WriteAttributeString("val", ConditionalFormatRead.NameOf(underline));
            w.WriteEndElement();
        }
        if (font.Color is { } color)
            StylesWriter.WriteColor(w, "color", color);
        w.WriteEndElement();
    }

    private static void WriteFill(XmlWriter w, XlsxFill fill)
    {
        w.WriteStartElement("fill", Names.Main);
        if (fill.IsGradient)
        {
            w.WriteStartElement("gradientFill", Names.Main);
        }
        else
        {
            w.WriteStartElement("patternFill", Names.Main);
            if (fill.Pattern is { } pattern)
                w.WriteAttributeString("patternType", pattern);
            if (fill.Foreground is { } foreground)
                StylesWriter.WriteColor(w, "fgColor", foreground);
            if (fill.Background is { } background)
                StylesWriter.WriteColor(w, "bgColor", background);
        }
        w.WriteEndElement();
        w.WriteEndElement();
    }

    private static void WriteBorder(XmlWriter w, XlsxBorder border)
    {
        w.WriteStartElement("border", Names.Main);
        if (border.DiagonalUp)
            w.WriteAttributeString("diagonalUp", "1");
        if (border.DiagonalDown)
            w.WriteAttributeString("diagonalDown", "1");
        // An edge left out changes none of the cell's own; one written empty would take the cell's away.
        foreach (var (name, edge) in new[] { ("left", border.Left), ("right", border.Right), ("top", border.Top), ("bottom", border.Bottom), ("diagonal", border.Diagonal) })
        {
            if (edge.Style != XlsxBorderStyle.None)
                StylesWriter.WriteEdge(w, name, edge);
        }
        w.WriteEndElement();
    }

    private static string Text(int value) => value.ToString(CultureInfo.InvariantCulture);
}
