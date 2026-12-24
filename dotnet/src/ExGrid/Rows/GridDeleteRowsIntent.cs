namespace ExGrid.Rows;

/// <summary>
/// The user asked for rows to go (ADR-0858): Ctrl+Minus, or <i>Delete rows</i> on the Context Menu, over every row the
/// Selection touches. By position, as a clear's cells are, since rows off screen may be among them;
/// <see cref="InMemoryGridSource{TRow}.OwnRowsAt"/> reads them. Whether to ask the user first is the Consumer's.
/// </summary>
public sealed class GridDeleteRowsIntent
{
    internal GridDeleteRowsIntent(IReadOnlyList<RowRange> ranges, int rowSequenceVersion)
    {
        Ranges = ranges;
        RowSequenceVersion = rowSequenceVersion;
        Count = ranges.Sum(range => range.Count);
    }

    /// <summary>The rows, as neighbours, from the top, none named twice.</summary>
    public IReadOnlyList<RowRange> Ranges { get; }

    /// <summary>The order they are written in (ADR-0011).</summary>
    public int RowSequenceVersion { get; }

    /// <summary>How many rows are named.</summary>
    public int Count { get; }

    internal int? DeletedCount { get; private set; }

    /// <summary>Says the rows are deleted, before the handler completes. The grid puts the Focus on the row that took the
    /// first one's place and says how many went. A handler that deletes nothing, as where the user was asked and said no,
    /// does not call it.</summary>
    /// <param name="count">How many went, where that is not <see cref="Count"/>.</param>
    /// <exception cref="ArgumentOutOfRangeException">The count is below 1.</exception>
    public void Deleted(int? count = null)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(count ?? Count, 1, nameof(count));
        DeletedCount = count ?? Count;
    }
}
