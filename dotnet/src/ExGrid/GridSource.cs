namespace ExGrid;

/// <summary>
/// The bundled convenience layer on top of the push interface (ADR-0001). Both entry
/// points drive the push form internally; there is only one behavioural path.
/// </summary>
public static class GridSource
{
    /// <summary>Everything is in hand: the Window is the whole filtered-and-sorted
    /// result, and this is the reference implementation of what Filter and Sort
    /// <em>mean</em> (ADR-0023).</summary>
    public static InMemoryGridSource<TRow> From<TRow>(IReadOnlyList<TRow> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        return new InMemoryGridSource<TRow>(rows);
    }

    /// <summary>
    /// <see cref="From{TRow}(IReadOnlyList{TRow})"/> with rows the source puts after the result (ADR-0600, section 7):
    /// a totals row, say, computed from the rows the Filter and the Sorts in force leave, in their order, and asked
    /// again each time the result changes. They stand after the result whatever the Sort, so the grid's
    /// <c>PinnedTrailingRowCount</c> can hold them at the Viewport's bottom edge. They are rows of the result like any
    /// other: selected, copied and found, and counted in <see cref="IGridSource{TRow}.TotalCount"/>. They are not this
    /// source's rows: <see cref="InMemoryGridSource{TRow}.ReplaceRow"/> and a Replace All do not reach them, the value
    /// list does not offer their values, and a Row Mark is not kept for them. Each is an instance of its own, or it is
    /// refused by name.
    /// </summary>
    /// <param name="rows">The rows, in base order.</param>
    /// <param name="trailingRows">The rows to put after a result, from it; an empty list for none.</param>
    public static InMemoryGridSource<TRow> From<TRow>(IReadOnlyList<TRow> rows, Func<IReadOnlyList<TRow>, IReadOnlyList<TRow>> trailingRows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(trailingRows);
        return new InMemoryGridSource<TRow>(rows, trailingRows);
    }

    /// <summary>
    /// <see cref="From{TRow}(IReadOnlyList{TRow}, Func{TRow, object}, TimeProvider?)"/> with rows the source puts after
    /// the result, as <see cref="From{TRow}(IReadOnlyList{TRow}, Func{IReadOnlyList{TRow}, IReadOnlyList{TRow}})"/>
    /// puts them (ADR-0600, section 7). Under the Row Key each trailing row has a key of its own, which no row of the
    /// result has, or it is refused by name.
    /// </summary>
    /// <param name="rows">The rows, in base order.</param>
    /// <param name="rowKey">A row's Row Key, as for live data without trailing rows.</param>
    /// <param name="trailingRows">The rows to put after a result, from it; an empty list for none.</param>
    /// <param name="clock">The clock the changes are gathered on; null is <see cref="TimeProvider.System"/>.</param>
    public static InMemoryGridSource<TRow> From<TRow>(
        IReadOnlyList<TRow> rows, Func<TRow, object> rowKey, Func<IReadOnlyList<TRow>, IReadOnlyList<TRow>> trailingRows, TimeProvider? clock = null)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(rowKey);
        ArgumentNullException.ThrowIfNull(trailingRows);
        return new InMemoryGridSource<TRow>(rows, rowKey, clock ?? TimeProvider.System, trailingRows);
    }

    /// <summary>
    /// <see cref="From{TRow}(IReadOnlyList{TRow})"/> with the rows grouped (ADR-0710): the rows the Filter leaves are
    /// gathered by the values of the columns named, under group rows and before subtotal rows that you make, and
    /// <see cref="InMemoryGridSource{TRow}.Groups"/> says which groups are open. A closed group's rows are not in the
    /// Window or in <see cref="IGridSource{TRow}.TotalCount"/>, so a copy, a Find and a Replace All do not reach them; its
    /// figures, and <paramref name="trailingRows"/>, still count them. The group and subtotal rows are no more this source's
    /// rows than the trailing ones are, under the same rules. Tell the grid their roles with <c>RowKind</c>.
    /// </summary>
    /// <param name="rows">The rows, in base order.</param>
    /// <param name="grouping">What to group by, and the rows that stand for a group.</param>
    /// <param name="rowKey">A row's Row Key, for live data; null for none. The group rows have keys of their own.</param>
    /// <param name="trailingRows">The rows to put after a result, from every row the Filter leaves; null for none.</param>
    /// <param name="clock">The clock live changes are gathered on; null is <see cref="TimeProvider.System"/>.</param>
    public static InMemoryGridSource<TRow> From<TRow>(
        IReadOnlyList<TRow> rows, Rows.GridRowGrouping<TRow> grouping, Func<TRow, object>? rowKey = null,
        Func<IReadOnlyList<TRow>, IReadOnlyList<TRow>>? trailingRows = null, TimeProvider? clock = null)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(grouping);
        return rowKey is null
            ? new InMemoryGridSource<TRow>(rows, trailingRows, grouping)
            : new InMemoryGridSource<TRow>(rows, rowKey, clock ?? TimeProvider.System, trailingRows, grouping);
    }

    /// <summary>
    /// <see cref="From{TRow}(IReadOnlyList{TRow}, Func{TRow, object}, TimeProvider?)"/> shown as a tree (ADR-0861): each row
    /// names the row it stands under by Row Key, and the source's <see cref="InMemoryGridSource{TRow}.Tree"/> says which are
    /// open. The rows under a closed row are not in the Window or in <see cref="IGridSource{TRow}.TotalCount"/>, so a copy, a
    /// Find and a Replace All do not reach them; the figures of <see cref="Rows.GridRowTree{TRow}.ParentRow"/>, and
    /// <paramref name="trailingRows"/>, still count them.
    /// </summary>
    /// <param name="rows">The rows, in base order: siblings stand in it.</param>
    /// <param name="tree">How a row names its parent, and what a parent shows.</param>
    /// <param name="rowKey">A row's Row Key, which parents are named by.</param>
    /// <param name="trailingRows">The rows to put after a result, from every row the Filter leaves; null for none.</param>
    /// <param name="clock">The clock live changes are gathered on; null is <see cref="TimeProvider.System"/>.</param>
    public static InMemoryGridSource<TRow> From<TRow>(
        IReadOnlyList<TRow> rows, Rows.GridRowTree<TRow> tree, Func<TRow, object> rowKey,
        Func<IReadOnlyList<TRow>, IReadOnlyList<TRow>>? trailingRows = null, TimeProvider? clock = null)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(tree);
        ArgumentNullException.ThrowIfNull(rowKey);
        return new InMemoryGridSource<TRow>(rows, rowKey, clock ?? TimeProvider.System, trailingRows, tree: tree);
    }

    /// <summary>
    /// <see cref="From{TRow}(IReadOnlyList{TRow})"/> for live data (ADR-0141): the rows are named
    /// by <paramref name="rowKey"/>, and the source takes Change Batches and whole new lists,
    /// gathered on <paramref name="clock"/> and paired by key. It names its rows to the grid by the
    /// key and vouches that no Window holds a row twice (ADR-0140). Filter and Sort mean exactly
    /// what they mean without a key (ADR-0023).
    /// </summary>
    /// <param name="rows">The rows, in base order.</param>
    /// <param name="rowKey">A row's Row Key: equal for every version of the same row, and only for
    /// it, and never null. A key that repeats among <paramref name="rows"/>, or a null one, is
    /// refused by name.</param>
    /// <param name="clock">The clock the changes are gathered on and the change times read from. A
    /// source cannot see the host's services, so null is <see cref="TimeProvider.System"/>: a host
    /// that registers a <see cref="TimeProvider"/> for the grid passes the same one here, and a test
    /// passes its own.</param>
    public static InMemoryGridSource<TRow> From<TRow>(
        IReadOnlyList<TRow> rows, Func<TRow, object> rowKey, TimeProvider? clock = null)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(rowKey);
        return new InMemoryGridSource<TRow>(rows, rowKey, clock ?? TimeProvider.System);
    }

    /// <summary>
    /// The result lives somewhere else: the source asks <paramref name="fetch"/> for one
    /// range at a time and holds the answer as the Window (ADR-0025). It fetches the
    /// first page itself, coalesces requests while scrolling, cancels what a newer
    /// question supersedes and discards an answer that arrives after it.
    /// <para>Under live data, a write is made on the rows the grid holds: the source has
    /// nothing it could put out before the write without asking the server, and whether the
    /// server's data moved under the write is the Consumer's server's to judge (ADR-0141/0142,
    /// LV-16).</para>
    /// </summary>
    /// <param name="fetch">Answers a <see cref="GridQuery"/> with a <see cref="GridPage{TRow}"/>.
    /// Its Filter and Sort semantics are expected to match <see cref="From{TRow}(IReadOnlyList{TRow})"/> (ADR-0023).</param>
    /// <param name="readAheadRows">Rows fetched either side of what the grid asked for, so
    /// ordinary scrolling does not ask again immediately. Read-ahead is a judgement about
    /// the Consumer's data, which is why it is a number here and not a guess in the grid
    /// (ADR-0001).</param>
    /// <param name="distinctValues">Answers the filter panel's value list (ADR-0009):
    /// a DISTINCT of one column with the handed Filter — the other columns' conditions,
    /// this one's already removed — applied. Null degrades every value list to
    /// TooMany, which is condition mode.</param>
    /// <param name="marks">What the source needs from the Consumer to keep Row Marks — a
    /// row's key, and the server's answers about snapshots and counts (ADR-0043). Null
    /// keeps none, and a Mark Column bound to this source is refused by name.</param>
    /// <param name="find">Answers a Find step (ADR-0055) against the result the handed Filter
    /// and Sorts produce — the ones in force — with the next matching position, as
    /// <see cref="Finding.GridFind.Step{TRow}"/> would over that result. Null reports that
    /// this source cannot search, and Ctrl+F is refused.</param>
    /// <param name="summarize">Answers a Selection Summary (ADR-0130) against the result the handed
    /// Filter and Sorts produce, as <see cref="Summarizing.GridSummary.Of{TRow}"/> would over that
    /// result — typically SQL on a server — or declines with a reason. Null reports that this source
    /// cannot summarise, and no figure is shown.</param>
    /// <param name="rowKey">A row's Row Key, for live data (ADR-0141): with one, the source can be
    /// told that the data moved on (<see cref="FetchingGridSource{TRow}.NotifyChanged()"/>), pairs each
    /// answer's rows with the painted ones by it, marks the cells that changed, and refuses an answer
    /// that repeats a key. The Row Mark adapter's key is one (ADR-0140), and serves when this is
    /// left out; both given must be the same delegate. Null with no adapter takes no live data.</param>
    /// <param name="clock">The clock the notices are gathered on and the change times read from.
    /// A source cannot see the host's services, so null is <see cref="TimeProvider.System"/>: a host
    /// that registers a <see cref="TimeProvider"/> for the grid passes the same one here, and a test
    /// passes its own.</param>
    /// <param name="findAll">Answers a page of a Find All (ADR-0470) against the result the handed Filter and Sorts
    /// produce, with the exact count, as <see cref="Finding.GridFindAll.Matches{TRow}"/> would over that result. Given
    /// only beside <paramref name="find"/>; null reports that this source lists nothing, and the find panel offers no
    /// Find All.</param>
    public static FetchingGridSource<TRow> Fetch<TRow>(
        Func<GridQuery, CancellationToken, ValueTask<GridPage<TRow>>> fetch,
        int readAheadRows = 60,
        Func<string, GridFilter?, CancellationToken, Task<Chrome.DistinctValues>>? distinctValues = null,
        Rows.RowMarkAdapter<TRow>? marks = null,
        Func<Finding.GridFindRequest, GridFilter?, IReadOnlyList<SortSpec>, CancellationToken, Task<Finding.GridFindResult>>? find = null,
        Func<Summarizing.GridSummaryRequest, GridFilter?, IReadOnlyList<SortSpec>, CancellationToken, Task<Summarizing.GridSummaryResult>>? summarize = null,
        Func<TRow, object>? rowKey = null,
        TimeProvider? clock = null,
        Func<Finding.GridFindAllRequest, GridFilter?, IReadOnlyList<SortSpec>, CancellationToken, Task<Finding.GridFindAllPage>>? findAll = null)
        => new(fetch, readAheadRows, distinctValues, marks, find, summarize, rowKey, clock, findAll);
}
