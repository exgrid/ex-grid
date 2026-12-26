namespace ExSheet.Engine;

public sealed partial class Sheet
{
    /// <summary>How many cells a range may hold and still be asked one by one whether each is Locked; a larger one is read from the levels (ADR-0650).</summary>
    private const long DirectlyAskedCells = 4096;

    /// <summary>
    /// Whether the Sheet is protected (<c>CONTEXT.md</c>; ADR-0650): a Protected Sheet refuses a write that
    /// covers a Locked cell, and every change to a Cell Format, a column's width and its rows and columns.
    /// <see cref="Workbook.Protect"/> and <see cref="Workbook.Unprotect"/> switch it, and the Sheet Document
    /// records it.
    /// </summary>
    public bool IsProtected { get; private set; }

    /// <summary>Switches protection; whether that changed anything. The Workbook reports it.</summary>
    internal bool SetProtected(bool on)
    {
        if (IsProtected == on) return false;
        IsProtected = on;
        return true;
    }

    /// <summary>
    /// Whether the cell is Locked, as it takes effect: cell over row over column, and Locked where no level
    /// records it, as in Excel (ADR-0650). It changes nothing while the Sheet is not protected.
    /// </summary>
    public bool GetLocked(CellAddress address) =>
        (_cells.TryGetValue(address, out var cell) ? cell.Locked : null)
        ?? _rowFormats.GetValueOrDefault(address.Row).Locked
        ?? _columnFormats.GetValueOrDefault(address.Column).Locked
        ?? true;

    /// <summary>Locked as the whole row records it, or <see langword="null"/> when it records none (ADR-0650).</summary>
    /// <exception cref="ArgumentOutOfRangeException">The Sheet has no such row.</exception>
    public bool? GetRowLocked(int row)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(row);
        ArgumentOutOfRangeException.ThrowIfGreaterThanOrEqual(row, RowCount);
        return _rowFormats.GetValueOrDefault(row).Locked;
    }

    /// <summary>Locked as the whole column records it, or <see langword="null"/> when it records none (ADR-0650).</summary>
    /// <exception cref="ArgumentOutOfRangeException">The Sheet has no such column.</exception>
    public bool? GetColumnLocked(int column)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(column);
        ArgumentOutOfRangeException.ThrowIfGreaterThanOrEqual(column, ColumnCount);
        return _columnFormats.GetValueOrDefault(column).Locked;
    }

    /// <summary>
    /// The first Locked cell <paramref name="range"/> covers, in reading order, or <see langword="null"/>
    /// where it covers none (ADR-0650): what a Protected Sheet refuses a write for. The answer is the same
    /// whether or not the Sheet is protected. Whole columns and whole rows are read from the levels and
    /// never cell by cell: every row that records nothing of its own, and holds no cell that does, is
    /// Locked where its columns are.
    /// </summary>
    public CellAddress? FirstLockedIn(CellRange range)
    {
        var first = range.First;
        var last = range.Last;
        if ((long)(last.Row - first.Row + 1) * (last.Column - first.Column + 1) <= DirectlyAskedCells)
        {
            for (var row = first.Row; row <= last.Row; row++)
            {
                for (var column = first.Column; column <= last.Column; column++)
                {
                    var address = new CellAddress(row, column);
                    if (GetLocked(address)) return address;
                }
            }
            return null;
        }
        // The columns Locked at their own level, or by no level: where a row that records nothing is Locked.
        var lockedColumns = new List<int>();
        for (var column = first.Column; column <= last.Column; column++)
        {
            if (_columnFormats.GetValueOrDefault(column).Locked != false) lockedColumns.Add(column);
        }
        // The rows that may differ from that: one recording Locked at its level, or holding a cell that records it.
        var cellsByRow = new Dictionary<int, SortedDictionary<int, bool>>();
        foreach (var cell in _cells.Values)
        {
            if (cell.Locked is not { } locked || !range.Contains(cell.Address)) continue;
            if (!cellsByRow.TryGetValue(cell.Address.Row, out var held)) cellsByRow[cell.Address.Row] = held = [];
            held[cell.Address.Column] = locked;
        }
        var rows = new SortedSet<int>(cellsByRow.Keys);
        foreach (var (row, level) in _rowFormats)
        {
            if (level.Locked is not null && row >= first.Row && row <= last.Row) rows.Add(row);
        }
        // The first row that records nothing of its own: Locked in the first Locked column, if there is one.
        int? plain = null;
        if (lockedColumns.Count > 0)
        {
            var row = first.Row;
            foreach (var own in rows)
            {
                if (own != row) break;
                row++;
            }
            if (row <= last.Row) plain = row;
        }
        foreach (var row in rows)
        {
            if (plain is { } before && row > before) break;
            if (FirstLockedColumn(row, first.Column, last.Column, lockedColumns, cellsByRow.GetValueOrDefault(row)) is { } column) return new CellAddress(row, column);
        }
        return plain is { } found ? new CellAddress(found, lockedColumns[0]) : null;
    }

    /// <summary>The first Locked column of a row that records Locked itself, or holds cells that do (<paramref name="cells"/>, by column).</summary>
    private int? FirstLockedColumn(int row, int firstColumn, int lastColumn, List<int> lockedColumns, SortedDictionary<int, bool>? cells)
    {
        bool Unlocked(int column) => cells is not null && cells.TryGetValue(column, out var locked) && !locked;
        var level = _rowFormats.GetValueOrDefault(row).Locked;
        if (level == true)
        {
            // Every cell of the row, but one that records itself unlocked: at most one step per such cell.
            for (var column = firstColumn; column <= lastColumn; column++)
            {
                if (!Unlocked(column)) return column;
            }
            return null;
        }
        int? found = null;
        if (level is null)
        {
            // The row takes its columns': the first Locked column no cell of the row unlocks.
            foreach (var column in lockedColumns)
            {
                if (Unlocked(column)) continue;
                found = column;
                break;
            }
        }
        if (cells is not null)
        {
            foreach (var (column, locked) in cells)
            {
                if (locked && (found is null || column < found)) found = column;
            }
        }
        return found;
    }

    /// <summary>The refusal of a write that covers a Locked cell of this Protected Sheet, range by range, or <see langword="null"/> where it covers none (ADR-0650).</summary>
    internal SheetRefusal? LockedRefusal(IEnumerable<CellRange> ranges)
    {
        foreach (var range in ranges)
        {
            if (FirstLockedIn(range) is { } cell) return LockedCellRefusal(cell);
        }
        return null;
    }

    /// <summary>The refusal of a write that names Locked cells of this Protected Sheet, for the first of them as given.</summary>
    internal SheetRefusal? LockedRefusalOf(IEnumerable<CellAddress> cells)
    {
        foreach (var cell in cells)
        {
            if (GetLocked(cell)) return LockedCellRefusal(cell);
        }
        return null;
    }

    private SheetRefusal LockedCellRefusal(CellAddress cell) =>
        new(SheetRefusalReason.CellLocked, $"Nothing was changed: {cell} is locked, and {Name} is protected.") { Cell = cell };

    /// <summary>The refusal of a change to a format, a width, or the rows and columns of this Protected Sheet (ADR-0650).</summary>
    internal SheetRefusal ProtectedRefusal() =>
        new(SheetRefusalReason.SheetProtected, $"Nothing was changed: {Name} is protected, so its formats and rules, its notes and comments, its column widths, its row heights and its rows and columns stay as they are.");

    /// <summary>Clears every Entry inside <paramref name="ranges"/>, formats left as they are, as Excel's Delete leaves them (ADR-0054, ADR-0650).</summary>
    internal SheetChange ClearEntries(IReadOnlyList<CellRange> ranges) =>
        SetEntries(EntriesIn(ranges).Select(address => new KeyValuePair<CellAddress, Entry?>(address, null)));

    /// <summary>The cells inside <paramref name="ranges"/> that hold an Entry, each once, in address order.</summary>
    internal List<CellAddress> EntriesIn(IReadOnlyList<CellRange> ranges) =>
        [.. EntryAddresses.Where(address => ranges.Any(range => range.Contains(address))).Order()];
}
