using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

public sealed partial class Sheet
{
    /// <summary>
    /// What a sort writes (ADR-0732), or why it is refused. The rows sorted are the range's below its header, down to
    /// its last row holding something, less the rows the Sheet hides, which keep their places; each row's cells, from
    /// the range's first column holding something to its last, move as a paste moves them.
    /// </summary>
    internal SortPlan PlanSort(CellRange range, IReadOnlyList<SortLevel> levels, SortOptions options)
    {
        var area = new Area(range.First.Row, range.First.Column, range.Last.Row, range.Last.Column);
        var lastRow = -1;
        var firstColumn = int.MaxValue;
        var lastColumn = -1;
        CellAddress? spilled = null;
        CellAddress? unread = null;
        foreach (var address in CellsIn(area))
        {
            var cell = _cells[address];
            var spills = cell.SpilledFrom is not null || (cell.Array is { } array && !cell.SpillBlocked && (array.Rows > 1 || array.Columns > 1));
            if (spills && (spilled is null || address.CompareTo(spilled.Value) < 0)) spilled = address;
            if (cell.Entry?.Unread is not null && (unread is null || address.CompareTo(unread.Value) < 0)) unread = address;
            lastRow = Math.Max(lastRow, address.Row);
            firstColumn = Math.Min(firstColumn, address.Column);
            lastColumn = Math.Max(lastColumn, address.Column);
        }
        if (spilled is { } part)
            return new SortPlan(new SheetRefusal(SheetRefusalReason.SortCutsArray, $"{part} is part of a Spill Range; you can't change part of an array."), [], new Dictionary<int, int>());
        if (unread is { } held)
            return new SortPlan(new SheetRefusal(SheetRefusalReason.SortMovesUnread, $"{held} holds a Formula ExSheet cannot compute, and the Value the file saved for it is for its place alone.") { Cell = held }, [], new Dictionary<int, int>());
        var top = range.First.Row + (options.Header ? 1 : 0);
        List<int> rows = [];
        for (var row = top; row <= lastRow; row++)
        {
            // Rows the Sheet hides, and rows its AutoFilter leaves out, keep their places (ADR-0733 section 5).
            if (!HiddenRows.Has(row) && !FilteredRows.Has(row)) rows.Add(row);
        }
        if (rows.Count == 0) return new SortPlan(new SheetRefusal(SheetRefusalReason.SortRangeEmpty, $"{range} holds nothing to sort."), [], new Dictionary<int, int>());
        var sorted = MergedCells.Touching(new CellRange(new CellAddress(top, range.First.Column), new CellAddress(lastRow, range.Last.Column)));
        if (sorted.Count > 0)
            return new SortPlan(new SheetRefusal(SheetRefusalReason.CutsMergedCell, $"{range} holds the Merged Cell {sorted[0]}, and a sort would move its rows apart."), [], new Dictionary<int, int>());
        List<(IReadOnlyList<Value?> Values, bool Descending)> keys = [.. levels.Select(level =>
            ((IReadOnlyList<Value?>)[.. rows.Select(row => GetValue(new CellAddress(row, level.Column)))], level.Descending))];
        for (var i = 0; i < keys.Count; i++)
        {
            var at = keys[i].Values.ToList().FindIndex(value => value is { IsError: true, Error: ErrorValue.GettingData });
            if (at < 0) continue;
            var waiting = new CellAddress(rows[at], levels[i].Column);
            return new SortPlan(new SheetRefusal(SheetRefusalReason.WaitingForData,
                $"{waiting} is waiting for a Linked Table's data (#GETTING_DATA), so where its row goes is not known."), [], new Dictionary<int, int>());
        }
        var order = SortOrder.Of(keys, rows.Count, options.CaseSensitive);
        List<(CellAddress Address, CellState State)> states = [];
        Dictionary<int, int> moved = [];
        for (var i = 0; i < order.Length; i++)
        {
            var source = rows[order[i]];
            var target = rows[i];
            if (source == target) continue;
            moved[source] = target;
            var cells = new CellState[lastColumn - firstColumn + 1];
            for (var column = firstColumn; column <= lastColumn; column++) cells[column - firstColumn] = CarriedState(new CellAddress(source, column));
            var block = new SheetBlock(new CellRange(new CellAddress(source, firstColumn), new CellAddress(source, lastColumn)), cells, SheetRules.None);
            states.AddRange(Place(block, new CellAddress(target, firstColumn)));
        }
        return new SortPlan(null, states, moved);
    }

    /// <summary>Why a Protected Sheet refuses a sort, which Excel's refuses on a protected sheet unless it allows sorting (ADR-0732).</summary>
    internal SheetRefusal SortProtectedRefusal() =>
        new(SheetRefusalReason.SheetProtected, $"Nothing was changed: {Name} is protected, so its rows are not sorted.");

    /// <summary>What a sort writes, or why it is refused (ADR-0732), and the row each row that moves is put on, by the row it came from.</summary>
    internal sealed record SortPlan(SheetRefusal? Refusal, List<(CellAddress Address, CellState State)> States, IReadOnlyDictionary<int, int> Rows);
}
