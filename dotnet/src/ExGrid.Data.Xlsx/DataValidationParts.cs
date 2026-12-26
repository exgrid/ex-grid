using System.Globalization;
using System.Text.RegularExpressions;
using System.Xml;

namespace ExGrid.Data.Xlsx;

/// <summary>
/// A worksheet's data validations read as its elements come, its own <c>&lt;dataValidations&gt;</c> and the extension list's, as the
/// TypeScript file layer's data-validation.ts reads them. One the model has no place for is named and left out, and never refuses
/// the file.
/// </summary>
internal sealed class DataValidationRead
{
    private readonly List<XlsxDataValidation> validations = [];
    private readonly List<string> notRead = [];

    /// <summary>What is read so far.</summary>
    public XlsxDataValidationsRead Read => new([.. validations], [.. notRead]);

    /// <summary>A <c>&lt;dataValidations&gt;</c>: the worksheet's own, or its extension list's.</summary>
    public void Validations(WholeElement element, bool isExtension)
    {
        // A worksheet may turn every prompt of its validations off.
        var prompts = !XlsxReader.Bool(element.Attributes.GetValueOrDefault("disablePrompts"));
        foreach (var validation in element.Children.Where(c => c.Name == "dataValidation"))
            Validation(validation, isExtension, prompts);
    }

    /// <summary>The data validations of the worksheet's extension list (<c>x14:dataValidations</c>), where it has any.</summary>
    public void Extensions(WholeElement extLst)
    {
        foreach (var held in extLst.Children.SelectMany(extension => extension.Children).Where(e => e.Name == "dataValidations"))
            Validations(held, isExtension: true);
    }

    private void Skip(string name)
    {
        if (!notRead.Contains(name))
            notRead.Add(name);
    }

    private void Validation(WholeElement element, bool isExtension, bool prompts)
    {
        string? Attribute(string name) => element.Attributes.GetValueOrDefault(name);
        T? One<T>(string name, T otherwise) where T : struct, Enum =>
            Attribute(name) is { } written ? ConditionalFormatRead.Named<T>(written) : otherwise;
        string? Said(string name) => Attribute(name) is { Length: > 0 } text ? XString.Decode(text) : null;
        var sqref = isExtension ? element.Children.FirstOrDefault(c => c.Name == "sqref")?.Text : Attribute("sqref");
        if (sqref is null || One("type", XlsxDataValidationType.None) is not { } type || One("operator", XlsxConditionalOperator.Between) is not { } op
            || One("errorStyle", XlsxDataValidationErrorStyle.Stop) is not { } errorStyle)
        {
            Skip("dataValidation");
            return;
        }
        // Where an item of a list must be quoted, Excel writes the list in a form of its own beside the one every reader has.
        var alternate = element.Children.FirstOrDefault(c => c.Name == "AlternateContent");
        var quoted = alternate?.Children.FirstOrDefault(c => c.Name == "Choice")?.Children.FirstOrDefault(c => c.Name == "list")?.Text;
        if (type == XlsxDataValidationType.List && quoted is not null && HoldsComma(XString.Decode(quoted)))
        {
            Skip("list");
            return;
        }
        WholeElement[] written = [.. element.Children, .. alternate?.Children.FirstOrDefault(c => c.Name == "Fallback")?.Children ?? []];
        string? Operand(string name)
        {
            var formula = written.FirstOrDefault(c => c.Name == name);
            return isExtension ? formula?.Children.FirstOrDefault(c => c.Name == "f")?.Text : formula?.Text;
        }
        var read = new XlsxDataValidation(string.Join(' ', sqref.Split([' ', '\t', '\r', '\n'], StringSplitOptions.RemoveEmptyEntries)), type)
        {
            AllowBlank = XlsxReader.Bool(Attribute("allowBlank")),
            HidesDropDown = type == XlsxDataValidationType.List && XlsxReader.Bool(Attribute("showDropDown")),
            ShowsInputMessage = prompts && XlsxReader.Bool(Attribute("showInputMessage")),
            ShowsErrorMessage = XlsxReader.Bool(Attribute("showErrorMessage")),
            ErrorStyle = errorStyle,
            ErrorTitle = Said("errorTitle"),
            Error = Said("error"),
            PromptTitle = Said("promptTitle"),
            Prompt = Said("prompt"),
            ImeMode = Attribute("imeMode") is { } imeMode and not "noControl" ? imeMode : null,
            IsExtension = isExtension,
        };
        if (read.Compares)
            read = read with { Operator = op };
        // An operand its operator does not take, as one left beside another operator, is none of it.
        read = read with
        {
            Formulas = [.. new[] { "formula1", "formula2" }.Take(read.Takes).Select(Operand).OfType<string>().Select(XString.Decode)],
        };
        if (read.WhyNotOne() is null)
            validations.Add(read);
        else
            Skip("dataValidation");
    }

    /// <summary>Whether an item of a list Excel writes quoted, <c>"a,b",c</c>, holds a comma.</summary>
    private static bool HoldsComma(string list) =>
        Regex.Matches(list, "\"(?:[^\"]|\"\")*\"", RegexOptions.CultureInvariant).Any(item => item.Value.Contains(','));
}

/// <summary>A worksheet's data validations written, as the TypeScript file layer's data-validation.ts writes them.</summary>
internal static class DataValidationWrite
{
    /// <summary>A copy of <paramref name="validation"/> that a list the caller changes afterwards cannot change, checked for what the file could
    /// not carry.</summary>
    public static XlsxDataValidation Checked(XlsxDataValidation validation, string sheet)
    {
        ArgumentNullException.ThrowIfNull(validation);
        ArgumentNullException.ThrowIfNull(validation.Reference, nameof(validation));
        ArgumentNullException.ThrowIfNull(validation.Formulas, nameof(validation));
        var copy = validation with { Formulas = [.. validation.Formulas] };
        if (copy.WhyNotOne() is { } wrong)
        {
            var over = XlsxConditionalFormat.IsRanges(copy.Reference) ? $" over {copy.Reference}" : "";
            throw new ArgumentException($"A data validation of the sheet '{sheet}'{over} {wrong}.", nameof(validation));
        }
        string?[] texts = [.. copy.Formulas.Select(f => f ?? throw new ArgumentNullException(nameof(validation))),
            copy.ErrorTitle, copy.Error, copy.PromptTitle, copy.Prompt];
        if (texts.Any(text => text is not null && !XString.Carries(text, encoded: true)) || (copy.ImeMode is { } mode && !XString.Carries(mode, encoded: false)))
        {
            throw new ArgumentException(
                $"A data validation of the sheet '{sheet}' over {copy.Reference} holds a character XML cannot carry: half of a surrogate pair.", nameof(validation));
        }
        return copy;
    }

    /// <summary>The data validations of the worksheet's own, in one <c>&lt;dataValidations&gt;</c>.</summary>
    public static void Write(XmlWriter w, IReadOnlyList<XlsxDataValidation> validations)
    {
        var own = validations.Where(v => !v.IsExtension).ToList();
        if (own.Count == 0)
            return;
        w.WriteStartElement("dataValidations");
        w.WriteAttributeString("count", own.Count.ToString(CultureInfo.InvariantCulture));
        foreach (var validation in own)
        {
            w.WriteStartElement("dataValidation");
            WriteAttributes(w, validation);
            w.WriteAttributeString("sqref", validation.Reference);
            for (var i = 0; i < validation.Formulas.Count; i++)
                w.WriteElementString(i == 0 ? "formula1" : "formula2", XString.Encode(validation.Formulas[i]));
            w.WriteEndElement();
        }
        w.WriteEndElement();
    }

    /// <summary>The data validations that stand in the worksheet's extension list, in an <c>&lt;ext&gt;</c> of their own; nothing where there
    /// are none.</summary>
    public static void WriteExtension(XmlWriter w, IReadOnlyList<XlsxDataValidation> validations)
    {
        const string x14 = "x14", xm = "xm";
        var extended = validations.Where(v => v.IsExtension).ToList();
        if (extended.Count == 0)
            return;
        w.WriteStartElement("ext");
        w.WriteAttributeString("uri", Names.DataValidationsExtension);
        w.WriteAttributeString("xmlns", x14, null, Names.Spreadsheet2009);
        w.WriteStartElement(x14, "dataValidations", Names.Spreadsheet2009);
        w.WriteAttributeString("count", extended.Count.ToString(CultureInfo.InvariantCulture));
        w.WriteAttributeString("xmlns", xm, null, Names.SpreadsheetFormula);
        foreach (var validation in extended)
        {
            w.WriteStartElement(x14, "dataValidation", Names.Spreadsheet2009);
            WriteAttributes(w, validation);
            for (var i = 0; i < validation.Formulas.Count; i++)
            {
                w.WriteStartElement(x14, i == 0 ? "formula1" : "formula2", Names.Spreadsheet2009);
                w.WriteElementString(xm, "f", Names.SpreadsheetFormula, XString.Encode(validation.Formulas[i]));
                w.WriteEndElement();
            }
            w.WriteElementString(xm, "sqref", Names.SpreadsheetFormula, validation.Reference);
            w.WriteEndElement();
        }
        w.WriteEndElement();
        w.WriteEndElement();
    }

    /// <summary>A data validation's attributes, in the schema's order (<c>CT_DataValidation</c>), each where it is not the schema's default.</summary>
    private static void WriteAttributes(XmlWriter w, XlsxDataValidation validation)
    {
        void Flag(string name, bool set)
        {
            if (set)
                w.WriteAttributeString(name, "1");
        }
        void Said(string name, string? text)
        {
            if (text is not null)
                w.WriteAttributeString(name, XString.Encode(text));
        }
        if (validation.Type != XlsxDataValidationType.None)
            w.WriteAttributeString("type", ConditionalFormatRead.NameOf(validation.Type));
        if (validation.ErrorStyle != XlsxDataValidationErrorStyle.Stop)
            w.WriteAttributeString("errorStyle", ConditionalFormatRead.NameOf(validation.ErrorStyle));
        if (validation.ImeMode is { } mode)
            w.WriteAttributeString("imeMode", mode);
        if (validation.Operator != XlsxConditionalOperator.Between)
            w.WriteAttributeString("operator", ConditionalFormatRead.NameOf(validation.Operator));
        Flag("allowBlank", validation.AllowBlank);
        Flag("showDropDown", validation.HidesDropDown);
        Flag("showInputMessage", validation.ShowsInputMessage);
        Flag("showErrorMessage", validation.ShowsErrorMessage);
        Said("errorTitle", validation.ErrorTitle);
        Said("error", validation.Error);
        Said("promptTitle", validation.PromptTitle);
        Said("prompt", validation.Prompt);
    }
}
