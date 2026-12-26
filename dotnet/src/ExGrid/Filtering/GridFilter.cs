namespace ExGrid;

/// <summary>
/// The whole Filter: per-column specs keyed by column name, combined with And across
/// columns (ADR-0009), plus the Opaque Filter slot. The Opaque Filter's meaning exists
/// only Consumer-side — the reference implementation ignores it (ADR-0023).
/// </summary>
public sealed record GridFilter(
    IReadOnlyDictionary<string, FilterSpec> Columns,
    object? Opaque = null)
{
    /// <summary>What the row's cells are searched for (ADR-0852), combined with the columns by And; null for none.</summary>
    public GridSearch? Search { get; init; }

    /// <summary>Conditions across columns (ADR-0855): a group joined by And or Or, which may hold groups. Combined with the
    /// columns and the Search by And; null for none.</summary>
    public FilterGroup? Where { get; init; }
}
