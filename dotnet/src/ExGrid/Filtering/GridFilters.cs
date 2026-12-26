namespace ExGrid;

/// <summary>
/// What every Grid Source has to do with a Filter it is handed: compare it structurally,
/// and keep a copy of its own.
///
/// <para>Both are needed for the same reason. <see cref="GridFilter"/>'s record equality
/// compares its collections <em>by reference</em>, and those read-only interfaces are
/// typically backed by the Consumer's own live <c>Dictionary</c> and <c>List</c>. Compared
/// by reference, a Consumer that mutates and re-hands the same object looks unchanged;
/// stored by reference, a mutation after the fact silently changes a query that has
/// already run (ADR-0023).</para>
/// </summary>
internal static class GridFilters
{
    /// <summary>A copy nothing outside can reach into. The Opaque Filter stays by
    /// reference: only the Consumer understands it, and it is passed straight through
    /// (ADR-0023).</summary>
    public static GridFilter? Snapshot(GridFilter? filter)
    {
        if (filter is null)
            return null;

        var columns = new Dictionary<string, FilterSpec>(filter.Columns.Count, StringComparer.Ordinal);
        foreach (var (name, spec) in filter.Columns)
            columns[name] = Copy(spec);

        return filter with
        {
            Columns = columns,
            Search = filter.Search is { } search ? search with { Columns = [.. search.Columns] } : null,
            Where = filter.Where is { Conditions: not null } where ? where.Copied(Copy) : filter.Where,
        };
    }

    private static FilterSpec Copy(FilterSpec spec)
    {
        // Clauses that are missing are kept so, for the engine to refuse.
        if (spec.Clauses is null)
            return spec;
        var clauses = new FilterClause[spec.Clauses.Count];
        for (var i = 0; i < clauses.Length; i++)
        {
            var clause = spec.Clauses[i];
            clauses[i] = clause.Values is null ? clause : clause with { Values = clause.Values.ToArray() };
        }
        return new FilterSpec(clauses, spec.Combinator) { Period = spec.Period };
    }

    /// <summary>The Filter with one column's own spec removed — Excel's rule for the
    /// value list, for Excel's reason: a list honouring its own filter can never grow
    /// back (ADR-0009). One implementation, because the in-memory reference semantics
    /// and what a fetching source hands its delegate must be the same rule.</summary>
    public static GridFilter? Without(GridFilter? filter, string column)
    {
        if (filter is null)
            return null;

        var remaining = filter.Columns.Where(pair => pair.Key != column)
            .ToDictionary(pair => pair.Key, pair => pair.Value, StringComparer.Ordinal);
        return remaining.Count > 0 || filter.Opaque is not null || filter.Search is not null || filter.Where is not null
            ? filter with { Columns = remaining }
            : null;
    }

    public static bool Equal(GridFilter? a, GridFilter? b)
    {
        if (ReferenceEquals(a, b))
            return true;
        if (a is null || b is null)
            return false;
        if (!Equals(a.Opaque, b.Opaque) || !Equals(a.Search, b.Search) || !FilterGroup.Same(a.Where, b.Where, Equal) || a.Columns.Count != b.Columns.Count)
            return false;
        foreach (var (name, spec) in a.Columns)
        {
            if (!b.Columns.TryGetValue(name, out var other) || !Equal(spec, other))
                return false;
        }

        return true;
    }

    private static bool Equal(FilterSpec spec, FilterSpec other)
    {
        // Clauses written as null, as a Query that came through JSON writes them, are never the
        // Filter in force: a change, which the engine then refuses and says why.
        if (spec.Clauses is null || other.Clauses is null)
            return false;
        if (spec.Combinator != other.Combinator || spec.Period != other.Period || spec.Clauses.Count != other.Clauses.Count)
            return false;
        for (var i = 0; i < spec.Clauses.Count; i++)
        {
            var x = spec.Clauses[i];
            var y = other.Clauses[i];
            if (x.Operator != y.Operator || !Equals(x.Value, y.Value))
                return false;
            if ((x.Values is null) != (y.Values is null))
                return false;
            if (x.Values is not null && !x.Values.SequenceEqual(y.Values!))
                return false;
        }

        return true;
    }
}
