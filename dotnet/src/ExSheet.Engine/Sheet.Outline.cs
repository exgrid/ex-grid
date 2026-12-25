namespace ExSheet.Engine;

public sealed partial class Sheet
{
    /// <summary>
    /// The groups of the Sheet's rows (<c>CONTEXT.md</c>, Outline Level; ADR-0820), as runs: none unless its document records them,
    /// as one opened from an <c>.xlsx</c> file with Excel's groups does. ExSheet carries them and draws no outline.
    /// </summary>
    public OutlineLevels RowOutline { get; private set; } = OutlineLevels.None;

    /// <summary>The groups of the Sheet's columns (ADR-0820), as runs: none unless its document records them.</summary>
    public OutlineLevels ColumnOutline { get; private set; } = OutlineLevels.None;

    private void SetOutline(Formulas.SheetAxis axis, OutlineLevels outline)
    {
        if (axis == Formulas.SheetAxis.Rows) RowOutline = outline;
        else ColumnOutline = outline;
    }

    /// <summary>The edit's axis's groups after <paramref name="edit"/> (ADR-0820 section 3).</summary>
    private OutlineLevels OutlineAfter(Formulas.StructuralEdit edit)
    {
        var rows = edit.Axis == Formulas.SheetAxis.Rows;
        var now = rows ? RowOutline : ColumnOutline;
        var edge = (rows ? RowCount : ColumnCount) - 1;
        return edit.IsInsert ? now.Inserted(edit.Start, edit.Count).Within(edge) : now.Deleted(edit.Start, edit.Count);
    }
}
