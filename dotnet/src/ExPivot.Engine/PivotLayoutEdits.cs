namespace ExPivot.Engine;

/// <summary>A placed entry of an Area, as the Field List shows it (ADR-0061): a field in
/// Filters, Rows or Columns, a Value Field, or Σ Values, wherever it stands among them.</summary>
/// <param name="Area">The Area it stands in.</param>
/// <param name="Index">Its index in that Area's list of the layout; −1 for Σ Values.</param>
public readonly record struct PivotEntry(PivotArea Area, int Index)
{
    /// <summary>Σ Values, standing in the Area its axis names.</summary>
    public static PivotEntry ValuesPseudoField(PivotAxis axis)
        => new(axis == PivotAxis.Rows ? PivotArea.Rows : PivotArea.Columns, -1);

    /// <summary>Whether this is Σ Values.</summary>
    public bool IsValuesPseudoField => Index == -1;
}

/// <summary>Why the Field List refused an edit (ADR-0060/0061).</summary>
public enum PivotRefusal
{
    /// <summary>The edit would hide every Item of a field.</summary>
    HidesEveryItem = 0,

    /// <summary>Another Value Field, or a Pivot Field, already has the caption.</summary>
    CaptionTaken,

    /// <summary>A caption of a Value Field's own may not be empty.</summary>
    CaptionEmpty,

    /// <summary>The number format cannot be used (<see cref="PivotNumberFormat.Check"/>).</summary>
    NumberFormatInvalid,
}

/// <summary>An edit that may be refused: the layout it produced, or the unchanged layout and why
/// not.</summary>
/// <param name="Layout">The new layout, or the one given when refused.</param>
/// <param name="Refusal">Why the edit was refused, or null.</param>
public sealed record PivotEditResult(PivotLayout Layout, PivotRefusal? Refusal = null)
{
    /// <summary>Whether the edit was refused.</summary>
    public bool IsRefused => Refusal is not null;

    /// <summary>The id of the refusal's sentence in <see cref="PivotWords"/>, or null.</summary>
    public string? RefusalWord => Refusal switch
    {
        null => null,
        PivotRefusal.HidesEveryItem => "refused-hides-every-item",
        PivotRefusal.CaptionTaken => "refused-caption-taken",
        PivotRefusal.CaptionEmpty => "refused-caption-empty",
        _ => "refused-number-format",
    };
}

/// <summary>
/// One choice of the Layout menu on the Pivot Toolbar (ADR-0061): Excel's Design tab settings,
/// under Excel's names, in Excel's order — Subtotals, Grand Totals, then Report Layout. Excel's
/// Blank Rows is left out: the engine has no blank row.
/// </summary>
public enum PivotLayoutChoice
{
    /// <summary>Subtotals: Do Not Show Subtotals — no field in Rows or Columns has one.</summary>
    DoNotShowSubtotals = 0,

    /// <summary>Subtotals: Show all Subtotals at Bottom of Group.</summary>
    ShowSubtotalsAtBottom,

    /// <summary>Subtotals: Show all Subtotals at Top of Group.</summary>
    ShowSubtotalsAtTop,

    /// <summary>Grand Totals: Off for Rows and Columns.</summary>
    GrandTotalsOff,

    /// <summary>Grand Totals: On for Rows and Columns.</summary>
    GrandTotalsOn,

    /// <summary>Grand Totals: On for Rows Only — Excel's grand totals for rows, which is the
    /// <c>Grand Total</c> column at the right (<see cref="PivotLayout.GrandTotalColumn"/>, ADR-0060).</summary>
    GrandTotalsOnRowsOnly,

    /// <summary>Grand Totals: On for Columns Only — Excel's grand totals for columns, which is the
    /// <c>Grand Total</c> row at the bottom (<see cref="PivotLayout.GrandTotalRow"/>, ADR-0060).</summary>
    GrandTotalsOnColumnsOnly,

    /// <summary>Report Layout: Show in Compact Form.</summary>
    CompactForm,

    /// <summary>Report Layout: Show in Outline Form.</summary>
    OutlineForm,

    /// <summary>Report Layout: Show in Tabular Form.</summary>
    TabularForm,

    /// <summary>Report Layout: Repeat All Item Labels.</summary>
    RepeatItemLabels,

    /// <summary>Report Layout: Do Not Repeat Item Labels.</summary>
    DoNotRepeatItemLabels,
}

/// <summary>
/// What each Field List gesture means (ADR-0061), as pure functions from a layout to the next.
/// The component, a substituted Chrome and a server apply the same rules: a field stands at most
/// once across Filters, Rows and Columns and its settings travel with it; it may stand in Values
/// any number of times; Σ Values stands in Rows or Columns only, at any place among their fields
/// (ADR-0782); and an index is where the entry is inserted among the Area's entries as they stand
/// (<see cref="EntriesIn"/>), Σ Values counted where it stands, the entries' count being the end.
/// </summary>
public static class PivotLayoutEdits
{
    /// <summary>An Area's entries in the order the Field List shows them, Σ Values among them where it
    /// stands (ADR-0782): the entries the indexes of <see cref="Place"/> and <see cref="Move"/>
    /// count.</summary>
    public static IReadOnlyList<PivotEntry> EntriesIn(PivotLayout layout, PivotArea area)
    {
        ArgumentNullException.ThrowIfNull(layout);
        var count = area == PivotArea.Values ? layout.Values.Count : layout.PlacementsIn(area).Count;
        var entries = Enumerable.Range(0, count).Select(index => new PivotEntry(area, index)).ToList();
        if (PlaceIn(layout, area) is { } place)
            entries.Insert(place, PivotEntry.ValuesPseudoField(layout.ValuesAxis));
        return entries;
    }

    /// <summary>The Aggregation a new Value Field of a field takes: Sum for a field declared
    /// Number, Count for any other (ADR-0060).</summary>
    public static PivotAggregation DefaultAggregation(PivotFieldInfo field)
    {
        ArgumentNullException.ThrowIfNull(field);
        return field.Type == PivotFieldType.Number ? PivotAggregation.Sum : PivotAggregation.Count;
    }

    /// <summary>Ticking a field (ADR-0061): one standing nowhere goes to the end of Values when it
    /// is declared Number, and last among the fields of Rows otherwise, before Σ Values where that is
    /// innermost (ADR-0782); one in groups goes to Rows whatever it is declared (ADR-0783). A field already
    /// standing somewhere is left where it is.</summary>
    public static PivotLayout Tick(PivotLayout layout, PivotFieldInfo field)
    {
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(field);
        if (layout.Places(field.Name))
            return layout;
        return field.Type == PivotFieldType.Number && layout.Groups.Named(field.Name) is null
            ? layout with { Values = [.. layout.Values, new PivotValueField(field.Name, DefaultAggregation(field))] }
            : Insert(layout, PivotArea.Rows, new PivotFieldPlacement(field.Name), LastFieldIndex(layout, PivotArea.Rows));
    }

    // The index that puts a field last among an Area's fields and leaves an innermost Σ Values innermost
    // (ADR-0782): where an edit that names no place puts one.
    private static int LastFieldIndex(PivotLayout layout, PivotArea area)
    {
        var entries = EntriesIn(layout, area);
        return entries.Count > 0 && entries[^1].IsValuesPseudoField ? entries.Count - 1 : entries.Count;
    }

    /// <summary>Unticking a field: it leaves every Area it stands in, each of its Value Fields
    /// included (ADR-0061).</summary>
    public static PivotLayout Untick(PivotLayout layout, string field)
    {
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(field);
        var result = layout;
        while (result.PlacementOf(field) is { } at)
            result = RemovePlacement(result, at.Area, at.Index);
        for (var i = result.Values.Count - 1; i >= 0; i--)
        {
            if (result.Values[i].Field == field)
                result = RemoveValue(result, i);
        }
        return Same(layout, result) ? layout : result;
    }

    /// <summary>A field dropped from the list of fields on an Area at <paramref name="index"/>
    /// (ADR-0061): in Values it is a new Value Field, whatever else it stands in; in Filters,
    /// Rows or Columns it is placed there, moving out of whichever of them it stood in, with its
    /// settings. A group with a name of its own takes no place in Values, where a field is the source's
    /// (ADR-0783), and a calculated field none anywhere else (ADR-0914): the layout is the one given.</summary>
    public static PivotLayout Place(PivotLayout layout, PivotFieldInfo field, PivotArea area, int index)
    {
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(field);
        if (area == PivotArea.Values)
            return IsOwnGroup(layout, field.Name) ? layout : InsertValue(layout, new PivotValueField(field.Name, DefaultAggregation(field)), index);
        CheckArea(area);
        if (layout.CalculatedFields.Named(field.Name) is not null)
            return layout;
        if (layout.PlacementOf(field.Name) is { } at)
            return Move(layout, new PivotEntry(at.Area, at.Index), area, index, field);
        return Insert(layout, area, new PivotFieldPlacement(field.Name), index);
    }

    /// <summary>
    /// A placed entry dropped on an Area at <paramref name="index"/> (ADR-0061). Within its own
    /// Area it is a reorder. A field moving between Filters, Rows and Columns keeps its settings;
    /// one moving to Values leaves its Area and becomes a Value Field; a Value Field moving to
    /// another Area leaves Values and its field is placed there. Σ Values moves within and between
    /// Rows and Columns only (ADR-0782); anywhere else it stays.
    /// </summary>
    /// <param name="layout">The layout as it stands.</param>
    /// <param name="entry">What was dragged.</param>
    /// <param name="area">Where it was dropped.</param>
    /// <param name="index">Where in that Area, before the entry at this index of
    /// <see cref="EntriesIn"/>; their count for the end.</param>
    /// <param name="field">The dragged entry's field — its declared type decides a new Value
    /// Field's Aggregation. Not read for Σ Values.</param>
    public static PivotLayout Move(PivotLayout layout, PivotEntry entry, PivotArea area, int index, PivotFieldInfo? field)
    {
        ArgumentNullException.ThrowIfNull(layout);
        if (entry.IsValuesPseudoField)
        {
            return area switch
            {
                PivotArea.Rows => MoveValuesPseudoField(layout, PivotAxis.Rows, index),
                PivotArea.Columns => MoveValuesPseudoField(layout, PivotAxis.Columns, index),
                _ => layout,
            };
        }
        ArgumentNullException.ThrowIfNull(field);

        if (entry.Area == PivotArea.Values)
        {
            CheckIndex(layout.Values.Count, entry.Index);
            var value = layout.Values[entry.Index];
            if (field.Name != value.Field)
                throw new ArgumentException($"The dragged Value Field is '{value.Field}', not '{field.Name}'.", nameof(field));
            if (area == PivotArea.Values)
                return MoveValue(layout, entry.Index, index);
            if (layout.CalculatedFields.Named(value.Field) is not null)
                return layout;
            var withoutValue = RemoveValue(layout, entry.Index);
            // Σ Values, which the index counts, may have left with the Value Field.
            var to = PlaceIn(layout, area) is { } values && index > values && PlaceIn(withoutValue, area) is null ? index - 1 : index;
            if (withoutValue.PlacementOf(value.Field) is { } placed)
                return Move(withoutValue, new PivotEntry(placed.Area, placed.Index), area, to, field);
            return Insert(withoutValue, area, new PivotFieldPlacement(value.Field), to);
        }

        CheckArea(entry.Area);
        var from = layout.PlacementsIn(entry.Area);
        CheckIndex(from.Count, entry.Index);
        var placement = from[entry.Index];
        if (field.Name != placement.Field)
            throw new ArgumentException($"The dragged field is '{placement.Field}', not '{field.Name}'.", nameof(field));
        if (area == PivotArea.Values)
        {
            if (IsOwnGroup(layout, placement.Field))
                return layout;
            var without = RemovePlacement(layout, entry.Area, entry.Index);
            return InsertValue(without, new PivotValueField(placement.Field, DefaultAggregation(field)), index);
        }
        CheckArea(area);
        if (area == entry.Area)
        {
            var at = PlaceIn(layout, area) is { } values && values <= entry.Index ? entry.Index + 1 : entry.Index;
            var target = Math.Clamp(index, 0, EntriesIn(layout, area).Count);
            if (target == at || target == at + 1)
                return layout;
            return Insert(RemovePlacement(layout, area, entry.Index), area, placement, target > at ? target - 1 : target);
        }
        var removed = RemovePlacement(layout, entry.Area, entry.Index);
        // A field in Filters carries no Label or Value Filter (ADR-0641): one moving there leaves it behind.
        // Its Date Filter goes with it (ADR-0882).
        var moved = area == PivotArea.Filters && (placement.LabelFilter is not null || placement.ValueFilter is not null)
            ? placement with { LabelFilter = null, ValueFilter = null }
            : placement;
        return Insert(removed, area, moved, index);
    }

    /// <summary>Removing an entry — Remove Field, or dragging it back to the list of fields
    /// (ADR-0061). Σ Values cannot be removed: it leaves when fewer than two Value Fields
    /// remain.</summary>
    public static PivotLayout Remove(PivotLayout layout, PivotEntry entry)
    {
        ArgumentNullException.ThrowIfNull(layout);
        if (entry.IsValuesPseudoField)
            return layout;
        if (entry.Area == PivotArea.Values)
        {
            CheckIndex(layout.Values.Count, entry.Index);
            return RemoveValue(layout, entry.Index);
        }
        CheckArea(entry.Area);
        CheckIndex(layout.PlacementsIn(entry.Area).Count, entry.Index);
        return RemovePlacement(layout, entry.Area, entry.Index);
    }

    /// <summary>
    /// A field's Hidden Items, as Filter… applies them (ADR-0060/0061): refused when they would
    /// hide every one of <paramref name="items"/> — the field's Items in the snapshot — because a
    /// report of nothing reads as "no data". A key hidden that no Item carries is kept: it hides
    /// the Item if a later snapshot brings it.
    /// </summary>
    public static PivotEditResult SetHiddenItems(
        PivotLayout layout, string field, IEnumerable<PivotItemKey> hidden, IReadOnlyCollection<PivotItemKey> items)
    {
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(field);
        ArgumentNullException.ThrowIfNull(hidden);
        ArgumentNullException.ThrowIfNull(items);
        var set = hidden.Distinct().ToArray();
        var hiddenSet = set.ToHashSet();
        if (items.Count > 0 && items.All(hiddenSet.Contains))
            return new PivotEditResult(layout, PivotRefusal.HidesEveryItem);
        return new PivotEditResult(Update(layout, field, p => BesideOthers(layout, p) with { HiddenItems = set }));
    }

    private static PivotFieldPlacement WithoutFilters(PivotFieldPlacement placement)
        => placement with { HiddenItems = [], LabelFilter = null, DateFilter = null, ValueFilter = null };

    // The placement a filter is set on: with nothing else that filters it, since a field carries one
    // filter at a time (ADR-0641), or with all it carries where the layout lets it carry several
    // (ADR-0882).
    private static PivotFieldPlacement BesideOthers(PivotLayout layout, PivotFieldPlacement placement)
        => layout.MultipleFilters ? placement : WithoutFilters(placement);

    /// <summary>Everything that filters a field taken away, as Clear Filter does: its Hidden Items and
    /// each filter it carries.</summary>
    public static PivotLayout ClearFilters(PivotLayout layout, string field)
    {
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(field);
        return Update(layout, field, p => p.FiltersCarried == 0 ? p : WithoutFilters(p));
    }

    /// <summary>Whether a field of the layout carries more than one filter, which only a layout that
    /// allows it does (ADR-0882).</summary>
    public static bool CarriesSeveralFilters(PivotLayout layout)
    {
        ArgumentNullException.ThrowIfNull(layout);
        return layout.Filters.Concat(layout.Rows).Concat(layout.Columns).Any(p => p.FiltersCarried > 1);
    }

    /// <summary>Whether a field may carry several filters at once: Excel's "Allow multiple filters per
    /// field" (ADR-0882). Refused turned off while a field carries several, which would drop some of
    /// them and change the figures unasked.</summary>
    public static PivotLayout SetMultipleFilters(PivotLayout layout, bool allowed)
    {
        ArgumentNullException.ThrowIfNull(layout);
        if (layout.MultipleFilters == allowed)
            return layout;
        if (!allowed && CarriesSeveralFilters(layout))
            throw new ArgumentException("A field of the layout carries several filters; clear all but one before a field may carry one alone (ADR-0882).", nameof(allowed));
        return layout with { MultipleFilters = allowed };
    }

    /// <summary>The Date Filter of a field of dates, as Date Filters… applies it, or null for none
    /// (ADR-0882). It clears the field's other filters, unless the layout lets a field carry several. A
    /// field in any Area but Values carries one.</summary>
    public static PivotLayout SetDateFilter(PivotLayout layout, string field, PivotDateFilter? filter)
    {
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(field);
        return Update(layout, field, p => p.DateFilter == filter ? p
            : filter is null ? p with { DateFilter = null } : BesideOthers(layout, p) with { DateFilter = filter });
    }

    /// <summary>
    /// A field's Label Filter, as Label Filters… applies it, or null for none (ADR-0641). It clears the
    /// field's other filters and its Hidden Items, unless the layout lets a field carry several
    /// (ADR-0882). Refused for a field in Filters, which carries none.
    /// </summary>
    public static PivotLayout SetLabelFilter(PivotLayout layout, string field, PivotLabelFilter? filter)
    {
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(field);
        if (layout.PlacementOf(field) is { Area: PivotArea.Filters })
            throw new ArgumentException($"'{field}' stands in Filters; only a row or column field carries a Label Filter (ADR-0641).", nameof(field));
        return Update(layout, field, p =>
        {
            if (filter is null)
                return p.LabelFilter is null ? p : p with { LabelFilter = null };
            return p.LabelFilter == filter ? p : BesideOthers(layout, p) with { LabelFilter = filter };
        });
    }

    /// <summary>
    /// A field's Value Filter, as Value Filters… or Top 10… applies it, or null for none (ADR-0641). It
    /// clears the field's other filters and its Hidden Items, unless the layout lets a field carry
    /// several (ADR-0882). Refused for a field in Filters, and for a Value Field the layout does not have.
    /// </summary>
    public static PivotLayout SetValueFilter(PivotLayout layout, string field, PivotValueFilter? filter)
    {
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(field);
        if (layout.PlacementOf(field) is { Area: PivotArea.Filters })
            throw new ArgumentException($"'{field}' stands in Filters; only a row or column field carries a Value Filter (ADR-0641).", nameof(field));
        return Update(layout, field, p =>
        {
            if (filter is null)
                return p.ValueFilter is null ? p : p with { ValueFilter = null };
            if (filter.Value >= layout.Values.Count)
                throw new ArgumentOutOfRangeException(nameof(filter), filter.Value, $"The layout has {layout.Values.Count} Value Fields, and the Value Filter names {filter.Value}.");
            return p.ValueFilter == filter ? p : BesideOthers(layout, p) with { ValueFilter = filter };
        });
    }

    /// <summary>
    /// A field's slicer, as Add as Slicer and Remove Slicer set it, or null for none (ADR-0881). A
    /// field that stands nowhere among Filters, Rows and Columns is placed last in Filters, since what
    /// filters a report stands in an Area; one that has its slicer taken away stays where it stands,
    /// and its filter with it. A timeline's level is changed the same way (ADR-0883).
    /// </summary>
    public static PivotLayout SetSlicer(PivotLayout layout, string field, PivotSlicer? slicer)
    {
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(field);
        if (slicer is { } kind && !Enum.IsDefined(kind))
            throw new ArgumentOutOfRangeException(nameof(slicer), slicer, "Not a slicer (ADR-0881).");
        if (layout.PlacementOf(field) is null)
            return slicer is null ? layout : Insert(layout, PivotArea.Filters, new PivotFieldPlacement(field) { Slicer = slicer }, layout.Filters.Count);
        return Update(layout, field, p => p.Slicer == slicer ? p : p with { Slicer = slicer });
    }

    /// <summary>Whether a field shows its Items with no data, as Excel's "Show items with no data" sets
    /// it (ADR-0885).</summary>
    public static PivotLayout SetShowItemsWithNoData(PivotLayout layout, string field, bool show)
    {
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(field);
        return Update(layout, field, p => p.ShowItemsWithNoData == show ? p : p with { ShowItemsWithNoData = show });
    }

    /// <summary>What a value cell with no value shows, or nothing for null or empty text
    /// (ADR-0885).</summary>
    public static PivotLayout SetEmptyCells(PivotLayout layout, string? text)
    {
        ArgumentNullException.ThrowIfNull(layout);
        return (layout.EmptyCells ?? "") == (text ?? "") ? layout : layout with { EmptyCells = text };
    }

    /// <summary>A field's Item order — Sort A to Z, Z to A, or by a Value Field.</summary>
    public static PivotLayout SetSort(PivotLayout layout, string field, PivotSort sort)
    {
        ArgumentNullException.ThrowIfNull(sort);
        if (sort.ByValue is { } byValue && (byValue < 0 || byValue >= layout.Values.Count))
            throw new ArgumentOutOfRangeException(nameof(sort), byValue, $"The layout has {layout.Values.Count} Value Fields.");
        return Update(layout, field, p => p.Sort == sort ? p : p with { Sort = sort });
    }

    /// <summary>A field's subtotals: Automatic (true) or None.</summary>
    public static PivotLayout SetSubtotals(PivotLayout layout, string field, bool subtotals)
        => Update(layout, field, p => p.Subtotals == subtotals ? p : p with { Subtotals = subtotals });

    /// <summary>One Item collapsed or expanded, wherever it appears (ADR-0060).</summary>
    public static PivotLayout SetCollapsed(PivotLayout layout, string field, PivotItemKey item, bool collapsed)
    {
        ArgumentNullException.ThrowIfNull(item);
        return Update(layout, field, p =>
        {
            if (p.IsCollapsed(item) == collapsed)
                return p;
            var toggled = p.ToggledItems.Contains(item)
                ? p.ToggledItems.Where(key => !key.Equals(item)).ToArray()
                : [.. p.ToggledItems, item];
            return p with { ToggledItems = toggled };
        });
    }

    /// <summary>Expand or Collapse Entire Field: every Item of the field, with no exception.</summary>
    public static PivotLayout SetFieldCollapsed(PivotLayout layout, string field, bool collapsed)
        => Update(layout, field, p => p.Collapsed == collapsed && p.ToggledItems.Count == 0
            ? p
            : p with { Collapsed = collapsed, ToggledItems = [] });

    /// <summary>
    /// A Value Field's settings, as Value Field Settings… applies them (ADR-0060/0061): refused
    /// when its own caption is empty, or is another Value Field's caption or a Pivot Field's,
    /// or when its number format cannot be used.
    /// </summary>
    /// <param name="layout">The layout the Value Field stands in.</param>
    /// <param name="index">The Value Field's place in Values.</param>
    /// <param name="value">Its new settings.</param>
    /// <param name="fields">The declared Pivot Fields, by name.</param>
    /// <param name="options">The report's options, whose words caption the other Value Fields: a
    /// caption is compared with the captions the report shows, so under
    /// <see cref="PivotWords.Japanese"/> <c>合計 / Amount</c> beside a Sum of Amount is taken and
    /// <c>Sum of Amount</c> is not. <see cref="PivotOptions.Default"/>, the English words, when
    /// left out.</param>
    public static PivotEditResult SetValueField(
        PivotLayout layout, int index, PivotValueField value, IReadOnlyDictionary<string, PivotFieldInfo> fields,
        PivotOptions? options = null)
    {
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(value);
        ArgumentNullException.ThrowIfNull(fields);
        CheckIndex(layout.Values.Count, index);
        if (value.Caption is { } caption)
        {
            if (caption.Trim().Length == 0)
                return new PivotEditResult(layout, PivotRefusal.CaptionEmpty);
            var others = layout.Values.Where((_, i) => i != index).ToArray();
            var named = PivotCalculatedFields.With(fields, layout);
            var otherCaptions = ValueCaptions.Resolve(others, named, options);
            if (otherCaptions.Contains(caption, StringComparer.OrdinalIgnoreCase)
                || named.Values.Any(f => string.Equals(f.Caption, caption, StringComparison.OrdinalIgnoreCase)))
                return new PivotEditResult(layout, PivotRefusal.CaptionTaken);
        }
        if (value.NumberFormat is { } format && PivotNumberFormat.Check(format) is not null)
            return new PivotEditResult(layout, PivotRefusal.NumberFormatInvalid);
        var values = layout.Values.ToArray();
        values[index] = value;
        return new PivotEditResult(layout with { Values = values });
    }

    // ---- The Layout menu (ADR-0061) -----------------------------------------------------------

    /// <summary>
    /// A Layout menu choice applied (ADR-0061), as Excel's Design tab applies it. The Subtotals
    /// choices set every field in Rows and Columns — Automatic, or None — and, for the two that
    /// show them, where they stand; the Grand Totals choices set the two switches; the Report
    /// Layout choices set the form, or whether the Outline and Tabular forms repeat their outer
    /// Items' labels. Everything else in the layout is kept, and a choice that changes nothing in
    /// the layout returns the instance it was given.
    /// </summary>
    public static PivotLayout Choose(PivotLayout layout, PivotLayoutChoice choice)
    {
        ArgumentNullException.ThrowIfNull(layout);
        return choice switch
        {
            PivotLayoutChoice.DoNotShowSubtotals => WithSubtotals(layout, false),
            PivotLayoutChoice.ShowSubtotalsAtBottom => WithSubtotalsAt(WithSubtotals(layout, true), atTop: false),
            PivotLayoutChoice.ShowSubtotalsAtTop => WithSubtotalsAt(WithSubtotals(layout, true), atTop: true),
            PivotLayoutChoice.GrandTotalsOff => WithGrandTotals(layout, row: false, column: false),
            PivotLayoutChoice.GrandTotalsOn => WithGrandTotals(layout, row: true, column: true),
            PivotLayoutChoice.GrandTotalsOnRowsOnly => WithGrandTotals(layout, row: false, column: true),
            PivotLayoutChoice.GrandTotalsOnColumnsOnly => WithGrandTotals(layout, row: true, column: false),
            PivotLayoutChoice.CompactForm => WithForm(layout, PivotReportForm.Compact),
            PivotLayoutChoice.OutlineForm => WithForm(layout, PivotReportForm.Outline),
            PivotLayoutChoice.TabularForm => WithForm(layout, PivotReportForm.Tabular),
            PivotLayoutChoice.RepeatItemLabels => layout.RepeatItemLabels ? layout : layout with { RepeatItemLabels = true },
            PivotLayoutChoice.DoNotRepeatItemLabels => layout.RepeatItemLabels ? layout with { RepeatItemLabels = false } : layout,
            _ => throw new ArgumentOutOfRangeException(nameof(choice), choice, "Unknown PivotLayoutChoice."),
        };
    }

    /// <summary>
    /// Whether <paramref name="choice"/> is what the report shows now — the Layout menu marks it
    /// (ADR-0061). Read from what is painted: in the Tabular form, which puts every subtotal at the
    /// bottom, Show at Bottom is the current Subtotals choice whatever the layout's setting; in the
    /// Compact form, which has no outer label columns, neither label choice is. With no field in
    /// Rows or Columns there is nothing to subtotal and no Subtotals choice is current, and with
    /// fields that disagree, none is.
    /// </summary>
    public static bool IsChosen(PivotLayout layout, PivotLayoutChoice choice)
    {
        ArgumentNullException.ThrowIfNull(layout);
        var fields = AxisFields(layout);
        var atTop = SubtotalsShownAtTop(layout);
        return choice switch
        {
            PivotLayoutChoice.DoNotShowSubtotals => fields.Length > 0 && fields.All(p => !p.Subtotals),
            PivotLayoutChoice.ShowSubtotalsAtBottom => fields.Length > 0 && fields.All(p => p.Subtotals) && !atTop,
            PivotLayoutChoice.ShowSubtotalsAtTop => fields.Length > 0 && fields.All(p => p.Subtotals) && atTop,
            PivotLayoutChoice.GrandTotalsOff => !layout.GrandTotalRow && !layout.GrandTotalColumn,
            PivotLayoutChoice.GrandTotalsOn => layout.GrandTotalRow && layout.GrandTotalColumn,
            PivotLayoutChoice.GrandTotalsOnRowsOnly => !layout.GrandTotalRow && layout.GrandTotalColumn,
            PivotLayoutChoice.GrandTotalsOnColumnsOnly => layout.GrandTotalRow && !layout.GrandTotalColumn,
            PivotLayoutChoice.CompactForm => layout.Form == PivotReportForm.Compact,
            PivotLayoutChoice.OutlineForm => layout.Form == PivotReportForm.Outline,
            PivotLayoutChoice.TabularForm => layout.Form == PivotReportForm.Tabular,
            PivotLayoutChoice.RepeatItemLabels => layout.Form != PivotReportForm.Compact && layout.RepeatItemLabels,
            PivotLayoutChoice.DoNotRepeatItemLabels => layout.Form != PivotReportForm.Compact && !layout.RepeatItemLabels,
            _ => throw new ArgumentOutOfRangeException(nameof(choice), choice, "Unknown PivotLayoutChoice."),
        };
    }

    /// <summary>
    /// Whether <paramref name="choice"/> would change what the report shows (ADR-0061): the Layout
    /// menu disables one that would not, as it disables any command that would change nothing. The
    /// current choice never would. Nor would a Subtotals choice with no field in Rows or Columns,
    /// Show at Top in the Tabular form, which puts every subtotal at the bottom whatever is
    /// chosen, nor a label choice in the Compact form, which has no outer label columns to repeat
    /// into.
    /// </summary>
    public static bool Changes(PivotLayout layout, PivotLayoutChoice choice)
    {
        ArgumentNullException.ThrowIfNull(layout);
        var fields = AxisFields(layout);
        var someOff = fields.Any(p => !p.Subtotals);
        var atTop = SubtotalsShownAtTop(layout);
        return choice switch
        {
            PivotLayoutChoice.DoNotShowSubtotals => fields.Any(p => p.Subtotals),
            PivotLayoutChoice.ShowSubtotalsAtBottom => fields.Length > 0 && (someOff || atTop),
            PivotLayoutChoice.ShowSubtotalsAtTop => fields.Length > 0 && layout.Form != PivotReportForm.Tabular && (someOff || !atTop),
            PivotLayoutChoice.RepeatItemLabels => layout.Form != PivotReportForm.Compact && !layout.RepeatItemLabels,
            PivotLayoutChoice.DoNotRepeatItemLabels => layout.Form != PivotReportForm.Compact && layout.RepeatItemLabels,
            _ => !IsChosen(layout, choice),
        };
    }

    private static PivotFieldPlacement[] AxisFields(PivotLayout layout) => [.. layout.Rows, .. layout.Columns];

    // Where subtotals are painted: at the top only outside the Tabular form, which puts them at
    // the bottom whatever the setting (ADR-0060).
    private static bool SubtotalsShownAtTop(PivotLayout layout) => layout.SubtotalsAtTop && layout.Form != PivotReportForm.Tabular;

    private static PivotLayout WithSubtotals(PivotLayout layout, bool subtotals)
    {
        if (AxisFields(layout).All(p => p.Subtotals == subtotals))
            return layout;
        PivotFieldPlacement[] Set(IReadOnlyList<PivotFieldPlacement> placements)
            => placements.Select(p => p.Subtotals == subtotals ? p : p with { Subtotals = subtotals }).ToArray();
        return layout with { Rows = Set(layout.Rows), Columns = Set(layout.Columns) };
    }

    private static PivotLayout WithSubtotalsAt(PivotLayout layout, bool atTop)
        => layout.SubtotalsAtTop == atTop ? layout : layout with { SubtotalsAtTop = atTop };

    private static PivotLayout WithGrandTotals(PivotLayout layout, bool row, bool column)
        => layout.GrandTotalRow == row && layout.GrandTotalColumn == column
            ? layout
            : layout with { GrandTotalRow = row, GrandTotalColumn = column };

    private static PivotLayout WithForm(PivotLayout layout, PivotReportForm form)
        => layout.Form == form ? layout : layout with { Form = form };

    // ---- Group… and Ungroup (ADR-0783) ------------------------------------------------------

    /// <summary>How a layout groups a field of the source, or null where it does not: what Group… opens with
    /// (ADR-0783).</summary>
    public static PivotGrouping? GroupingOf(PivotLayout layout, string field)
    {
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(field);
        var groups = layout.Groups.Where(group => group.Field == field).ToArray();
        if (groups.Length == 0)
            return null;
        if (groups[0] is PivotRangeGroup range)
            return new PivotRangeGrouping(range.Width, range.Start, range.End);
        var dates = groups.OfType<PivotDateGroup>().ToArray();
        return new PivotDateGrouping([.. dates.Select(group => group.Unit).Order()], dates.Select(group => group.Days).FirstOrDefault(days => days is not null), dates[0].Start, dates[0].End);
    }

    /// <summary>
    /// A field of the source grouped, as Group… applies it, or null as Ungroup does (ADR-0783).
    /// <para>Ranges, and the smallest unit of dates, take the field's own place; each larger unit is a field of its own,
    /// <c>Years (Date)</c> in the report's words, placed before the next smaller one. Applied again, a larger unit still
    /// chosen keeps its place and its name, and one no longer chosen leaves. Ungrouping takes them all away, and leaves the
    /// field where it stands. A setting that names an Item goes where the Items change with the groups: the field's Hidden
    /// Items, toggled Items and filters, and a Value Field shown against one of its Items, which shows No Calculation
    /// again. A layout grouped so already is the layout given.</para>
    /// </summary>
    /// <param name="layout">The layout as it stands.</param>
    /// <param name="field">The source's field.</param>
    /// <param name="grouping">The ranges or the units, or null to ungroup.</param>
    /// <param name="fields">The source's fields: a larger unit is named by the field's caption, and by no name a field
    /// has.</param>
    /// <param name="options">The words the larger units are named in; <see cref="PivotOptions.Default"/> when left out.</param>
    /// <exception cref="ArgumentException">The field is not the source's, or the grouping cannot be.</exception>
    public static PivotLayout SetGrouping(PivotLayout layout, string field, PivotGrouping? grouping, IReadOnlyList<PivotField> fields, PivotOptions? options = null)
    {
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(field);
        ArgumentNullException.ThrowIfNull(fields);
        if (fields.FirstOrDefault(candidate => candidate.Name == field) is not { Group: null } source)
            throw new ArgumentException($"'{field}' is no field of the source, and only those are grouped (ADR-0783).", nameof(field));
        var before = layout.Groups.Where(group => group.Field == field).ToArray();
        PivotFieldGroup[] after = grouping is null ? [] : GroupsMade(layout, source, grouping, before, fields, options ?? PivotOptions.Default);
        if (before.Length == after.Length && after.All(before.Contains))
            return layout;
        var result = layout with { Groups = [.. layout.Groups.Where(group => group.Field != field), .. after] };
        foreach (var name in before.Select(group => group.Name).Prepend(field).Distinct(StringComparer.Ordinal))
        {
            if (name != field && !after.Any(group => group.Name == name))
            {
                if (result.PlacementOf(name) is { } at)
                    result = RemovePlacement(result, at.Area, at.Index);
                result = WithoutBaseField(result, name, _ => true);
            }
            else if (!PivotFieldGroups.Same(name, before, after))
            {
                if (result.PlacementOf(name) is not null)
                    result = Update(result, name, p => WithoutFilters(p) with { ToggledItems = [], Slicer = p.IsTimeline ? null : p.Slicer }); // a timeline is of dates, and the field now holds groups (ADR-0883)
                result = WithoutBaseField(result, name, value => value.BaseItem is { Item: not null });
            }
        }
        // Each larger unit new to the layout, the smallest first, before the unit after it.
        for (var i = after.Length - 2; i >= 0; i--)
        {
            var name = after[i].Name;
            if (result.PlacementOf(name) is not null || before.Any(group => group.Name == name))
                continue;
            if (result.PlacementOf(after[i + 1].Name) is { } next)
                result = InsertBefore(result, next.Area, next.Index, new PivotFieldPlacement(name));
        }
        return result;
    }

    // Whether a name is a group's own, and no field's of the source: it takes no place in Values.
    private static bool IsOwnGroup(PivotLayout layout, string name) => layout.Groups.Named(name) is { } group && group.Field != name;

    // The groups Group… makes of a field, the largest unit first, each named.
    private static PivotFieldGroup[] GroupsMade(
        PivotLayout layout, PivotField source, PivotGrouping grouping, PivotFieldGroup[] before, IReadOnlyList<PivotField> fields, PivotOptions options)
    {
        var field = source.Name;
        // The last group takes the field's own place where the field stands somewhere, or stood in groups there.
        var inPlace = layout.PlacementOf(field) is not null || before.Any(group => group.Name == field);
        if (grouping is PivotRangeGrouping range)
        {
            var held = Array.Find(before, group => group is PivotRangeGroup);
            return [new PivotRangeGroup(field, range.Width, range.Start, range.End, inPlace || held is null ? field : held.Name)];
        }
        var dates = (PivotDateGrouping)grouping;
        PivotDateUnit[] units = [.. dates.Units.Distinct().Order()];
        if (units.Length == 0)
            throw new ArgumentException($"'{field}' is grouped by at least one unit of dates (ADR-0783).", nameof(grouping));
        var taken = fields.Select(each => each.Name).Concat(layout.Groups.Select(group => group.Name))
            .Concat(layout.CalculatedFields.Select(calculated => calculated.Name)).ToHashSet(StringComparer.Ordinal);
        var made = units.Select((unit, i) =>
        {
            var held = Array.Find(before, group => group is PivotDateGroup date && date.Unit == unit);
            var last = i == units.Length - 1;
            var name = last && (inPlace || held is null) ? field : held?.Name;
            if (name is null || (!last && name == field))
            {
                var wanted = PivotWords.Fill(options.Word("group-field-name"), options.Word("group-unit-" + PivotDateGroup.UnitName(unit)), source.Caption);
                name = wanted;
                for (var number = 2; taken.Contains(name); number++)
                    name = $"{wanted} {number.ToString(System.Globalization.CultureInfo.InvariantCulture)}";
                taken.Add(name);
            }
            return (PivotFieldGroup)new PivotDateGroup(field, unit, unit == PivotDateUnit.Day ? dates.Days : null, dates.Start, dates.End, name);
        }).ToArray();
        return PivotFieldGroups.Checked(made, nameof(grouping));
    }

    // The layout with each Value Field calculated in a Base Field that is gone, or against an Item it no longer has,
    // showing No Calculation: another Item would be another figure (ADR-0783).
    private static PivotLayout WithoutBaseField(PivotLayout layout, string name, Func<PivotValueField, bool> named)
    {
        bool Leaves(PivotValueField value) => value.BaseField == name && named(value);
        return !layout.Values.Any(Leaves) ? layout : layout with
        {
            Values = [.. layout.Values.Select(value => Leaves(value)
                ? value with { ShowValuesAs = PivotShowValuesAs.NoCalculation, BaseField = null, BaseItem = null } : value)],
        };
    }

    // A field placed just before another of its Area, on the same side of Σ Values.
    private static PivotLayout InsertBefore(PivotLayout layout, PivotArea area, int index, PivotFieldPlacement placement)
        => Insert(layout, area, placement, EntriesIn(layout, area).Select((entry, at) => (entry, at)).First(each => each.entry.Index == index).at);

    // ---- The parts ------------------------------------------------------------------------

    // Where Σ Values stands among an Area's fields, or null where it stands in another or nowhere.
    private static int? PlaceIn(PivotLayout layout, PivotArea area) => area switch
    {
        PivotArea.Rows => layout.ValuesPlace(PivotAxis.Rows),
        PivotArea.Columns => layout.ValuesPlace(PivotAxis.Columns),
        _ => null,
    };

    // The layout with Σ Values after `place` of its axis' fields: innermost, which the layout says by naming
    // no position, where that is all of them.
    private static PivotLayout WithValuesPlace(PivotLayout layout, int place)
        => layout with { ValuesPosition = place >= (layout.ValuesAxis == PivotAxis.Rows ? layout.Rows : layout.Columns).Count ? null : place };

    // `index` counts the Area's entries, Σ Values among them: a field dropped before it moves it one along,
    // and one dropped after it stands inside its blocks.
    private static PivotLayout Insert(PivotLayout layout, PivotArea area, PivotFieldPlacement placement, int index)
    {
        var list = layout.PlacementsIn(area).ToList();
        var values = PlaceIn(layout, area);
        var at = Math.Clamp(index, 0, list.Count + (values is null ? 0 : 1));
        var after = at > values;
        list.Insert(after ? at - 1 : at, placement);
        var inserted = Replace(layout, area, list);
        return values is { } place ? WithValuesPlace(inserted, after ? place : place + 1) : inserted;
    }

    private static PivotLayout RemovePlacement(PivotLayout layout, PivotArea area, int index)
    {
        var values = PlaceIn(layout, area);
        var removed = Replace(layout, area, layout.PlacementsIn(area).Where((_, i) => i != index).ToArray());
        return values is { } place ? WithValuesPlace(removed, index < place ? place - 1 : place) : removed;
    }

    private static PivotLayout MoveValuesPseudoField(PivotLayout layout, PivotAxis axis, int index)
    {
        var fields = (axis == PivotAxis.Rows ? layout.Rows : layout.Columns).Count;
        if (layout.ValuesPlace(axis) is not { } at)
            return layout.ValuesAxis == axis ? layout : WithValuesPlace(layout with { ValuesAxis = axis }, Math.Clamp(index, 0, fields));
        var target = Math.Clamp(index, 0, fields + 1);
        return target == at || target == at + 1 ? layout : WithValuesPlace(layout, target > at ? target - 1 : target);
    }

    private static PivotLayout InsertValue(PivotLayout layout, PivotValueField value, int index)
    {
        var at = Math.Clamp(index, 0, layout.Values.Count);
        var values = layout.Values.ToList();
        values.Insert(at, value);
        // Value Fields at and after the insertion moved one along; an order by one follows it.
        return Remap(layout with { Values = values }, old => old >= at ? old + 1 : old);
    }

    private static PivotLayout MoveValue(PivotLayout layout, int from, int index)
    {
        var target = Math.Clamp(index, 0, layout.Values.Count);
        if (target == from || target == from + 1)
            return layout;
        var values = layout.Values.ToList();
        var moving = values[from];
        values.RemoveAt(from);
        var to = target > from ? target - 1 : target;
        values.Insert(to, moving);
        return Remap(layout with { Values = values }, old =>
        {
            if (old == from)
                return to;
            if (from < to && old > from && old <= to)
                return old - 1;
            if (to < from && old >= to && old < from)
                return old + 1;
            return old;
        });
    }

    private static PivotLayout RemoveValue(PivotLayout layout, int index)
    {
        var values = layout.Values.Where((_, i) => i != index).ToArray();
        // Σ Values leaves with the second-to-last Value Field, and stands innermost when it comes back (ADR-0782).
        var removed = layout with { Values = values, ValuesPosition = values.Length < 2 ? null : layout.ValuesPosition };
        // An order by the removed Value Field falls back to its label, in the same direction.
        return Remap(removed, old => old == index ? null : old > index ? old - 1 : old);
    }

    private static PivotLayout Remap(PivotLayout layout, Func<int, int?> map)
    {
        PivotFieldPlacement[] Mapped(IReadOnlyList<PivotFieldPlacement> placements) => placements
            .Select(p => p.Sort.ByValue is { } old
                ? p with { Sort = new PivotSort(p.Sort.Direction, map(old)) }
                : p)
            // A Value Filter follows its Value Field, and leaves with it (ADR-0641).
            .Select(p => p.ValueFilter is not { } filter ? p
                : map(filter.Value) is not { } now ? p with { ValueFilter = null }
                : now == filter.Value ? p
                : p with { ValueFilter = new PivotValueFilter(now, filter.Comparison, filter.Operand, filter.Operand2, filter.Basis) })
            .ToArray();
        return layout with { Filters = Mapped(layout.Filters), Rows = Mapped(layout.Rows), Columns = Mapped(layout.Columns) };
    }

    private static PivotLayout Update(PivotLayout layout, string field, Func<PivotFieldPlacement, PivotFieldPlacement> change)
    {
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(field);
        if (layout.PlacementOf(field) is not { } at)
            throw new ArgumentException($"'{field}' stands in none of Filters, Rows and Columns.", nameof(field));
        var placements = layout.PlacementsIn(at.Area).ToArray();
        var changed = change(placements[at.Index]);
        if (ReferenceEquals(changed, placements[at.Index]))
            return layout;
        placements[at.Index] = changed;
        return Replace(layout, at.Area, placements);
    }

    private static PivotLayout Replace(PivotLayout layout, PivotArea area, IReadOnlyList<PivotFieldPlacement> placements)
        => area switch
        {
            PivotArea.Filters => layout with { Filters = placements },
            PivotArea.Rows => layout with { Rows = placements },
            PivotArea.Columns => layout with { Columns = placements },
            _ => throw new ArgumentOutOfRangeException(nameof(area), area, "Filters, Rows or Columns."),
        };

    private static bool Same(PivotLayout one, PivotLayout other)
        => one.Filters.SequenceEqual(other.Filters) && one.Rows.SequenceEqual(other.Rows)
            && one.Columns.SequenceEqual(other.Columns) && one.Values.SequenceEqual(other.Values);

    private static void CheckArea(PivotArea area)
    {
        if (area is not (PivotArea.Filters or PivotArea.Rows or PivotArea.Columns))
            throw new ArgumentOutOfRangeException(nameof(area), area, "Filters, Rows or Columns.");
    }

    private static void CheckIndex(int count, int index)
    {
        if (index < 0 || index >= count)
            throw new ArgumentOutOfRangeException(nameof(index), index, $"The Area holds {count} entries.");
    }
}
