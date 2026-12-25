namespace ExGrid;

/// <summary>
/// A Grid Source that opens Row Panels under some of its rows, which says so for its whole result, the rows outside the
/// Window among them (ADR-0876): a panel is room between a row and the next one, filled by the grid's <c>RowPanel</c>, and the
/// grid places every row by what the source says and measures none. Over a source that is not one, no row has a panel.
/// <para><see cref="InMemoryGridSource{TRow}"/> and <see cref="FetchingGridSource{TRow}"/> are ones.</para>
/// </summary>
public interface IRowPanelsSource
{
    /// <summary>The rows of the result whose panel is open, each with its panel's height, by position in the result as it is
    /// sorted and filtered now, or null for none: the same instance while none has changed.
    /// <see cref="IGridSource{TRow}.StateChanged"/> is raised when this changes.</summary>
    RowHeights? RowPanelHeights { get; }
}
