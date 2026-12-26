namespace ExPivot.Engine;

/// <summary>
/// An Item order (ADR-0060): by label, ascending or descending, or by a Value Field's value at
/// each Item's total. <c>(blank)</c> is last either way.
/// </summary>
/// <param name="Direction">Ascending or descending.</param>
/// <param name="ByValue">The index in <see cref="PivotLayout.Values"/> of the Value Field to
/// order by, or null to order by label.</param>
public sealed record PivotSort(PivotSortDirection Direction = PivotSortDirection.Ascending, int? ByValue = null)
{
    /// <summary>By label, A to Z — the default.</summary>
    public static PivotSort Ascending { get; } = new();

    /// <summary>By label, Z to A.</summary>
    public static PivotSort Descending { get; } = new(PivotSortDirection.Descending);
}

/// <summary>
/// A Date Filter (ADR-0882): the Items of a field of dates whose day does not pass are hidden as
/// Hidden Items are.
/// </summary>
public sealed record PivotDateFilter
{
    /// <summary>A filter by <paramref name="comparison"/>: with two days for
    /// <see cref="PivotDateComparison.Between"/> and <see cref="PivotDateComparison.NotBetween"/>, one
    /// for the comparisons before them, and none for a period.</summary>
    public PivotDateFilter(PivotDateComparison comparison, DateOnly? value = null, DateOnly? value2 = null)
    {
        if (!Enum.IsDefined(comparison))
            throw new ArgumentOutOfRangeException(nameof(comparison), comparison, "Unknown Date Filter comparison.");
        CheckOperands(comparison, value is not null, value2 is not null);
        Comparison = comparison;
        Value = value;
        Value2 = value2;
    }

    /// <summary>How the day is read.</summary>
    public PivotDateComparison Comparison { get; }

    /// <summary>The day compared with, the first of a between; null for a period.</summary>
    public DateOnly? Value { get; }

    /// <summary>The last day of a between; null for any other comparison.</summary>
    public DateOnly? Value2 { get; }

    internal static int Operands(PivotDateComparison comparison)
        => comparison is PivotDateComparison.Between or PivotDateComparison.NotBetween ? 2 : comparison < PivotDateComparison.Between ? 1 : 0;

    internal static void CheckOperands(PivotDateComparison comparison, bool value, bool value2)
    {
        var operands = Operands(comparison);
        if (operands > 0 != value || operands == 2 != value2)
            throw new ArgumentException($"A Date Filter that is {PivotLayoutJson.Name(comparison)} names {operands switch { 0 => "no day", 1 => "one day", _ => "two days" }}.");
    }
}

/// <summary>
/// A Label Filter (ADR-0641): the Items of a row or column field whose label, as the report shows
/// it, does not pass the comparison are hidden as Hidden Items are.
/// </summary>
public sealed record PivotLabelFilter
{
    /// <summary>A filter by <paramref name="comparison"/> with <paramref name="value"/>, and with
    /// <paramref name="value2"/> for <see cref="PivotLabelComparison.Between"/> and
    /// <see cref="PivotLabelComparison.NotBetween"/>, which alone have a second operand.</summary>
    public PivotLabelFilter(PivotLabelComparison comparison, string value, string? value2 = null)
    {
        ArgumentNullException.ThrowIfNull(value);
        var two = comparison is PivotLabelComparison.Between or PivotLabelComparison.NotBetween;
        if (two && value2 is null)
            throw new ArgumentException($"A Label Filter that is {PivotLayoutJson.Name(comparison)} has two operands.", nameof(value2));
        if (!two && value2 is not null)
            throw new ArgumentException($"A Label Filter that is {PivotLayoutJson.Name(comparison)} has one operand.", nameof(value2));
        Comparison = comparison;
        Value = value;
        Value2 = value2;
    }

    /// <summary>The comparison.</summary>
    public PivotLabelComparison Comparison { get; }

    /// <summary>The operand; the lower bound of a between.</summary>
    public string Value { get; }

    /// <summary>The upper bound of a between; null for every other comparison.</summary>
    public string? Value2 { get; }
}

/// <summary>
/// A Value Filter (ADR-0641): the Items of a row or column field whose figure for a Value Field, at
/// the Item's total across the other axis, fails the comparison, or falls outside Top 10's count,
/// are hidden; under each parent apart.
/// </summary>
public sealed record PivotValueFilter
{
    /// <summary>A filter of the Value Field at <paramref name="value"/> in
    /// <see cref="PivotLayout.Values"/> by <paramref name="comparison"/> with
    /// <paramref name="operand"/>; with <paramref name="operand2"/> for
    /// <see cref="PivotValueComparison.Between"/> and <see cref="PivotValueComparison.NotBetween"/>,
    /// and <paramref name="basis"/> for <see cref="PivotValueComparison.Top"/> and
    /// <see cref="PivotValueComparison.Bottom"/>, which alone have one.</summary>
    public PivotValueFilter(int value, PivotValueComparison comparison, double operand, double? operand2 = null, PivotTopBasis? basis = null)
    {
        var name = PivotLayoutJson.Name(comparison);
        if (value < 0)
            throw new ArgumentOutOfRangeException(nameof(value), value, $"A Value Filter names a Value Field by its place from 0, not {value}.");
        if (!double.IsFinite(operand))
            throw new ArgumentException($"A Value Filter's operand is a finite number, not {operand}.", nameof(operand));
        var two = comparison is PivotValueComparison.Between or PivotValueComparison.NotBetween;
        var top = comparison is PivotValueComparison.Top or PivotValueComparison.Bottom;
        if (two && (operand2 is not { } second || !double.IsFinite(second)))
            throw new ArgumentException($"A Value Filter that is {name} has two finite operands.", nameof(operand2));
        if (!two && operand2 is not null)
            throw new ArgumentException($"A Value Filter that is {name} has one operand.", nameof(operand2));
        if (top != basis.HasValue)
            throw new ArgumentException(top ? "A Top 10 filter says what it counts: items, percent or sum." : $"A Value Filter that is {name} counts nothing.", nameof(basis));
        if (basis is { } counted && !Enum.IsDefined(counted))
            throw new ArgumentOutOfRangeException(nameof(basis), counted, "Unknown Top 10 basis.");
        if (basis == PivotTopBasis.Items && (operand < 1 || operand != Math.Floor(operand) || operand > 9007199254740991))
            throw new ArgumentOutOfRangeException(nameof(operand), operand, $"Top 10 keeps a whole number of Items from 1, not {PivotLayoutJson.NumberText(operand)}.");
        if (basis == PivotTopBasis.Percent && (operand <= 0 || operand > 100))
            throw new ArgumentOutOfRangeException(nameof(operand), operand, $"Top 10 keeps a percentage above 0 and at most 100, not {PivotLayoutJson.NumberText(operand)}.");
        if (basis == PivotTopBasis.Sum && operand <= 0)
            throw new ArgumentOutOfRangeException(nameof(operand), operand, $"Top 10 keeps Items up to a sum above 0, not {PivotLayoutJson.NumberText(operand)}.");
        Value = value;
        Comparison = comparison;
        Operand = operand;
        Operand2 = operand2;
        Basis = basis;
    }

    /// <summary>The Value Field read, by its index in <see cref="PivotLayout.Values"/>.</summary>
    public int Value { get; }

    /// <summary>The comparison, or Top 10's end.</summary>
    public PivotValueComparison Comparison { get; }

    /// <summary>The operand; the lower bound of a between; Top 10's count, percentage or sum.</summary>
    public double Operand { get; }

    /// <summary>The upper bound of a between; null for every other comparison.</summary>
    public double? Operand2 { get; }

    /// <summary>What Top 10's operand counts; null for every other comparison.</summary>
    public PivotTopBasis? Basis { get; }
}

/// <summary>
/// A Pivot Field standing in Filters, Rows or Columns, with its settings (ADR-0060/0061): its
/// Item order, its Hidden Items, whether it has subtotals, and which Items are collapsed. The
/// settings travel with the field when it moves between those Areas.
/// </summary>
public sealed record PivotFieldPlacement
{
    private readonly IReadOnlyList<PivotItemKey> _hiddenItems = [];
    private readonly IReadOnlyList<PivotItemKey> _toggledItems = [];
    private readonly PivotSort _sort = PivotSort.Ascending;

    /// <summary>Places the field named <paramref name="field"/> with the default settings.</summary>
    public PivotFieldPlacement(string field)
    {
        ArgumentException.ThrowIfNullOrEmpty(field);
        Field = field;
    }

    /// <summary>The Pivot Field's name.</summary>
    public string Field { get; }

    /// <summary>The Item order; by label, ascending, unless set.</summary>
    public PivotSort Sort
    {
        get => _sort;
        init => _sort = value ?? throw new ArgumentNullException(nameof(Sort));
    }

    /// <summary>The Items the user unticked: every record carrying one is left out of the report,
    /// totals included (ADR-0060).</summary>
    public IReadOnlyList<PivotItemKey> HiddenItems
    {
        get => _hiddenItems;
        init => _hiddenItems = value ?? throw new ArgumentNullException(nameof(HiddenItems));
    }

    /// <summary>Whether an outer Item of this field has a subtotal — Excel's Automatic — or none.
    /// The innermost field of an axis never has one.</summary>
    public bool Subtotals { get; init; } = true;

    /// <summary>The field-wide collapse state, which Expand / Collapse Entire Field sets: true
    /// when every Item is collapsed except the <see cref="ToggledItems"/>.</summary>
    public bool Collapsed { get; init; }

    /// <summary>The Items whose collapse state is the opposite of <see cref="Collapsed"/> —
    /// collapsed ones while the field is expanded, and the other way round.</summary>
    public IReadOnlyList<PivotItemKey> ToggledItems
    {
        get => _toggledItems;
        init => _toggledItems = value ?? throw new ArgumentNullException(nameof(ToggledItems));
    }

    /// <summary>The field's Label Filter, or null for none. A field carries one of its filters and its
    /// <see cref="HiddenItems"/>, or several where the layout says
    /// <see cref="PivotLayout.MultipleFilters"/>, and a field in Filters carries no Label Filter: a
    /// layout that says otherwise is refused when it is computed (ADR-0641, ADR-0882).</summary>
    public PivotLabelFilter? LabelFilter { get; init; }

    /// <summary>The field's Value Filter, or null for none; carried as a <see cref="LabelFilter"/> is
    /// (ADR-0641).</summary>
    public PivotValueFilter? ValueFilter { get; init; }

    /// <summary>The Date Filter of a field of dates, in Filters, Rows or Columns, or null for none
    /// (ADR-0882).</summary>
    public PivotDateFilter? DateFilter { get; init; }

    // How many of its Hidden Items, Label Filter, Date Filter and Value Filter the field carries.
    internal int FiltersCarried
        => (HiddenItems.Count > 0 ? 1 : 0) + (LabelFilter is null ? 0 : 1) + (DateFilter is null ? 0 : 1) + (ValueFilter is null ? 0 : 1);

    // Whether a filter the engine judges, not Hidden Items, is among them.
    internal bool IsJudged => LabelFilter is not null || DateFilter is not null || ValueFilter is not null;

    /// <summary>The field's slicer above the report, or null for none (ADR-0881): it changes how the
    /// field's filter is shown and set, and no figure. It goes where the field goes, and leaves the
    /// report with it.</summary>
    public PivotSlicer? Slicer { get; init; }

    /// <summary>Whether every Item of a row or column field is laid out under each of its parents, those
    /// no record of the report carries with empty cells: Excel's "Show items with no data" (ADR-0885). A
    /// field with a <see cref="ValueFilter"/> shows only Items with a value to judge, whatever this
    /// says.</summary>
    public bool ShowItemsWithNoData { get; init; }

    // Whether the slicer is a timeline, which reads dates (ADR-0883).
    internal bool IsTimeline => Slicer is not (null or PivotSlicer.Buttons);

    /// <summary>The Item paths the engine judged this field's Value Filter to hide, each the Items
    /// of its axis from the outermost down to this field's (ADR-0641): set only on the effective
    /// layout the engine asks with, never on a layout a Consumer holds, and never written.</summary>
    internal IReadOnlyList<IReadOnlyList<PivotItemKey>> HiddenPaths { get; init; } = [];

    /// <summary>Whether the Item <paramref name="item"/> is collapsed.</summary>
    public bool IsCollapsed(PivotItemKey item) => Collapsed != ToggledItems.Contains(item);
}

/// <summary>
/// The Item a Show Values As is calculated against (ADR-0780): the one before or after the cell's
/// own, in the order the report shows them, or an Item by its key.
/// </summary>
public sealed record PivotBaseItem
{
    private readonly bool _next;

    private PivotBaseItem(PivotItemKey? item, bool next)
    {
        Item = item;
        _next = next;
    }

    /// <summary>The Item before the cell's own: Excel's <c>(previous)</c>.</summary>
    public static PivotBaseItem Previous { get; } = new(null, next: false);

    /// <summary>The Item after the cell's own: Excel's <c>(next)</c>.</summary>
    public static PivotBaseItem Next { get; } = new(null, next: true);

    /// <summary>One Item, whichever the cell's own is.</summary>
    /// <param name="item">The Item's key.</param>
    public static PivotBaseItem Of(PivotItemKey item)
    {
        ArgumentNullException.ThrowIfNull(item);
        return new(item, next: false);
    }

    /// <summary>The Item's key, or null for <see cref="Previous"/> and <see cref="Next"/>.</summary>
    public PivotItemKey? Item { get; }

    /// <summary><c>Previous</c>, <c>Next</c>, or the Item's key as text.</summary>
    public override string ToString() => Item?.ToString() ?? (_next ? nameof(Next) : nameof(Previous));
}

/// <summary>
/// A Pivot Field standing in Values (ADR-0060): its Aggregation, its own caption when it has
/// one, how its values are shown, and the number format they are shown in.
/// </summary>
public sealed record PivotValueField
{
    /// <summary>Places the field named <paramref name="field"/> in Values, aggregated by
    /// <paramref name="aggregation"/>.</summary>
    public PivotValueField(string field, PivotAggregation aggregation = PivotAggregation.Sum)
    {
        ArgumentException.ThrowIfNullOrEmpty(field);
        Field = field;
        Aggregation = aggregation;
    }

    /// <summary>The Pivot Field's name.</summary>
    public string Field { get; }

    /// <summary>How the records at a cell are summarised.</summary>
    public PivotAggregation Aggregation { get; init; }

    /// <summary>The Custom Aggregation it shows in place of <see cref="Aggregation"/>, which is then not read
    /// (ADR-0888), or null for the Aggregation.</summary>
    public PivotCustomAggregation? CustomAggregation { get; init; }

    /// <summary>A caption of the Value Field's own — Excel's Custom Name — or null for
    /// <c>&lt;Aggregation&gt; of &lt;field caption&gt;</c>; a Custom Aggregation that reads no field but
    /// those it names is captioned with its name alone.</summary>
    public string? Caption { get; init; }

    /// <summary>How the aggregated values are shown.</summary>
    public PivotShowValuesAs ShowValuesAs { get; init; }

    /// <summary>The Base Field: the row or column field the Show Values As is calculated in, for one
    /// that takes one (<see cref="PivotShowValuesAsExtensions.TakesBaseField"/>, ADR-0780) — a running
    /// total in Month — or null. One that takes none ignores it.</summary>
    public string? BaseField { get; init; }

    /// <summary>The Base Item: the Item of the <see cref="BaseField"/> a value is compared with, for a
    /// Show Values As that takes one (<see cref="PivotShowValuesAsExtensions.TakesBaseItem"/>,
    /// ADR-0780), or null. One that takes none ignores it.</summary>
    public PivotBaseItem? BaseItem { get; init; }

    /// <summary>A .NET format string the values are shown in under the report's culture, or null
    /// for General — Excel's, at most eleven characters besides a minus sign (<c>1.414213562</c>,
    /// <c>1.23457E+11</c>) — or <c>0.00%</c> for a percentage.</summary>
    public string? NumberFormat { get; init; }

    /// <summary>The looks its figures take by what they are, the first rule first: where several hold on a
    /// cell, each part of the look comes from the first that sets it (ADR-0913).</summary>
    public IReadOnlyList<PivotConditionalFormat> ConditionalFormats
    {
        get => _conditionalFormats;
        init => _conditionalFormats = value ?? throw new ArgumentNullException(nameof(ConditionalFormats));
    }

    private readonly IReadOnlyList<PivotConditionalFormat> _conditionalFormats = [];

    // The Base Field it is calculated in, or null where its Show Values As takes none: one named beside such a
    // calculation says nothing, and stands for when another is chosen (ADR-0780).
    internal string? TakenBaseField => ShowValuesAs.TakesBaseField() ? BaseField : null;

    // The Base Item it is calculated against, or null where its Show Values As takes none.
    internal PivotBaseItem? TakenBaseItem => ShowValuesAs.TakesBaseItem() ? BaseItem : null;

    // What its Show Values As takes and it does not name, said as the refusal, or null where nothing is missing.
    internal string? BaseProblem
    {
        get
        {
            var shown = $"The Value Field of '{Field}' is shown as {ShowValuesAs}";
            if (ShowValuesAs.TakesBaseField() && BaseField is null)
                return $"{shown}, which is calculated in a Base Field, and names none (ADR-0780).";
            return ShowValuesAs.TakesBaseItem() && BaseItem is null
                ? $"{shown}, which is calculated against a Base Item, and names none (ADR-0780)."
                : null;
        }
    }
}

/// <summary>
/// Which Pivot Fields stand in which Areas, in what order, with each one's settings, and the
/// report's form and totals (ADR-0059). It is ExPivot's View State: it holds no value, it is
/// serialisable (<see cref="PivotLayoutJson"/>), and the Consumer persists it. Immutable; every
/// change is a new instance, which is also the change signal.
/// </summary>
public sealed record PivotLayout
{
    private readonly IReadOnlyList<PivotFieldPlacement> _filters = [];
    private readonly IReadOnlyList<PivotFieldPlacement> _rows = [];
    private readonly IReadOnlyList<PivotFieldPlacement> _columns = [];
    private readonly IReadOnlyList<PivotValueField> _values = [];
    private readonly IReadOnlyList<PivotFieldGroup> _groups = [];

    /// <summary>No field anywhere: the report is empty and asks for fields.</summary>
    public static PivotLayout Empty { get; } = new();

    /// <summary>The report filter's fields, in order.</summary>
    public IReadOnlyList<PivotFieldPlacement> Filters
    {
        get => _filters;
        init => _filters = value ?? throw new ArgumentNullException(nameof(Filters));
    }

    /// <summary>The row fields, outermost first.</summary>
    public IReadOnlyList<PivotFieldPlacement> Rows
    {
        get => _rows;
        init => _rows = value ?? throw new ArgumentNullException(nameof(Rows));
    }

    /// <summary>The column fields, outermost first.</summary>
    public IReadOnlyList<PivotFieldPlacement> Columns
    {
        get => _columns;
        init => _columns = value ?? throw new ArgumentNullException(nameof(Columns));
    }

    /// <summary>The Value Fields, in order.</summary>
    public IReadOnlyList<PivotValueField> Values
    {
        get => _values;
        init => _values = value ?? throw new ArgumentNullException(nameof(Values));
    }

    /// <summary>The Field Groups (ADR-0783): each a field in ranges of numbers or in a unit of dates, placed by its name,
    /// which is the field's own or another. A field in Values is always the source's own. Refuses groups that contradict
    /// each other: two of one name, or a field grouped two ways.</summary>
    public IReadOnlyList<PivotFieldGroup> Groups
    {
        get => _groups;
        init => _groups = value is null ? throw new ArgumentNullException(nameof(Groups)) : PivotFieldGroups.Checked(value, nameof(Groups));
    }

    private readonly IReadOnlyList<PivotCalculatedField> _calculatedFields = [];

    /// <summary>The calculated fields (ADR-0914): each a formula the user wrote over the sums of fields, placed in
    /// <see cref="Values"/> by its name. Refuses two of one name.</summary>
    public IReadOnlyList<PivotCalculatedField> CalculatedFields
    {
        get => _calculatedFields;
        init => _calculatedFields = value is null ? throw new ArgumentNullException(nameof(CalculatedFields)) : PivotCalculatedFields.Checked(value);
    }

    /// <summary>The source's fields a calculated field reads the sums of, itself or through another, each once (ADR-0914).</summary>
    /// <param name="name">The calculated field, one of <see cref="CalculatedFields"/>.</param>
    /// <exception cref="ArgumentException">The layout has no calculated field of that name.</exception>
    /// <exception cref="InvalidOperationException">It reads itself, or is too large, which the message says.</exception>
    public IReadOnlyList<string> CalculatedFieldReads(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        if (CalculatedFields.Named(name) is null)
            throw new ArgumentException($"The layout has no calculated field named '{name}' (ADR-0914).", nameof(name));
        return PivotCalculatedFields.Problem(CalculatedFields, name) is { } problem ? throw new InvalidOperationException(problem) : [.. PivotCalculatedFields.Reads(CalculatedFields, name)];
    }

    /// <summary>The fields this layout can place, as the Field List shows them (ADR-0783): <paramref name="fields"/> in
    /// their order, a grouped one in its groups, and each group with a name of its own after the field it groups;
    /// then the calculated fields, in theirs (ADR-0914).</summary>
    /// <param name="fields">The source's fields.</param>
    public IReadOnlyList<PivotField> FieldsOf(IReadOnlyList<PivotField> fields)
    {
        ArgumentNullException.ThrowIfNull(fields);
        var grouped = PivotFieldGroups.Under(fields, Groups);
        return CalculatedFields.Count == 0 ? grouped : [.. grouped, .. CalculatedFields.Select(PivotField.Of)];
    }

    /// <summary>Where Σ Values stands when there are two or more Value Fields: in Columns (the
    /// default, as Excel's) or in Rows (ADR-0060), at <see cref="ValuesPosition"/> among their
    /// fields.</summary>
    public PivotAxis ValuesAxis { get; init; } = PivotAxis.Columns;

    /// <summary>How many fields of its axis stand before Σ Values (ADR-0782): 0 for outermost, and
    /// null, or at least as many as there are, for innermost.</summary>
    public int? ValuesPosition { get; init; }

    // How many fields of `axis` stand before Σ Values, all of them where it is innermost; null where it does
    // not stand on that axis, or fewer than two Value Fields leave none to stand (ADR-0782).
    internal int? ValuesPlace(PivotAxis axis)
    {
        if (ValuesAxis != axis || Values.Count < 2)
            return null;
        var fields = (axis == PivotAxis.Rows ? Rows : Columns).Count;
        return ValuesPosition is { } position ? Math.Min(position, fields) : fields;
    }

    /// <summary>How the row labels are set out.</summary>
    public PivotReportForm Form { get; init; } = PivotReportForm.Compact;

    /// <summary>Whether a subtotal is carried on its group row (true, Excel's default) or has
    /// a row of its own at the bottom. The Tabular form always puts it at the bottom.</summary>
    public bool SubtotalsAtTop { get; init; } = true;

    /// <summary>Whether the <c>Grand Total</c> row is painted at the bottom — Excel's "grand
    /// totals for columns".</summary>
    public bool GrandTotalRow { get; init; } = true;

    /// <summary>Whether the <c>Grand Total</c> column is painted at the right — Excel's "grand
    /// totals for rows".</summary>
    public bool GrandTotalColumn { get; init; } = true;

    /// <summary>Whether every row of the Outline and Tabular forms repeats its outer Items'
    /// labels.</summary>
    public bool RepeatItemLabels { get; init; }

    /// <summary>Whether a field may carry several filters at once, each on what the others leave:
    /// Excel's "Allow multiple filters per field" (ADR-0882). False, as Excel starts, for one filter a
    /// field.</summary>
    public bool MultipleFilters { get; init; }

    private readonly string? _emptyCells;

    /// <summary>What a value cell with no value shows: Excel's "For empty cells show" (ADR-0885). Text,
    /// a <c>0</c> included, which no total and no sort reads. Null, or empty, for an empty cell.</summary>
    public string? EmptyCells
    {
        get => _emptyCells;
        init => _emptyCells = string.IsNullOrEmpty(value) ? null
            : value.AsSpan().IndexOfAny('\r', '\n', '\t') < 0 ? value
            : throw new ArgumentException("What an empty cell shows is one line of text, without a tab (ADR-0885).", nameof(value));
    }

    /// <summary>Whether the layout places no field at all — the report then asks for fields.</summary>
    public bool IsEmpty => Filters.Count == 0 && Rows.Count == 0 && Columns.Count == 0 && Values.Count == 0;

    /// <summary>The fields of <paramref name="area"/>; for <see cref="PivotArea.Values"/>, use
    /// <see cref="Values"/>.</summary>
    public IReadOnlyList<PivotFieldPlacement> PlacementsIn(PivotArea area) => area switch
    {
        PivotArea.Filters => Filters,
        PivotArea.Rows => Rows,
        PivotArea.Columns => Columns,
        PivotArea.Values => throw new ArgumentException("Values holds Value Fields; read PivotLayout.Values.", nameof(area)),
        _ => throw new ArgumentOutOfRangeException(nameof(area), area, "Unknown PivotArea."),
    };

    /// <summary>Where the field named <paramref name="field"/> stands among Filters, Rows and
    /// Columns, or null when it stands in none of them.</summary>
    public (PivotArea Area, int Index)? PlacementOf(string field)
    {
        ArgumentNullException.ThrowIfNull(field);
        foreach (var area in new[] { PivotArea.Filters, PivotArea.Columns, PivotArea.Rows })
        {
            var placements = PlacementsIn(area);
            for (var i = 0; i < placements.Count; i++)
            {
                if (placements[i].Field == field)
                    return (area, i);
            }
        }
        return null;
    }

    /// <summary>Whether the field stands anywhere, Values included — a ticked field.</summary>
    public bool Places(string field)
        => PlacementOf(field) is not null || Values.Any(value => value.Field == field);

    /// <summary>
    /// This layout without every field not in <paramref name="fieldNames"/> — for a Saved View
    /// written when the Consumer declared a field it no longer does. ExPivot refuses a layout
    /// naming an undeclared field by name rather than dropping it quietly (ADR-0060); a Consumer
    /// that expects old views calls this first, knowingly. A Value Field calculated in a Base Field not
    /// among them goes with it (ADR-0780): without the calculation its figures would be others. A Field
    /// Group stays with the field it groups, and leaves with it (ADR-0783), and a calculated field leaves with
    /// any field it reads (ADR-0914).
    /// </summary>
    public PivotLayout KeepingOnly(IEnumerable<string> fieldNames)
    {
        ArgumentNullException.ThrowIfNull(fieldNames);
        var known = fieldNames.ToHashSet(StringComparer.Ordinal);
        var groups = Groups.Where(group => known.Contains(group.Field)).ToArray();
        var calculated = CalculatedFields.Where(field => PivotCalculatedFields.Problem(CalculatedFields, field.Name) is not null
            || PivotCalculatedFields.Reads(CalculatedFields, field.Name).All(known.Contains)).ToArray();
        known.UnionWith(groups.Select(group => group.Name));
        known.UnionWith(calculated.Select(field => field.Name));
        var layout = groups.Length == Groups.Count ? this : this with { Groups = groups };
        if (calculated.Length != CalculatedFields.Count)
            layout = layout with { CalculatedFields = calculated };
        foreach (var name in Filters.Concat(Rows).Concat(Columns).Select(p => p.Field)
                     .Concat(Values.Select(v => v.Field)).Distinct(StringComparer.Ordinal).ToArray())
        {
            if (!known.Contains(name))
                layout = PivotLayoutEdits.Untick(layout, name);
        }
        for (var i = layout.Values.Count - 1; i >= 0; i--)
        {
            if (layout.Values[i].TakenBaseField is { } baseField && !known.Contains(baseField))
                layout = PivotLayoutEdits.Remove(layout, new PivotEntry(PivotArea.Values, i));
        }
        return layout;
    }
}
