using ExGrid.Data;

namespace ExGrid.Rows;

/// <summary>What a Filter keeps of a tree beside the rows that match and the parents over them (ADR-0861).</summary>
public enum GridTreeFilter
{
    /// <summary>Nothing: every row shown matches, or stands over one that does.</summary>
    Parents,

    /// <summary>Every row under a match, whether it matches or not.</summary>
    Branches,
}

/// <summary>Which rows a parent's figure is over (ADR-0861).</summary>
public enum GridTreeRows
{
    /// <summary>The rows under it that have no children in the data: an amount is entered on them, and a parent only adds
    /// up.</summary>
    Leaves,

    /// <summary>The parent itself and every row under it: a person who manages others has a salary of their own.</summary>
    All,
}

/// <summary>One row of a tree and what stands under it (ADR-0861): what <see cref="GridRowTree{TRow}.ParentRow"/> makes a
/// parent's figures from.</summary>
public sealed class GridTreeNode<TRow>
{
    private readonly Lazy<(IReadOnlyList<TRow> Rows, IReadOnlyList<TRow> Leaves)> _under;

    internal GridTreeNode(TRow row, int depth, bool isOpen, Func<(IReadOnlyList<TRow> Rows, IReadOnlyList<TRow> Leaves)> under)
    {
        Row = row;
        Depth = depth;
        IsOpen = isOpen;
        // Made when first read: a chain of parents would otherwise hold every row once for each row over it.
        _under = new(under);
    }

    /// <summary>The row as the source holds it, without what <see cref="GridRowTree{TRow}.ParentRow"/> put in its place: what an
    /// edit is built on.</summary>
    public TRow Row { get; }

    /// <summary>How many rows it stands under: 0 for an outermost one.</summary>
    public int Depth { get; }

    /// <summary>Whether the rows under it are shown.</summary>
    public bool IsOpen { get; }

    /// <summary>The row and every row under it at any depth that the Filter left, in the source's order from parent to child,
    /// whether they are shown or not. A row shown only because one under it matched is not among them.</summary>
    public IReadOnlyList<TRow> Rows => _under.Value.Rows;

    /// <summary>Those of <see cref="Rows"/> that have no children in the data.</summary>
    public IReadOnlyList<TRow> Leaves => _under.Value.Leaves;

    /// <summary>An Aggregation of a value by the family's one definition (ADR-0130), so a parent's figure and the status bar
    /// cannot disagree. The answer is a number, nothing at all, or an error, and says which.</summary>
    /// <param name="aggregation">Which of the eleven.</param>
    /// <param name="value">Reads a row's value: a number, or null for a Blank; anything else is counted and is never a
    /// number.</param>
    /// <param name="over">Which rows: those with no children, or the parent and every row under it.</param>
    public AggregateResult Aggregate(Aggregation aggregation, Func<TRow, object?> value, GridTreeRows over = GridTreeRows.Leaves)
    {
        ArgumentNullException.ThrowIfNull(value);
        var accumulator = new AggregateAccumulator();
        foreach (var row in over switch
        {
            GridTreeRows.Leaves => Leaves,
            GridTreeRows.All => Rows,
            _ => throw new ArgumentOutOfRangeException(nameof(over), over, "A parent's figure is over its Leaves or All its rows (ADR-0861)."),
        })
        {
            accumulator.Add(value(row));
        }
        return accumulator.Read(aggregation);
    }
}

/// <summary>How <c>GridSource.From</c> shows its rows as a tree (ADR-0861).</summary>
/// <typeparam name="TRow">The Consumer's row type.</typeparam>
public sealed class GridRowTree<TRow>
{
    /// <summary>A tree by the parent each row names.</summary>
    /// <param name="parentKey">The Row Key of the row this one stands under, null for an outermost row. A key no row held has,
    /// or rows that stand under one another in a ring, are refused by name, whenever they arrive. It must only read.</param>
    public GridRowTree(Func<TRow, object?> parentKey)
    {
        ArgumentNullException.ThrowIfNull(parentKey);
        ParentKey = parentKey;
    }

    /// <summary>The Row Key of the row a row stands under, null for an outermost row.</summary>
    public Func<TRow, object?> ParentKey { get; }

    /// <summary>Makes the row shown for a row that has children in the data: its own columns, with figures from the rows under
    /// it. A new instance each time, under the same Row Key, asked again when the row, or one under it, or whether it is
    /// open, changes. The row held is untouched, and is what an edit is built on (<see cref="RowTree{TRow}.NodeOf"/>). Null,
    /// and a parent is shown as it is. It must only read.</summary>
    public Func<GridTreeNode<TRow>, TRow>? ParentRow { get; init; }

    /// <summary>How many levels are open at first: every level unless given, 0 for none.</summary>
    public int? OpenLevels { get; init; }

    /// <summary>What a Filter keeps beside the rows that match and the parents over them: nothing, unless set.</summary>
    public GridTreeFilter FilterKeeps { get; init; }

    /// <summary>Whether a row none of whose children are in hand has any, so its toggle is drawn, closed, and you can bring
    /// them when it is pressed: open it with <see cref="RowTree{TRow}.SetOpen"/> and add them through a Change Batch. Asked
    /// of every such row, whenever the Window is made. Null, and a row without children in hand has none.</summary>
    public Func<TRow, bool>? HasChildren { get; init; }

    /// <summary>Whether the grid holds an open parent's row under its header while the rows under it scroll by (ADR-0711): yes
    /// unless set to false.</summary>
    public bool HoldParentRows { get; init; } = true;
}

/// <summary>The tree of a source made with one: which rows are open, and how deep each stands (ADR-0861). Reached through
/// <see cref="InMemoryGridSource{TRow}.Tree"/>. What is open is held by Row Key, so it outlives a Sort, a Filter and live
/// data. Called where the grid's own calls arrive, on the context the source was built on.</summary>
public sealed class RowTree<TRow>
{
    private readonly RowTreeArranger<TRow> _arranger;
    private readonly Action<Action> _change;

    internal RowTree(RowTreeArranger<TRow> arranger, Action<Action> change)
    {
        _arranger = arranger;
        _change = change;
        IsOpen = arranger.IsOpen;
        DepthOf = arranger.DepthOf;
    }

    /// <summary>Whether a row's children are shown, and null for a row with none to show. One delegate for the source's life,
    /// to hand to the grid's <c>RowOpen</c>.</summary>
    public Func<TRow, bool?> IsOpen { get; }

    /// <summary>How deep a row stands, to hand to the grid's <c>RowDepth</c> (ADR-0860). One delegate for the source's
    /// life.</summary>
    public Func<TRow, int> DepthOf { get; }

    /// <summary>The row as the tree has it: the version held, and what stands under it. Null for a row it does not hold, a
    /// trailing row among them.</summary>
    public GridTreeNode<TRow>? NodeOf(TRow row) => _arranger.NodeOf(row);

    /// <summary>Opens or closes a row; one already so changes nothing, and a row this source does not hold is refused by
    /// name.</summary>
    public void SetOpen(TRow row, bool open) => _change(() => _arranger.SetOpen(row, open));

    /// <summary>Opens this many levels and closes the rest: 0 closes every row.</summary>
    public void OpenLevels(int count) => _change(() => _arranger.OpenLevels(count));

    /// <summary>Opens every row the one under this key stands under, so it is in the result unless the Filter leaves it out. A
    /// key no row has is refused by name.</summary>
    public void OpenTo(object key)
    {
        ArgumentNullException.ThrowIfNull(key);
        _change(() => _arranger.OpenTo(key));
    }
}
