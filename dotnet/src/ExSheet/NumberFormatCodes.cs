using System.Globalization;
using ExSheet.Engine;

namespace ExSheet;

/// <summary>
/// The format codes the Number tab's categories write, and how a code is recognised as one of them
/// when Format Cells opens (ADR-0071). Every code here is one the engine reads; a code that matches
/// none of them opens under Custom, as it is.
/// </summary>
internal static class NumberFormatCodes
{
    /// <summary>The most decimal places Excel's spinner offers.</summary>
    public const int MostDecimalPlaces = 30;

    /// <summary>The Date category's formats: Excel's built-in short date first, shown in the culture's own pattern.</summary>
    public static IReadOnlyList<string> DateTypes { get; } =
        ["m/d/yyyy", "d-mmm-yy", "d-mmm", "mmm-yy", "mmmm d, yyyy", "d mmmm yyyy", "yyyy-mm-dd", "dd/mm/yyyy"];

    /// <summary>The dates the Date category lists after those under a Japanese Sheet, the era's first (ADR-0830).</summary>
    private static readonly string[] JapaneseDateTypes =
        ["[$-411]ggge\"年\"m\"月\"d\"日\"", "[$-411]ge.m.d", "yyyy\"年\"m\"月\"d\"日\"", "yyyy\"年\"m\"月\"", "m\"月\"d\"日\""];

    /// <summary>The dates the Date category lists under a culture.</summary>
    public static IReadOnlyList<string> DateTypesIn(CultureInfo culture) => IsJapanese(culture) ? [.. DateTypes, .. JapaneseDateTypes] : DateTypes;

    private static bool IsJapanese(CultureInfo culture) => culture.TwoLetterISOLanguageName == "ja";

    /// <summary>The Time category's formats, the elapsed time and the fraction of a second after the times of day (ADR-0830).</summary>
    public static IReadOnlyList<string> TimeTypes { get; } =
        ["h:mm", "h:mm AM/PM", "h:mm:ss", "h:mm:ss AM/PM", "mm:ss", "mm:ss.0", "[h]:mm:ss", "m/d/yyyy h:mm"];

    /// <summary>The Fraction category's formats, in Excel's order: up to one, two and three digits, then the denominators it names (ADR-0830).</summary>
    public static IReadOnlyList<string> FractionTypes { get; } =
        ["# ?/?", "# ??/??", "# ???/???", "# ?/2", "# ?/4", "# ?/8", "# ??/16", "# ?/10", "# ??/100"];

    /// <summary>The codes Custom lists to start from.</summary>
    public static IReadOnlyList<string> CustomTypes { get; } =
        ["General", "0", "0.00", "#,##0", "#,##0.00", "0%", "0.00%", "0.00E+00", "@", .. DateTypes, .. TimeTypes, .. FractionTypes.Take(2)];

    /// <summary>How many ways a negative number shows under Number: <c>-1234.10</c>, in red, in brackets, in red brackets.</summary>
    public const int NumberNegativeStyles = 4;

    /// <summary>How many ways a negative amount shows under Currency: with a minus, in red, in red with a minus, in brackets, in red brackets.</summary>
    public const int CurrencyNegativeStyles = 5;

    /// <summary>The digits of a number: with or without the thousands separator, and the decimal places.</summary>
    private static string Digits(int places, bool separator) =>
        (separator ? "#,##0" : "0") + (places > 0 ? "." + new string('0', places) : "");

    /// <summary>The Number category's code.</summary>
    public static string Number(int places, bool separator, int negative)
    {
        var body = Digits(places, separator);
        return negative switch
        {
            0 => body,
            1 => $"{body};[Red]{body}",
            2 => $"{body}_);({body})",
            3 => $"{body}_);[Red]({body})",
            _ => throw new ArgumentOutOfRangeException(nameof(negative), negative, "Not one of Number's negative styles."),
        };
    }

    /// <summary>The Currency category's code, with the culture's symbol on the side and at the distance the culture puts it.</summary>
    public static string Currency(int places, int negative, CultureInfo culture)
    {
        var body = Symbolised(Digits(places, separator: true), culture);
        return negative switch
        {
            0 => body,
            1 => $"{body};[Red]{body}",
            2 => $"{body};[Red]-{body}",
            3 => $"{body}_);({body})",
            4 => $"{body}_);[Red]({body})",
            _ => throw new ArgumentOutOfRangeException(nameof(negative), negative, "Not one of Currency's negative styles."),
        };
    }

    /// <summary>
    /// The Accounting category's code (ADR-0830): the culture's symbol at the cell's edge and the amount at the other,
    /// the room of a bracket or a sign beside each, zero as a dash, as Windows' regional settings give Excel the same code.
    /// </summary>
    public static string Accounting(int places, CultureInfo culture)
    {
        var symbol = CurrencySign(culture);
        var body = Digits(places, separator: true);
        var zero = "\"-\"" + new string('?', places);
        if (IsJapanese(culture)) return $"_ {symbol}* {body}_ ;_ {symbol}* -{body}_ ;_ {symbol}* {zero}_ ;_ @_ ";
        if (culture.NumberFormat.CurrencyPositivePattern % 2 == 1) return $"_-* {body} {symbol}_-;-* {body} {symbol}_-;_-* {zero} {symbol}_-;_-@_-";
        // Windows' regional default for en-US writes a negative amount in brackets, and Excel follows it (ADR-0071).
        return culture.Name == "en-US"
            ? $"_({symbol}* {body}_);_({symbol}* ({body});_({symbol}* {zero}_);_(@_)"
            : $"_-{symbol}* {body}_-;-{symbol}* {body}_-;_-{symbol}* {zero}_-;_-@_-";
    }

    /// <summary>The Percentage category's code.</summary>
    public static string Percentage(int places) => Digits(places, separator: false) + "%";

    /// <summary>The Scientific category's code.</summary>
    public static string Scientific(int places) => Digits(places, separator: false) + "E+00";

    /// <summary>
    /// The culture's currency symbol beside <paramref name="digits"/>, where the culture puts it. A
    /// symbol of currency signs alone (<c>$</c>, <c>£</c>, <c>¥</c>, <c>€</c>) is written as it is,
    /// as Excel writes it; any other is quoted, so its letters are not read as codes.
    /// </summary>
    private static string Symbolised(string digits, CultureInfo culture)
    {
        var format = culture.NumberFormat;
        var symbol = CurrencySign(culture);
        return format.CurrencyPositivePattern switch
        {
            1 => digits + symbol,
            2 => symbol + " " + digits,
            3 => digits + " " + symbol,
            _ => symbol + digits,
        };
    }

    /// <summary>The culture's currency symbol as a code writes it.</summary>
    private static string CurrencySign(CultureInfo culture)
    {
        var symbol = NumberFormat.CurrencySymbolOf(culture);
        return symbol.All(c => char.GetUnicodeCategory(c) == UnicodeCategory.CurrencySymbol)
            ? symbol
            : "\"" + symbol.Replace("\"", "", StringComparison.Ordinal) + "\"";
    }

    /// <summary>The culture's default decimal places for a category, as Excel offers them.</summary>
    public static int DefaultPlaces(NumberFormatCategory category, CultureInfo culture) =>
        category is NumberFormatCategory.Currency or NumberFormatCategory.Accounting ? culture.NumberFormat.CurrencyDecimalDigits : 2;

    /// <summary>What a category shows a code as when Format Cells opens on it.</summary>
    public readonly record struct Recognised(NumberFormatCategory Category, int Places, bool Separator, int Negative, string Type);

    /// <summary>
    /// The category, and its options, that writes <paramref name="format"/>'s code exactly; Custom
    /// when none does, with the code as the culture spells it (<see cref="NumberFormat.LocalCode"/>),
    /// which the Custom box reads back as the same format (the fourteenth Windows run, case 11).
    /// </summary>
    public static Recognised Recognise(NumberFormat format, CultureInfo culture)
    {
        var code = format.Code;
        if (format.IsGeneral) return new(NumberFormatCategory.General, 2, false, 0, code);
        if (code == "@") return new(NumberFormatCategory.Text, 2, false, 0, code);
        for (var places = 0; places <= MostDecimalPlaces; places++)
        {
            for (var negative = 0; negative < NumberNegativeStyles; negative++)
            {
                if (code == Number(places, false, negative)) return new(NumberFormatCategory.Number, places, false, negative, code);
                if (code == Number(places, true, negative)) return new(NumberFormatCategory.Number, places, true, negative, code);
            }
            for (var negative = 0; negative < CurrencyNegativeStyles; negative++)
            {
                if (code == Currency(places, negative, culture)) return new(NumberFormatCategory.Currency, places, true, negative, code);
            }
            if (code == Accounting(places, culture)) return new(NumberFormatCategory.Accounting, places, true, 0, code);
            if (code == Percentage(places)) return new(NumberFormatCategory.Percentage, places, false, 0, code);
            if (code == Scientific(places)) return new(NumberFormatCategory.Scientific, places, false, 0, code);
        }
        if (DateTypesIn(culture).FirstOrDefault(type => string.Equals(type, code, StringComparison.OrdinalIgnoreCase)) is { } date)
            return new(NumberFormatCategory.Date, 2, false, 0, date);
        if (TimeTypes.FirstOrDefault(type => string.Equals(type, code, StringComparison.OrdinalIgnoreCase)) is { } time)
            return new(NumberFormatCategory.Time, 2, false, 0, time);
        if (FractionTypes.Contains(code)) return new(NumberFormatCategory.Fraction, 2, false, 0, code);
        return new(NumberFormatCategory.Custom, 2, false, 0, format.LocalCode(culture));
    }

    /// <summary>
    /// The codes Custom lists to start from, as the culture spells them (<see cref="NumberFormat.LocalCode"/>),
    /// each once: under en-GB the built-in short date is listed as <c>dd/mm/yyyy</c>, so that the
    /// one picked from the list is the built-in, as one typed is.
    /// </summary>
    public static IReadOnlyList<string> CustomTypesIn(CultureInfo culture) =>
        [.. CustomTypes.Select(code => NumberFormat.Parse(code).LocalCode(culture)).Distinct(StringComparer.OrdinalIgnoreCase)];
}
