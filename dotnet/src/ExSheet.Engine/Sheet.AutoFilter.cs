namespace ExSheet.Engine;

/// <summary>A Sheet's AutoFilter and the rows it leaves out, as one state (ADR-0733).</summary>
internal sealed record AutoFilterState(SheetAutoFilter? Filter, HiddenPositions Filtered)
{
    public bool Equals(AutoFilterState? other) =>
        other is not null && (Filter is null ? other.Filter is null : Filter.Equals(other.Filter)) && Filtered.Equals(other.Filtered);

    public override int GetHashCode() => Filtered.GetHashCode();
}

public sealed partial class Sheet
{
    /// <summary>The Sheet's AutoFilter (<c>CONTEXT.md</c>, AutoFilter; ADR-0733), or <see langword="null"/> where it has none.</summary>
    public SheetAutoFilter? AutoFilter { get; private set; }

    /// <summary>The rows the AutoFilter leaves out, as runs: none unless it filters. A set of their own beside <see cref="HiddenRows"/>.</summary>
    public HiddenPositions FilteredRows { get; private set; } = HiddenPositions.None;

    /// <summary>The AutoFilter and the rows it leaves out, as one state.</summary>
    internal AutoFilterState CurrentAutoFilterState => new(AutoFilter, FilteredRows);

    /// <summary>Sets the AutoFilter and the rows it leaves out; whether that changed anything. The Workbook checks them.</summary>
    internal bool SetAutoFilterState(AutoFilterState state)
    {
        var same = CurrentAutoFilterState.Equals(state);
        (AutoFilter, FilteredRows) = (state.Filter, state.Filtered);
        return !same;
    }

    /// <summary>The rows <paramref name="filter"/> leaves out of its range now, judged over the cells' Values and shown text (ADR-0733 section 2): the header row never.</summary>
    internal HiddenPositions FilteredBy(SheetAutoFilter filter)
    {
        if (!filter.Filters) return HiddenPositions.None;
        var left = new List<HiddenRun>();
        for (var row = filter.HeaderRow + 1; row <= filter.Range.Last.Row; row++)
        {
            var at = row;
            if (filter.Keeps(column => AutoFilterCellAt(new CellAddress(at, column)), ReadOperand)) continue;
            if (left.Count > 0 && left[^1].Last == row - 1) left[^1] = left[^1] with { Last = row };
            else left.Add(new HiddenRun(row, row));
        }
        return HiddenPositions.Of(left);
    }

    /// <summary>A cell as an AutoFilter judges it: its Value and the text it shows under its Number Format.</summary>
    internal AutoFilterCell AutoFilterCellAt(CellAddress address)
    {
        var value = GetValue(address);
        return new AutoFilterCell(value, value is { } held ? GetNumberFormat(address).Format(held, Culture).Text : "");
    }

    /// <summary>
    /// The value list of the AutoFilter's <paramref name="column"/> (ADR-0733 section 2): the distinct texts its cells show, in the
    /// rows the other columns' criteria keep, ordered as Sort A to Z orders their Values, without regard to case; and whether any
    /// such cell is blank.
    /// </summary>
    internal AutoFilterChoices AutoFilterValuesOf(int column)
    {
        var filter = AutoFilter ?? throw new InvalidOperationException("Internal: the value list of a Sheet with no AutoFilter.");
        // The first cell met with a text stands for every cell showing it in another case, as Excel's list does.
        var seen = new Dictionary<string, (Value Value, string Shown)>(StringComparer.OrdinalIgnoreCase);
        var order = new List<string>();
        var blanks = false;
        for (var row = filter.HeaderRow + 1; row <= filter.Range.Last.Row; row++)
        {
            var at = row;
            if (!filter.Keeps(other => AutoFilterCellAt(new CellAddress(at, other)), ReadOperand, column)) continue;
            var cell = AutoFilterCellAt(new CellAddress(row, column));
            if (cell.Value is not { } value) blanks = true;
            else if (seen.TryAdd(cell.Shown, (value, cell.Shown))) order.Add(cell.Shown);
        }
        var values = order.Select(key => seen[key]).ToList();
        values.Sort((a, b) => Formulas.Evaluator.Compare(a.Value, b.Value) is var compared and not 0 ? compared : string.CompareOrdinal(a.Shown, b.Shown));
        return new AutoFilterChoices([.. values.Select(each => each.Shown)], blanks);
    }

    private double? ReadOperand(string operand) => ConstantParser.TryParseNumber(operand, Culture, out var number) ? number : null;

    /// <summary>The AutoFilter and its filtered rows after <paramref name="edit"/> (ADR-0733 section 5).</summary>
    private AutoFilterState AutoFilterAfter(Formulas.StructuralEdit edit)
    {
        var rows = edit.Axis == Formulas.SheetAxis.Rows;
        var edge = (rows ? RowCount : ColumnCount) - 1;
        if (AutoFilter?.Restructured(edit.Axis, edit.Start, edit.IsInsert ? edit.Count : -edit.Count, edge) is not { } filter)
        {
            return new AutoFilterState(null, HiddenPositions.None);
        }
        if (!rows) return new AutoFilterState(filter, FilteredRows);
        var filtered = edit.IsInsert ? FilteredRows.Inserted(edit.Start, edit.Count).Within(RowCount - 1) : FilteredRows.Deleted(edit.Start, edit.Count);
        return new AutoFilterState(filter, filtered);
    }
}
