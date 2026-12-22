namespace ExGrid.Rows;

/// <summary>A row's toggle pressed, or Space typed in its cell (ADR-0710).</summary>
/// <param name="Row">The row, as the grid's Window holds it (ADR-0142).</param>
/// <param name="Open">The state asked for: the opposite of the one shown when the input was taken.</param>
/// <typeparam name="TRow">The grid's row type.</typeparam>
public sealed record RowToggled<TRow>(TRow Row, bool Open);
