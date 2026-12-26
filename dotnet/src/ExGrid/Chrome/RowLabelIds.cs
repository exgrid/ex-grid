namespace ExGrid.Chrome;

/// <summary>The ids of what is said as rows are added and deleted (ADR-0858), resolved through the grid's
/// <c>CommandLabel</c>, as the menus' words are.</summary>
public static class RowLabelIds
{
    /// <summary>Said once rows were added, how many at <c>{count}</c>.</summary>
    public const string Added = "rows-added";

    /// <summary>Said where some of them are not shown, a Filter leaving them out: how many were added at
    /// <c>{count}</c>.</summary>
    public const string AddedHidden = "rows-added-hidden";

    /// <summary>Said once rows were deleted, how many at <c>{count}</c>.</summary>
    public const string Deleted = "rows-deleted";

    /// <summary>Said where nothing is selected, so no row is named (ADR-0203).</summary>
    public const string RefusedEmptySelection = "refused-rows-empty-selection";

    /// <summary>Said where whole columns are selected, and not whole rows.</summary>
    public const string RefusedWholeColumns = "refused-rows-whole-columns";
}
