using System.Globalization;
using System.Text.RegularExpressions;
using ExGrid.Data.Xlsx;
using ExSheet.Engine;

namespace ExSheet.Xlsx;

/// <summary>
/// A Sheet's Data Validations across a file (ADR-0773 section 8), as @ex-grid/sheet-xlsx's data-validation-file.ts carries them: what
/// each lets in, and what it says, both ways. What has no place in a Sheet is left out and said, and never refuses the file: it
/// changes what may be typed next, and no Value.
/// </summary>
internal static partial class DataValidationFile
{
    /// <summary>
    /// The Data Validations read from a file, and what of them the Open Report says (<see cref="NotCarried.Detail"/>), each once.
    /// </summary>
    internal sealed record FileDataValidations(IReadOnlyList<DataValidation> Validations, IReadOnlyList<string> NotCarried);

    /// <summary>
    /// The Sheet's Data Validations from what the file layer read. Of two over one cell, which Excel does not write, the document
    /// keeps the first.
    /// </summary>
    /// <param name="read">What the file layer read.</param>
    /// <param name="date1904">Whether the workbook counts its dates from 1904.</param>
    /// <param name="readable">Whether every name and function a Formula names is one ExSheet reads.</param>
    internal static FileDataValidations FromFile(XlsxDataValidationsRead read, bool date1904, Func<Entry, bool> readable)
    {
        var notCarried = new List<string>();
        var validations = new List<DataValidation>();
        void Note(string detail)
        {
            if (!notCarried.Contains(detail)) notCarried.Add(detail);
        }
        // A message's title or text, or none, said, for one longer than Excel's limit.
        string Within(string? text, int longest)
        {
            if (text is null || text.Length <= longest) return text ?? "";
            Note("message");
            return "";
        }
        if (read.NotRead.Count > 0) Note("rule");
        foreach (var validation in read.Validations)
        {
            var (rule, whyNot) = RuleOf(validation, date1904, readable);
            if (rule is null)
            {
                Note(whyNot!);
                continue;
            }
            if (validation.ImeMode is not null) Note("imeMode");
            var carried = new DataValidation(validation.Reference.Split(' ').Select(RuleParts.RangeOf), rule)
            {
                IgnoreBlank = validation.AllowBlank,
                DropDown = !validation.HidesDropDown,
                InputMessage = new ValidationMessage(Within(validation.PromptTitle, DataValidation.LongestTitle), Within(validation.Prompt, DataValidation.LongestInputText)),
                ShowsInputMessage = validation.ShowsInputMessage,
                ErrorAlert = new ValidationAlert(
                    Enum.Parse<ValidationAlertStyle>(validation.ErrorStyle.ToString()),
                    Within(validation.ErrorTitle, DataValidation.LongestTitle), Within(validation.Error, DataValidation.LongestAlertText)),
                RaisesErrorAlert = validation.ShowsErrorMessage,
            };
            // What a cell with no validation has: Excel writes one over cells whose validation is any value and says nothing.
            if (!carried.IsEmpty) validations.Add(carried);
        }
        return new(validations, notCarried);
    }

    /// <summary>What a data validation of the file's lets in, or what it is not carried as.</summary>
    private static (ValidationRule? Rule, string? WhyNot) RuleOf(XlsxDataValidation validation, bool date1904, Func<Entry, bool> readable)
    {
        switch (validation.Type)
        {
            case XlsxDataValidationType.None:
                return (new AnyValueRule(), null);
            case XlsxDataValidationType.List:
                if (WrittenOut().Match(validation.Formulas[0].Trim()) is { Success: true } written)
                {
                    string[] items = [.. written.Groups[1].Value.Replace("\"\"", "\"", StringComparison.Ordinal).Split(',').Select(item => item.Trim()).Where(item => item.Length > 0)];
                    return items.Length == 0 || string.Join(',', items).Length > DataValidation.LongestList || items.Any(item => item.AsSpan().ContainsAny('\r', '\n'))
                        ? (null, "rule") : (new ListRule(items), null);
                }
                return RuleParts.Formula(validation.Formulas[0], readable) is { } source ? (new ListFromRule(source), null) : (null, "formula");
            case XlsxDataValidationType.Custom:
                return RuleParts.Formula(validation.Formulas[0], readable) is { } formula ? (new CustomRule(formula), null) : (null, "formula");
            default:
                string?[] operands = [.. validation.Formulas.Select(Operand)];
                return operands is [{ } first, .. var rest] && !rest.Contains(null)
                    ? (new NumberRule(Enum.Parse<ValidationNumberKind>(validation.Type.ToString()), Enum.Parse<ConditionOperator>(validation.Operator.ToString()), first, rest.SingleOrDefault()), null)
                    : (null, "formula");
        }

        // A day written as its number counts from the day the workbook counts from, as a cell's date does.
        string? Operand(string stored) => RuleParts.Formula(
            date1904 && validation.Type == XlsxDataValidationType.Date && double.TryParse(stored, NumberStyles.Float, CultureInfo.InvariantCulture, out var day)
                ? (day + DateFormats.Days1904).ToString("R", CultureInfo.InvariantCulture) : stored, readable);
    }

    /// <summary>
    /// The Sheet's Data Validations as the file layer writes them. One whose Formula names a Sheet is one of the worksheet's
    /// extension list, where Excel writes it.
    /// </summary>
    /// <param name="validations">The Data Validations.</param>
    /// <param name="sheet">The Sheet's name, for a refusal.</param>
    /// <param name="stored">A Formula of a rule, with its <c>=</c>, as the file stores it, and whether it names a Sheet, or a refusal; the second argument is the rule's corner.</param>
    internal static IEnumerable<XlsxDataValidation> ToFile(
        IReadOnlyList<DataValidation> validations, string sheet, Func<string, CellAddress, (string Text, bool NamesSheet)> stored)
    {
        foreach (var validation in validations)
        {
            var namesSheet = false;
            string Store(string formula)
            {
                var (text, names) = stored(formula, validation.Corner);
                namesSheet |= names;
                return text;
            }
            var file = new XlsxDataValidation(string.Join(' ', validation.Ranges), XlsxDataValidationType.None);
            file = validation.Rule switch
            {
                AnyValueRule => file,
                ListRule list => file with { Type = XlsxDataValidationType.List, Formulas = [$"\"{string.Join(',', list.Items).Replace("\"", "\"\"", StringComparison.Ordinal)}\""] },
                ListFromRule list => file with { Type = XlsxDataValidationType.List, Formulas = [Store(list.Source)] },
                CustomRule custom => file with { Type = XlsxDataValidationType.Custom, Formulas = [Store(custom.Formula)] },
                NumberRule number => file with
                {
                    Type = Enum.Parse<XlsxDataValidationType>(number.Compared.ToString()),
                    Operator = Enum.Parse<XlsxConditionalOperator>(number.Operator.ToString()),
                    Formulas = number.Second is null ? [Store(number.First)] : [Store(number.First), Store(number.Second)],
                },
                _ => throw new InvalidOperationException($"Internal: {validation.Rule} is no rule a file is written with."),
            };
            var (alert, input) = (validation.ErrorAlert, validation.InputMessage);
            string[] said = [alert.Title, alert.Text, input.Title, input.Text, .. validation.Rule is ListRule items ? items.Items : []];
            if (said.Any(text => !XlsxWorkbookWriter.Carries(text, inName: false)))
            {
                throw new XlsxSaveException(XlsxSaveRefusal.Text,
                    "The cell's Data Validation holds half of a surrogate pair, which a file cannot carry.", sheet, validation.Corner.ToString());
            }
            static string? Said(string text) => text.Length == 0 ? null : text;
            yield return file with
            {
                AllowBlank = validation.IgnoreBlank, HidesDropDown = !validation.DropDown,
                ShowsInputMessage = validation.ShowsInputMessage, ShowsErrorMessage = validation.RaisesErrorAlert,
                ErrorStyle = Enum.Parse<XlsxDataValidationErrorStyle>(alert.Style.ToString()),
                ErrorTitle = Said(alert.Title), Error = Said(alert.Text), PromptTitle = Said(input.Title), Prompt = Said(input.Text),
                IsExtension = namesSheet,
            };
        }
    }

    /// <summary>A list written out in the rule itself, as one text: <c>"open,closed"</c>.</summary>
    [GeneratedRegex("^\"((?:[^\"]|\"\")*)\"\\z", RegexOptions.CultureInvariant)]
    private static partial Regex WrittenOut();
}
