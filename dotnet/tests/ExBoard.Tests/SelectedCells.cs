using ExGrid;
using ExGrid.Selection;

namespace ExBoard.Tests;

/// <summary>The Selection a grid of a board reports, as a press on one row's cell and Ctrl with a press on the next
/// make it: one range a row, in the order they were made, with the Focus on the last.</summary>
internal static class SelectedCells
{
    /// <summary>One cell of each of <paramref name="rows"/>, in the first column; the empty Selection for none.</summary>
    public static GridSelection Rows(params int[] rows) => InColumn(0, rows);

    /// <summary>One cell of each of <paramref name="rows"/>, in <paramref name="column"/>.</summary>
    public static GridSelection InColumn(int column, params int[] rows) => rows.Length == 0
        ? GridSelection.Empty
        : GridSelection.Reported([.. rows.Select(row => new SelectionRange(row, column, 1, 1))], new(rows[^1], column), rows.Length - 1);
}
