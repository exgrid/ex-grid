using System.Diagnostics.CodeAnalysis;
using System.Runtime.CompilerServices;

namespace ExGrid.Rows;

/// <summary>What names a group: the values down to it, each as a Sort and a Filter compare it (ADR-0023), text without
/// regard to case. Two groups of one name are one group.</summary>
internal sealed class RowGroupId(RowGroupId? above, object? value) : IEquatable<RowGroupId>
{
    private readonly RowGroupId? _above = above;
    private readonly object? _value = value;

    public bool Equals(RowGroupId? other)
    {
        if (other is null)
            return false;
        var same = _value is string text && other._value is string otherText
            ? StringComparer.OrdinalIgnoreCase.Equals(text, otherText)
            : Equals(_value, other._value);
        return same && Equals(_above, other._above);
    }

    public override bool Equals(object? obj) => Equals(obj as RowGroupId);

    public override int GetHashCode()
        => HashCode.Combine(_above, _value is string text ? StringComparer.OrdinalIgnoreCase.GetHashCode(text) : _value?.GetHashCode());
}

/// <summary>What a row the grouping made stands for: the group, and whether it is the row above it or the one
/// after.</summary>
internal sealed record MadeRow(RowGroupId Id, bool Heads);

/// <summary>
/// The grouping of one source (ADR-0710): arranges a result, already filtered and sorted, into the Window the grid is
/// shown. The Script Core's <c>row-groups.ts</c> says the same: the detail rows of a group keep the order the Sort gave
/// them, and sibling groups are ordered by the same Sort, read from the group rows the Consumer made or by the numbers it
/// answers for them (ADR-0801), and then by their own values.
/// </summary>
internal sealed class RowGroupArranger<TRow> : IRowArranger<TRow>
{
    private sealed class Kept(GridRowGroup<TRow> group, TRow groupRow)
    {
        public GridRowGroup<TRow> Group { get; } = group;
        public TRow GroupRow { get; } = groupRow;
        public bool SubtotalAsked { get; set; }
        public TRow? Subtotal { get; set; }
    }

    private sealed record Standing(RowGroupId Id, GridRowGroup<TRow> Group, bool Heads);

    private readonly Func<GridRowGroup<TRow>, TRow> _groupRow;
    private readonly Func<GridRowGroup<TRow>, TRow?>? _subtotalRow;
    private readonly Func<GridRowGroup<TRow>, string, double?>? _orderValue;
    // Weak, so a group row the grid still paints can be named until it is painted again.
    private readonly ConditionalWeakTable<object, Standing> _stands = new();
    private readonly bool _holds;
    private IReadOnlyList<GridColumn<TRow>> _by;
    private int _openLevels;
    // The paths of the groups opened or closed one by one, by what names each and in the order they were: those whose state
    // is not the count of open levels' own.
    private OrderedDictionary<RowGroupId, IReadOnlyList<object?>> _toggled = new();
    // The groups as last arranged, so a group none of whose rows changed keeps its rows' instances, and the grid
    // skips painting them (ADR-0003).
    private Dictionary<RowGroupId, Kept> _kept = new();

    internal RowGroupArranger(GridRowGrouping<TRow> grouping)
    {
        _by = CheckedLevels(grouping.By);
        _holds = grouping.HoldGroupRows;
        _groupRow = grouping.GroupRow;
        _subtotalRow = grouping.SubtotalRow;
        _orderValue = grouping.OrderValue;
        _openLevels = CheckedCount(grouping.OpenLevels ?? int.MaxValue);
    }

    internal IReadOnlyList<GridColumn<TRow>> By => _by;

    internal void SetBy(IReadOnlyList<GridColumn<TRow>> by)
    {
        _by = CheckedLevels(by);
        _toggled = new();
        _kept = new();
    }

    internal void OpenLevels(int count)
    {
        _openLevels = CheckedCount(count);
        _toggled = new();
    }

    /// <summary>What is grouped by, what is open and what is kept, as it stands: the answer puts it back.</summary>
    public Action Held()
    {
        var (by, levels, toggled, kept) = (_by, _openLevels, _toggled, _kept);
        return () => (_by, _openLevels, _toggled, _kept) = (by, levels, toggled, kept);
    }

    internal GridRowGroup<TRow>? GroupOf(TRow row) => StandingOf(row)?.Group;

    internal bool? IsOpen(TRow row) => StandingOf(row) is { Heads: true } standing ? standing.Group.IsOpen : null;

    /// <summary>How deep a row stands that this grouping shows; a trailing row, which stands under no group, is the source's
    /// to say (ADR-0860).</summary>
    internal int DepthOf(TRow row) => StandingOf(row)?.Group.Level ?? _by.Count;

    internal void SetOpen(TRow row, bool open)
    {
        var standing = StandingOf(row) ?? throw new ArgumentException(
            "The row is no group's: a group is opened or closed by its group row or its subtotal row, as this source shows it (ADR-0710).", nameof(row));
        if (IsOpenAt(standing.Id, standing.Group.Level) == open)
            return;
        var toggled = new OrderedDictionary<RowGroupId, IReadOnlyList<object?>>(_toggled);
        if (!toggled.Remove(standing.Id))
            toggled.Add(standing.Id, standing.Group.Path);
        _toggled = toggled;
    }

    internal IReadOnlyList<IReadOnlyList<object?>> Toggled => Array.AsReadOnly([.. _toggled.Values]);

    internal void SetToggled(IEnumerable<IReadOnlyList<object?>> paths)
    {
        var toggled = new OrderedDictionary<RowGroupId, IReadOnlyList<object?>>();
        foreach (var path in paths)
        {
            if (path is null)
                throw new ArgumentException("A group is named by the values of its path, a list from the outermost level down (ADR-0801).", nameof(paths));
            if (path.Count == 0 || path.Count > _by.Count)
            {
                throw new ArgumentException(
                    $"A group's path holds a value for each level down to its own, and one here holds {path.Count} where the rows are grouped by {_by.Count} (ADR-0801).", nameof(paths));
            }
            RowGroupId? id = null;
            for (var level = 0; level < path.Count; level++)
                id = new RowGroupId(id, GridQueryEngine.ComparedPathValue(_by[level].Info, path[level]));
            toggled[id!] = Array.AsReadOnly([.. path]);
        }
        _toggled = toggled;
    }

    /// <summary>The Window over <paramref name="result"/>, which <paramref name="sorts"/> put in order reading
    /// <paramref name="columns"/>, and beside each row what a row the grouping made stands for, null for a row of the
    /// result; and how far each open group reaches, null where none is to be held (ADR-0711).</summary>
    public Arrangement<TRow> Arrange(
        IReadOnlyList<TRow> result, TRow[]? held, IReadOnlyList<ColumnInfo<TRow>> columns, IReadOnlyList<SortSpec> sorts)
    {
        var rows = new List<TRow>(result.Count);
        var madeFor = new List<MadeRow?>(result.Count);
        var kept = new Dictionary<RowGroupId, Kept>();
        var spans = new List<GridGroupSpan<TRow>>();
        Walk(result, 0, [], null);
        // Taken in only once every row was made: a function that throws leaves what was kept as it was.
        _kept = kept;
        return new(rows, madeFor, _holds && _by.Count > 0 ? new(_by.Count, spans.AsReadOnly()) : null, result, Signs: null);

        void Walk(IReadOnlyList<TRow> within, int level, IReadOnlyList<object?> path, RowGroupId? above)
        {
            if (level == _by.Count)
            {
                foreach (var row in within)
                {
                    rows.Add(row);
                    madeFor.Add(null);
                }
                return;
            }
            var made = new List<(RowGroupId Id, Kept Group)>();
            foreach (var (id, value, gathered) in Gather(within, _by[level].Info, above))
            {
                var group = Made(id, value, gathered, level, path);
                kept[id] = group;
                made.Add((id, group));
            }
            foreach (var (id, group) in InOrder(made, _by[level].Info, OrderedBy(made, _by[level].Info, columns, sorts), sorts))
            {
                rows.Add(group.GroupRow);
                madeFor.Add(new MadeRow(id, Heads: true));
                if (!group.Group.IsOpen)
                    continue;
                var (span, position) = (spans.Count, rows.Count - 1);
                spans.Add(default);
                Walk(group.Group.Rows, level + 1, group.Group.Path, id);
                if (SubtotalOf(id, group) is { } subtotal)
                {
                    rows.Add(subtotal);
                    madeFor.Add(new MadeRow(id, Heads: false));
                }
                spans[span] = new(position, rows.Count - 1);
            }
        }
    }

    private Standing? StandingOf(TRow row) => row is not null && _stands.TryGetValue(row, out var standing) ? standing : null;

    private bool IsOpenAt(RowGroupId id, int level) => _toggled.ContainsKey(id) != (level < _openLevels);

    private Kept Made(RowGroupId id, object? value, List<TRow> rows, int level, IReadOnlyList<object?> above)
    {
        var open = IsOpenAt(id, level);
        if (_kept.TryGetValue(id, out var was) && was.Group.IsOpen == open && Equals(was.Group.Value, value) && SameRows(was.Group.Rows, rows))
            return was;
        var group = new GridRowGroup<TRow>(level, value, Array.AsReadOnly([.. above, value]), rows.AsReadOnly(), open);
        var groupRow = _groupRow(group);
        Stand(groupRow, "GroupRow", id, group, heads: true);
        return new Kept(group, groupRow);
    }

    private TRow? SubtotalOf(RowGroupId id, Kept kept)
    {
        if (_subtotalRow is null)
            return default;
        if (!kept.SubtotalAsked)
        {
            var row = _subtotalRow(kept.Group);
            if (row is not null)
                Stand(row, "SubtotalRow", id, kept.Group, heads: false);
            kept.Subtotal = row;
            kept.SubtotalAsked = true;
        }
        return kept.Subtotal;
    }

    private void Stand([NotNull] TRow row, string asked, RowGroupId id, GridRowGroup<TRow> group, bool heads)
    {
        if (row is null)
            throw new InvalidOperationException($"{asked} answered null for the group {Named(group)}. It answers a row, an instance of its own (ADR-0710).");
        if (_stands.TryGetValue(row, out _))
        {
            throw new InvalidOperationException(
                $"{asked} answered, for the group {Named(group)}, an instance it had answered before. A group row asked for again is a new " +
                "instance, since identity is what says a row changed (ADR-0003, ADR-0710).");
        }
        _stands.Add(row, new Standing(id, group, heads));
    }

    // The rows of one group gathered by the next level's value, in order of first appearance.
    private static List<(RowGroupId Id, object? Value, List<TRow> Rows)> Gather(IReadOnlyList<TRow> rows, ColumnInfo<TRow> by, RowGroupId? above)
    {
        var groups = new List<(RowGroupId Id, object? Value, List<TRow> Rows)>();
        var at = new Dictionary<RowGroupId, int>();
        foreach (var row in rows)
        {
            var id = new RowGroupId(above, GridQueryEngine.ComparedValue(by, row));
            if (!at.TryGetValue(id, out var held))
            {
                held = groups.Count;
                at.Add(id, held);
                groups.Add((id, by.Value(row), []));
            }
            groups[held].Rows.Add(row);
        }
        return groups;
    }

    // The columns with those the Sort names, but for the one grouped by, read as the numbers OrderValue answers, where the
    // grouping has one (ADR-0801): each group is asked once for each, before any two are compared.
    private IReadOnlyList<ColumnInfo<TRow>> OrderedBy(
        List<(RowGroupId Id, Kept Group)> made, ColumnInfo<TRow> by, IReadOnlyList<ColumnInfo<TRow>> columns, IReadOnlyList<SortSpec> sorts)
    {
        if (_orderValue is not { } orderValue || made.Count < 2)
            return columns;
        return [.. columns.Select(column =>
        {
            if (column.Name == by.Name || !sorts.Any(sort => sort.Column == column.Name))
                return column;
            var numbers = new Dictionary<object, object?>(ReferenceEqualityComparer.Instance);
            foreach (var (_, group) in made)
            {
                var number = orderValue(group.Group, column.Name);
                if (number is { } answered && !double.IsFinite(answered))
                {
                    throw new InvalidOperationException(
                        $"OrderValue answered {answered} for the group {Named(group.Group)} and column '{column.Name}', which is not a finite number (ADR-0801).");
                }
                numbers[group.GroupRow!] = number;
            }
            return new ColumnInfo<TRow>(column.Name, ColumnType.Number, row => numbers[row!]);
        })];
    }

    // Sibling groups in the Sort's order, read from their group rows, and then by their own value, ascending and a Blank
    // last. A level of the Sort that names the column grouped by reads the group's value, whatever its row shows there.
    private static IEnumerable<(RowGroupId Id, Kept Group)> InOrder(
        List<(RowGroupId Id, Kept Group)> made, ColumnInfo<TRow> by, IReadOnlyList<ColumnInfo<TRow>> columns, IReadOnlyList<SortSpec> sorts)
    {
        if (made.Count < 2)
            return made;
        var values = new Dictionary<object, object?>(ReferenceEqualityComparer.Instance);
        foreach (var (_, group) in made)
            values[group.GroupRow!] = group.Group.Value;
        var own = new ColumnInfo<TRow>(by.Name, by.Type, row => values[row!], DateType: by.DateType);
        var named = sorts.Any(sort => sort.Column == by.Name);
        var order = GridQueryEngine.OrderOf<TRow>(
            [.. columns.Where(column => column.Name != by.Name), own],
            named ? sorts : [.. sorts, new SortSpec(by.Name, SortDirection.Ascending)]);
        var keyed = made.Select(each => (each, Keys: order.KeysOf(each.Group.GroupRow))).ToList();
        return keyed
            .OrderBy(each => each, Comparer<((RowGroupId Id, Kept Group) each, object?[] Keys)>.Create((a, b) => order.Compare(a.each.Group.GroupRow, b.Keys)))
            .Select(each => each.each)
            .ToList();
    }

    private static IReadOnlyList<GridColumn<TRow>> CheckedLevels(IReadOnlyList<GridColumn<TRow>> by)
    {
        var names = new HashSet<string>(StringComparer.Ordinal);
        foreach (var column in by)
        {
            if (column is null)
                throw new ArgumentException("A grouping groups by columns, and one is null (ADR-0710).", nameof(by));
            if (!column.Info.IsQueryable)
                throw new ArgumentException($"Column '{column.Name}' carries no value to group by (ADR-0020, ADR-0710).", nameof(by));
            if (!names.Add(column.Name))
                throw new ArgumentException($"The rows are grouped by column '{column.Name}' twice (ADR-0710).", nameof(by));
        }
        return Array.AsReadOnly(by.ToArray());
    }

    private static int CheckedCount(int count) => count >= 0
        ? count
        : throw new ArgumentOutOfRangeException(nameof(count), count, "A count of open levels is at least 0 (ADR-0710).");

    private static string Named(GridRowGroup<TRow> group) => string.Join(" / ", group.Path.Select(value => value is null ? "(Blank)" : $"'{value}'"));

    private static bool SameRows(IReadOnlyList<TRow> a, List<TRow> b)
    {
        if (a.Count != b.Count)
            return false;
        for (var i = 0; i < b.Count; i++)
        {
            if (!ReferenceEquals(a[i], b[i]))
                return false;
        }
        return true;
    }
}
