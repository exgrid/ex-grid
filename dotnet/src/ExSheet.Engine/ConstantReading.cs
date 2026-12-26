using System.Globalization;
using System.Text.RegularExpressions;

namespace ExSheet.Engine;

/// <summary>Why a file's field that typing would have read as a value, or that looks like one, stays text (ADR-1003).</summary>
public enum KeptAsText
{
    /// <summary>A number written with a zero before its other digits (<c>00123</c>), as a code or an account is.</summary>
    LeadingZeros,

    /// <summary>More than the fifteen digits a number holds before its decimal separator (a card's), or a time of day finer
    /// than a microsecond.</summary>
    TooManyDigits,

    /// <summary>Digits around an <c>E</c> with no sign and no decimal separator (<c>12E5</c>), as a part's number is
    /// written.</summary>
    Exponent,

    /// <summary>A number after a <c>+</c>, as a telephone's is.</summary>
    PlusSign,

    /// <summary>A date that does not say its year in four digits, or its day, and a time whose minutes are one digit
    /// (<c>3-4</c>, <c>9/30/26</c>, <c>Sep 2026</c>, <c>3:1</c>).</summary>
    Date,

    /// <summary>A date and time with an offset from UTC (<c>2026-09-30T12:00:00Z</c>), which no cell holds.</summary>
    Offset,

    /// <summary>A number with separators the culture does not read one with (<c>1.234,56</c> under en-US).</summary>
    AnotherCulture,

    /// <summary>A text that begins with <c>=</c>. A file's field is never a Formula.</summary>
    Formula,
}

/// <summary>
/// A text file's field as a cell holds it (ADR-1003). A user who types <c>00123</c> sees 123 appear and can type it again as
/// text; a file of ten thousand of them has nobody watching. So a field is read as typing reads it only where nothing
/// written is lost, and stays text otherwise, with the reason.
/// </summary>
/// <param name="Value">The Value: a number, a boolean, an Error Value, or the field's own text.</param>
/// <param name="NumberFormat">The Number Format that shows the Value as it was written, a date's or a percentage's;
/// <see langword="null"/> for General.</param>
/// <param name="KeptAsText">Why a field that typing would have read as a value stays text; <see langword="null"/> for a
/// value, and for any other text.</param>
public readonly partial record struct ConstantReading(Value Value, NumberFormat? NumberFormat, KeptAsText? KeptAsText)
{
    /// <summary>
    /// Reads the field <paramref name="text"/> of a file under <paramref name="culture"/>, the culture its numbers and dates
    /// are written in: as typing reads it (ADR-0048), where the Value holds all that is written, and as its own text where it
    /// does not. A date in ISO 8601's form is read under every culture, to the microsecond. A leading apostrophe is the text's
    /// own, and nothing is a Formula.
    /// </summary>
    public static ConstantReading Read(string text, CultureInfo culture)
    {
        ArgumentNullException.ThrowIfNull(text);
        ArgumentNullException.ThrowIfNull(culture);
        ConstantReading Own(KeptAsText? kept = null) => new(Value.FromText(text), null, kept);
        if (text.StartsWith('=')) return Own(Engine.KeptAsText.Formula);
        if (text.StartsWith('\'')) return Own();
        culture = HeldCulture.Of(culture);
        var trimmed = text.Trim(' ');
        // The shapes the patterns ask for all begin with a digit, a sign or a parenthesis; a word is not asked.
        if (IsoPattern().Match(trimmed) is { Success: true } iso)
            return ReadIso(iso, text);

        var (value, implied) = ConstantParser.ParseWithFormat(text, culture);
        if (value.Kind == ValueKind.Text) return Own(OtherNumberPattern().IsMatch(trimmed) ? Engine.KeptAsText.AnotherCulture : null);
        if (value.Kind != ValueKind.Number) return new(value, null, null);
        if (!ConstantParser.IsWrittenNumber(trimmed, culture))
        {
            if (SaysAllOfItsDate(trimmed)) return new(value, implied, null);
            return Own(OtherNumberPattern().IsMatch(trimmed) ? Engine.KeptAsText.AnotherCulture : Engine.KeptAsText.Date);
        }

        var e = trimmed.AsSpan().IndexOfAny('E', 'e');
        var mantissa = e < 0 ? trimmed : trimmed[..e];
        var exponent = e < 0 ? null : trimmed[(e + 1)..];
        var point = mantissa.IndexOf(culture.NumberFormat.NumberDecimalSeparator, StringComparison.Ordinal);
        var integer = Digits(point < 0 ? mantissa : mantissa[..point]);
        var fraction = point < 0 ? "" : Digits(mantissa[point..]);
        if (trimmed.StartsWith('+')) return Own(Engine.KeptAsText.PlusSign);
        if (integer.Length > 1 && integer[0] == '0') return Own(Engine.KeptAsText.LeadingZeros);
        if (point < 0 && exponent is not null && exponent[0] is not ('+' or '-')) return Own(Engine.KeptAsText.Exponent);
        if (integer.Length > 15) return Own(Engine.KeptAsText.TooManyDigits);
        if (integer.Length + fraction.Length > 15 && fraction.Length > 0)
        {
            // Typing keeps fifteen digits; a program that wrote seventeen wrote this number and no other.
            var power = exponent is null ? "0" : string.Concat(exponent.Where(c => char.IsAsciiDigit(c) || c is '+' or '-'));
            var number = double.Parse($"{(integer.Length == 0 ? "0" : integer)}.{fraction}E{power}", NumberStyles.Float, CultureInfo.InvariantCulture) / (trimmed.Contains('%') ? 100 : 1);
            value = Value.FromNumber(double.IsNegative(value.Number) ? -number : number);
        }
        return new(value, implied, null);
    }

    private static readonly NumberFormat IsoDateTime = NumberFormat.Parse("yyyy-mm-dd hh:mm:ss");
    private static readonly NumberFormat IsoDateTimeFraction = NumberFormat.Parse("yyyy-mm-dd hh:mm:ss.000");

    private static ConstantReading ReadIso(Match iso, string text)
    {
        ConstantReading Own(KeptAsText? kept = null) => new(Value.FromText(text), null, kept);
        int Part(string name) => iso.Groups[name] is { Success: true } group ? int.Parse(group.ValueSpan, NumberStyles.None, CultureInfo.InvariantCulture) : 0;
        if (DateSerial.FromDate(Part("y"), Part("mo"), Part("d")) is not { } date) return Own();
        if (!iso.Groups["h"].Success) return new(Value.FromNumber(date), NumberFormat.ShortDate, null);
        var (h, m, s) = (Part("h"), Part("mi"), Part("s"));
        if (h > 23 || m > 59 || s > 59) return Own();
        if (iso.Groups["offset"].Success) return Own(Engine.KeptAsText.Offset);
        var fraction = iso.Groups["f"].Value.TrimEnd('0');
        if (fraction.Length > 6) return Own(Engine.KeptAsText.TooManyDigits);
        var micros = int.Parse(fraction.PadRight(6, '0'), NumberStyles.None, CultureInfo.InvariantCulture);
        var serial = date + (((((h * 3600L) + (m * 60) + s) * 1_000_000) + micros) / 86_400_000_000.0);
        return new(Value.FromNumber(serial), micros > 0 ? IsoDateTimeFraction : iso.Groups["s"].Success ? IsoDateTime : NumberFormat.ShortDateTime, null);
    }

    /// <summary>Whether a typed date or time says its day, its month and its year in four digits, and its minutes in
    /// two.</summary>
    private static bool SaysAllOfItsDate(string text)
    {
        if (TimePattern().IsMatch(text)) return true;
        var space = text.IndexOf(' ', StringComparison.Ordinal);
        var timed = space > 0 && text.Contains(':', StringComparison.Ordinal);
        if (timed && !TimePattern().IsMatch(text[(space + 1)..].TrimStart(' '))) return false;
        var parts = (timed ? text[..space] : text).Split(['-', '/', '.', ' '], StringSplitOptions.RemoveEmptyEntries);
        return parts.Length == 3 && Array.Exists(parts, p => p.Length == 4 && p.All(char.IsAsciiDigit));
    }

    private static string Digits(string text) => string.Concat(text.Where(char.IsAsciiDigit));

    // A year, a month and a day, and a time to the second or finer after a `T` or a space, with an offset or none.
    [GeneratedRegex(@"^(?<y>[0-9]{4})-(?<mo>[0-9]{2})-(?<d>[0-9]{2})(?:[T ](?<h>[0-9]{2}):(?<mi>[0-9]{2})(?::(?<s>[0-9]{2})(?:[.,](?<f>[0-9]+))?)?(?<offset>Z|z|[+-][0-9]{2}(?::?[0-9]{2})?)?)?\z", RegexOptions.CultureInvariant)]
    private static partial Regex IsoPattern();

    // Digits in groups of three, a separator between them, and perhaps a decimal separator; or digits around one separator.
    [GeneratedRegex(@"^[+-]?(?:[0-9]{1,3}([.,'\u2019\u00A0\u202F])[0-9]{3}(?:\1[0-9]{3})*(?:[.,][0-9]+)?|[0-9]{1,3}(?: [0-9]{3})+[.,][0-9]+|[0-9]+[.,][0-9]+)\z", RegexOptions.CultureInvariant)]
    private static partial Regex OtherNumberPattern();

    [GeneratedRegex(@"^[0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?(?: *[AaPp][Mm]?)?\z", RegexOptions.CultureInvariant)]
    private static partial Regex TimePattern();
}
