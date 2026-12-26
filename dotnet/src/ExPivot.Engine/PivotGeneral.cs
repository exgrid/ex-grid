using System.Globalization;
using ExGrid.Numbers;

namespace ExPivot.Engine;

/// <summary>
/// Excel's General as a PivotTable's value cell shows it (ADR-0060, read in the seventeenth Windows
/// run), and as it labels a number Item (the readings of 2026-10-12, R3 (c)): at most eleven
/// characters besides a minus sign, whatever the column's width. Decimals are rounded to what
/// fits, and the form is scientific where the integer part has twelve or more digits, or where the
/// scientific form is closer to the number than the decimal form that fits: <c>1.414213562</c>,
/// <c>1.23456789</c>, <c>1.23457E+11</c>, <c>1.23457E-05</c>.
///
/// <para>It is the rule ExSheet's General fits a cell to at a column twelve characters wide or wider,
/// where a negative number too has its eleven besides the minus sign
/// (<c>ExSheet.Engine.NumberText.General(number, characters, culture)</c>, ADR-0047, SH-20), over the
/// same two forms (<see cref="GeneralForms"/>), compiled into both because the engine references no
/// package but <c>ExGrid.Data</c> (PV-1). Its tests pin it to ExSheet's general-width corpus as well. A
/// value column narrower than the text is ExGrid's <c>####</c> (ADR-0016): a pivot never fits
/// General to a column the way a cell does.</para>
///
/// <para>The minus sign is <c>-</c> in every culture, as ExSheet's General writes it, never the
/// culture's own <see cref="NumberFormatInfo.NegativeSign"/> (U+2212 under sv-SE, fi-FI and nb-NO,
/// which <c>G15</c> wrote). Only the decimal separator is the culture's. No run read Excel under
/// those cultures, so the sign there is by generalisation.</para>
/// </summary>
internal static class PivotGeneral
{
    /// <summary>The most characters General shows, not counting a minus sign.</summary>
    public const int Characters = 11;

    /// <summary>A <c>double</c> in General, under the culture's decimal separator.</summary>
    public static string Text(double number, CultureInfo culture)
    {
        if (!double.IsFinite(number)) return number.ToString(culture);
        var magnitude = Math.Abs(number);
        return Form(number < 0, magnitude.ToString("E14", CultureInfo.InvariantCulture),
            (decimalForm, scientific) => Error(decimalForm, magnitude) <= Error(scientific, magnitude), culture);
    }

    /// <summary>
    /// An exact <c>decimal</c> in General: its own digits are rounded, never a <c>double</c>'s, so a
    /// sum of money is shown from the sum itself (ADR-0060, "Money stays exact"). The two forms are
    /// built from its fifteen significant digits, and which is closer is judged against those same
    /// digits, not against the decimal's further ones: 0.10000000049999999 is 0.100000000500000 at
    /// fifteen digits, as near <c>0.100000001</c> as <c>1E-01</c>, and shows <c>0.100000001</c>, as
    /// its <c>double</c> does.
    /// </summary>
    public static string Text(decimal number, CultureInfo culture)
    {
        var e14 = Math.Abs(number).ToString("E14", CultureInfo.InvariantCulture);
        var fifteen = decimal.Parse(e14, NumberStyles.Float, CultureInfo.InvariantCulture);
        return Form(number < 0, e14,
            (decimalForm, scientific) => Error(decimalForm, fifteen) <= Error(scientific, fifteen), culture);
    }

    /// <summary>The form of a magnitude written <c>d.ddddddddddddddE±xxx</c>: fifteen significant
    /// digits (ADR-0047), rounded again from there, as ExSheet's General rounds them.</summary>
    private static string Form(bool minus, string e14, Func<string, string, bool> decimalIsCloser, CultureInfo culture)
    {
        var digits = e14[0] + e14[2..16];
        if (digits.All(d => d == '0')) return "0";
        var exponent = int.Parse(e14.AsSpan(17), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture);

        var decimalForm = GeneralForms.Decimal(digits, exponent, Characters);
        // Eleven characters always hold a scientific form: the longest exponent, E-324, takes five.
        var scientific = GeneralForms.Scientific(digits, exponent, Characters)!;
        var chosen = decimalForm is not null && decimalIsCloser(decimalForm, scientific) ? decimalForm : scientific;

        var separator = culture.NumberFormat.NumberDecimalSeparator;
        if (separator != ".") chosen = chosen.Replace(".", separator, StringComparison.Ordinal);
        return (minus ? "-" : "") + chosen;
    }

    private static double Error(string invariant, double magnitude) =>
        Math.Abs(double.Parse(invariant, NumberStyles.Float, CultureInfo.InvariantCulture) - magnitude);

    private static decimal Error(string invariant, decimal magnitude) =>
        Math.Abs(decimal.Parse(invariant, NumberStyles.Float, CultureInfo.InvariantCulture) - magnitude);
}
