namespace ExSheet.Engine;

public sealed partial class Sheet
{
    /// <summary>
    /// How many of the Sheet's leading rows are frozen (<c>CONTEXT.md</c>, Frozen Panes; ADR-0730): 0 for
    /// none. ExSheet shows them as the grid's leading Pinned Rows. <see cref="Workbook.FreezePanes"/> sets
    /// it, and the Sheet Document records it.
    /// </summary>
    public int FrozenRows { get; private set; }

    /// <summary>How many of the Sheet's leading columns are frozen (ADR-0730): 0 for none, shown as the grid's Pinned Columns.</summary>
    public int FrozenColumns { get; private set; }

    /// <summary>Sets the Frozen Panes; whether that changed anything. The Workbook checks the counts.</summary>
    internal bool SetFrozen(int rows, int columns)
    {
        if (FrozenRows == rows && FrozenColumns == columns) return false;
        FrozenRows = rows;
        FrozenColumns = columns;
        return true;
    }

    /// <summary>
    /// Where the split lies after <paramref name="edit"/> (ADR-0730 section 2): rows inserted above it are
    /// frozen with the rows around them, and rows deleted above it take the count with them; at the split
    /// or below it nothing moves.
    /// </summary>
    private (int Rows, int Columns) FrozenAfter(Formulas.StructuralEdit edit)
    {
        int Shift(int count)
        {
            if (edit.IsInsert) return edit.Start < count ? count + edit.Count : count;
            var deleted = Math.Max(0, Math.Min(count, edit.Start + edit.Count) - edit.Start);
            return count - deleted;
        }
        return edit.Axis == Formulas.SheetAxis.Rows ? (Shift(FrozenRows), FrozenColumns) : (FrozenRows, Shift(FrozenColumns));
    }

    /// <summary>
    /// Throws for counts of Frozen Panes a Sheet cannot hold: each a whole number from 0 to one less than
    /// Excel's edge, whatever the Sheet Size (ADR-0730 section 1).
    /// </summary>
    internal static void CheckFrozenPanes(int rows, int columns)
    {
        if (rows < 0 || rows >= RowCount)
        {
            throw new ArgumentOutOfRangeException(nameof(rows), rows, $"A Sheet freezes 0 to {RowCount - 1} rows, not {rows} (ADR-0730).");
        }
        if (columns < 0 || columns >= ColumnCount)
        {
            throw new ArgumentOutOfRangeException(nameof(columns), columns, $"A Sheet freezes 0 to {ColumnCount - 1} columns, not {columns} (ADR-0730).");
        }
    }
}
