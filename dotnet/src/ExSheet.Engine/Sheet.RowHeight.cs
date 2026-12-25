using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

public sealed partial class Sheet
{
    /// <summary>
    /// The heights set by hand on the Sheet's rows, in points (<c>CONTEXT.md</c>, Row Height; ADR-0873): a row in none is
    /// automatic, as tall as what it shows, which the component that paints it works out. <see cref="SheetEdit.SetRowHeight"/>
    /// changes them, and the Sheet Document records them.
    /// </summary>
    public SheetRowHeights RowHeights { get; private set; } = SheetRowHeights.None;

    /// <summary>The cell's Text Placement, as it takes effect: cell over row over column (ADR-0873).</summary>
    public TextPlacement GetTextPlacement(CellAddress address) =>
        (_cells.TryGetValue(address, out var cell) ? cell.Placement : null)
        ?? _rowFormats.GetValueOrDefault(address.Row).Placement
        ?? _columnFormats.GetValueOrDefault(address.Column).Placement
        ?? TextPlacement.Default;

    /// <summary>
    /// The cells that wrap and hold text, with the text each shows, in no particular order (ADR-0873): what an automatic row
    /// is as tall as. With <paramref name="rows"/>, only those of the rows it holds.
    /// </summary>
    public IEnumerable<KeyValuePair<CellAddress, string>> WrappedTexts(IReadOnlySet<int>? rows = null)
    {
        foreach (var cell in _cells.Values)
        {
            if (rows?.Contains(cell.Address.Row) == false || cell.Value is not { Kind: ValueKind.Text } || !GetTextPlacement(cell.Address).Wrap) continue;
            if (GetDisplay(cell.Address).Text is { Length: > 0 } text) yield return new(cell.Address, text);
        }
    }

    /// <summary>
    /// The largest size of a Font on each row that has one larger than the Normal Font's, in points (ADR-0875): the row's own
    /// record, whether or not it holds anything, and each cell it holds. A size a whole column records counts on the rows that
    /// hold something in it. With <paramref name="rows"/>, only the rows it holds.
    /// </summary>
    public IReadOnlyDictionary<int, double> LargestFontSizes(IReadOnlySet<int>? rows = null)
    {
        var largest = new Dictionary<int, double>();
        foreach (var (row, level) in _rowFormats) Take(row, level.Font?.Size);
        // A cell without a Font of its own has its row's, counted above, or its column's.
        var columnHasSize = _columnFormats.Values.Any(level => level.Font?.Size is not null);
        foreach (var cell in _cells.Values)
        {
            if (cell.Font is not null || columnHasSize) Take(cell.Address.Row, (cell.Font ?? GetFont(cell.Address)).Size);
        }
        return largest;

        void Take(int row, double? size)
        {
            if (rows?.Contains(row) != false && size is { } points && points > (largest.TryGetValue(row, out var before) ? before : Workbook.NormalFont.Size)) largest[row] = points;
        }
    }

    /// <summary>Sets the height of every row <paramref name="rows"/> spans, in points; <see langword="null"/> makes them automatic again.</summary>
    internal SheetChange SetRowHeight(CellRange rows, double? height) => PutRowHeights(RowHeights.Set(rows.First.Row, rows.Last.Row, height));

    /// <summary>Puts every row's height to <paramref name="heights"/>, and says whether that changed one.</summary>
    internal SheetChange PutRowHeights(SheetRowHeights heights)
    {
        if (RowHeights.Equals(heights)) return SheetChange.None;
        RowHeights = heights;
        return SheetChange.RowsResized;
    }

    /// <summary>The heights after an insertion or deletion of rows, as the columns' widths go with theirs (ADR-0046).</summary>
    private SheetRowHeights HeightsAfter(StructuralEdit edit, bool formatInserted) =>
        edit.Axis != SheetAxis.Rows ? RowHeights
        : edit.IsInsert ? RowHeights.Inserted(edit.Start, edit.Count, formatInserted).Within(RowCount - 1)
        : RowHeights.Deleted(edit.Start, edit.Count);
}
