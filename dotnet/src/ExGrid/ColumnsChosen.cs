namespace ExGrid;

/// <summary>What the user chose in the Column Panel (ADR-0856).</summary>
/// <param name="Columns">The names of the columns to show, in order: set the grid's columns to these.</param>
/// <param name="Order">Every choice's name in the panel's order, the hidden ones included: keep <c>ColumnChoices</c> in it and a
/// hidden column keeps its place.</param>
/// <param name="PinnedCount">How many of <paramref name="Columns"/> are pinned: set <c>PinnedColumnCount</c> to it.</param>
/// <param name="PinnedTrailingCount">How many of the last of <paramref name="Columns"/> are pinned at the right edge (ADR-0857):
/// set <c>PinnedTrailingColumnCount</c> to it.</param>
public sealed record ColumnsChosen(IReadOnlyList<string> Columns, IReadOnlyList<string> Order, int PinnedCount, int PinnedTrailingCount = 0);
