namespace ExGrid;

/// <summary>One condition of a <see cref="FilterGroup"/> (ADR-0855): a <see cref="ColumnCondition"/>, or a group of its
/// own.</summary>
public abstract record FilterCondition
{
    // The two below are the whole of it: a condition of a Consumer's own would be one no source reads.
    private protected FilterCondition()
    {
    }
}

/// <summary>A condition on one column, inside a <see cref="FilterGroup"/>.</summary>
/// <param name="Column">The column's name.</param>
/// <param name="Spec">What its cell is held to, as a column's own condition in <see cref="GridFilter.Columns"/> is.</param>
public sealed record ColumnCondition(string Column, FilterSpec Spec) : FilterCondition;

/// <summary>
/// Conditions on any columns, joined by one combinator (ADR-0855): a row stays where all of them hold, or any of them. A
/// group holds groups, to <see cref="MaxDepth"/> deep, so "A, and either B or C" is one group in another.
/// </summary>
/// <param name="Combinator">How the conditions combine.</param>
/// <param name="Conditions">The conditions, at least one.</param>
public sealed record FilterGroup(FilterCombinator Combinator, IReadOnlyList<FilterCondition> Conditions) : FilterCondition
{
    /// <summary>How deep groups stand in one another at the most, the Filter's own counted.</summary>
    public const int MaxDepth = 8;

    // A copy nothing outside can reach into, each column's spec copied by `copy` (ADR-0023).
    internal FilterGroup Copied(Func<FilterSpec, FilterSpec> copy) => new(Combinator,
        [.. Conditions.Select(condition => condition switch
        {
            FilterGroup group => group.Copied(copy),
            ColumnCondition { Spec: not null } one => one with { Spec = copy(one.Spec) },
            _ => condition,
        })]);

    /// <summary>Whether two groups hold the same conditions in the same order, combined alike, each column's compared by
    /// <paramref name="same"/>; two nulls do.</summary>
    internal static bool Same(FilterGroup? a, FilterGroup? b, Func<FilterSpec, FilterSpec, bool> same)
    {
        if (a is null || b is null)
            return a is null && b is null;
        if (ReferenceEquals(a, b))
            return true;
        // A group the engine refuses is never the one in force: a change, which the engine then refuses and says why.
        if (a.Conditions is null || b.Conditions is null || a.Combinator != b.Combinator || a.Conditions.Count != b.Conditions.Count)
            return false;
        for (var i = 0; i < a.Conditions.Count; i++)
        {
            var alike = (a.Conditions[i], b.Conditions[i]) switch
            {
                (FilterGroup x, FilterGroup y) => Same(x, y, same),
                (ColumnCondition { Spec: not null } x, ColumnCondition { Spec: not null } y) => x.Column == y.Column && same(x.Spec, y.Spec),
                _ => false,
            };
            if (!alike)
                return false;
        }
        return true;
    }
}
