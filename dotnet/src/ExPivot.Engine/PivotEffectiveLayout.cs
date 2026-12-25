namespace ExPivot.Engine;

/// <summary>
/// The layout the engine asks and lays out for a layout that carries Label or Date Filters
/// (ADR-0641, ADR-0882): each
/// filtered field's placement with the Items that fail its filter as its Hidden Items, and no
/// filter. The engine judges the Items — a Pivot Source only leaves Items out — so everything
/// after this step reads Hidden Items alone.
/// </summary>
internal static class PivotEffectiveLayout
{
    /// <summary>The fields whose Items are judged one by one: those with a Label or a Date Filter, rows
    /// first and Filters last.</summary>
    public static PivotFieldPlacement[] Filtered(PivotLayout layout)
        => layout.Rows.Concat(layout.Columns).Concat(layout.Filters).Where(JudgedByItem).ToArray();

    private static bool JudgedByItem(PivotFieldPlacement placement) => placement.LabelFilter is not null || placement.DateFilter is not null;

    /// <summary>The question whose answer lists a field's Items: the field alone in Rows, in the groups the layout gives
    /// it, nothing hidden and no value.</summary>
    public static PivotQuery Question(string field, IReadOnlyList<PivotFieldGroup> groups, int maxLeaves)
        => new([new PivotQueryField(field)], [], [], [], maxLeaves) { Groups = groups.Named(field) is { } group ? [group] : [] };

    /// <summary>The Items among <paramref name="items"/> that fail the placement's Label or Date
    /// Filter, in their order: what the effective layout hides of the field beside its Hidden Items.
    /// <paramref name="today"/> is the day a period is told from.</summary>
    public static PivotItemKey[] Failing(PivotFieldPlacement placement, IEnumerable<PivotItemKey> items, FieldMeta meta, PivotOptions options, DateOnly today)
    {
        var (filter, dates) = (placement.LabelFilter, placement.DateFilter);
        if (!JudgedByItem(placement))
            throw new InvalidOperationException($"Internal: '{placement.Field}' carries no filter of its Items to judge.");
        var labels = new ItemLabels(options);
        return items.Where(key =>
        {
            if (dates is not null && !PivotDateFilters.Passes(dates, key, today))
                return true;
            if (filter is null)
                return false;
            var item = ItemRef.Of(key);
            return !PivotLabelFilters.Passes(filter, labels.Of(item, meta), key.Kind == PivotItemKind.Blank, ItemLabels.NumberOf(item, meta), options.Culture);
        }).ToArray();
    }

    /// <summary>The layout with each Label and Date Filter replaced by the Items
    /// <paramref name="hidden"/> gives its field, hidden beside those its Hidden Items name; a layout
    /// with neither is itself. A filtered
    /// field <paramref name="hidden"/> does not name is refused: it would be shown unfiltered.</summary>
    public static PivotLayout Of(PivotLayout layout, IReadOnlyDictionary<string, IReadOnlyList<PivotItemKey>> hidden)
    {
        if (Filtered(layout).Length == 0)
            return layout;
        PivotFieldPlacement[] Resolve(IReadOnlyList<PivotFieldPlacement> placements) => placements.Select(placement =>
        {
            if (!JudgedByItem(placement))
                return placement;
            if (!hidden.TryGetValue(placement.Field, out var failing))
                throw new InvalidOperationException($"Internal: the filter of '{placement.Field}' was not judged.");
            return placement with { HiddenItems = placement.HiddenItems.Union(failing).ToArray(), LabelFilter = null, DateFilter = null };
        }).ToArray();
        return layout with { Rows = Resolve(layout.Rows), Columns = Resolve(layout.Columns), Filters = Resolve(layout.Filters) };
    }
}
