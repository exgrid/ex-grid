using System.Globalization;
using System.Text;
using ExGrid.Numbers;

namespace ExSheet.Engine;

/// <summary>Numbers written as text, as Excel writes them.</summary>
internal static class NumberText
{
    /// <summary>
    /// The most characters General shows, whatever the width, not counting a minus sign: a wide
    /// column shows <c>=1/3</c> as <c>0.333333333</c> and <c>123456789012</c> as
    /// <c>1.23457E+11</c>. Microsoft documents only that twelve or more digits go scientific; the
    /// eleven were observed in a wide column (GW-004, GW-009, GW-010), and leaving the sign out of them
    /// in <c>TEXT</c>'s General (TEXTFN-025, TEXTFN-029, TEXTFN-030; ADR-0120). A wide column has not
    /// been asked a negative number.
    /// </summary>
    public const int GeneralLimit = 11;

    /// <summary>
    /// Excel's General form in full: at most 15 significant digits (ADR-0047), the culture's
    /// decimal separator, and scientific notation for very large and very small magnitudes. It is
    /// the number as a text concatenation or the Cell Editor writes it, not fitted to any width.
    /// </summary>
    public static string General(double number, CultureInfo culture) => Formulas.Arithmetic.AtFifteenDigits(number).ToString("G15", HeldCulture.Of(culture));

    /// <summary>The most characters, not counting a minus sign, that a number written into text takes in full (<see cref="Written"/>).</summary>
    internal const int WrittenLongest = 20;

    /// <summary>The most characters a number constant in a Formula takes in full (<see cref="Written"/>).</summary>
    internal const int FormulaConstantLongest = 21;

    /// <summary>
    /// A number as Excel writes it into text — <c>=A1&amp;""</c>, and the Cell Editor's text of a
    /// typed number: at most 15 significant digits (ADR-0047) and the culture's decimal separator,
    /// written out in full where that takes at most <paramref name="longest"/> characters (a minus
    /// sign not counted), and in General's scientific spelling (<c>1E+20</c>,
    /// <c>1.23456789012345E-05</c>) where it would take more. Excel was observed to write into
    /// text <c>1E19</c> (20 characters) and <c>1E-10</c> in full, and <c>1E20</c> and
    /// <c>1.23456789012345E-5</c> (21 characters each) in scientific notation; a number constant in
    /// a Formula is written back in full up to 21 characters (<c>=1E20</c> is
    /// <c>=100000000000000000000</c>, <c>=1.23456789012345E-9</c>, 25, is
    /// <c>=1.23456789012345E-09</c>) (ADR-0047, second run). Whether the minus sign counts is
    /// <c>uncertain</c> in the case corpus.
    /// </summary>
    public static string Written(double number, CultureInfo culture, int longest = WrittenLongest)
    {
        culture = HeldCulture.Of(culture);
        if (number == 0) return "0";
        var (fifteen, exponent) = Formulas.Arithmetic.FifteenDigits(Math.Abs(number));
        var digits = fifteen.TrimEnd('0');
        var fullLength = exponent < 0
            ? 2 + (-exponent - 1) + digits.Length
            : Math.Max(digits.Length, exponent + 1) + (digits.Length > exponent + 1 ? 1 : 0);
        if (fullLength > longest) return General(number, culture);

        var text = new StringBuilder();
        if (number < 0) text.Append('-');
        if (exponent < 0)
        {
            text.Append('0').Append(culture.NumberFormat.NumberDecimalSeparator).Append('0', -exponent - 1).Append(digits);
        }
        else if (digits.Length <= exponent + 1)
        {
            text.Append(digits).Append('0', exponent + 1 - digits.Length);
        }
        else
        {
            text.Append(digits, 0, exponent + 1).Append(culture.NumberFormat.NumberDecimalSeparator).Append(digits, exponent + 1, digits.Length - exponent - 1);
        }
        return text.ToString();
    }

    /// <summary>
    /// Excel's General form fitted to a column <paramref name="characters"/> wide, each character
    /// charged one digit width (ADR-0047): decimals are rounded to what fits, and the form is
    /// scientific where the integer part does not fit, where it has twelve or more digits, or
    /// where the scientific form that fits is closer to the number than the decimal form that
    /// fits. The decimal form may round a number that is not zero to a bare <c>0</c>, as Excel was
    /// observed to show <c>=1/3</c> in a column one character wide (GW-017); a negative number
    /// rounded so keeps its minus sign, <c>-0</c>, and a column with no room for the sign shows
    /// <c>####</c> (GW-026, GW-027, observed in the second run). <see langword="null"/> when
    /// neither form fits: the cell shows <c>####</c>.
    /// </summary>
    public static string? General(double number, int characters, CultureInfo culture) =>
        GeneralForm(number, characters, HeldCulture.Of(culture))?.Text;

    /// <summary>
    /// Whether General, fitted to <paramref name="characters"/>, writes the number in scientific
    /// notation; <see langword="null"/> when it cannot be shown at that width.
    /// </summary>
    public static bool? IsScientific(double number, int characters) =>
        GeneralForm(number, characters, CultureInfo.InvariantCulture)?.Scientific;

    private static (string Text, bool Scientific)? GeneralForm(double number, int characters, CultureInfo culture)
    {
        var minus = number < 0;
        var limit = Math.Min(characters - (minus ? 1 : 0), GeneralLimit);
        if (limit < 1) return null;
        if (number == 0) return ("0", false);

        // Fifteen significant digits (ADR-0047), rounded again from there.
        var magnitude = Math.Abs(number);
        var (digits, exponent) = Formulas.Arithmetic.FifteenDigits(magnitude);

        var fixedForm = GeneralForms.Decimal(digits, exponent, limit);
        var scientific = GeneralForms.Scientific(digits, exponent, limit);

        string chosen;
        bool isScientific;
        if (fixedForm is not null && (scientific is null || Error(fixedForm, magnitude) <= Error(scientific, magnitude)))
        {
            (chosen, isScientific) = (fixedForm, false);
        }
        else if (scientific is not null)
        {
            (chosen, isScientific) = (scientific, true);
        }
        else
        {
            return null;
        }
        // A negative number rounded to a bare 0 keeps its minus sign, -0, as Excel's General was
        // observed to show it (GW-026, verification/2026-09-27-windows-excel-2).
        var separator = culture.NumberFormat.NumberDecimalSeparator;
        if (separator != ".") chosen = chosen.Replace(".", separator, StringComparison.Ordinal);
        return ((minus ? "-" : "") + chosen, isScientific);
    }

    private static double Error(string invariant, double magnitude) =>
        Math.Abs(double.Parse(invariant, NumberStyles.Float, CultureInfo.InvariantCulture) - magnitude);
}
