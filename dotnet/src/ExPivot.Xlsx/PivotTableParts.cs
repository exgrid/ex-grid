using System.Globalization;
using ExGrid.Data.Xlsx;
using ExPivot.Engine;
using static ExPivot.Xlsx.PivotXml;

namespace ExPivot.Xlsx;

/// <summary>An Item as the cache holds it: a value of a field's own, or the label of a date part's or a group's.</summary>
/// <param name="Key">The Item.</param>
/// <param name="Label">The text the column holds in the key's place, for a field whose column holds labels.</param>
internal sealed record PivotTableItem(PivotItemKey Key, string? Label);

/// <summary>A column of the records' Table, which is a field of the PivotTable.</summary>
internal sealed record PivotTableField
{
    /// <summary>Its header, no other column's in any case.</summary>
    public required string Caption { get; init; }

    /// <summary>The number format its Items are shown in; 0 for General.</summary>
    public required int NumberFormatId { get; init; }

    /// <summary>The area it stands in, if any.</summary>
    public required PivotArea? Area { get; init; }

    /// <summary>Its settings, where it stands in an area.</summary>
    public required PivotFieldPlacement? Placement { get; init; }

    /// <summary>Its Items in the report's order, where it stands in an area.</summary>
    public required IReadOnlyList<PivotTableItem> Items { get; init; }

    /// <summary>The Items the user hid, and, in Filters, those a Date Filter hides; by index.</summary>
    public required IReadOnlySet<int> Hidden { get; init; }

    /// <summary>The Items collapsed, by index.</summary>
    public required IReadOnlySet<int> Collapsed { get; init; }

    /// <summary>Whether Excel orders its Items by their values as the report does; otherwise they keep the order written.</summary>
    public required bool Sorts { get; init; }

    /// <summary>Whether it stands in Values.</summary>
    public required bool IsData { get; init; }
}

/// <summary>A Value Field of the table.</summary>
/// <param name="Value">Its settings.</param>
/// <param name="Caption">Its name, no column's and no other Value Field's.</param>
/// <param name="Field">The field it reads, by its column.</param>
/// <param name="NumberFormatId">Its number format; 0 for General.</param>
/// <param name="BaseField">The Base Field's column, where its Show Values As takes one.</param>
/// <param name="BaseItem">The Base Item: its index, or the ones Excel means the previous and the next by.</param>
internal sealed record PivotTableValue(PivotValueField Value, string Caption, int Field, int NumberFormatId, int? BaseField, int? BaseItem);

/// <summary>
/// The two parts of an Excel PivotTable (ADR-0889): the cache's definition over the records' Table, and the table's own, made
/// from a Pivot Layout. Excel computes the figures when it opens the file, from the records; what is written here is what it
/// computes them by. <c>@ex-grid/pivot-xlsx</c>'s <c>pivot-table.ts</c> writes the same text.
/// </summary>
internal sealed record PivotTableParts
{
    private const string Main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private const string X14 = "http://schemas.microsoft.com/office/spreadsheetml/2009/9/main";

    /// <summary>The field Σ Values is, among a table's row or column fields.</summary>
    private const string ValuesField = "-2";

    /// <summary>What Excel writes as a Base Item for <c>(previous)</c> and <c>(next)</c>.</summary>
    public const int PreviousItem = 1_048_828;

    /// <inheritdoc cref="PreviousItem"/>
    public const int NextItem = 1_048_829;

    // The day Excel's serial counts from.
    private static readonly DateTime SerialEpoch = new(1899, 12, 30);

    public required PivotLayout Layout { get; init; }

    public required IReadOnlyList<PivotTableField> Fields { get; init; }

    public required IReadOnlyList<PivotTableValue> Values { get; init; }

    /// <summary>Each area's fields, by their columns, in order.</summary>
    public required IReadOnlyList<int> Filters { get; init; }

    /// <inheritdoc cref="Filters"/>
    public required IReadOnlyList<int> Rows { get; init; }

    /// <inheritdoc cref="Filters"/>
    public required IReadOnlyList<int> Columns { get; init; }

    /// <summary>The name of the records' Table.</summary>
    public required string Source { get; init; }

    /// <summary>The table's place, its report filters not counted.</summary>
    public required (int Top, int Left, int Bottom, int Right) Place { get; init; }

    /// <summary>The header's first row of column Items, counted from the place's top.</summary>
    public required int FirstHeaderRow { get; init; }

    /// <summary>The first row of values, counted from the place's top.</summary>
    public required int FirstDataRow { get; init; }

    public required int FirstDataColumn { get; init; }

    public required (string Values, string RowLabels, string GrandTotal) Words { get; init; }

    /// <summary>A date as Excel's serial number.</summary>
    public static string SerialOf(DateTime date) => Text((date.Ticks - SerialEpoch.Ticks) / (double)TimeSpan.TicksPerDay);

    private static string SerialOf(DateOnly day) => PivotXml.Text((day.ToDateTime(TimeOnly.MinValue) - SerialEpoch).Days);

    private static string Text(double value) => value.ToString("R", CultureInfo.InvariantCulture);

    // ---- The cache ------------------------------------------------------------------------------------

    /// <summary>The cache's definition: a Table of the workbook, its records not saved and read again when the file opens.</summary>
    public string CacheDefinition() => Element("pivotCacheDefinition",
    [
        ("saveData", "0"), ("refreshOnLoad", "1"), ("refreshedBy", "ExPivot"), ("createdVersion", "6"), ("refreshedVersion", "6"),
        ("minRefreshableVersion", "3"), ("xmlns", Main),
    ],
        Element("cacheSource", [("type", "worksheet")], Element("worksheetSource", [("name", Source)])),
        Group("cacheFields", [.. Fields.Select(field => Element("cacheField",
            [("name", field.Caption), ("numFmtId", PivotXml.Text(field.NumberFormatId))], SharedItems(field.Items)))]));

    // A field's Items, with what Excel notes of their kinds, or nothing for a field in no area, whose records Excel reads.
    private static string SharedItems(IReadOnlyList<PivotTableItem> items)
    {
        if (items.Count == 0)
            return Element("sharedItems", []);
        var kinds = items.Select(item => item.Label is null ? item.Key.Kind : PivotItemKind.Text).ToHashSet();
        var text = kinds.Overlaps([PivotItemKind.Text, PivotItemKind.Boolean, PivotItemKind.Error]);
        var blank = kinds.Contains(PivotItemKind.Blank);
        var number = kinds.Contains(PivotItemKind.Number);
        var date = kinds.Contains(PivotItemKind.Date);
        var mixed = (text ? 1 : 0) + (number ? 1 : 0) + (date ? 1 : 0) > 1;
        var numbers = items.Where(item => item.Label is null && item.Key.Kind == PivotItemKind.Number)
            .Select(item => double.Parse(item.Key.Value!, CultureInfo.InvariantCulture)).ToList();
        var dates = items.Where(item => item.Label is null && item.Key.Kind == PivotItemKind.Date).Select(item => SecondOf(item.Key)).Order(StringComparer.Ordinal).ToList();
        return Element("sharedItems",
        [
            ("containsSemiMixedTypes", Flag(text || blank, true)),
            ("containsNonDate", Flag(text || number, true)),
            ("containsDate", Flag(date, false)),
            ("containsString", Flag(text, true)),
            ("containsBlank", Flag(blank, false)),
            ("containsMixedTypes", Flag(mixed, false)),
            ("containsNumber", Flag(number, false)),
            ("containsInteger", Flag(number && numbers.TrueForAll(double.IsInteger), false)),
            ("minValue", number ? Text(numbers.Min()) : null),
            ("maxValue", number ? Text(numbers.Max()) : null),
            ("minDate", date ? dates[0] : null),
            ("maxDate", date ? dates[^1] : null),
            ("count", PivotXml.Text(items.Count)),
        ], items.Select(SharedItem));
    }

    // A date Item to its second, which is what a cache writes.
    private static string SecondOf(PivotItemKey date) => date.Value![..19];

    private static string SharedItem(PivotTableItem item) => item switch
    {
        { Label: { } label } => Element("s", [("v", label)]),
        { Key.Kind: PivotItemKind.Blank } => Element("m", []),
        { Key: { Kind: PivotItemKind.Number, Value: var value } } => Element("n", [("v", value)]),
        { Key: { Kind: PivotItemKind.Date } key } => Element("d", [("v", SecondOf(key))]),
        { Key: { Kind: PivotItemKind.Boolean, Value: var value } } => Element("b", [("v", value == "TRUE" ? "1" : "0")]),
        { Key: { Kind: PivotItemKind.Error, Value: var value } } => Element("e", [("v", value)]),
        { Key: { Kind: PivotItemKind.Text, Value: var value } } => Element("s", [("v", value)]),
        _ => throw new InvalidOperationException($"Internal: {item.Key.Kind} is not a kind of Item."),
    };

    // ---- The table ------------------------------------------------------------------------------------

    /// <summary>The table's definition, under the workbook's first cache.</summary>
    public string TableDefinition()
    {
        var several = Values.Count > 1;
        var onRows = several && Layout.ValuesAxis == PivotAxis.Rows;
        int? at = several && Layout.ValuesPosition is { } position && position < (onRows ? Rows : Columns).Count ? position : null;
        List<string> AxisFields(IReadOnlyList<int> fields, bool holdsValues)
        {
            var names = fields.Select(PivotXml.Text).ToList();
            if (holdsValues)
                names.Insert(at ?? names.Count, ValuesField);
            return [.. names.Select(x => Element("field", [("x", x)]))];
        }
        var compact = Layout.Form == PivotReportForm.Compact;
        return Element("pivotTableDefinition",
        [
            ("name", "PivotTable1"), ("cacheId", "1"), ("dataOnRows", Flag(onRows, false)), ("dataPosition", at is { } place ? PivotXml.Text(place) : null),
            ("applyNumberFormats", "0"), ("applyBorderFormats", "0"), ("applyFontFormats", "0"), ("applyPatternFormats", "0"), ("applyAlignmentFormats", "0"),
            ("applyWidthHeightFormats", "1"), ("dataCaption", Words.Values), ("grandTotalCaption", Words.GrandTotal),
            ("missingCaption", Layout.EmptyCells), ("updatedVersion", "6"), ("minRefreshableVersion", "3"), ("useAutoFormatting", "1"),
            ("rowGrandTotals", Flag(Layout.GrandTotalColumn, true)), ("colGrandTotals", Flag(Layout.GrandTotalRow, true)), ("itemPrintTitles", "1"),
            ("createdVersion", "6"), ("indent", "0"), ("compact", Flag(compact, true)), ("compactData", Flag(compact, true)),
            ("outline", Flag(Layout.Form != PivotReportForm.Tabular, false)), ("outlineData", Flag(Layout.Form != PivotReportForm.Tabular, false)),
            ("multipleFieldFilters", Flag(Layout.MultipleFilters, true)), ("rowHeaderCaption", compact ? Words.RowLabels : null),
            ("xmlns", Main),
        ],
            Element("location",
            [
                ("ref", XlsxCellReference.Format(Place.Top, Place.Left) + ":" + XlsxCellReference.Format(Place.Bottom, Place.Right)),
                ("firstHeaderRow", PivotXml.Text(FirstHeaderRow)), ("firstDataRow", PivotXml.Text(FirstDataRow)), ("firstDataCol", PivotXml.Text(FirstDataColumn)),
                ("rowPageCount", Filters.Count == 0 ? null : PivotXml.Text(Filters.Count)), ("colPageCount", Filters.Count == 0 ? null : "1"),
            ]),
            Group("pivotFields", [.. Fields.Select(TableField)]),
            Group("rowFields", AxisFields(Rows, onRows)),
            Group("colFields", AxisFields(Columns, several && !onRows)),
            Group("pageFields", [.. Filters.Select(PageField)]),
            Group("dataFields", [.. Values.Select(DataField)]),
            Element("pivotTableStyleInfo",
                [("name", "PivotStyleLight16"), ("showRowHeaders", "1"), ("showColHeaders", "1"), ("showRowStripes", "0"), ("showColStripes", "0"), ("showLastColumn", "1")]),
            Group("filters", FieldFilters()));
    }

    // The one Item a report filter shows, which Excel names in its page field instead of hiding the rest.
    private static int? OnlyShown(PivotTableField field)
        => field.Area == PivotArea.Filters && field.Items.Count > 1 && field.Hidden.Count == field.Items.Count - 1
            ? Enumerable.Range(0, field.Items.Count).First(index => !field.Hidden.Contains(index)) : null;

    private string TableField(PivotTableField field)
    {
        var compact = Layout.Form == PivotReportForm.Compact;
        var outline = Layout.Form != PivotReportForm.Tabular;
        (string, string?)[] form =
        [
            ("compact", Flag(compact, true)), ("numFmtId", field.NumberFormatId == 0 ? null : PivotXml.Text(field.NumberFormatId)), ("outline", Flag(outline, true)),
        ];
        if (field.Placement is not { } placement || field.Area is not { } area)
            return Element("pivotField", [("dataField", Flag(field.IsData, false)), .. form, ("showAll", "0")]);
        var listed = OnlyShown(field) is null;
        var hides = listed && field.Hidden.Count > 0;
        var sort = placement.Sort;
        var items = Enumerable.Range(0, field.Items.Count).Select(index => Element("item",
            [("h", Flag(listed && field.Hidden.Contains(index), false)), ("sd", Flag(!field.Collapsed.Contains(index), true)), ("x", PivotXml.Text(index))])).ToList();
        if (placement.Subtotals)
            items.Add(Element("item", [("t", "default")]));
        return Element("pivotField",
        [
            ("axis", area switch { PivotArea.Filters => "axisPage", PivotArea.Rows => "axisRow", _ => "axisCol" }), ("dataField", Flag(field.IsData, false)), .. form,
            ("subtotalTop", Flag(Layout.SubtotalsAtTop && outline, true)), ("multipleItemSelectionAllowed", Flag(area == PivotArea.Filters && hides, false)),
            ("showAll", placement.ShowItemsWithNoData ? "1" : "0"),
            ("sortType", field.Sorts || sort.ByValue is not null ? sort.Direction == PivotSortDirection.Descending ? "descending" : "ascending" : null),
            ("defaultSubtotal", Flag(placement.Subtotals, true)),
        ],
            Group("items", items),
            sort.ByValue is not { } byValue ? "" : Element("autoSortScope", [], Element("pivotArea", [("dataOnly", "0"), ("outline", "0"), ("fieldPosition", "0")],
                Group("references", [Element("reference", [("field", "4294967294"), ("count", "1"), ("selected", "0")], Element("x", [("v", PivotXml.Text(byValue))]))]))),
            Layout.RepeatItemLabels && !compact && area == PivotArea.Rows
                ? Extension("{2946ED86-A175-432a-8AC1-64E0C546D7DE}", Element("x14:pivotField", [("fillDownLabels", "1")])) : "");
    }

    private static string Extension(string uri, string inside)
        => Element("extLst", [], Element("ext", [("uri", uri), ("xmlns:x14", X14)], inside));

    private string PageField(int at)
        => Element("pageField", [("fld", PivotXml.Text(at)), ("item", OnlyShown(Fields[at]) is { } only ? PivotXml.Text(only) : null), ("hier", "-1")]);

    /// <summary>Whether Excel has an Aggregation over a worksheet's records.</summary>
    public static bool Has(PivotAggregation aggregation) => aggregation is not (PivotAggregation.DistinctCount or PivotAggregation.Median);

    private static string DataField(PivotTableValue value)
    {
        var subtotal = value.Value.Aggregation switch
        {
            PivotAggregation.Sum => null,
            PivotAggregation.Count => "count",
            PivotAggregation.Average => "average",
            PivotAggregation.Max => "max",
            PivotAggregation.Min => "min",
            PivotAggregation.Product => "product",
            PivotAggregation.CountNumbers => "countNums",
            PivotAggregation.StdDev => "stdDev",
            PivotAggregation.StdDevp => "stdDevp",
            PivotAggregation.Var => "var",
            PivotAggregation.Varp => "varp",
            _ => throw new InvalidOperationException($"Internal: Excel has no {value.Value.Aggregation}."),
        };
        var (showDataAs, pivotShowAs) = value.Value.ShowValuesAs switch
        {
            PivotShowValuesAs.NoCalculation => ((string?)null, (string?)null),
            PivotShowValuesAs.PercentOfGrandTotal => ("percentOfTotal", null),
            PivotShowValuesAs.PercentOfColumnTotal => ("percentOfCol", null),
            PivotShowValuesAs.PercentOfRowTotal => ("percentOfRow", null),
            PivotShowValuesAs.PercentOf => ("percent", null),
            PivotShowValuesAs.PercentOfParentRowTotal => (null, "percentOfParentRow"),
            PivotShowValuesAs.PercentOfParentColumnTotal => (null, "percentOfParentCol"),
            PivotShowValuesAs.PercentOfParentTotal => (null, "percentOfParent"),
            PivotShowValuesAs.DifferenceFrom => ("difference", null),
            PivotShowValuesAs.PercentDifferenceFrom => ("percentDiff", null),
            PivotShowValuesAs.RunningTotalIn => ("runTotal", null),
            PivotShowValuesAs.PercentRunningTotalIn => (null, "percentOfRunningTotal"),
            PivotShowValuesAs.RankSmallestToLargest => (null, "rankAscending"),
            PivotShowValuesAs.RankLargestToSmallest => (null, "rankDescending"),
            PivotShowValuesAs.Index => ("index", null),
            _ => throw new InvalidOperationException($"Internal: {value.Value.ShowValuesAs} is not a Show Values As."),
        };
        return Element("dataField",
        [
            ("name", value.Caption), ("fld", PivotXml.Text(value.Field)), ("subtotal", subtotal), ("showDataAs", showDataAs),
            ("baseField", PivotXml.Text(value.BaseField ?? 0)), ("baseItem", PivotXml.Text(value.BaseItem ?? 0)),
            ("numFmtId", value.NumberFormatId == 0 ? null : PivotXml.Text(value.NumberFormatId)),
        ], pivotShowAs is null ? [] : [Extension("{E15A36E0-9728-4e99-A89B-3F7291B0FE68}", Element("x14:dataField", [("pivotShowAs", pivotShowAs)]))]);
    }

    // ---- The filters ----------------------------------------------------------------------------------

    // The conditions a comparison is: each an operator and what it compares with; two are both to hold, or either.
    private static string Conditions(bool both, params (string? Operator, string Value)[] tests)
        => Element("customFilters", [("and", Flag(both, false))], tests.Select(test => Element("customFilter", [("operator", test.Operator), ("val", test.Value)])));

    // The eight comparisons Excel's filters of labels, of days and of values share, by the end of their names. A between is at
    // least one and at most the other; not between is below the one or above the other.
    private static string Comparison(string name, string first, string? second) => name switch
    {
        "Equal" => Conditions(false, (null, first)),
        "NotEqual" => Conditions(false, ("notEqual", first)),
        "Between" => Conditions(true, ("greaterThanOrEqual", first), ("lessThanOrEqual", second!)),
        "NotBetween" => Conditions(false, ("lessThan", first), ("greaterThan", second!)),
        "GreaterThan" => Conditions(false, ("greaterThan", first)),
        "GreaterThanOrEqual" => Conditions(false, ("greaterThanOrEqual", first)),
        "LessThan" => Conditions(false, ("lessThan", first)),
        "LessThanOrEqual" => Conditions(false, ("lessThanOrEqual", first)),
        _ => throw new InvalidOperationException($"Internal: '{name}' is not a comparison."),
    };

    // Each row and column field's Label, Date and Value Filter as Excel's own, outermost first, as the report applies them.
    private List<string> FieldFilters()
    {
        var written = new List<string>();
        void Add(int field, string type, (string, string?)[] values, string condition) => written.Add(Element("filter",
            [("fld", PivotXml.Text(field)), ("type", type), ("evalOrder", "-1"), ("id", PivotXml.Text(written.Count + 1)), .. values],
            Element("autoFilter", [("ref", "A1")], Element("filterColumn", [("colId", "0")], condition))));
        foreach (var field in Rows.Concat(Columns))
        {
            var placement = Fields[field].Placement ?? throw new InvalidOperationException("Internal: a placed field has no settings.");
            if (placement.LabelFilter is { } label)
            {
                var (type, condition) = LabelFilter(label);
                Add(field, type, [("stringValue1", label.Value), ("stringValue2", label.Value2)], condition);
            }
            if (placement.DateFilter is { } date)
            {
                var (type, condition) = DateFilter(date);
                Add(field, type, [], condition);
            }
            if (placement.ValueFilter is { } value)
            {
                var (type, condition) = ValueFilter(value);
                Add(field, type, [("iMeasureFld", PivotXml.Text(value.Value))], condition);
            }
        }
        return written;
    }

    private static (string Type, string Condition) LabelFilter(PivotLabelFilter filter)
    {
        var value = filter.Value;
        (string, string) Compared(string name) => ("caption" + name, Comparison(name, value, filter.Value2));
        return filter.Comparison switch
        {
            PivotLabelComparison.Equals => Compared("Equal"),
            PivotLabelComparison.DoesNotEqual => Compared("NotEqual"),
            PivotLabelComparison.BeginsWith => ("captionBeginsWith", Conditions(false, (null, value + "*"))),
            PivotLabelComparison.DoesNotBeginWith => ("captionNotBeginsWith", Conditions(false, ("notEqual", value + "*"))),
            PivotLabelComparison.EndsWith => ("captionEndsWith", Conditions(false, (null, "*" + value))),
            PivotLabelComparison.DoesNotEndWith => ("captionNotEndsWith", Conditions(false, ("notEqual", "*" + value))),
            PivotLabelComparison.Contains => ("captionContains", Conditions(false, (null, "*" + value + "*"))),
            PivotLabelComparison.DoesNotContain => ("captionNotContains", Conditions(false, ("notEqual", "*" + value + "*"))),
            _ => Compared(filter.Comparison.ToString()),
        };
    }

    private static (string Type, string Condition) DateFilter(PivotDateFilter filter)
    {
        var (type, compared) = filter.Comparison switch
        {
            PivotDateComparison.Equals => ("dateEqual", "Equal"),
            PivotDateComparison.DoesNotEqual => ("dateNotEqual", "NotEqual"),
            PivotDateComparison.Before => ("dateOlderThan", "LessThan"),
            PivotDateComparison.BeforeOrEqual => ("dateOlderThanOrEqual", "LessThanOrEqual"),
            PivotDateComparison.After => ("dateNewerThan", "GreaterThan"),
            PivotDateComparison.AfterOrEqual => ("dateNewerThanOrEqual", "GreaterThanOrEqual"),
            PivotDateComparison.Between => ("dateBetween", "Between"),
            PivotDateComparison.NotBetween => ("dateNotBetween", "NotBetween"),
            // Excel's name of a period: M1, Q1, or the comparison's own.
            >= PivotDateComparison.January => ("M" + PivotXml.Text(filter.Comparison - PivotDateComparison.January + 1), null),
            >= PivotDateComparison.Quarter1 => ("Q" + PivotXml.Text(filter.Comparison - PivotDateComparison.Quarter1 + 1), null),
            _ => (System.Text.Json.JsonNamingPolicy.CamelCase.ConvertName(filter.Comparison.ToString()), (string?)null),
        };
        return compared is null
            ? (type, Element("dynamicFilter", [("type", type)]))
            : (type, Comparison(compared, SerialOf(filter.Value!.Value), filter.Value2 is { } last ? SerialOf(last) : null));
    }

    private static (string Type, string Condition) ValueFilter(PivotValueFilter filter)
    {
        var first = Text(filter.Operand);
        if (filter.Comparison is PivotValueComparison.Top or PivotValueComparison.Bottom)
        {
            var type = filter.Basis switch { PivotTopBasis.Items => "count", PivotTopBasis.Percent => "percent", _ => "sum" };
            return (type, Element("top10",
                [("top", Flag(filter.Comparison == PivotValueComparison.Top, true)), ("percent", Flag(filter.Basis == PivotTopBasis.Percent, false)), ("val", first)]));
        }
        var name = filter.Comparison switch
        {
            PivotValueComparison.Equals => "Equal",
            PivotValueComparison.DoesNotEqual => "NotEqual",
            _ => filter.Comparison.ToString(),
        };
        return ("value" + name, Comparison(name, first, filter.Operand2 is { } second ? Text(second) : null));
    }
}
