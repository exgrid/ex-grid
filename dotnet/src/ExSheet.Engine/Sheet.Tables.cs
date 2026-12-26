using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>What the Sheet Tables read of the Sheet they are on (ADR-0833).</summary>
public sealed partial class Sheet
{
    /// <summary>The Sheet's tables, in the order they were defined. Define and change one through <see cref="Workbook.Do(string, SheetEdit)"/>.</summary>
    public IReadOnlyList<SheetTable> Tables => [.. Workbook.Held.Tables.Where(t => t.Sheet == this).Select(t => t.Table)];

    /// <summary>What a header cell names its column: a text as it is, any other Value as it shows, and <see langword="null"/> for a blank.</summary>
    internal string? HeaderText(CellAddress address)
    {
        if (GetEntry(address) is null) return null;
        var cell = AutoFilterCellAt(address);
        return cell.Value is { Kind: ValueKind.Text } text ? text.Text : cell.Shown;
    }

    /// <summary>What a cell records, its Entry and its own Cell Format.</summary>
    internal CellState RecordedAt(CellAddress address) => StateOf(address).Recorded;

    /// <summary>Whether a cell records any part of a Cell Format of its own.</summary>
    internal bool IsFormatted(CellAddress address) => _cells.TryGetValue(address, out var cell) && cell.IsFormatted;

    /// <summary>Whether a cell of <paramref name="range"/> holds a constant.</summary>
    internal bool HoldsConstant(CellRange range) => range.Cells().Any(address => GetEntry(address) is { IsFormula: false });

    /// <summary>Whether a cell of <paramref name="range"/> is of a Spill Range, or anchors an array of several.</summary>
    internal bool HoldsSpill(CellRange range) =>
        _cells.Values.Any(cell => (cell.SpilledFrom is not null || cell.Array is { } array && array.Rows * array.Columns > 1) && range.Contains(cell.Address));

    /// <summary>The blank rows below <paramref name="table"/> and the blank columns beside it, where <paramref name="touched"/> reaches the first of them.</summary>
    internal Workbook.TableRoom RoomBeside(HeldTable table, IReadOnlyList<CellRange> touched)
    {
        var (first, last) = (table.Range.First, table.Range.Last);
        bool Reaches(int top, int left, int right) =>
            touched.Any(r => r.First.Row <= top && r.Last.Row >= top && r.First.Column <= right && r.Last.Column >= left);
        var below = !table.Table.HasTotals && last.Row + 1 < RowCount && Reaches(last.Row + 1, first.Column, last.Column);
        var beside = table.Table.HasHeaders && last.Column + 1 < ColumnCount && Reaches(first.Row, last.Column + 1, last.Column + 1);
        if (!below && !beside) return default;
        var (row, column) = (RowCount, ColumnCount);
        foreach (var cell in _cells.Values)
        {
            if (cell.Entry is null && cell.Value is null) continue;
            var at = cell.Address;
            if (at.Row > last.Row && at.Column >= first.Column && at.Column <= last.Column) row = Math.Min(row, at.Row);
            if (at.Column > last.Column && at.Row >= first.Row && at.Row <= last.Row) column = Math.Min(column, at.Column);
        }
        return new Workbook.TableRoom(below ? row - last.Row - 1 : 0, beside ? column - last.Column - 1 : 0);
    }
}
