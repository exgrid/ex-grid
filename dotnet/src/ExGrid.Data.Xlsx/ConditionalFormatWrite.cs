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
        var copy = format with { Formulas = [.. format.Formulas], ColorScale = [.. format.ColorScale] };
        if (copy.WhyNotOne() is { } wrong)
        {
            var over = XlsxConditionalFormat.IsRanges(copy.Reference) ? $" over {copy.Reference}" : "";
            throw new ArgumentException($"A conditional format of the sheet '{sheet}'{over} {wrong}.", nameof(format));
        }
        string?[] texts = [.. copy.Formulas.Select(f => f ?? throw new ArgumentNullException(nameof(format))), copy.Text, .. copy.ColorScale.Select(p => p.Value), copy.Format?.NumberFormat];
        if (texts.Any(text => text is not null && !XString.Carries(text, encoded: true))
            || (copy.Format?.Fill?.Pattern is { } pattern && !XString.Carries(pattern, encoded: false)))
        {
            throw new ArgumentException(
                $"A conditional format of the sheet '{sheet}' over {copy.Reference} holds a character XML cannot carry: half of a surrogate pair.", nameof(format));
        }
        return copy;
    }

    /// <summary>The rules of the worksheet's own, each in a <c>&lt;conditionalFormatting&gt;</c> of its own, with the index its
    /// differential format has in the styles.</summary>
    public static void Write(XmlWriter w, IReadOnlyList<(XlsxConditionalFormat Format, int? Differential)> placed)
    {
        foreach (var (format, differential) in placed.Where(p => !p.Format.IsExtension))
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
            w.WriteEndElement();
            w.WriteEndElement();
        }
    }

    /// <summary>The worksheet's extension list, where a rule of its stands there.</summary>
    public static void WriteExtension(XmlWriter w, int sheet, IReadOnlyList<(XlsxConditionalFormat Format, int? Differential)> placed, Func<string, int> numberFormatId)
    {
        const string x14 = "x14", xm = "xm";
        var extensions = placed.Where(p => p.Format.IsExtension).Select(p => p.Format).ToList();
        if (extensions.Count == 0)
            return;
        w.WriteStartElement("extLst");
        w.WriteStartElement("ext");
        w.WriteAttributeString("uri", Names.ConditionalFormatsExtension);
        w.WriteAttributeString("xmlns", x14, null, Names.Spreadsheet2009);
        w.WriteStartElement(x14, "conditionalFormattings", Names.Spreadsheet2009);
        for (var i = 0; i < extensions.Count; i++)
        {
            var format = extensions[i];
            w.WriteStartElement(x14, "conditionalFormatting", Names.Spreadsheet2009);
            w.WriteAttributeString("xmlns", xm, null, Names.SpreadsheetFormula);
            w.WriteStartElement(x14, "cfRule", Names.Spreadsheet2009);
            WriteRuleAttributes(w, format, null);
            // The rule's identity: the same workbook written twice is the same text.
            w.WriteAttributeString("id", string.Create(CultureInfo.InvariantCulture, $"{{00000000-0000-4000-8000-{sheet + 1:X4}{i + 1:X8}}}"));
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
