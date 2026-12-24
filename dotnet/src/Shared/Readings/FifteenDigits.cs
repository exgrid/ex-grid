namespace ExGrid.Readings;

/// <summary>
/// A decimal the family computed, to the fifteen significant digits a grid's number holds (ADR-0350 section 16, ADR-0802,
/// ADR-0894), and the Script Core's <c>toFifteenDigits</c>: a quotient's digits do not end, and no more of them cross to the
/// browser.
/// </summary>
internal static class FifteenDigits
{
    // The digits a decimal has more than fifteen of, as the least whole number that does.
    private const decimal DigitsPast = 1_000_000_000_000_000m;

    /// <summary>A decimal of more than fifteen significant digits rounded to fifteen, half to even, and never before its
    /// point. <paramref name="value"/> is canonical, without trailing zeros, and so is the answer.</summary>
    internal static decimal Of(decimal value)
    {
        Span<int> bits = stackalloc int[4];
        decimal.GetBits(value, bits);
        var digits = new decimal(bits[0], bits[1], bits[2], isNegative: false, scale: 0);
        var dropped = 0;
        for (; digits >= DigitsPast && dropped < value.Scale; dropped++)
            digits = decimal.Truncate(digits / 10m);
        if (dropped == 0)
            return value;
        var rounded = Math.Round(value, value.Scale - dropped, MidpointRounding.ToEven);
        // Dividing by a one of 28 places leaves the fewest places that hold the value: its trailing zeros go.
        return rounded / 1.0000000000000000000000000000m;
    }
}
