namespace ExGrid;

/// <summary>A column the user can show or hide in the Column Panel (ADR-0856): one of <c>ExGrid.ColumnChoices</c>.</summary>
/// <param name="Name">The column's name.</param>
/// <param name="Header">What the panel calls it; its name where null.</param>
public sealed record ColumnChoice(string Name, string? Header = null)
{
    /// <summary>The labels it stands under in the panel, outermost first. Choices with the same labels stay beside each other
    /// through every move, so give the labels of the Header Groups the column is in.</summary>
    public IReadOnlyList<string> Groups { get; init; } = [];

    /// <summary>Whether the user cannot hide it.</summary>
    public bool Required { get; init; }
}
