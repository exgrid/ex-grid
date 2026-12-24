using ExGrid.Data;

namespace ExGrid.Rows;

/// <summary>One group of the rows a grouped source holds (ADR-0710): what a group row and a subtotal row are made
/// from.</summary>
public sealed class GridRowGroup<TRow>
{
    internal GridRowGroup(int level, object? value, IReadOnlyList<object?> path, IReadOnlyList<TRow> rows, bool isOpen)
    {
        Level = level;
        Value = value;
        Path = path;
        Rows = rows;
        IsOpen = isOpen;
    }

    /// <summary>How deep the group stands: 0 for the outermost level.</summary>
    public int Level { get; }

    /// <summary>The value its rows share in the level's column, null for a Blank: as the first of them holds it, since two
    /// texts that differ only in case are one group, as they are one value to a Sort and a Filter (ADR-0023).</summary>
    public object? Value { get; }

    /// <summary>The values from the outermost level down to this group's own, which name it.</summary>
    public IReadOnlyList<object?> Path { get; }

    /// <summary>Every row of the data under it that the Filter left, in the Sort's order, whether the group is open or
    /// not.</summary>
    public IReadOnlyList<TRow> Rows { get; }

    /// <summary>Whether its rows are shown under it.</summary>
    public bool IsOpen { get; }

    /// <summary>An Aggregation of a value over <see cref="Rows"/>, by the family's one definition (ADR-0130), so a subtotal
    /// and the status bar cannot disagree. The answer is a number, nothing at all, or an error, and says which.</summary>
    /// <param name="aggregation">Which of the eleven.</param>
    /// <param name="value">Reads a row's value: a number, or null for a Blank; anything else is counted and is never a
    /// number.</param>
    public AggregateResult Aggregate(Aggregation aggregation, Func<TRow, object?> value)
    {
        ArgumentNullException.ThrowIfNull(value);
        var accumulator = new AggregateAccumulator();
        foreach (var row in Rows)
            accumulator.Add(value(row));
        return accumulator.Read(aggregation);
    }
}

/// <summary>How <c>GridSource.From</c> groups its rows (ADR-0710).</summary>
/// <typeparam name="TRow">The Consumer's row type, which the group rows and the subtotal rows are of as well.</typeparam>
public sealed class GridRowGrouping<TRow>
{
    /// <summary>A grouping by the columns given, outermost first.</summary>
    /// <param name="by">The columns to group by; none shows the rows ungrouped. Each is read by its own value, so a
    /// column the grid does not show, or one made for grouping alone (a date's month), groups as well.</param>
    /// <param name="groupRow">Makes the row that stands above a group and is shown whether it is open or not: a row of
    /// your own type, with whatever you want in each column. It is asked again when the group's rows, or whether it is
    /// open, change, and answers a new instance each time (ADR-0003). Under a Row Key it has a key of its own, the same for
    /// the same group. It must only read.</param>
    public GridRowGrouping(IReadOnlyList<GridColumn<TRow>> by, Func<GridRowGroup<TRow>, TRow> groupRow)
    {
        ArgumentNullException.ThrowIfNull(by);
        ArgumentNullException.ThrowIfNull(groupRow);
        By = by;
        GroupRow = groupRow;
    }

    /// <summary>The columns to group by, outermost first.</summary>
    public IReadOnlyList<GridColumn<TRow>> By { get; }

    /// <summary>Makes the row that stands above a group.</summary>
    public Func<GridRowGroup<TRow>, TRow> GroupRow { get; }

    /// <summary>Makes the row that stands after an open group's rows, as Excel's Subtotal puts it, or null for a group that
    /// has none. Under the same rules as <see cref="GroupRow"/>.</summary>
    public Func<GridRowGroup<TRow>, TRow?>? SubtotalRow { get; init; }

    /// <summary>How many levels are open at first: every level unless given, 0 for none.</summary>
    public int? OpenLevels { get; init; }

    /// <summary>Whether the grid holds an open group's row under its header while the group's rows scroll by (ADR-0711):
    /// yes unless set to false.</summary>
    public bool HoldGroupRows { get; init; } = true;
}

/// <summary>The groups of a grouped source: which are open, and by what the rows are grouped (ADR-0710). Reached through
/// <see cref="InMemoryGridSource{TRow}.Groups"/>. What is open is held by the groups' values, so it outlives a Sort, a
/// Filter and live data. Called where the grid's own calls arrive, on the context the source was built on.</summary>
public sealed class RowGroups<TRow>
{
    private readonly RowGroupArranger<TRow> _arranger;
    private readonly Action<Action> _change;

    internal RowGroups(RowGroupArranger<TRow> arranger, Action<Action> change, Func<TRow, bool> isTrailing)
    {
        _arranger = arranger;
        _change = change;
        IsOpen = arranger.IsOpen;
        DepthOf = row => isTrailing(row) ? 0 : arranger.DepthOf(row);
    }

    /// <summary>The columns grouped by, outermost first.</summary>
    public IReadOnlyList<GridColumn<TRow>> By => _arranger.By;

    /// <summary>Whether a group row's group is open, and null for a row that is not a group row. One delegate for the
    /// source's life, to hand to the grid.</summary>
    public Func<TRow, bool?> IsOpen { get; }

    /// <summary>How deep a row this source shows stands, to hand to the grid's <c>RowDepth</c> (ADR-0860): a group row and a
    /// subtotal row by their group's level, a row of the data one level inside its group, and a trailing row at 0. One
    /// delegate for the source's life.</summary>
    public Func<TRow, int> DepthOf { get; }

    /// <summary>Groups by other columns, or by none. What was open is forgotten: the groups are others.</summary>
    public void SetBy(IReadOnlyList<GridColumn<TRow>> by)
    {
        ArgumentNullException.ThrowIfNull(by);
        _change(() => _arranger.SetBy(by));
    }

    /// <summary>The group that a group row or a subtotal row this source shows stands for; null for any other row.</summary>
    public GridRowGroup<TRow>? GroupOf(TRow row) => _arranger.GroupOf(row);

    /// <summary>Opens or closes the group of a group row or a subtotal row; one already so changes nothing. A row this
    /// source does not show as one is refused by name.</summary>
    public void SetOpen(TRow row, bool open) => _change(() => _arranger.SetOpen(row, open));

    /// <summary>Opens this many levels and closes the rest, as Excel's outline level buttons do: 0 closes every
    /// group.</summary>
    public void OpenLevels(int count) => _change(() => _arranger.OpenLevels(count));
}
