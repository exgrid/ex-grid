namespace ExSheet.Engine;

public sealed partial class Sheet
{
    /// <summary>
    /// Does <paramref name="edit"/> as one operation and returns the step that undoes it
    /// (ADR-0048). A refused or unreadable operation changes nothing and returns no step.
    /// </summary>
    /// <exception cref="SheetRefusedException">The Sheet refuses the operation (<see cref="Check"/> says why).</exception>
    /// <exception cref="FormulaSyntaxException">A typed Formula cannot be read.</exception>
    internal SheetStep Do(SheetEdit edit)
    {
        ArgumentNullException.ThrowIfNull(edit);
        if (Check(edit) is { } refusal) throw new SheetRefusedException(refusal);
        // However many steps the edit takes, it is one change (ADR-0180).
        return AsOneChange(() =>
        {
            var (step, followed) = Workbook.FollowingTables(this, edit, () => edit.Apply(this));
            return followed is null ? step : new SheetStep(step.Sheet, SheetChange.Merge([step.Change, followed.Change]),
                _ => SheetChange.Merge([followed.Undo(), step.Undo()]), _ => SheetChange.Merge([step.Redo(), followed.Redo()]));
        });
    }

    /// <summary>Whether <see cref="Do"/> would refuse <paramref name="edit"/> as the Sheet stands, and why; <see langword="null"/> when it would not.</summary>
    internal SheetRefusal? Check(SheetEdit edit)
    {
        ArgumentNullException.ThrowIfNull(edit);
        // Protection is judged last: only an edit that could be done says which cells it covers (ADR-0650).
        return edit.Check(this) ?? (IsProtected ? edit.CheckProtected(this) : null);
    }

    /// <summary>What each of <paramref name="addresses"/> records: Entry and Cell Format, never a Value.</summary>
    internal List<(CellAddress Address, CellState State)> Record(IEnumerable<CellAddress> addresses) =>
        [.. addresses.Select(a => (a, StateOf(a).Recorded))];

    /// <summary>
    /// Puts cells back to what they recorded — Entry and every part of the Cell Format — as one
    /// change with one recalculation. A changed top or bottom side names the row across it too.
    /// </summary>
    internal SheetChange Restore(IEnumerable<(CellAddress Address, CellState State)> states)
    {
        var list = states.ToList();
        var rows = new SortedSet<int>();
        foreach (var (address, state) in list)
        {
            var existing = _cells.TryGetValue(address, out var cell);
            cell ??= new Cell(address);
            if (Equals(cell.NumberFormat, state.NumberFormat) && cell.Alignment == state.Alignment
                && cell.Font == state.Font && cell.Fill == state.Fill && cell.Borders == state.Borders && cell.Locked == state.Locked
                && cell.Placement == state.Placement) continue;
            if (cell.Borders != state.Borders)
            {
                var inherited = Inherited(address).Borders;
                rows.UnionWith(RowsAcross(address, cell.Borders ?? inherited, state.Borders ?? inherited));
            }
            cell.NumberFormat = state.NumberFormat;
            cell.Alignment = state.Alignment;
            cell.Font = state.Font;
            cell.Fill = state.Fill;
            cell.Borders = state.Borders;
            cell.Locked = state.Locked;
            cell.Placement = state.Placement;
            rows.Add(address.Row);
            if (!existing) _cells[address] = cell;
            else if (cell.IsEmpty && cell.Value is null) _cells.Remove(address);
        }
        var change = SetEntries(list.Select(p => new KeyValuePair<CellAddress, Entry?>(p.Address, p.State.Entry)));
        // A cell given formatting only for the moment of the swap, and left with nothing, goes.
        foreach (var (address, _) in list)
        {
            if (_cells.TryGetValue(address, out var cell) && cell.IsEmpty && cell.Value is null) _cells.Remove(address);
        }
        if (rows.Count == 0) return change;
        rows.UnionWith(change.Rows);
        return new SheetChange(change.ValueChanges, change.Recalculated, [.. rows]);
    }

    /// <summary>Undoes a structural edit: the inverse edit, then the rewritten Formulas and the dropped cells put back.</summary>
    internal SheetChange Unrestructure(Formulas.StructuralEdit edit, StructuralOutcome outcome)
    {
        var before = Snapshot();
        var shownBefore = ShownSnapshot();
        var widthsBefore = ColumnWidthsNow();
        var heightsBefore = RowHeights;
        var mergedNow = MergedCells;
        var frozenNow = (FrozenRows, FrozenColumns);
        var hiddenNow = edit.Axis == Formulas.SheetAxis.Rows ? HiddenRows : HiddenColumns;
        var autoFilterNow = CurrentAutoFilterState;
        var rulesNow = Workbook.Sheets.Select(sheet => (Sheet: sheet, Rules: sheet.Rules)).ToList();
        var recalculated = new List<CellAddress>(Restructure(edit.Inverse, formatInserted: false).Change.Recalculated);
        // The counts the edit found come back only where they are still the ones it left: a Freeze Panes made
        // since is the user's later choice, and stands (ADR-0730 section 2).
        (FrozenRows, FrozenColumns) = frozenNow == outcome.FrozenAfter ? outcome.FrozenBefore : frozenNow;
        // So do the hidden positions, where no Hide or Unhide has changed them since (ADR-0731 section 2).
        SetHidden(edit.Axis, hiddenNow.Equals(outcome.HiddenAfter) ? outcome.HiddenBefore : hiddenNow);
        // The groups change with the rows and columns alone (ADR-0820 section 3).
        SetOutline(edit.Axis, outcome.OutlineBefore);
        // And the AutoFilter, where no filtering has changed it since (ADR-0733 section 5).
        SetAutoFilterState(autoFilterNow.Equals(outcome.AutoFilterAfter) ? outcome.AutoFilterBefore : autoFilterNow);
        _rowFormats = new Dictionary<int, AxisFormat>(outcome.RowsBefore);
        _columnFormats = new Dictionary<int, AxisFormat>(outcome.ColumnsBefore);
        _columnWidths = new Dictionary<int, SheetColumnWidth>(outcome.WidthsBefore);
        RowHeights = outcome.HeightsBefore;
        recalculated.AddRange(PutMergedCells(outcome.MergedBefore).Recalculated);
        var states = new List<(CellAddress, CellState)>();
        foreach (var (address, entry) in outcome.Rewritten) states.Add((address, StateOf(address).Recorded with { Entry = entry }));
        states.AddRange(outcome.Dropped.Select(d => (d.Address, d.State.Recorded)));
        recalculated.AddRange(Restore(states).Recalculated);
        recalculated.AddRange(PutBackElsewhere(outcome.RewrittenElsewhere).Recalculated);
        // The lists the edit rewrote as they were, and every other as it stood: the inverse alone grows a rule that ends above the rows put back.
        foreach (var (sheet, rules) in rulesNow.Concat(outcome.RulesBefore)) Workbook.Collect(sheet, sheet.PutRules(rules));
        recalculated.AddRange(Workbook.SetNames(this, outcome.NamesBefore).Recalculated);
        return SheetChange.Merge([Diff(before, recalculated, shownBefore), new SheetChange([], [], [], WidthsChangedSince(widthsBefore)),
            RowHeights.Equals(heightsBefore) ? SheetChange.None : SheetChange.RowsResized,
            MergedCells.Equals(mergedNow) ? SheetChange.None : SheetChange.CellsMerged])
            .ReformattingUnnamedRows();
    }
}
