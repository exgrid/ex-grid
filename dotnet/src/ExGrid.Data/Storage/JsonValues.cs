using System.Globalization;

namespace ExGrid.Data;

/// <summary>What a Board Input's JSON (ADR-0341) and a JSON file's (ADR-1007) are read alike by.</summary>
internal static class JsonValues
{
    /// <summary>Whether the number written as <paramref name="raw"/> (a JSON number, or the digits
    /// <c>decimal.TryParse</c> read) is exactly <paramref name="parsed"/>: a parse rounds digits past what a decimal
    /// holds, which would hand on money that was never written.</summary>
    public static bool IsExact(string raw, decimal parsed)
    {
        var match = System.Text.RegularExpressions.Regex.Match(raw, @"^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$", System.Text.RegularExpressions.RegexOptions.CultureInvariant);
        if (!match.Success || !int.TryParse(match.Groups[4].Success ? match.Groups[4].Value : "0", NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var exponent))
            return false;
        var digits = match.Groups[2].Value + match.Groups[3].Value;
        var written = System.Numerics.BigInteger.Parse(digits.Length == 0 ? "0" : digits, CultureInfo.InvariantCulture);
        if (match.Groups[1].Value == "-")
            written = -written;
        var places = match.Groups[3].Value.Length - exponent;
        var bits = decimal.GetBits(parsed);
        var held = (new System.Numerics.BigInteger((uint)bits[2]) << 64) | (new System.Numerics.BigInteger((uint)bits[1]) << 32) | (uint)bits[0];
        if (bits[3] < 0)
            held = -held;
        var scale = (bits[3] >> 16) & 0xFF;
        // Both at the larger of the two scales, compared whole. A scale far past the other's, from an exponent, can
        // only match where both are zero, and is not raised to a power to find that out.
        if (Math.Abs(places - scale) > digits.Length + 30)
            return written.IsZero && held.IsZero;
        return places > scale
            ? held * System.Numerics.BigInteger.Pow(10, places - scale) == written
            : written * System.Numerics.BigInteger.Pow(10, scale - places) == held;
    }

    /// <summary>A value's text as a refusal shows it, a long one cut short.</summary>
    public static string Shown(string raw) => raw.Length <= 40 ? raw : string.Concat(raw.AsSpan(0, 37), "...");

    /// <summary>A kind's name with its article, as a refusal says what a value is not.</summary>
    public static string Article(SnapshotKind kind) => kind switch
    {
        SnapshotKind.Integer => "an integer",
        SnapshotKind.Text => "text",
        _ => "a " + kind.ToString().ToLowerInvariant(),
    };
}
