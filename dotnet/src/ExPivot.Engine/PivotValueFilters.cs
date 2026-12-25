namespace ExPivot.Engine;

/// <summary>
/// Value Filters and Top 10 (ADR-0641): the engine judges them, a Pivot Source only leaves out. Each
/// filter is judged from an answer of its own, the filtered field's axis down to it with the other
/// axis at its grand total, under the Report Filters and every field's Hidden Items and judged
/// filters; fields on the axes apply outermost first, the rows before the columns, each on what the
/// ones before it left. A filter on the outermost field of its axis hides Items; one on a field
/// below hides Item paths, one list a parent, which the question carries as
/// <see cref="PivotQueryField.HiddenPaths"/>. The TypeScript engine's value-filter.ts.
/// </summary>
internal static class PivotValueFilters
{
    /// <summary>One Value Filter to judge: its field's axis and place there.</summary>
    public readonly record struct Step(PivotAxis Axis, int Level);

    /// <summary>Whether the layout carries a Value Filter on a row or column field.</summary>
    public static bool Any(PivotLayout layout) => layout.Rows.Concat(layout.Columns).Any(placement => placement.ValueFilter is not null);

    /// <summary>The row and column fields that carry a Label or a Value Filter, rows first.</summary>
    public static PivotFieldPlacement[] Filtered(PivotLayout layout)
        => layout.Rows.Concat(layout.Columns).Concat(layout.Filters).Where(placement => placement.IsJudged).ToArray();

    /// <summary>The Value Filters of a layout in the order they apply: the rows' outermost first,
    /// then the columns'.</summary>
    public static Step[] Steps(PivotLayout layout)
        => layout.Rows.Select((placement, level) => (placement, Step: new Step(PivotAxis.Rows, level)))
            .Concat(layout.Columns.Select((placement, level) => (placement, Step: new Step(PivotAxis.Columns, level))))
            .Where(each => each.placement.ValueFilter is not null)
            .Select(each => each.Step)
            .ToArray();

    private static IReadOnlyList<PivotFieldPlacement> On(PivotLayout layout, PivotAxis axis) => axis == PivotAxis.Rows ? layout.Rows : layout.Columns;

    private static PivotFieldPlacement Bare(PivotFieldPlacement placement)
        => placement with { LabelFilter = null, DateFilter = null, ValueFilter = null, HiddenPaths = [] };

    /// <summary>
    /// The question a step's filter is judged from, asked of <paramref name="working"/>: the layout
    /// as judged so far, its Label Filters already Hidden Items. The filtered axis down to the
    /// field; the other axis down to its deepest field that hides Item paths, or none; every other
    /// field that hides Items, and the hiding Report Filters, in Filters; the Value Field's field
    /// alone in Values.
    /// </summary>
    public static (PivotLayout Layout, PivotQuery Query) Question(PivotLayout working, Step step, int maxLeaves)
    {
        var placement = On(working, step.Axis)[step.Level];
        var filter = placement.ValueFilter ?? throw new InvalidOperationException($"Internal: '{placement.Field}' carries no Value Filter to judge.");
        if (filter.Value >= working.Values.Count)
            throw new InvalidOperationException($"'{placement.Field}' is filtered by Value Field {filter.Value}, and the layout has {working.Values.Count} (ADR-0641).");
        var valueField = working.Values[filter.Value];
        var other = step.Axis == PivotAxis.Rows ? working.Columns : working.Rows;
        var deepest = -1;
        for (var level = 0; level < other.Count; level++)
        {
            if (other[level].HiddenPaths.Count > 0)
                deepest = level;
        }
        // The fields kept on the axes keep the paths judged before; every other field hides Items alone.
        var own = On(working, step.Axis).Take(step.Level + 1).Select(p => Bare(p) with { HiddenPaths = p.HiddenPaths }).ToArray();
        var across = other.Take(deepest + 1).Select(p => Bare(p) with { HiddenPaths = p.HiddenPaths }).ToArray();
        var filters = working.Filters
            .Concat(On(working, step.Axis).Skip(step.Level + 1).Select(Bare))
            .Concat(other.Skip(deepest + 1).Select(Bare))
            .Where(each => each.HiddenItems.Count > 0)
            .ToArray();
        var layout = new PivotLayout
        {
            Groups = working.Groups,
            CalculatedFields = working.CalculatedFields,
            Rows = step.Axis == PivotAxis.Rows ? own : across,
            Columns = step.Axis == PivotAxis.Rows ? across : own,
            Filters = filters,
            Values = [new PivotValueField(valueField.Field, valueField.Aggregation) { CustomAggregation = valueField.CustomAggregation }],
        };
        return (layout, PivotQuery.For(layout, maxLeaves));
    }

    /// <summary>The Item paths a step's filter hides, from the cube of the answer to
    /// <see cref="Question"/>: each the Items of the filtered axis from the outermost down to the
    /// field's.</summary>
    public static IReadOnlyList<PivotItemKey>[] Failing(PivotLayout working, Step step, PivotCube cube)
    {
        var placement = On(working, step.Axis)[step.Level];
        var filter = placement.ValueFilter ?? throw new InvalidOperationException($"Internal: '{placement.Field}' carries no Value Filter to judge.");
        var valueField = working.Values[filter.Value];
        var computed = PivotCalculatedFields.ComputedBy(working, valueField);
        var root = step.Axis == PivotAxis.Rows ? cube.RowRoot : cube.ColumnRoot;
        var otherRoot = step.Axis == PivotAxis.Rows ? cube.ColumnRoot : cube.RowRoot;
        double? Figure(AxisNode node)
        {
            var read = step.Axis == PivotAxis.Rows ? cube.Read(node, otherRoot, valueField, computed) : cube.Read(otherRoot, node, valueField, computed);
            return read.IsEmpty || read.IsError ? null : read.Number;
        }
        var failing = new List<IReadOnlyList<PivotItemKey>>();
        // Each parent's children at the field's level are judged together: Top 10 keeps a count under each parent.
        IEnumerable<AxisNode> parents = [root];
        for (var level = 0; level < step.Level; level++)
            parents = parents.SelectMany(parent => parent.Children).ToArray();
        foreach (var parent in parents)
        {
            var siblings = parent.Children;
            var kept = Kept(filter, siblings.Select(Figure).ToArray());
            for (var i = 0; i < siblings.Count; i++)
            {
                if (!kept[i])
                    failing.Add(PathOf(siblings[i]));
            }
        }
        return failing.ToArray();
    }

    private static PivotItemKey[] PathOf(AxisNode node)
    {
        var keys = new List<PivotItemKey>();
        for (var at = node; at?.Item is { } item; at = at.Parent)
            keys.Insert(0, item.PublicKey);
        return keys.ToArray();
    }

    /// <summary>
    /// Which of a parent's children a Value Filter keeps, by their figures (ADR-0641): a figure that
    /// is not a number passes no comparison and is never kept by Top 10. A comparison judges each
    /// alone, a between including both bounds in either order. Top 10 orders them, the largest
    /// first for top and the smallest first for bottom, and keeps a count of Items, or Items until
    /// their figures reach a percentage of the children's total or a sum, the one that reaches it
    /// included; every Item that shares the last place kept is kept too.
    /// </summary>
    public static bool[] Kept(PivotValueFilter filter, IReadOnlyList<double?> figures)
    {
        var kept = new bool[figures.Count];
        if (filter.Comparison is not (PivotValueComparison.Top or PivotValueComparison.Bottom))
        {
            for (var i = 0; i < kept.Length; i++)
                kept[i] = figures[i] is { } figure && Compares(filter, figure);
            return kept;
        }
        var top = filter.Comparison == PivotValueComparison.Top;
        // A stable order, as the script's toSorted keeps ties in their places.
        var ranked = figures.Select((figure, at) => (Figure: figure, At: at))
            .Where(entry => entry.Figure is not null)
            .Select(entry => (Figure: entry.Figure!.Value, entry.At))
            .ToArray();
        ranked = top ? ranked.OrderByDescending(entry => entry.Figure).ToArray() : ranked.OrderBy(entry => entry.Figure).ToArray();
        var taken = 0;
        if (filter.Basis == PivotTopBasis.Items)
        {
            taken = (int)Math.Min(filter.Operand, ranked.Length);
        }
        else
        {
            var target = filter.Basis == PivotTopBasis.Percent ? ranked.Sum(entry => entry.Figure) * filter.Operand / 100 : filter.Operand;
            var reached = 0.0;
            while (taken < ranked.Length)
            {
                reached += ranked[taken].Figure;
                taken++;
                if (reached >= target)
                    break;
            }
        }
        if (taken == 0)
            return kept;
        var last = ranked[taken - 1].Figure;
        foreach (var (figure, at) in ranked)
        {
            if (top ? figure >= last : figure <= last)
                kept[at] = true;
        }
        return kept;
    }

    private static bool Compares(PivotValueFilter filter, double figure)
    {
        var operand = filter.Operand;
        var low = Math.Min(operand, filter.Operand2 ?? operand);
        var high = Math.Max(operand, filter.Operand2 ?? operand);
        return filter.Comparison switch
        {
            PivotValueComparison.Equals => figure == operand,
            PivotValueComparison.DoesNotEqual => figure != operand,
            PivotValueComparison.GreaterThan => figure > operand,
            PivotValueComparison.GreaterThanOrEqual => figure >= operand,
            PivotValueComparison.LessThan => figure < operand,
            PivotValueComparison.LessThanOrEqual => figure <= operand,
            PivotValueComparison.Between => figure >= low && figure <= high,
            PivotValueComparison.NotBetween => figure < low || figure > high,
            _ => throw new ArgumentOutOfRangeException(nameof(filter), filter.Comparison, "Top 10 is not a comparison."),
        };
    }

    /// <summary><paramref name="working"/> with a step's filter replaced by what it hides: Hidden
    /// Items for the outermost field of its axis, Item paths below it.</summary>
    public static PivotLayout WithJudged(PivotLayout working, Step step, IReadOnlyList<PivotItemKey>[] failing)
    {
        var placements = On(working, step.Axis).ToArray();
        var placement = placements[step.Level];
        placements[step.Level] = step.Level == 0
            ? placement with { ValueFilter = null, ShowItemsWithNoData = false, HiddenItems = placement.HiddenItems.Union(failing.Select(path => path[0])).ToArray() }
            : placement with { ValueFilter = null, ShowItemsWithNoData = false, HiddenPaths = failing };
        return step.Axis == PivotAxis.Rows ? working with { Rows = placements } : working with { Columns = placements };
    }

    /// <summary>What a judged layout hides of each field <paramref name="layout"/> filters
    /// (ADR-0641): its Hidden Items, and its Item paths where a Value Filter below the outermost
    /// field hides those.</summary>
    public static PivotQueryField[] JudgedHiding(PivotLayout layout, PivotLayout judged)
        => Filtered(layout).Select(filtered =>
        {
            var placement = judged.Rows.Concat(judged.Columns).Concat(judged.Filters).FirstOrDefault(each => each.Field == filtered.Field)
                ?? throw new InvalidOperationException($"Internal: the report was laid out without '{filtered.Field}'.");
            return new PivotQueryField(filtered.Field, placement.HiddenItems, placement.HiddenPaths);
        }).ToArray();

    /// <summary>The layout judged as <paramref name="hiding"/> says (ADR-0641): each filtered field
    /// with no filter, and what <paramref name="hiding"/> gives it hidden. A filtered field
    /// <paramref name="hiding"/> does not name is refused: it would be shown unfiltered.</summary>
    public static PivotLayout JudgedAs(PivotLayout layout, IReadOnlyList<PivotQueryField> hiding)
    {
        var given = hiding.ToDictionary(field => field.Field, StringComparer.Ordinal);
        PivotFieldPlacement[] Resolve(IReadOnlyList<PivotFieldPlacement> placements) => placements.Select(placement =>
        {
            if (!placement.IsJudged)
                return placement;
            if (!given.TryGetValue(placement.Field, out var judged))
                throw new InvalidOperationException($"Internal: the filter of '{placement.Field}' was not judged.");
            return Bare(placement) with { HiddenItems = judged.HiddenItems, HiddenPaths = judged.HiddenPaths };
        }).ToArray();
        return layout with { Rows = Resolve(layout.Rows), Columns = Resolve(layout.Columns), Filters = Resolve(layout.Filters) };
    }

    /// <summary>The Item paths a judged layout hides, as text that tells two judged layouts apart
    /// where the layout's JSON, which never carries them, does not.</summary>
    public static string PathsName(PivotLayout layout)
        => string.Join('\u0001', layout.Rows.Concat(layout.Columns).Where(p => p.HiddenPaths.Count > 0)
            .Select(p => $"{p.Field}\u0002{string.Join('\u0002', p.HiddenPaths.Select(path => string.Join('\u0003', path)))}"));

    /// <summary>What a question's fields hide, as the records behind one of its cells are asked
    /// for: each placed field's Hidden Items, and the Item paths with the fields each names, the
    /// axis's from the outermost down (ADR-0641).</summary>
    public static (PivotQueryField[] HiddenItems, IReadOnlyList<PivotFieldItem>[] HiddenPaths) DetailsHiding(PivotQuery query)
    {
        var hiddenItems = query.Placed.Where(field => field.HiddenItems.Count > 0)
            .Select(field => new PivotQueryField(field.Field, field.HiddenItems)).ToArray();
        var hiddenPaths = new List<IReadOnlyList<PivotFieldItem>>();
        foreach (var axis in new[] { query.Rows, query.Columns })
        {
            foreach (var field in axis)
            {
                foreach (var path in field.HiddenPaths)
                    hiddenPaths.Add(path.Select((item, level) => new PivotFieldItem(axis[level].Field, item)).ToArray());
            }
        }
        return (hiddenItems, hiddenPaths.ToArray());
    }
}
