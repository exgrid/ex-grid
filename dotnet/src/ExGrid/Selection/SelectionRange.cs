namespace ExGrid.Selection;

/// <summary>
/// One selected rectangle in position space, held with normalized bounds (ADR-0011).
/// Orientation lives on the selection's Focus and Extent, not here — a rectangle
/// with a direction would duplicate that state and admit invalid values.
/// A range covers at least one cell; "nothing selected" is the empty range <em>list</em>.
/// </summary>
public readonly record struct SelectionRange
{
    /// <summary>A rectangle from its top-left cell and its size: positions are
    /// non-negative, and each count is at least one.</summary>
    public SelectionRange(int topRow, int leftColumn, int rowCount, int columnCount)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(topRow);
        ArgumentOutOfRangeException.ThrowIfNegative(leftColumn);
        ArgumentOutOfRangeException.ThrowIfLessThan(rowCount, 1);
        ArgumentOutOfRangeException.ThrowIfLessThan(columnCount, 1);
        TopRow = topRow;
        LeftColumn = leftColumn;
        RowCount = rowCount;
        ColumnCount = columnCount;
    }

    /// <summary>The first row, as a position in the current order.</summary>
    public int TopRow { get; }

    /// <summary>The first visible column's index.</summary>
    public int LeftColumn { get; }

    /// <summary>How many rows the rectangle covers; at least one.</summary>
    public int RowCount { get; }

    /// <summary>How many columns the rectangle covers; at least one.</summary>
    public int ColumnCount { get; }

    /// <summary>The last row, inclusive.</summary>
    public int BottomRow => TopRow + RowCount - 1;

    /// <summary>The last column, inclusive.</summary>
    public int RightColumn => LeftColumn + ColumnCount - 1;

    /// <summary>
    /// The area. Needs no data, which is what lets the status display show the selected
    /// count for any selection size (ADR-0014). <see cref="long"/>: a whole-grid
    /// selection over a million rows exceeds <see cref="int"/>.
    /// </summary>
    public long CellCount => (long)RowCount * ColumnCount;

    /// <summary>The row-axis shape — what the copy alignment check compares (ADR-0005).</summary>
    public RowRange RowSpan => new(TopRow, RowCount);

    /// <summary>The column-axis shape — what the copy alignment check compares (ADR-0005).</summary>
    public ColumnRange ColumnSpan => new(LeftColumn, ColumnCount);

    /// <summary>Whether this range is whole columns: it spans every row of
    /// <paramref name="extent"/> (ADR-0012, ADR-0016).</summary>
    public bool SpansEveryRow(GridExtent extent) => TopRow == 0 && RowCount == extent.RowCount;

    /// <summary>Whether this range is whole rows: it spans every column of
    /// <paramref name="extent"/> (ADR-0012).</summary>
    public bool SpansEveryColumn(GridExtent extent) => LeftColumn == 0 && ColumnCount == extent.ColumnCount;

    /// <summary>Whether the cell lies inside this rectangle.</summary>
    public bool Contains(CellPosition cell) =>
        cell.Row >= TopRow && cell.Row <= BottomRow &&
        cell.Column >= LeftColumn && cell.Column <= RightColumn;
}
