namespace ExSheet.Engine;

public sealed partial class Sheet
{
    private readonly HashSet<CellAddress> _subtotalReaders = [];

    /// <summary>
    /// The rows the Sheet hides (<c>CONTEXT.md</c>, Hidden Rows and Columns; ADR-0731), as runs: none unless
    /// hidden. ExSheet shows the grid the rest. <see cref="Workbook.HideRows"/> and
    /// <see cref="Workbook.UnhideRows"/> change it, and the Sheet Document records it.
    /// </summary>
    public HiddenPositions HiddenRows { get; private set; } = HiddenPositions.None;

    /// <summary>The columns the Sheet hides (ADR-0731), as runs: none unless hidden.</summary>
    public HiddenPositions HiddenColumns { get; private set; } = HiddenPositions.None;

    /// <summary>Sets the hidden rows or columns; whether that changed anything. The Workbook checks them.</summary>
    internal bool SetHidden(Formulas.SheetAxis axis, HiddenPositions hidden)
    {
        var now = axis == Formulas.SheetAxis.Rows ? HiddenRows : HiddenColumns;
        if (now.Equals(hidden)) return false;
        if (axis == Formulas.SheetAxis.Rows) HiddenRows = hidden;
        else HiddenColumns = hidden;
        return true;
    }

    /// <summary>The Formula cells of this Sheet that call SUBTOTAL or AGGREGATE (ADR-0731).</summary>
    internal IEnumerable<SheetCell> SubtotalReaders => _subtotalReaders.Select(address => new SheetCell(this, address));

    private void RegisterSubtotalReader(CellAddress formulaCell, Formulas.Node formula)
    {
        if (formula.Calls.Any(call => call.Function is not null && call.Name is "SUBTOTAL" or "AGGREGATE")) _subtotalReaders.Add(formulaCell);
    }

    /// <summary>The edit's axis's hidden positions after <paramref name="edit"/> (ADR-0731 section 2).</summary>
    private HiddenPositions HiddenAfter(Formulas.StructuralEdit edit)
    {
        var rows = edit.Axis == Formulas.SheetAxis.Rows;
        var now = rows ? HiddenRows : HiddenColumns;
        var edge = (rows ? RowCount : ColumnCount) - 1;
        return edit.IsInsert ? now.Inserted(edit.Start, edit.Count).Within(edge) : now.Deleted(edit.Start, edit.Count);
    }
}
