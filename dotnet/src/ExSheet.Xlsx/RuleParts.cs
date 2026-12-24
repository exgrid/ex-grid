using System.Globalization;
using ExSheet.Engine;

namespace ExSheet.Xlsx;

/// <summary>
/// What a Conditional Format and a Data Validation share across a file (ADR-0770 section 6, ADR-0773 section 8), as
/// @ex-grid/sheet-xlsx's rule-parts.ts holds it: the ranges a rule applies to, and its Formulas as the engine reads them.
/// </summary>
internal static class RuleParts
{
    /// <summary>A range of a rule's <c>sqref</c>, which the file layer has read.</summary>
    public static CellRange RangeOf(string reference)
    {
        var corners = reference.Split(':');
        return new CellRange(CellAddress.Parse(corners[0]), CellAddress.Parse(corners[^1]));
    }

    /// <summary>The Entry of a Formula given with its <c>=</c>.</summary>
    public static Entry FormulaEntry(string formula) => Entry.Parse(formula, CultureInfo.InvariantCulture)!;

    /// <summary>A rule's Formula as the engine writes it, or null for one ExSheet cannot read, or that names what it does not have.</summary>
    public static string? Formula(string stored, Func<Entry, bool> readable)
    {
        var text = StoredFormula.Read(stored, out var problem);
        if (problem != StoredFormulaProblem.None) return null;
        try
        {
            var entry = FormulaEntry(text);
            return readable(entry) ? entry.Formula : null;
        }
        catch (FormulaSyntaxException)
        {
            // A Formula the engine cannot read leaves its rule out, said by name.
            return null;
        }
    }
}
