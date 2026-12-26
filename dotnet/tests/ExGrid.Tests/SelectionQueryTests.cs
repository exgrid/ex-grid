using ExGrid.Selection;
using Xunit;

namespace ExGrid.Tests;

/// <summary>
/// What a Consumer asks a reported Selection in .NET (ADR-0201): its Extent, its count, what it covers, whether it
/// is the one from before. The gestures that make a Selection, and the same questions asked of one while they do,
/// are the Script Core's (tests/cases/selection, ADR-0350).
/// </summary>
public class SelectionQueryTests
{
    private static readonly GridExtent Grid = new(100, 26);

    private static GridSelection Selected(CellPosition focus, int focusRangeIndex, params SelectionRange[] ranges)
        => GridSelection.Reported(ranges, focus, focusRangeIndex);

    [Theory] // ADR-0052: the Extent is the corner opposite the Focus, and the Focus's own line on an axis where it is on neither edge
    [InlineData(2, 3, 5, 7)] // the top-left corner
    [InlineData(5, 7, 2, 3)] // the bottom-right corner
    [InlineData(2, 7, 5, 3)] // the top-right corner
    [InlineData(5, 3, 2, 7)] // the bottom-left corner
    [InlineData(3, 3, 3, 7)] // inside the rows, on the left edge
    [InlineData(2, 5, 5, 5)] // on the top edge, inside the columns
    [InlineData(4, 5, 4, 5)] // on neither edge of either axis
    public void ADR0052_the_extent_is_opposite_the_focus(int focusRow, int focusColumn, int extentRow, int extentColumn)
    {
        var selection = Selected(new(focusRow, focusColumn), 0, new SelectionRange(2, 3, 4, 5));

        Assert.Equal(new CellPosition(extentRow, extentColumn), selection.Extent);
    }

    [Fact] // ADR-0012: nothing selected has no Focus, no Extent and no Focus range, rather than answering (0, 0)
    public void ADR0012_an_empty_selection_has_no_focus()
    {
        var empty = GridSelection.Empty;

        Assert.True(empty.IsEmpty);
        Assert.Throws<InvalidOperationException>(() => empty.Focus);
        Assert.Throws<InvalidOperationException>(() => empty.Extent);
        Assert.Throws<InvalidOperationException>(() => empty.FocusRange);
        Assert.Equal(0, empty.CellCount);
        Assert.False(empty.Contains(new(0, 0)));
        Assert.False(empty.CoversColumn(0, Grid));
        Assert.False(empty.CoversRow(0, Grid));
        Assert.Empty(empty.WholeColumns(Grid));
    }

    [Fact] // ADR-0014: the count is the sum of the rectangles' areas, so an overlap counts twice, as Excel's status bar counts it
    public void ADR0014_the_count_is_the_sum_of_the_areas()
        => Assert.Equal(13, Selected(new(2, 2), 1, new SelectionRange(0, 0, 3, 3), new SelectionRange(2, 2, 2, 2)).CellCount);

    [Fact] // ADR-0011 / SL-2: no cap on selection, so a count past 2^53 is exact
    public void SL2_the_whole_of_the_largest_grid_is_counted()
        => Assert.Equal(
            (long)int.MaxValue * int.MaxValue,
            Selected(new(0, 0), 0, new SelectionRange(0, 0, int.MaxValue, int.MaxValue)).CellCount);

    [Fact] // ADR-0011: contains answers across disjoint ranges
    public void ADR0011_contains_answers_across_the_ranges()
    {
        var selection = Selected(new(5, 5), 1, new SelectionRange(1, 1, 3, 3), new SelectionRange(5, 5, 1, 1));

        Assert.True(selection.Contains(new(3, 3)));
        Assert.True(selection.Contains(new(5, 5)));
        Assert.False(selection.Contains(new(4, 4)));
        Assert.False(selection.Contains(new(5, 1)));
    }

    [Fact] // ADR-0050 item 1: a column or a row is covered when the ranges crossing it cover all of it between them
    public void ADR0050_a_line_is_covered_by_the_ranges_that_cross_it_together()
    {
        var columns = Selected(new(0, 2), 1, new SelectionRange(50, 2, 50, 1), new SelectionRange(0, 2, 50, 2));
        Assert.True(columns.CoversColumn(2, Grid));
        Assert.False(columns.CoversColumn(3, Grid));
        Assert.False(columns.CoversColumn(4, Grid));
        Assert.False(columns.CoversRow(0, Grid));

        // A hole of one cell between them is not covered.
        var rows = Selected(new(7, 0), 0, new SelectionRange(7, 0, 2, 13), new SelectionRange(7, 14, 1, 12), new SelectionRange(8, 13, 1, 13));
        Assert.False(rows.CoversRow(7, Grid));
        Assert.True(rows.CoversRow(8, Grid));
        Assert.False(rows.CoversRow(9, Grid));
    }

    [Fact] // ADR-0016 / FN-12c: the columns that whole-column ranges cover, in order, each once; a range short of a row selects cells
    public void ADR0016_the_whole_columns_are_listed_in_order_each_once()
    {
        var selection = Selected(new(0, 5), 0,
            new SelectionRange(0, 5, 100, 2), new SelectionRange(0, 1, 100, 1), new SelectionRange(0, 6, 100, 1), new SelectionRange(0, 9, 99, 1));

        Assert.Equal([1, 5, 6], selection.WholeColumns(Grid));
        Assert.Empty(selection.WholeColumns(new GridExtent(0, 0)));
    }

    [Fact] // ADR-0005: the spans are the shape facts the copy alignment check compares
    public void ADR0005_disjoint_ranges_expose_their_row_and_column_spans()
    {
        var selection = Selected(new(5, 2), 1, new SelectionRange(1, 2, 2, 2), new SelectionRange(5, 2, 2, 2));

        // Same column span, disjoint row spans — the aligned-copy shape.
        Assert.Equal(new ColumnRange(2, 2), selection.Ranges[0].ColumnSpan);
        Assert.Equal(new ColumnRange(2, 2), selection.Ranges[1].ColumnSpan);
        Assert.Equal(new RowRange(1, 2), selection.Ranges[0].RowSpan);
        Assert.Equal(new RowRange(5, 2), selection.Ranges[1].RowSpan);
    }

    [Fact] // ADR-0003: the same report is an equal Selection with an equal hash, and another Focus, order or range is another Selection
    public void ADR0003_equal_reports_are_equal_and_hash_alike()
    {
        static GridSelection Report(int focusRow = 1, int focusRangeIndex = 0) => Selected(
            new(focusRow, 1), focusRangeIndex, new SelectionRange(1, 1, 3, 3), new SelectionRange(0, 0, 9, 9));

        Assert.Equal(Report(), Report());
        Assert.Equal(Report().GetHashCode(), Report().GetHashCode());
        Assert.NotEqual(Report(), Report(focusRow: 2));
        // Both ranges hold the Focus: which of them it belongs to is part of the Selection (ADR-0052).
        Assert.NotEqual(Report(), Report(focusRangeIndex: 1));
        Assert.NotEqual(Report(), Selected(new(1, 1), 0, new SelectionRange(1, 1, 3, 3)));
        Assert.NotEqual(Report(), GridSelection.Empty);
    }

    [Fact] // ADR-0008: Ranges cannot be cast back to what made it, nor changed through it — the Selection stays immutable
    public void ADR0008_ranges_is_not_a_castable_mutable_list()
    {
        SelectionRange[] given = [new(0, 0, 3, 3), new(5, 5, 1, 1)];
        var selection = GridSelection.Reported(given, new(5, 5), 1);

        Assert.IsNotType<SelectionRange[]>(selection.Ranges);
        Assert.IsNotType<List<SelectionRange>>(selection.Ranges);
        given[0] = new(9, 9, 1, 1);
        Assert.Equal(new SelectionRange(0, 0, 3, 3), selection.Ranges[0]);
    }
}
