using System.Runtime.CompilerServices;

namespace ExGrid.Rows;

/// <summary>
/// The tree of one source (ADR-0861): arranges a result, already filtered, and every row held into the Window the grid is
/// shown. The Script Core's <c>row-tree.ts</c> says the same: a row the Filter left stands under all its parents, whether the
/// Filter left them or not; siblings are ordered by the Sort read from the rows as they are shown, and those it calls
/// equal stand in the source's order. Nothing here recurses: a chain of parents as long as the data is a tree too.
/// </summary>
internal sealed class RowTreeArranger<TRow> : IRowArranger<TRow>
{
    // A row's place in the tree, made afresh by every arrangement.
    private sealed class Placed(object key, TRow row, object? parent)
    {
        public object Key { get; } = key;
        public TRow Row { get; } = row;
        public object? Parent { get; } = parent;
        public int Depth { get; set; }
        public List<Placed> Children { get; } = [];
        // Whether the Filter left it, and whether it or a row under it is left, so it is shown.
        public bool Left { get; set; }
        public bool Shown { get; set; }
        public bool Open { get; set; }
        // Whether its toggle is drawn.
        public bool Toggles { get; set; }
        // Whether it and every row under it are as the arrangement before had them.
        public bool Same { get; set; }
        public GridTreeNode<TRow>? Node { get; set; }
        // What the Window holds for it, made when it is first asked for.
        public bool IsMade { get; set; }
        public TRow Made { get; set; } = default!;
    }

    private readonly Func<TRow, object> _key;
    private readonly GridRowTree<TRow> _tree;
    // What ParentRow made, and the row each stands for. Weak: the grid paints one until it paints the next.
    private readonly ConditionalWeakTable<object, object> _madeOf = new();
    private int _openLevels;
    // The rows opened or closed one by one, which the count of open levels does not answer for.
    private Dictionary<object, bool> _set = new();
    // The arrangement as last made: the next one compares with it, and what the grid asks is read from it.
    private TRow[] _held = [];
    private Dictionary<object, Placed> _placed = new();

    internal RowTreeArranger(GridRowTree<TRow> tree, Func<TRow, object> key)
    {
        if (tree.FilterKeeps is not (GridTreeFilter.Parents or GridTreeFilter.Branches))
            throw new ArgumentOutOfRangeException(nameof(tree), tree.FilterKeeps, "A tree's FilterKeeps is Parents or Branches (ADR-0861).");
        _tree = tree;
        _key = key;
        _openLevels = CheckedCount(tree.OpenLevels ?? int.MaxValue);
    }

    /// <summary>Refuses rows that are no tree, before anything of a change is taken in: a parent that no row is, or a
    /// ring.</summary>
    internal void Check(IReadOnlyList<TRow> rows) => PlacedIn(rows);

    /// <summary>The first of the rows that stands under a row not among them, where one does.</summary>
    internal bool TryWithoutParent(List<TRow> rows, [System.Diagnostics.CodeAnalysis.MaybeNullWhen(false)] out TRow alone)
    {
        var keys = rows.Select(_key).ToHashSet();
        foreach (var row in rows)
        {
            if (ParentOf(row) is { } parent && !keys.Contains(parent))
            {
                alone = row;
                return true;
            }
        }
        alone = default;
        return false;
    }

    /// <summary>The Row Key of the row this one stands under, null for an outermost row.</summary>
    internal object? ParentOf(TRow row) => _tree.ParentKey(row);

    internal void OpenLevels(int count)
    {
        _openLevels = CheckedCount(count);
        _set = new();
    }

    internal void SetOpen(TRow row, bool open)
    {
        var placed = PlacedOf(row) ?? throw new ArgumentException(
            "The row is not one this source holds: a row is opened or closed as the source shows it (ADR-0861).", nameof(row));
        if (IsOpenAt(placed) != open)
            _set = new(_set) { [placed.Key] = open };
    }

    internal void OpenTo(object key)
    {
        if (!_placed.TryGetValue(key, out var at))
            throw new ArgumentException($"This source holds no row under the Row Key '{key}', so nothing can be opened to it (ADR-0861).", nameof(key));
        var set = new Dictionary<object, bool>(_set);
        while (at.Parent is { } parent)
        {
            at = _placed[parent];
            if (!IsOpenAt(at))
                set[at.Key] = true;
        }
        _set = set;
    }

    internal bool? IsOpen(TRow row) => PlacedOf(row) is { Toggles: true } placed ? placed.Open : null;

    internal int DepthOf(TRow row) => PlacedOf(row)?.Depth ?? 0;

    internal GridTreeNode<TRow>? NodeOf(TRow row) => PlacedOf(row) is { } placed ? NodeAt(placed) : null;

    /// <summary>Whether <paramref name="row"/> is one ParentRow made, and the row it stands for.</summary>
    internal bool IsMade(TRow row, out TRow own)
    {
        if (row is not null && _madeOf.TryGetValue(row, out var held))
        {
            own = (TRow)held;
            return true;
        }
        own = row;
        return false;
    }

    public Action Held()
    {
        var (levels, set, held, placed) = (_openLevels, _set, _held, _placed);
        return () => (_openLevels, _set, _held, _placed) = (levels, set, held, placed);
    }

    public Arrangement<TRow> Arrange(IReadOnlyList<TRow> result, TRow[]? held, IReadOnlyList<ColumnInfo<TRow>> columns, IReadOnlyList<SortSpec> sorts)
    {
        held ??= _held;
        var (placed, roots, order, deepest) = PlacedIn(held);
        foreach (var row in result)
            placed[_key(row)].Left = true;
        Keep(order);

        var sorted = GridQueryEngine.OrderOf(columns, sorts);
        var rows = new List<TRow>();
        var signs = new List<int>();
        var spans = new List<GridGroupSpan<TRow>>();
        // Rows still to show, the next at the end; a span's place, once what stands under it is shown.
        var waiting = new Stack<(Placed? Row, int Span)>();
        Push(roots);
        while (waiting.TryPop(out var next))
        {
            if (next.Row is not { } row)
            {
                spans[next.Span] = new(spans[next.Span].Position, rows.Count - 1);
                continue;
            }
            rows.Add(ShownRow(row));
            signs.Add(row.Depth * 3 + (!row.Toggles ? 0 : row.Open ? 1 : 2));
            if (!row.Open || !row.Children.Exists(child => child.Shown))
                continue;
            waiting.Push((null, spans.Count));
            spans.Add(new(rows.Count - 1, 0));
            Push(row.Children);
        }
        var left = _tree.FilterKeeps == GridTreeFilter.Branches && result.Count < held.Length
            ? order.Where(each => each.Left).Select(each => each.Row).ToArray()
            : result;
        // Taken in only once every row was made: a ParentRow that throws leaves what was kept as it was.
        _held = held;
        _placed = placed;
        // Every row is one of the data, named by its Row Key, what ParentRow made among them.
        return new(rows, new MadeRow?[rows.Count], _tree.HoldParentRows ? new(deepest, spans.AsReadOnly()) : null, left, signs);

        // Siblings by the Sort, read from the rows as they are shown; those it calls equal keep the source's order.
        void Push(List<Placed> siblings)
        {
            var shown = siblings.FindAll(each => each.Shown);
            if (!sorted.IsEmpty && shown.Count > 1)
            {
                shown = [.. shown
                    .Select(each => (Each: each, Row: ShownRow(each), Keys: sorted.KeysOf(ShownRow(each))))
                    .OrderBy(each => each, Comparer<(Placed Each, TRow Row, object?[] Keys)>.Create((a, b) => sorted.Compare(a.Row, b.Keys)))
                    .Select(each => each.Each)];
            }
            for (var i = shown.Count - 1; i >= 0; i--)
                waiting.Push((shown[i], -1));
        }
    }

    // Says of every row whether it is left, shown and open, and takes over the nodes and rows of the arrangement before where
    // nothing under a row changed, so the grid paints none of them again (ADR-0003).
    private void Keep(List<Placed> order)
    {
        if (_tree.FilterKeeps == GridTreeFilter.Branches)
        {
            foreach (var each in order)
            {
                if (each.Left)
                    each.Children.ForEach(child => child.Left = true);
            }
        }
        for (var at = order.Count - 1; at >= 0; at--)
        {
            var each = order[at];
            var children = each.Children;
            var above = children.Exists(child => child.Shown);
            each.Shown = each.Left || above;
            each.Open = IsOpenAt(each);
            each.Toggles = children.Count == 0 ? _tree.HasChildren?.Invoke(each.Row) == true : above;
            if (!_placed.TryGetValue(each.Key, out var before) || !ReferenceEquals(before.Row, each.Row) || before.Left != each.Left
                || before.Depth != each.Depth || before.Children.Count != children.Count)
            {
                continue;
            }
            var same = true;
            for (var i = 0; same && i < children.Count; i++)
                same = children[i].Same && Equals(children[i].Key, before.Children[i].Key);
            each.Same = same;
            if (!same || before.Open != each.Open)
                continue;
            each.Node = before.Node;
            (each.IsMade, each.Made) = (before.IsMade, before.Made);
        }
    }

    // A row whose children are still to be brought is open only once it was opened: what is not in hand is not shown.
    private bool IsOpenAt(Placed placed) => _set.TryGetValue(placed.Key, out var open) ? open : placed.Children.Count > 0 && placed.Depth < _openLevels;

    private Placed? PlacedOf(TRow row) => row is not null && _placed.TryGetValue(_key(row), out var placed) ? placed : null;

    private static GridTreeNode<TRow> NodeAt(Placed placed) => placed.Node ??= new(placed.Row, placed.Depth, placed.Open, () =>
    {
        var left = FromParentToChild([placed]).FindAll(each => each.Left);
        return (Array.AsReadOnly(left.Select(each => each.Row).ToArray()), Array.AsReadOnly(left.Where(each => each.Children.Count == 0).Select(each => each.Row).ToArray()));
    });

    private TRow ShownRow(Placed placed)
    {
        if (!placed.IsMade)
            (placed.Made, placed.IsMade) = (RowFor(placed), true);
        return placed.Made;
    }

    private TRow RowFor(Placed placed)
    {
        if (_tree.ParentRow is not { } parentRow || placed.Children.Count == 0)
            return placed.Row;
        var row = parentRow(NodeAt(placed));
        var which = $"ParentRow answered, for the row under the Row Key '{placed.Key}',";
        if (row is null)
            throw new InvalidOperationException($"{which} null. It answers a row, an instance of its own (ADR-0861).");
        if (ReferenceEquals(row, placed.Row))
            return row;
        var key = _key(row);
        if (!Equals(key, placed.Key))
        {
            throw new InvalidOperationException(
                $"{which} a row under another key, '{key}'. It is the same row with other figures, so it keeps its key (ADR-0140, ADR-0861).");
        }
        if (!_madeOf.TryAdd(row, placed.Row!))
        {
            throw new InvalidOperationException(
                $"{which} an instance it had answered before. A row asked for again is a new instance, since identity is what says a row " +
                "changed (ADR-0003, ADR-0861).");
        }
        return row;
    }

    // Every row in its place, each before the rows under it, and how deep the deepest stands. A row under a key no row has, or
    // one that comes back to itself, is refused by name rather than shown somewhere made up.
    private (Dictionary<object, Placed> Placed, List<Placed> Roots, List<Placed> Order, int Deepest) PlacedIn(IReadOnlyList<TRow> rows)
    {
        var placed = new Dictionary<object, Placed>(rows.Count);
        foreach (var row in rows)
        {
            var key = _key(row);
            placed.Add(key, new Placed(key, row, _tree.ParentKey(row)));
        }
        var roots = new List<Placed>();
        foreach (var row in rows)
        {
            var each = placed[_key(row)];
            if (each.Parent is not { } parent)
            {
                roots.Add(each);
                continue;
            }
            if (!placed.TryGetValue(parent, out var above))
            {
                throw new ArgumentException(
                    $"The row under the Row Key '{each.Key}' stands under '{parent}', and no row has that key. An outermost row answers null for its " +
                    "ParentKey (ADR-0861).", nameof(rows));
            }
            above.Children.Add(each);
        }
        var order = FromParentToChild(roots);
        var deepest = 0;
        foreach (var each in order)
        {
            if (each.Children.Count > 0)
                deepest = Math.Max(deepest, each.Depth + 1);
            foreach (var child in each.Children)
                child.Depth = each.Depth + 1;
        }
        if (order.Count < placed.Count)
            RefuseRing(placed, [.. order]);
        return (placed, roots, order, deepest);
    }

    // Names a row of a ring: from a row no outermost row stands over, its parents lead into one.
    private static void RefuseRing(Dictionary<object, Placed> placed, HashSet<Placed> reached)
    {
        var passed = new HashSet<Placed>();
        var at = placed.Values.First(each => !reached.Contains(each));
        while (passed.Add(at))
            at = placed[at.Parent!];
        throw new ArgumentException($"The row under the Row Key '{at.Key}' stands under itself, through its parents, so it has no place in a tree (ADR-0861).", "rows");
    }

    // Every row, each before the rows under it, siblings in the source's order.
    private static List<Placed> FromParentToChild(List<Placed> roots)
    {
        var order = new List<Placed>();
        var waiting = new Stack<Placed>();
        for (var i = roots.Count - 1; i >= 0; i--)
            waiting.Push(roots[i]);
        while (waiting.TryPop(out var next))
        {
            order.Add(next);
            for (var i = next.Children.Count - 1; i >= 0; i--)
                waiting.Push(next.Children[i]);
        }
        return order;
    }

    private static int CheckedCount(int count) => count >= 0
        ? count
        : throw new ArgumentOutOfRangeException(nameof(count), count, "A count of open levels is at least 0 (ADR-0861).");
}
