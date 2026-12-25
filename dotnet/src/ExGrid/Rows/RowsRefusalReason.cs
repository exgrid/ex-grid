namespace ExGrid.Rows;

/// <summary>Why rows were neither added nor deleted, with nothing raised (ADR-0858).</summary>
public enum RowsRefusalReason
{
    /// <summary>Nothing is selected, so no row is named.</summary>
    EmptySelection,

    /// <summary>Whole columns are selected, and not whole rows: every row would be named by a gesture that names
    /// columns.</summary>
    WholeColumns,
}
