namespace ExGrid.Chrome;

/// <summary>The ids of what a grid with no rows says (ADR-0859), resolved through the grid's <c>CommandLabel</c>, as the
/// menus' words are.</summary>
public static class EmptyLabelIds
{
    /// <summary>Said where there are no rows, and no filter in force.</summary>
    public const string NoRows = "empty-no-rows";

    /// <summary>Said where a filter, a condition or a search is in force and leaves no row.</summary>
    public const string NoMatch = "empty-no-match";

    /// <summary>The button that clears it.</summary>
    public const string Clear = "empty-clear-filters";
}
