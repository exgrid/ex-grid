namespace ExGrid;

/// <summary>
/// A Grid Source some of whose rows have a height of their own, which says so for its whole result, the rows outside the
/// Window among them (ADR-0870): the grid places every row by what it says and measures none. Over a source that is not
/// one, every row stands at the grid's row height.
/// <para><see cref="InMemoryGridSource{TRow}"/> and <see cref="FetchingGridSource{TRow}"/> are ones.</para>
/// </summary>
public interface IRowHeightsSource
{
    /// <summary>The heights of the result's rows that are not the grid's row height, by position in the result as it is
    /// sorted and filtered now, or null for none: the same instance while none has changed.
    /// <see cref="IGridSource{TRow}.StateChanged"/> is raised when this changes.</summary>
    RowHeights? RowHeights { get; }
}
