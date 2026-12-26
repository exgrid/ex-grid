namespace ExGrid.Selection;

/// <summary>
/// The Selection as the grid reports it: a list of rectangles in position space, one Focus — Excel's active cell,
/// which typing enters and the Name Box names — and the range that holds it
/// (ADR-0011 / 0012 / 0052). Immutable. The gestures and keys that make one are the Script Core's
/// (ADR-0350); a Consumer reads a Selection, and places one through the grid's
/// <c>PlaceSelectionAsync</c> (ADR-0201).
///
/// <para>Extending a range moves its <see cref="Extent"/>, the end opposite the Focus; the
/// Focus stays where it is (ADR-0052). The Extent follows
/// from where the Focus stands in its range: on each axis, the edge opposite the Focus's edge, or,
/// where the Focus is on neither edge — Enter or Tab walked it inside — the Focus's own row
/// or column, and an extension along that axis changes nothing, as in Excel.</para>
///
/// <para>Which range holds the Focus is <em>stored</em>, never re-derived from geometry:
/// ranges can overlap, and inferring membership from coordinates picks an arbitrary one of
/// them. The Focus is always inside the range it names (ADR-0052 withdrew ADR-0012's
/// detached state).</para>
///
/// <para>It names positions, so it says nothing once the order of the rows or the visible columns changes: the
/// grid drops it when the Row Sequence Version or the visible-column set does (ADR-0011).</para>
/// </summary>
public sealed record GridSelection
{
    /// <summary>Nothing selected: no range, and no Focus or Extent. What is left
    /// when the Row Sequence Version or the visible-column set changes (ADR-0011).</summary>
    public static GridSelection Empty { get; } = new([], default, focusRangeIndex: 0);

    /// <summary>
    /// A Selection the Script Core made and reported (ADR-0350 section 7), read back by an adapter over it, as
    /// Blazor's ExGrid and ExPivot over the Script Core read theirs (ADR-0201's note of 2026-10-27): its ranges in
    /// the order they were made, its Focus, and which range holds the Focus. No range is empty for a
    /// Selection that is none. It places nothing on a grid: a Consumer places a Selection through the grid's
    /// <c>PlaceSelectionAsync</c>.
    /// </summary>
    /// <param name="ranges">The ranges, in the order they were made; none for <see cref="Empty"/>.</param>
    /// <param name="focus">The Focus.</param>
    /// <param name="focusRangeIndex">Which of <paramref name="ranges"/> holds the Focus.</param>
    /// <exception cref="ArgumentException">A range covers no cell, or the range named does not hold the Focus.</exception>
    public static GridSelection Reported(IReadOnlyList<SelectionRange> ranges, CellPosition focus, int focusRangeIndex)
    {
        ArgumentNullException.ThrowIfNull(ranges);
        if (ranges.Count == 0)
            return Empty;
        if (ranges.Any(range => range.RowCount < 1 || range.ColumnCount < 1))
            throw new ArgumentException("A reported range covers at least one cell (ADR-0011).", nameof(ranges));
        if (focusRangeIndex < 0 || focusRangeIndex >= ranges.Count || !ranges[focusRangeIndex].Contains(focus))
            throw new ArgumentException("The Focus range index names the range that holds the Focus (ADR-0052).", nameof(focusRangeIndex));
        return new([.. ranges], focus, focusRangeIndex);
    }

    private readonly CellPosition _focus;

    /// <summary>Index of the range holding the Focus. Meaningless on Empty.</summary>
    private readonly int _focusRangeIndex;

    private GridSelection(SelectionRange[] ranges, CellPosition focus, int focusRangeIndex)
    {
        // Stored behind a read-only wrapper so no caller can cast Ranges back to the
        // array and mutate a rectangle in place (the FilterOperators pattern).
        Ranges = Array.AsReadOnly(ranges);
        _focus = focus;
        _focusRangeIndex = focusRangeIndex;
    }

    /// <summary>
    /// The rectangles in creation order — which is also the Enter/Tab cycling order
    /// (ADR-0012) and the one-overlay-per-range painting order (ADR-0008). A take-out puts a
    /// range's fragments where the range stood, bottom to top, which is the order Excel's
    /// <c>Selection.Address</c> lists them in (ADR-0052, "What the third run settled").
    /// </summary>
    public IReadOnlyList<SelectionRange> Ranges { get; }

    /// <summary>Whether nothing is selected. <see cref="Focus"/>, <see cref="Extent"/> and
    /// <see cref="FocusRange"/> throw then.</summary>
    public bool IsEmpty => Ranges.Count == 0;

    /// <summary>
    /// Excel's active cell (ADR-0052): the one cell typing enters, the Cell Editor opens on,
    /// the Name Box names and <c>aria-activedescendant</c> points at. It stays where it is
    /// while a range is extended — that end is the <see cref="Extent"/> — and Enter / Tab
    /// cycling moves it inside the Selection without changing the Selection. Always inside
    /// <see cref="FocusRange"/>.
    /// </summary>
    public CellPosition Focus => IsEmpty
        ? throw new InvalidOperationException("An empty Selection has no Focus; read IsEmpty first (ADR-0012).")
        : _focus;

    /// <summary>
    /// The end of <see cref="FocusRange"/> that moves when it is extended — by Shift+arrow,
    /// Shift+click, Ctrl+Shift+arrow or a drag — and that the holder keeps in view while
    /// extending (ADR-0052). On each axis it is the edge opposite the Focus; where the Focus
    /// is on neither edge of that axis it is the Focus's own row or column, and an
    /// extension along that axis changes nothing.
    /// </summary>
    public CellPosition Extent => IsEmpty
        ? throw new InvalidOperationException("An empty Selection has no Extent; read IsEmpty first (ADR-0052).")
        : ExtentOf(Ranges[_focusRangeIndex], _focus);

    /// <summary>The range holding the <see cref="Focus"/> — the one an extension, Ctrl+Space,
    /// Shift+Space and Ctrl+. act on (ADR-0052).</summary>
    public SelectionRange FocusRange => IsEmpty
        ? throw new InvalidOperationException("An empty Selection has no Focus range; read IsEmpty first (ADR-0052).")
        : Ranges[_focusRangeIndex];

    /// <summary>
    /// The selected-cell count for the status display — the sum of rectangle areas, so it
    /// needs no data (ADR-0014). Overlapping ranges double-count, as Excel's status bar
    /// does.
    /// </summary>
    public long CellCount
    {
        get
        {
            long sum = 0;
            foreach (var range in Ranges)
                sum += range.CellCount;
            return sum;
        }
    }

    /// <summary>Whether the cell lies in any range.</summary>
    public bool Contains(CellPosition cell)
    {
        foreach (var range in Ranges)
            if (range.Contains(cell))
                return true;
        return false;
    }

    /// <summary>Whether every cell of <paramref name="column"/> is selected, whichever ranges hold
    /// them — the column is wholly selected, and a Ctrl+click on its Heading takes it out
    /// (ADR-0050, item 1).</summary>
    public bool CoversColumn(int column, GridExtent extent)
        => CoversLine(extent.RowCount, range => range.LeftColumn <= column && column <= range.RightColumn,
            range => (range.TopRow, range.BottomRow));

    /// <summary>Whether every cell of <paramref name="row"/> is selected, whichever ranges hold
    /// them (ADR-0050, item 1).</summary>
    public bool CoversRow(int row, GridExtent extent)
        => CoversLine(extent.ColumnCount, range => range.TopRow <= row && row <= range.BottomRow,
            range => (range.LeftColumn, range.RightColumn));

    /// <summary>Whether the ranges <paramref name="crossing"/> the line cover every position of
    /// it, <paramref name="length"/> long, between them.</summary>
    private bool CoversLine(int length, Func<SelectionRange, bool> crossing, Func<SelectionRange, (int First, int Last)> span)
    {
        if (IsEmpty || length <= 0)
            return false;
        var spans = new List<(int First, int Last)>();
        foreach (var range in Ranges)
        {
            if (crossing(range))
                spans.Add(span(range));
        }
        spans.Sort();
        var covered = 0;
        foreach (var (first, last) in spans)
        {
            if (first > covered)
                return false;
            covered = Math.Max(covered, last + 1);
        }
        return covered >= length;
    }

    /// <summary>
    /// The columns covered by a range that spans every row, ascending, each once — what
    /// resizing several whole columns at once acts on (ADR-0016, 2026-09-25). A range
    /// short of any row selects cells, not columns, and contributes nothing.
    /// </summary>
    public IReadOnlyList<int> WholeColumns(GridExtent extent)
    {
        // A grid with no rows or no columns has nothing to select.
        if (IsEmpty || extent.RowCount <= 0 || extent.ColumnCount <= 0)
            return [];
        var columns = new SortedSet<int>();
        foreach (var range in Ranges)
        {
            if (!range.SpansEveryRow(extent))
                continue;
            for (var c = range.LeftColumn; c <= range.RightColumn; c++)
                columns.Add(c);
        }
        return [.. columns];
    }

    /// <summary>Structural equality: the same ranges in the same order, and the Focus on the same cell of the same
    /// range — what a ShouldRender-style "did the selection change" comparison needs (ADR-0003).</summary>
    public bool Equals(GridSelection? other)
    {
        if (other is null)
            return false;
        if (ReferenceEquals(this, other))
            return true;
        if (Ranges.Count != other.Ranges.Count)
            return false;
        for (var i = 0; i < Ranges.Count; i++)
        {
            if (Ranges[i] != other.Ranges[i])
                return false;
        }
        return IsEmpty || (_focus == other._focus && _focusRangeIndex == other._focusRangeIndex);
    }

    /// <summary>Consistent with <see cref="Equals(GridSelection)"/>: the ranges, and the
    /// Focus and its range when not empty.</summary>
    public override int GetHashCode()
    {
        var hash = new HashCode();
        foreach (var range in Ranges)
            hash.Add(range);
        if (!IsEmpty)
        {
            hash.Add(_focus);
            hash.Add(_focusRangeIndex);
        }
        return hash.ToHashCode();
    }

    /// <summary>
    /// The Extent of <paramref name="range"/> for a Focus inside it (ADR-0052): on each axis
    /// the edge opposite the Focus's edge, the Focus's own coordinate where the range is one
    /// cell deep, and also where the Focus is on neither edge — the axis on which an
    /// extension changes nothing.
    /// </summary>
    private static CellPosition ExtentOf(SelectionRange range, CellPosition focus) => new(
        focus.Row == range.TopRow ? range.BottomRow : focus.Row == range.BottomRow ? range.TopRow : focus.Row,
        focus.Column == range.LeftColumn ? range.RightColumn : focus.Column == range.RightColumn ? range.LeftColumn : focus.Column);
}
