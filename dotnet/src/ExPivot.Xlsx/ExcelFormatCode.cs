using System.Globalization;
using ExPivot.Engine;

namespace ExPivot.Xlsx;

/// <summary>
/// A .NET number format written as the Excel format code that shows a number the same way (ADR-0640 §5). A Value
/// Field's number format is a .NET format string (ADR-0060), and a cell's format in a file is an Excel format code: the
/// two overlap and are not one language. Where Excel has no code that shows what the .NET format shows, there is no
/// answer, and the write says the format was not carried.
/// </summary>
/// <remarks>
/// A format code names the group and decimal separators by position, and Excel writes them, the minus sign and the
/// percent sign as its own locale does: the culture decides only the shape (where the sign and the symbol stand, how
/// many decimals, whether digits are grouped) and the currency symbol, which is written as text.
/// <c>@ex-grid/pivot-xlsx</c>'s <c>excelFormatCode</c> answers the same, held by the shared cases.
/// </remarks>
public static class ExcelFormatCode
{
    /// <summary>
    /// The Excel format code that shows a number as the .NET format string <paramref name="format"/> shows it under
    /// <paramref name="numbers"/>, or <see langword="null"/> where Excel has no such code.
    /// </summary>
    /// <remarks>
    /// Carried: the standard formats <c>N</c>, <c>F</c>, <c>P</c>, <c>C</c> and <c>E</c> with their precision, and a
    /// custom format made of digit placeholders, the decimal point, the group separator, <c>%</c>, an exponent written
    /// with a capital <c>E</c>, text in quotes or escaped, and up to three sections. Not carried: <c>G</c>, <c>R</c>,
    /// <c>D</c>, <c>X</c>, <c>B</c> and <c>e</c>, a per mille sign, a small <c>e</c> exponent, a group separator outside
    /// the integer's digits, a second decimal point, an empty section and a fourth one.
    /// </remarks>
    /// <param name="format">The .NET format string, standard or custom.</param>
    /// <param name="numbers">The number conventions the report writes numbers under.</param>
    public static string? Of(string format, NumberFormatInfo numbers) => PivotNumberFormat.ExcelCode(format, numbers);

    /// <summary>The Excel format code that shows a day as a .NET format string does, for a custom format of days, months, years
    /// and the marks between them, or null for any other (ADR-0889 §5). Names of days and months are Excel's own locale's.</summary>
    internal static string? OfDate(string format)
    {
        if (format.Length < 2)
            return null;
        for (var i = 0; i < format.Length;)
        {
            var end = i;
            while (end < format.Length && format[end] == format[i])
                end++;
            var known = format[i] switch
            {
                'd' or 'M' => end - i <= 4,
                'y' => end - i is 2 or 4,
                '-' or '.' or '/' or ',' or ' ' => true,
                _ => false,
            };
            if (!known)
                return null;
            i = end;
        }
        return format.Replace('M', 'm');
    }
}
