namespace ExGrid.Chrome;

/// <summary>
/// The words of the Column Panel (ADR-0856), which <see cref="GridCommandIds.Columns"/> opens, by id: the ids
/// <c>ExGrid.CommandLabel</c> and a Chrome's <see cref="IGridChrome.Words"/> are asked for, with
/// <see cref="BuiltInCommandLabels"/> the English beneath.
/// </summary>
public static class ColumnPanelLabelIds
{
    /// <summary>The panel's name.</summary>
    public const string Title = "column-panel-title";

    /// <summary>The name of the field that looks for a column.</summary>
    public const string Search = "column-panel-search";

    /// <summary>The checkbox that shows or hides every column listed.</summary>
    public const string All = "column-panel-all";

    /// <summary>The heading over the Pinned Columns.</summary>
    public const string Pinned = "column-panel-pinned";

    /// <summary>The heading over the columns that scroll, while some are pinned.</summary>
    public const string Scrolling = "column-panel-scrolling";

    /// <summary>The heading over the columns pinned at the right edge (ADR-0857).</summary>
    public const string PinnedTrailing = "column-panel-pinned-trailing";

    /// <summary>The name of a row's button that moves it up, the column's header or the group's label at <c>{column}</c>.</summary>
    public const string MoveUp = "column-panel-move-up";

    /// <summary>The name of a row's button that moves it down, the column's header or the group's label at <c>{column}</c>.</summary>
    public const string MoveDown = "column-panel-move-down";

    /// <summary>What is said once a row has moved: the column's header or the group's label at <c>{column}</c>, its place at <c>{position}</c> and
    /// how many could stand there at <c>{count}</c>.</summary>
    public const string Moved = "column-panel-moved";

    /// <summary>What the list says where no column has the words looked for.</summary>
    public const string NoneFound = "column-panel-none-found";

    /// <summary>What OK is refused with where no column would be shown.</summary>
    public const string NoneShown = "column-panel-none-shown";

    /// <summary>The button that applies the panel.</summary>
    public const string Apply = "column-panel-apply";

    /// <summary>The button that closes the panel and changes nothing.</summary>
    public const string Cancel = "column-panel-cancel";
}
