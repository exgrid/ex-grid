using System.Globalization;
using System.Text;

namespace ExGrid.Numbers;

/// <summary>
/// The two forms Excel's General chooses between for a number's fifteen significant digits (ADR-0047, ADR-0060), each
/// rounded to the characters it may take, with the invariant culture's point. Which of the two is shown is the caller's:
/// ExSheet fits a cell to its column, and a pivot's value takes at most eleven characters whatever the column's width.
/// </summary>
internal static class GeneralForms
{
    /// <summary>The decimal form, invariant, in at most <paramref name="limit"/> characters; <see langword="null"/>
    /// where the integer part takes more.</summary>
    internal static string? Decimal(string digits, int exponent, int limit)
    {
        var integerDigits = exponent >= 0 ? exponent + 1 : 1;
        if (integerDigits > limit) return null;
        var fraction = Math.Max(0, limit - integerDigits - 1);
        var (rounded, at) = Round(digits, exponent, exponent + 1 + fraction);
        if (rounded.Length == 0) return "0";

        // rounded holds the significant digits, the first at 10^at.
        char DigitAt(int power)
        {
            var i = at - power;
            return i >= 0 && i < rounded.Length ? rounded[i] : '0';
        }

        var text = new StringBuilder();
        if (at < 0) text.Append('0');
        for (var p = at; p >= 0; p--) text.Append(DigitAt(p));
        var fractionText = new StringBuilder();
        for (var p = -1; p >= -fraction; p--) fractionText.Append(DigitAt(p));
        var trimmed = fractionText.ToString().TrimEnd('0');
        if (trimmed.Length > 0) text.Append('.').Append(trimmed);
        return text.Length <= limit ? text.ToString() : null;
    }

    /// <summary>The scientific form, invariant, in at most <paramref name="limit"/> characters; <see langword="null"/>
    /// where one digit and its exponent take more.</summary>
    internal static string? Scientific(string digits, int exponent, int limit)
    {
        for (var mantissaFraction = Math.Max(0, limit - 6); mantissaFraction >= 0; mantissaFraction--)
        {
            var (rounded, at) = Round(digits, exponent, 1 + mantissaFraction);
            var mantissa = rounded.TrimEnd('0');
            var text = new StringBuilder().Append(mantissa[0]);
            if (mantissa.Length > 1) text.Append('.').Append(mantissa, 1, mantissa.Length - 1);
            var power = Math.Abs(at);
            text.Append(at < 0 ? "E-" : "E+").Append(power.ToString(power >= 100 ? "000" : "00", CultureInfo.InvariantCulture));
            if (text.Length <= limit) return text.ToString();
        }
        return null;
    }

    /// <summary>
    /// <paramref name="digits"/> (the first at 10^<paramref name="exponent"/>) rounded half away
    /// from zero to <paramref name="keep"/> significant digits: the digits kept, and the power of
    /// ten of the first. Empty when the number rounds to zero.
    /// </summary>
    private static (string Digits, int At) Round(string digits, int exponent, int keep)
    {
        if (keep >= digits.Length) return (digits, exponent);
        if (keep < 0) return ("", exponent);
        if (keep == 0) return digits[0] >= '5' ? ("1", exponent + 1) : ("", exponent);
        var kept = digits[..keep].ToCharArray();
        if (digits[keep] >= '5')
        {
            var i = keep - 1;
            while (i >= 0 && kept[i] == '9')
            {
                kept[i] = '0';
                i--;
            }
            if (i < 0) return ("1" + new string(kept), exponent + 1);
            kept[i]++;
        }
        return (new string(kept), exponent);
    }
}
