using System.Globalization;
using System.Text;

namespace ExPivot.Engine;

/// <summary>
/// A .NET number format read as the Excel format code that shows a number the same way (ADR-0640 §5):
/// <see cref="PivotNumberFormat.ExcelCode"/>, which says what is carried and what is not.
/// </summary>
internal static class PivotExcelCodes
{
    // The decimals Excel's format codes take.
    private const int MaxDecimals = 30;

    // .NET's standard patterns, as NumberFormatInfo numbers them: # the number, - the negative sign, $ the currency
    // symbol and % the percent sign.
    private static readonly string[] NegativeNumberPatterns = ["(#)", "-#", "- #", "#-", "# -"];
    private static readonly string[] PositiveCurrencyPatterns = ["$#", "#$", "$ #", "# $"];
    private static readonly string[] NegativeCurrencyPatterns =
    [
        "($#)", "-$#", "$-#", "$#-", "(#$)", "-#$", "#-$", "#$-", "-# $", "-$ #", "# $-", "$ #-", "$ -#", "#- $",
        "($ #)", "(# $)", "$- #",
    ];
    private static readonly string[] PositivePercentPatterns = ["# %", "#%", "%#", "% #"];
    private static readonly string[] NegativePercentPatterns = ["-# %", "-#%", "-%#", "%-#", "%#-", "#-%", "#%-", "-% #", "# %-", "% #-", "% -#", "#- %"];

    public static string? Of(string format, NumberFormatInfo numbers)
    {
        if (format.Length == 0 || format.Contains('\0'))
            return null;
        // A letter alone, or with digits after it, is a standard format, as .NET reads it.
        if (char.IsAsciiLetter(format[0]) && format.AsSpan(1).IndexOfAnyExceptInRange('0', '9') < 0)
        {
            if (format.Length > 10)
                return null;
            return Standard(format[0], format.Length == 1 ? -1 : int.Parse(format.AsSpan(1), NumberStyles.None, CultureInfo.InvariantCulture), numbers);
        }
        return Custom(format);
    }

    // Text as a format code holds it literally: in quotes, a quote itself escaped.
    private static string Literal(string text)
        => string.Join("\\\"", text.Split('"').Select(piece => piece.Length == 0 ? "" : "\"" + piece + "\""));

    private static string Decimals(int count) => count > 0 ? "." + new string('0', count) : "";

    // The digits of a standard format: grouped by threes where the culture groups at all. Excel groups by threes only,
    // under its own locale.
    private static string Digits(int[] groupSizes, int precision)
        => (groupSizes.Length > 0 && groupSizes[0] > 0 ? "#,##0" : "0") + Decimals(precision);

    private static string LaidOut(string pattern, string number, NumberFormatInfo numbers)
    {
        var code = new StringBuilder();
        foreach (var ch in pattern)
        {
            switch (ch)
            {
                case '#': code.Append(number); break;
                case '$': code.Append(Literal(numbers.CurrencySymbol)); break;
                default: code.Append(ch); break; // the sign, the percent sign, a space and parentheses stand as they are
            }
        }
        return code.ToString();
    }

    // A positive and a negative layout as one code: Excel writes the leading minus sign itself where the negative
    // section would only add one.
    private static string Sections(string positive, string negative)
        => negative == "-" + positive ? positive : positive + ";" + negative;

    private static string? Standard(char letter, int precision, NumberFormatInfo numbers)
    {
        if (precision > MaxDecimals)
            return null;
        switch (letter)
        {
            case 'F':
            case 'f':
                return "0" + Decimals(precision < 0 ? numbers.NumberDecimalDigits : precision);
            case 'N':
            case 'n':
            {
                var number = Digits(numbers.NumberGroupSizes, precision < 0 ? numbers.NumberDecimalDigits : precision);
                return Sections(number, LaidOut(NegativeNumberPatterns[numbers.NumberNegativePattern], number, numbers));
            }
            case 'P':
            case 'p':
            {
                var number = Digits(numbers.PercentGroupSizes, precision < 0 ? numbers.PercentDecimalDigits : precision);
                return Sections(
                    LaidOut(PositivePercentPatterns[numbers.PercentPositivePattern], number, numbers),
                    LaidOut(NegativePercentPatterns[numbers.PercentNegativePattern], number, numbers));
            }
            case 'C':
            case 'c':
            {
                var number = Digits(numbers.CurrencyGroupSizes, precision < 0 ? numbers.CurrencyDecimalDigits : precision);
                return Sections(
                    LaidOut(PositiveCurrencyPatterns[numbers.CurrencyPositivePattern], number, numbers),
                    LaidOut(NegativeCurrencyPatterns[numbers.CurrencyNegativePattern], number, numbers));
            }
            case 'E':
                // .NET writes at least three digits of exponent, and always its sign.
                return "0" + Decimals(precision < 0 ? 6 : precision) + "E+000";
            default:
                // e writes a small e, which no Excel code does; G, R, D, X and B have no code of their own.
                return null;
        }
    }

    // A custom format, section by section. Digit placeholders, the decimal point, the group separator and the percent
    // sign mean in Excel what they mean in .NET; every other character is text, written in quotes so that Excel does not
    // read a letter of it as a date or a fraction. What only one of the two languages has gives no answer.
    private static string? Custom(string format)
    {
        var code = new StringBuilder();
        var text = new StringBuilder();
        var sectionCount = 1;
        var integerDigits = 0;
        var anyDigit = false;
        var decimalSeen = false;
        var exponentSeen = false;
        var sectionHolds = false;
        void Flush()
        {
            code.Append(Literal(text.ToString()));
            text.Clear();
        }
        for (var i = 0; i < format.Length; i++)
        {
            var ch = format[i];
            switch (ch)
            {
                case '0':
                case '#':
                    if (exponentSeen)
                        return null;
                    Flush();
                    code.Append(ch);
                    if (!decimalSeen)
                        integerDigits++;
                    anyDigit = true;
                    sectionHolds = true;
                    break;
                case '.':
                    if (decimalSeen || exponentSeen)
                        return null;
                    Flush();
                    code.Append(ch);
                    decimalSeen = true;
                    sectionHolds = true;
                    break;
                case ',':
                    // Between or after the integer's digits it groups or scales in both languages; anywhere else .NET
                    // ignores it and Excel does not.
                    if (integerDigits == 0 || decimalSeen || exponentSeen)
                        return null;
                    Flush();
                    code.Append(ch);
                    break;
                case '%':
                    Flush();
                    code.Append(ch);
                    sectionHolds = true;
                    break;
                case '‰':
                    return null; // per mille, which Excel has no code for
                case ';':
                    if (!sectionHolds || sectionCount == 3)
                        return null;
                    Flush();
                    code.Append(ch);
                    sectionCount++;
                    integerDigits = 0;
                    anyDigit = false;
                    decimalSeen = false;
                    exponentSeen = false;
                    sectionHolds = false;
                    break;
                case '\'':
                case '"':
                {
                    var end = format.IndexOf(ch, i + 1);
                    if (end < 0)
                        return null;
                    text.Append(format, i + 1, end - i - 1);
                    if (end > i + 1)
                        sectionHolds = true;
                    i = end;
                    break;
                }
                case '\\':
                    if (i + 1 == format.Length)
                        return null;
                    text.Append(format[++i]);
                    sectionHolds = true;
                    break;
                case 'E':
                case 'e':
                {
                    // .NET reads an exponent where zeros follow, with or without a sign; any other E is text.
                    var sign = i + 1 < format.Length ? format[i + 1] : '\0';
                    var signed = sign is '+' or '-';
                    var first = signed ? i + 2 : i + 1;
                    var end = first;
                    while (end < format.Length && format[end] == '0')
                        end++;
                    var zeros = end - first;
                    if (zeros == 0)
                    {
                        text.Append(ch);
                        sectionHolds = true;
                        break;
                    }
                    if (ch == 'e' || exponentSeen || !anyDigit)
                        return null;
                    Flush();
                    // Without a sign .NET writes one for a negative exponent only, which is Excel's E-.
                    code.Append('E').Append(sign == '+' ? '+' : '-').Append('0', zeros);
                    exponentSeen = true;
                    i = end - 1;
                    break;
                }
                default:
                    text.Append(ch);
                    sectionHolds = true;
                    break;
            }
        }
        if (!sectionHolds)
            return null;
        Flush();
        return code.ToString();
    }
}
