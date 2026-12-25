namespace ExSheet.Engine;

/// <summary>The fraction a Number Format such as <c># ?/?</c> shows a number as (ADR-0830).</summary>
internal static class NumberFormatFraction
{
    /// <summary>The remainder under which the continued fraction has said the number: a float's own noise is below it.</summary>
    private const double Settled = 0.00000005;

    /// <summary>
    /// The fraction Excel shows <paramref name="magnitude"/> as with a denominator of at most
    /// <paramref name="largest"/>: the last convergent of its continued fraction whose denominator fits. It is not
    /// always the nearest fraction that fits: 0.456 in one digit is <c>1/2</c>, where <c>4/9</c> is nearer, as Excel
    /// shows it.
    /// </summary>
    internal static (double Whole, double Numerator, double Denominator) Of(double magnitude, double largest)
    {
        var whole = Math.Floor(magnitude);
        var rest = magnitude - whole;
        // The convergents of the part after the whole number: the one before the last, and the last.
        var (numeratorBefore, numerator) = (1.0, 0.0);
        var (denominatorBefore, denominator) = (0.0, 1.0);
        while (rest >= Settled)
        {
            var inverse = 1 / rest;
            var term = Math.Floor(inverse);
            var next = term * denominator + denominatorBefore;
            if (next > largest) break;
            (numeratorBefore, numerator) = (numerator, term * numerator + numeratorBefore);
            (denominatorBefore, denominator) = (denominator, next);
            rest = inverse - term;
        }
        return numerator == denominator ? (whole + 1, 0, 1) : (whole, numerator, denominator);
    }
}
