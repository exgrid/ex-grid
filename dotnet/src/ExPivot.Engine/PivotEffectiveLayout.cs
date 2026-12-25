namespace ExPivot.Engine;

/// <summary>
/// The layout the engine asks and lays out for a layout that carries Label Filters (ADR-0641): each
/// filtered field's placement with the Items that fail its filter as its Hidden Items, and no
/// filter. The engine judges the labels — a Pivot Source only leaves Items out — so everything
/// after this step reads Hidden Items alone.
/// </summary>
internal static class PivotEffectiveLayout
{
    /// <summary>The row and column fields that carry a Label Filter, rows first.</summary>
    public static PivotFieldPlacement[] Filtered(PivotLayout layout)
        => layout.Rows.Concat(layout.Columns).Where(placement => placement.LabelFilter is not null).ToArray();

    /// <summary>The question whose answer lists a field's Items: the field alone in Rows, in the groups the layout gives
    /// it, nothing hidden and no value.</summary>
    public static PivotQuery Question(string field, IReadOnlyList<PivotFieldGroup> groups, int maxLeaves)
        => new([new PivotQueryField(field)], [], [], [], maxLeaves) { Groups = groups.Named(field) is { } group ? [group] : [] };

    /// <summary>The Items among <paramref name="items"/> that fail the placement's Label Filter, in
    /// their order: what the effective layout hides of the field.</summary>
    public static PivotItemKey[] Failing(PivotFieldPlacement placement, IEnumerable<PivotItemKey> items, FieldMeta meta, PivotOptions options)
    {
        var filter = placement.LabelFilter ?? throw new InvalidOperationException($"Internal: '{placement.Field}' carries no Label Filter to judge.");
        var labels = new ItemLabels(options);
        return items.Where(key =>
        {
            var item = ItemRef.Of(key);
            return !PivotLabelFilters.Passes(filter, labels.Of(item, meta), key.Kind == PivotItemKind.Blank, ItemLabels.NumberOf(item, meta), options.Culture);
        }).ToArray();
    }

    /// <summary>The layout with each Label Filter replaced by the Hidden Items
    /// <paramref name="hidden"/> gives its field; a layout with no Label Filter is itself. A filtered
    /// field <paramref name="hidden"/> does not name is refused: it would be shown unfiltered.</summary>
    public static PivotLayout Of(PivotLayout layout, IReadOnlyDictionary<string, IReadOnlyList<PivotItemKey>> hidden)
    {
        if (Filtered(layout).Length == 0)
            return layout;
        PivotFieldPlacement[] Resolve(IReadOnlyList<PivotFieldPlacement> placements) => placements.Select(placement =>
        {
            if (placement.LabelFilter is null)
                return placement;
            if (!hidden.TryGetValue(placement.Field, out var failing))
                throw new InvalidOperationException($"Internal: the Label Filter of '{placement.Field}' was not judged.");
            if (placement.HiddenItems.Count > 0)
                throw new InvalidOperationException($"'{placement.Field}' carries Hidden Items and a Label Filter; a field carries one filter at a time (ADR-0641).");
            return placement with { HiddenItems = failing, LabelFilter = null };
        }).ToArray();
        return layout with { Rows = Resolve(layout.Rows), Columns = Resolve(layout.Columns) };
    }
}
