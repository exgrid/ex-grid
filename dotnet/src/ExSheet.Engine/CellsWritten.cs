namespace ExSheet.Engine;

/// <summary>
/// How many cells an edit given ranges, not the cells themselves, may write (ADR-0050 item 10's note of 2026-12-26). Such
/// an edit is as easily asked for over a whole Sheet as over two cells, and costs an Entry a cell.
/// </summary>
internal static class CellsWritten
{
    /// <summary>The most cells one such edit writes: as many as one whole column holds.</summary>
    public const int Most = Sheet.RowCount;

    /// <summary>Whether <paramref name="ranges"/> hold more cells than one edit writes, a cell several of them hold counted once.</summary>
    public static bool AreTooMany(IReadOnlyList<CellRange> ranges)
    {
        if (ranges.Sum(range => range.CellCount) <= Most) return false;
        // Some may be the same cells: counted band by band, a band being rows between which no range begins or ends.
        int[] edges = [.. ranges.SelectMany(range => new[] { range.First.Row, range.Last.Row + 1 }).Distinct().Order()];
        var entering = new Queue<CellRange>(ranges.OrderBy(range => range.First.Row));
        List<CellRange> across = [];
        var count = 0L;
        for (var i = 0; i + 1 < edges.Length; i++)
        {
            var row = edges[i];
            across.RemoveAll(range => range.Last.Row < row);
            while (entering.TryPeek(out var next) && next.First.Row == row) across.Add(entering.Dequeue());
            count += (long)ColumnsOf(across) * (edges[i + 1] - row);
            if (count > Most) return true;
        }
        return false;
    }

    /// <summary>The refusal of <paramref name="doing"/> it, such as <c>Pasting over</c>, to <paramref name="ranges"/>, where they hold more cells than one edit writes.</summary>
    public static SheetRefusal? Refusal(string doing, IReadOnlyList<CellRange> ranges) =>
        AreTooMany(ranges) ? Refusal($"{doing} {(ranges.Count == 1 ? ranges[0].ToString() : $"{ranges.Count} ranges")}") : null;

    /// <summary>The refusal of an edit that would write more cells than one writes, <paramref name="what"/> saying which.</summary>
    public static SheetRefusal Refusal(string what) =>
        new(SheetRefusalReason.TooManyCells, $"{what} would write more than {Most} cells, the most one edit writes.");

    // How many columns any of the ranges holds.
    private static int ColumnsOf(List<CellRange> ranges)
    {
        var (count, last) = (0, -1);
        foreach (var range in ranges.OrderBy(range => range.First.Column))
        {
            if (range.Last.Column <= last) continue;
            count += range.Last.Column - Math.Max(range.First.Column - 1, last);
            last = range.Last.Column;
        }
        return count;
    }
}
