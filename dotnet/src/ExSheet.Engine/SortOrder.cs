using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>
/// The order Excel's Sort command puts a range's rows in (ADR-0732; the Script Core's <c>sort-order.ts</c>). Unlike
/// the SORT function's order (ADR-0125), every Error Value is equal to every other, as Microsoft documents the
/// command's order.
/// </summary>
internal static class SortOrder
{
    /// <summary>
    /// The lines' order, stable: the index of the line that comes first, then second, and so on. Ascending, numbers,
    /// text in Excel's collation, <c>FALSE</c>, <c>TRUE</c>, then Error Values, all equal; descending reverses that; a
    /// blank is last in either order. Case sensitive, two texts the collation finds equal are ordered a lowercase
    /// letter before its uppercase.
    /// </summary>
    public static int[] Of(IReadOnlyList<(IReadOnlyList<Value?> Values, bool Descending)> keys, int lines, bool caseSensitive)
    {
        var order = Enumerable.Range(0, lines).ToArray();
        // OrderBy is stable, and the comparison ends on the lines' own order, so equal keys keep it.
        return [.. order.Order(Comparer<int>.Create((a, b) =>
        {
            foreach (var (values, descending) in keys)
            {
                var x = values[a];
                var y = values[b];
                var compared = (x, y) switch
                {
                    (null, null) => 0,
                    (null, _) => 1,
                    (_, null) => -1,
                    ({ } p, { } q) => descending ? -Compare(p, q, caseSensitive) : Compare(p, q, caseSensitive),
                };
                if (compared != 0) return compared;
            }
            return a.CompareTo(b);
        }))];
    }

    /// <summary>Two keys that are not blank, ascending.</summary>
    private static int Compare(Value x, Value y, bool caseSensitive)
    {
        if (x.IsError) return y.IsError ? 0 : 1;
        if (y.IsError) return -1;
        var compared = Evaluator.Compare(x, y);
        if (compared != 0 || !caseSensitive || x.Kind != ValueKind.Text || y.Kind != ValueKind.Text) return compared;
        return LowercaseFirst(x.Text, y.Text);
    }

    /// <summary>Two texts the collation finds equal, ordered at the first letter whose case differs: the lowercase first.</summary>
    private static int LowercaseFirst(string x, string y)
    {
        var length = Math.Min(x.Length, y.Length);
        for (var i = 0; i < length; i++)
        {
            var a = x[i];
            var b = y[i];
            if (a == b) continue;
            var aLower = char.ToUpperInvariant(a) != a;
            var bLower = char.ToUpperInvariant(b) != b;
            if (aLower != bLower) return aLower ? -1 : 1;
        }
        return 0;
    }
}
