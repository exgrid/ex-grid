namespace ExGrid;

/// <summary>
/// One answer to a <see cref="GridQuery"/>: the rows, the position they start at, and
/// how many rows the whole filtered result holds (ADR-0001). The position is part of the
/// answer rather than assumed from the question, because a server is free to answer with
/// less than it was asked for — a shrinking result, a clamp at the end — and every offset
/// on screen depends on knowing which positions these rows hold.
///
/// <para>A page that contradicts itself is refused here, at the one construction site: a
/// slice claiming rows past its own total would be painted at a position nothing else
/// agrees with, and the grid would be quietly showing the wrong rows under the right
/// scrollbar.</para>
/// </summary>
public sealed record GridPage<TRow>
{
    /// <summary>An answer of <paramref name="rows"/> starting at position
    /// <paramref name="start"/> of a filtered result <paramref name="totalCount"/> rows
    /// long. Refused when the rows run past that total.</summary>
    public GridPage(IReadOnlyList<TRow> rows, int start, int totalCount)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentOutOfRangeException.ThrowIfNegative(start);
        ArgumentOutOfRangeException.ThrowIfNegative(totalCount);
        if (start + rows.Count > totalCount)
        {
            throw new ArgumentOutOfRangeException(nameof(rows), rows.Count,
                $"A page of {rows.Count} rows at {start} claims rows up to {start + rows.Count - 1}, " +
                $"past a TotalCount of {totalCount}.");
        }

        Rows = rows;
        Start = start;
        TotalCount = totalCount;
    }

    /// <summary>The rows of the answer, in the query's order — possibly fewer than were
    /// asked for (ADR-0025).</summary>
    public IReadOnlyList<TRow> Rows { get; }

    /// <summary>The position of <see cref="Rows"/>[0] in the whole filtered result.</summary>
    public int Start { get; }

    /// <summary>Rows after filtering — what the scrollbar and the pager are made of.</summary>
    public int TotalCount { get; }

    /// <summary>
    /// The server's order token, or null for none (ADR-0141): a value that names the order of the
    /// <em>whole</em> result under this Query, and changes whenever a row anywhere in it was added,
    /// removed or moved — a trade cancelled after the Window included. <c>GridSource.Fetch</c>
    /// moves the Row Sequence Version when an answer's token differs from the previous answer's,
    /// which drops a Selection whose positions would now name other rows (ADR-0011). Only the
    /// server can say this: the rows of a Window cannot show that a row beyond them went. A server
    /// that sends none is taken to have moved the order with every change of data it is told of.
    /// Compared ordinally; what it is made of is the server's own.
    /// </summary>
    public string? OrderToken { get; init; }

    /// <summary>
    /// The heights of the rows that are not the grid's row height, by position in the <em>whole</em> filtered result, the
    /// rows of other pages among them (ADR-0870): only the server knows them, and the grid places every row by them. A page
    /// that leaves them null stands by the ones held while the order and the total stand; a page that moves either names
    /// them again, or every row is at the grid's height. A height named for a row past the total is refused.
    /// </summary>
    public RowHeights? RowHeights
    {
        get => _rowHeights;
        init => _rowHeights = value is null || value.End <= TotalCount ? value : throw new ArgumentOutOfRangeException(nameof(value), value.End,
            $"A page names a height for row {value.End - 1}, past a TotalCount of {TotalCount} (ADR-0870).");
    }

    private readonly RowHeights? _rowHeights;

    /// <summary>
    /// The rows a Row Panel is open under, each with its panel's height, by position in the <em>whole</em> filtered result
    /// (ADR-0876). A page that leaves them null stands by the ones held while the order and the total stand, as it does by
    /// <see cref="RowHeights"/>; one with every panel closed names <see cref="global::ExGrid.RowHeights.None"/>. One named for a row past
    /// the total is refused.
    /// </summary>
    public RowHeights? RowPanelHeights
    {
        get => _rowPanelHeights;
        init => _rowPanelHeights = value is null || value.End <= TotalCount ? value : throw new ArgumentOutOfRangeException(nameof(value), value.End,
            $"A page names a Row Panel under row {value.End - 1}, past a TotalCount of {TotalCount} (ADR-0876).");
    }

    private readonly RowHeights? _rowPanelHeights;

    /// <summary>The empty answer: a query that matched nothing.</summary>
    public static GridPage<TRow> Empty { get; } = new([], 0, 0);
}
