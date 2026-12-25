namespace ExPivot.Engine;

/// <summary>
/// The Items with no data (ADR-0885): what a field that shows them lays out beside the Items its
/// records carry, and the cube with those Items in its trees. The cube's cells are not touched: a node
/// added here has none, so every figure under it reads as no value.
/// </summary>
internal static class PivotNoDataItems
{
    /// <summary>The fields of Rows and Columns that show their Items with no data, rows first. One with
    /// a Value Filter does not: the filter keeps only Items with a value it can judge.</summary>
    public static PivotFieldPlacement[] Placements(PivotLayout layout) => layout.Rows.Concat(layout.Columns).Where(Shows).ToArray();

    private static bool Shows(PivotFieldPlacement placement) => placement is { ShowItemsWithNoData: true, ValueFilter: null };

    /// <summary>
    /// Every Item a field that shows its Items with no data has: those <paramref name="items"/> its data
    /// carries, those it declares an order for, and the ones between: each group of a field in groups, and
    /// each month, quarter or year of a field that is a part of a date. Null past <paramref name="limit"/>
    /// of them.
    /// </summary>
    public static IReadOnlyList<PivotItemKey>? Every(FieldMeta meta, IReadOnlyList<PivotItemKey> items, int limit)
    {
        var keys = items.Select(ItemKey.FromPublic).ToArray();
        var between = meta.Grouping is { } grouping ? grouping.GroupsBetween(keys, limit) : PartsBetween(meta, keys);
        if (between is null)
            return null;
        var held = keys.ToHashSet();
        var every = items.ToList();
        every.AddRange(meta.Field.ItemOrder.Select(ItemKey.Of).Concat(between).Where(held.Add).Select(key => key.ToPublic()));
        return every.Count > limit ? null : every;
    }

    private static IEnumerable<ItemKey> PartsBetween(FieldMeta meta, ItemKey[] keys)
    {
        switch (meta.DatePart)
        {
            case null: return [];
            case PivotDatePart.Quarter: return Numbers(1, 4);
            case PivotDatePart.Month: return Numbers(1, 12);
            case PivotDatePart.Year:
                var years = keys.Where(key => key.Kind == PivotItemKind.Number).Select(key => (int)key.Number).ToArray();
                return years.Length == 0 ? [] : Numbers(years.Min(), years.Max());
            default: throw new InvalidOperationException($"Unknown PivotDatePart ({meta.DatePart}).");
        }
    }

    internal static IEnumerable<ItemKey> Numbers(int first, int last)
        => first > last ? [] : Enumerable.Range(first, last - first + 1).Select(number => ItemKey.OfNumber(number));

    /// <summary>
    /// The cube with every Item of <paramref name="items"/>, by field, that no Hidden Item hides under each
    /// parent the layout shows expanded, its children the same way. Null where that would add more than
    /// <paramref name="limit"/> Items to an axis: they are refused, never cut.
    /// </summary>
    public static async ValueTask<PivotCube?> FillAsync(PivotCube cube, PivotLayout layout,
        IReadOnlyDictionary<string, IReadOnlyList<PivotItemKey>> items, int limit, Slicer slicer)
    {
        var held = cube.Unfilled ?? cube;
        if (await FillAsync(held, true, layout.Rows, items, limit, slicer).ConfigureAwait(false) is not { } rows
            || await FillAsync(held, false, layout.Columns, items, limit, slicer).ConfigureAwait(false) is not { } columns)
            return null;
        return held.Filled(rows, columns);
    }

    private static async ValueTask<FilledAxis?> FillAsync(PivotCube cube, bool rows, IReadOnlyList<PivotFieldPlacement> placements,
        IReadOnlyDictionary<string, IReadOnlyList<PivotItemKey>> items, int limit, Slicer slicer)
    {
        // Each level's Items to lay out, one reference an Item, or null for a field that shows only those with data.
        var levels = placements.Select(placement =>
        {
            if (!Shows(placement))
                return null;
            if (!items.TryGetValue(placement.Field, out var every))
                throw new InvalidOperationException($"Internal: the Items of '{placement.Field}' were not asked for.");
            var hidden = placement.HiddenItems.Select(ItemKey.FromPublic).ToHashSet();
            return every.Select(ItemRef.Of).Where(item => !hidden.Contains(item.Key)).ToArray();
        }).ToArray();
        var size = cube.NodeCount(rows);
        var added = new List<AxisNode>();
        var children = new Dictionary<int, IReadOnlyList<AxisNode>>();
        var last = Array.FindLastIndex(levels, level => level is not null);
        if (last >= 0)
        {
            var collapse = placements.Select(placement => new CollapseState(placement)).ToArray();
            var pending = new Stack<AxisNode>([rows ? cube.RowRoot : cube.ColumnRoot]);
            while (pending.TryPop(out var node))
            {
                var level = node.Level + 1;
                var under = node.Id < size ? cube.ChildrenOf(node, rows) : [];
                if (levels[level] is { } every)
                {
                    var present = under.Select(child => child.Item!.Key).ToHashSet();
                    var missing = every.Where(item => !present.Contains(item.Key)).ToArray();
                    if (added.Count + missing.Length > limit)
                        return null;
                    var all = new List<AxisNode>(under.Count + missing.Length);
                    all.AddRange(under);
                    foreach (var item in missing)
                    {
                        var child = new AxisNode(size + added.Count, level, node, item);
                        added.Add(child);
                        all.Add(child);
                    }
                    children[node.Id] = under = all;
                }
                if (level < last)
                {
                    foreach (var child in under)
                    {
                        if (!collapse[level].IsCollapsed(child.Item!.Key))
                            pending.Push(child);
                    }
                }
                if (slicer.Done(1 + under.Count))
                    await slicer.PauseAsync().ConfigureAwait(false);
            }
        }
        return new FilledAxis(size, added, children, levels.Select(level => level is { Length: > 0 }).ToArray());
    }
}

/// <summary>What Items with no data add to an axis (ADR-0885): nodes with ids past the axis's own, which
/// no cell names, and the child lists they stand in.</summary>
/// <param name="size">How many ids the axis's own nodes take.</param>
/// <param name="added">The nodes added, by id from <paramref name="size"/>.</param>
/// <param name="children">The children of each node that has some added.</param>
/// <param name="lists">Whether each level's field lays out Items with no data, and has any.</param>
internal sealed class FilledAxis(int size, IReadOnlyList<AxisNode> added, IReadOnlyDictionary<int, IReadOnlyList<AxisNode>> children, bool[] lists)
{
    /// <summary>Whether the node was added.</summary>
    public bool Holds(int id) => id >= size;

    public AxisNode Node(int id) => added[id - size];

    /// <summary>The children of a node, or null for one whose own are all it has.</summary>
    public IReadOnlyList<AxisNode>? ChildrenOf(int id) => children.TryGetValue(id, out var under) ? under : id >= size ? [] : null;

    /// <summary>Whether an outer Item has nothing to lay out under it: no record carries it, and the field
    /// below shows only Items some record carries.</summary>
    public bool IsBare(AxisNode node) => node.Id >= size && !(node.Level + 1 < lists.Length && lists[node.Level + 1]);
}
