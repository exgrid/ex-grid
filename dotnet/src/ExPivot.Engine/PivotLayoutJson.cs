using System.Globalization;
using System.Text;
using System.Text.Json;

namespace ExPivot.Engine;

/// <summary>
/// The Pivot Layout's serialised form (ADR-0059): versioned JSON a Consumer stores as View State
/// and reads back as the same layout. Written and read by hand, member by member, so that
/// nothing depends on reflection a trimmed WebAssembly build may have removed, and a document of
/// a version this reader does not know is refused rather than half-read.
/// </summary>
public static class PivotLayoutJson
{
    /// <summary>The version this writer writes for a layout that says nothing a later version added,
    /// which every reader reads.</summary>
    public const int Version = 1;

    /// <summary>The newest version this reader reads, and the one this writer writes for a layout
    /// with a calculated field (ADR-0914): a reader of an earlier version refuses it, where it would
    /// otherwise look for a field no source has.</summary>
    public const int NewestVersion = 9;

    // Conditional Formats (ADR-0913): a reader of an earlier version would show every figure alike.
    private const int ConditionalFormatsVersion = 8;

    // A Custom Aggregation (ADR-0888): a reader of an earlier version would show the sum.
    private const int CustomAggregationVersion = 7;

    // A layout that shows Items with no data, or says what an empty cell shows (ADR-0885): a reader of an
    // earlier version would leave rows out.
    private const int EmptyCellsVersion = 6;

    // A Date Filter, or a layout that lets a field carry several filters (ADR-0882): a reader of an
    // earlier version would show the report unfiltered.
    private const int DateFiltersVersion = 5;

    // A layout that groups a field (ADR-0783): a reader of an earlier version would show every number
    // or date by itself.
    private const int GroupsVersion = 4;

    // A slicer has no version of its own (ADR-0881): a reader that knows none shows the same figures,
    // under the same filter.

    // A layout that places Σ Values (ADR-0782): a reader of an earlier version would show it innermost.
    private const int ValuesPositionVersion = 3;

    // A Label or Value Filter's version (ADR-0641): a reader of version 1 refuses it, where it would
    // otherwise show the report unfiltered.
    private const int FiltersVersion = 2;

    private static int VersionOf(PivotLayout layout)
        => PivotCalculatedFields.Says(layout) ? NewestVersion
            : layout.Values.Any(value => value.ConditionalFormats.Count > 0) ? ConditionalFormatsVersion
            : layout.Values.Any(value => value.CustomAggregation is not null) ? CustomAggregationVersion
            : layout.EmptyCells is not null || layout.Filters.Concat(layout.Rows).Concat(layout.Columns).Any(p => p.ShowItemsWithNoData) ? EmptyCellsVersion
            : layout.MultipleFilters || layout.Filters.Concat(layout.Rows).Concat(layout.Columns).Any(p => p.DateFilter is not null) ? DateFiltersVersion
            : layout.Groups.Count > 0 ? GroupsVersion
            : layout.ValuesPosition is not null ? ValuesPositionVersion
            : layout.Filters.Concat(layout.Rows).Concat(layout.Columns).Any(p => p.LabelFilter is not null || p.ValueFilter is not null) ? FiltersVersion
            : Version;

    /// <summary>The layout as JSON.</summary>
    public static string Write(PivotLayout layout)
    {
        ArgumentNullException.ThrowIfNull(layout);
        using var buffer = new MemoryStream();
        using (var json = new Utf8JsonWriter(buffer))
        {
            json.WriteStartObject();
            json.WriteNumber("version", VersionOf(layout));
            json.WriteString("form", Name(layout.Form));
            json.WriteString("valuesAxis", layout.ValuesAxis == PivotAxis.Rows ? "rows" : "columns");
            if (layout.ValuesPosition is { } position)
                json.WriteNumber("valuesPosition", position);
            json.WriteBoolean("subtotalsAtTop", layout.SubtotalsAtTop);
            json.WriteBoolean("grandTotalRow", layout.GrandTotalRow);
            json.WriteBoolean("grandTotalColumn", layout.GrandTotalColumn);
            json.WriteBoolean("repeatItemLabels", layout.RepeatItemLabels);
            if (layout.MultipleFilters)
                json.WriteBoolean("multipleFilters", true);
            if (layout.EmptyCells is not null)
                json.WriteString("emptyCells", layout.EmptyCells);
            PivotFieldGroupJson.WriteGroups(json, layout.Groups);
            if (layout.CalculatedFields.Count > 0)
            {
                json.WriteStartArray("calculatedFields");
                foreach (var field in layout.CalculatedFields)
                {
                    json.WriteStartObject();
                    json.WriteString("name", field.Name);
                    json.WriteString("formula", field.Formula);
                    json.WriteEndObject();
                }
                json.WriteEndArray();
            }
            WritePlacements(json, "filters", layout.Filters);
            WritePlacements(json, "rows", layout.Rows);
            WritePlacements(json, "columns", layout.Columns);
            json.WriteStartArray("values");
            foreach (var value in layout.Values)
            {
                json.WriteStartObject();
                json.WriteString("field", value.Field);
                // The Aggregation is not read beside a Custom Aggregation, and is not written as though it were.
                if (value.CustomAggregation is { } custom)
                {
                    json.WriteStartObject("customAggregation");
                    json.WriteString("name", custom.Name);
                    json.WritePropertyName("expression");
                    custom.Expression.Write(json);
                    json.WriteEndObject();
                }
                else
                {
                    json.WriteString("aggregation", Name(value.Aggregation));
                }
                if (value.Caption is not null)
                    json.WriteString("caption", value.Caption);
                if (value.ShowValuesAs != PivotShowValuesAs.NoCalculation)
                    json.WriteString("showValuesAs", Name(value.ShowValuesAs));
                if (value.BaseField is not null)
                    json.WriteString("baseField", value.BaseField);
                if (value.BaseItem is { Item: { } baseItem })
                {
                    json.WritePropertyName("baseItem");
                    WriteKey(json, baseItem);
                }
                else if (value.BaseItem is not null)
                {
                    json.WriteString("baseItem", value.BaseItem == PivotBaseItem.Previous ? "previous" : "next");
                }
                if (value.NumberFormat is not null)
                    json.WriteString("numberFormat", value.NumberFormat);
                if (value.ConditionalFormats.Count > 0)
                {
                    json.WriteStartArray("conditionalFormats");
                    foreach (var rule in value.ConditionalFormats)
                        PivotConditionalFormatJson.Write(json, rule);
                    json.WriteEndArray();
                }
                json.WriteEndObject();
            }
            json.WriteEndArray();
            json.WriteEndObject();
        }
        return Encoding.UTF8.GetString(buffer.ToArray());
    }

    /// <summary>
    /// A layout read back from <see cref="Write"/>'s JSON. Refuses by name a document of another
    /// version, an unknown name for a form, an axis, an Aggregation, a Show Values As, a sort
    /// direction or an Item kind, and a member of the wrong type. A member left out takes its
    /// default.
    /// </summary>
    public static PivotLayout Read(string json)
    {
        ArgumentNullException.ThrowIfNull(json);
        using var document = JsonDocument.Parse(json);
        var root = document.RootElement;
        if (root.ValueKind != JsonValueKind.Object)
            throw new FormatException("A Pivot Layout is a JSON object.");
        if (!root.TryGetProperty("version", out var version) || version.ValueKind != JsonValueKind.Number)
            throw new FormatException("A Pivot Layout names its version.");
        if (!version.TryGetInt32(out var number) || number is < Version or > NewestVersion)
            throw new NotSupportedException($"A Pivot Layout of version {version.GetRawText()} cannot be read; this reader reads versions {Version} to {NewestVersion}.");
        if (number == Version && new[] { "filters", "rows", "columns" }.Any(area => Array(root, area).Any(p => p.TryGetProperty("labelFilter", out _))))
            throw new FormatException("A Pivot Layout of version 1 has no 'labelFilter'.");
        if (number == Version && new[] { "filters", "rows", "columns" }.Any(area => Array(root, area).Any(p => p.TryGetProperty("valueFilter", out _))))
            throw new FormatException("A Pivot Layout of version 1 has no 'valueFilter'.");

        if (number < DateFiltersVersion && new[] { "filters", "rows", "columns" }.Any(area => Array(root, area).Any(p => p.TryGetProperty("dateFilter", out _))))
            throw new FormatException($"A Pivot Layout of version {number} has no 'dateFilter'.");
        if (number < DateFiltersVersion && root.TryGetProperty("multipleFilters", out _))
            throw new FormatException($"A Pivot Layout of version {number} has no 'multipleFilters'.");
        if (number < CustomAggregationVersion && Array(root, "values").Any(value => value.TryGetProperty("customAggregation", out _)))
            throw new FormatException($"A Pivot Layout of version {number} has no 'customAggregation'.");
        if (number < ConditionalFormatsVersion && Array(root, "values").Any(value => value.TryGetProperty("conditionalFormats", out _)))
            throw new FormatException($"A Pivot Layout of version {number} has no 'conditionalFormats'.");
        if (number < EmptyCellsVersion && root.TryGetProperty("emptyCells", out _))
            throw new FormatException($"A Pivot Layout of version {number} has no 'emptyCells'.");
        if (number < EmptyCellsVersion && new[] { "filters", "rows", "columns" }.Any(area => Array(root, area).Any(p => p.TryGetProperty("showItemsWithNoData", out _))))
            throw new FormatException($"A Pivot Layout of version {number} has no 'showItemsWithNoData'.");
        var calculatedFields = ReadCalculatedFields(root);
        if (number < NewestVersion && root.TryGetProperty("calculatedFields", out _))
            throw new FormatException($"A Pivot Layout of version {number} has no 'calculatedFields'.");
        var emptyCells = OptionalString(root, "emptyCells");
        if (emptyCells?.AsSpan().IndexOfAny('\r', '\n', '\t') >= 0)
            throw new FormatException("'emptyCells' is one line of text, without a tab.");
        var several = Boolean(root, "multipleFilters", false);

        int? valuesPosition = null;
        if (root.TryGetProperty("valuesPosition", out var position))
        {
            if (number < ValuesPositionVersion)
                throw new FormatException($"A Pivot Layout of version {number} has no 'valuesPosition'.");
            if (position.ValueKind != JsonValueKind.Number || !position.TryGetInt32(out var place) || place < 0)
                throw new FormatException("'valuesPosition' is a whole number from 0.");
            valuesPosition = place;
        }

        var groups = Array(root, "groups").Select(PivotFieldGroupJson.Read).ToArray();
        if (groups.Length > 0 && number < GroupsVersion)
            throw new FormatException($"A Pivot Layout of version {number} has no 'groups'.");
        try
        {
            PivotFieldGroups.Checked(groups, nameof(json));
        }
        catch (ArgumentException error)
        {
            throw new FormatException($"A Pivot Layout's 'groups' cannot be: {Sentence(error)}", error);
        }

        var layout = new PivotLayout
        {
            Groups = groups,
            Form = Parse(root, "form", ParseForm, PivotReportForm.Compact),
            ValuesAxis = Parse(root, "valuesAxis", text => text switch
            {
                "columns" => PivotAxis.Columns,
                "rows" => PivotAxis.Rows,
                _ => throw Unknown("valuesAxis", text),
            }, PivotAxis.Columns),
            ValuesPosition = valuesPosition,
            SubtotalsAtTop = Boolean(root, "subtotalsAtTop", true),
            GrandTotalRow = Boolean(root, "grandTotalRow", true),
            GrandTotalColumn = Boolean(root, "grandTotalColumn", true),
            RepeatItemLabels = Boolean(root, "repeatItemLabels", false),
            MultipleFilters = several,
            EmptyCells = emptyCells,
            Filters = ReadPlacements(root, "filters", several),
            Rows = ReadPlacements(root, "rows", several),
            Columns = ReadPlacements(root, "columns", several),
            Values = Array(root, "values").Select(ReadValue).ToArray(),
            CalculatedFields = calculatedFields,
        };
        return number < NewestVersion && PivotCalculatedFields.Says(layout)
            ? throw new FormatException($"A Pivot Layout of version {number} has a 'customAggregation' whose operations came with version {NewestVersion}.")
            : layout;
    }

    // The calculated fields (ADR-0914): one whose formula cannot be read whole is refused, and says why.
    private static IReadOnlyList<PivotCalculatedField> ReadCalculatedFields(JsonElement root)
    {
        var fields = Array(root, "calculatedFields").Select(element => (Name: String(element, "name"), Formula: String(element, "formula"))).ToArray();
        try
        {
            return PivotCalculatedFields.Checked([.. fields.Select(field => new PivotCalculatedField(field.Name, field.Formula))]);
        }
        catch (ArgumentException error)
        {
            throw new FormatException($"'calculatedFields' cannot be: {error.Message}", error);
        }
    }

    private static void WritePlacements(Utf8JsonWriter json, string name, IReadOnlyList<PivotFieldPlacement> placements)
    {
        json.WriteStartArray(name);
        foreach (var placement in placements)
        {
            json.WriteStartObject();
            json.WriteString("field", placement.Field);
            if (placement.Sort != PivotSort.Ascending)
            {
                json.WriteStartObject("sort");
                json.WriteString("direction", placement.Sort.Direction == PivotSortDirection.Descending ? "descending" : "ascending");
                if (placement.Sort.ByValue is { } byValue)
                    json.WriteNumber("byValue", byValue);
                json.WriteEndObject();
            }
            if (!placement.Subtotals)
                json.WriteBoolean("subtotals", false);
            if (placement.Collapsed)
                json.WriteBoolean("collapsed", true);
            WriteKeys(json, "hiddenItems", placement.HiddenItems);
            WriteKeys(json, "toggledItems", placement.ToggledItems);
            if (placement.LabelFilter is { } label)
            {
                json.WriteStartObject("labelFilter");
                json.WriteString("comparison", Name(label.Comparison));
                json.WriteString("value", label.Value);
                if (label.Value2 is not null)
                    json.WriteString("value2", label.Value2);
                json.WriteEndObject();
            }
            if (placement.ValueFilter is { } filter)
            {
                json.WriteStartObject("valueFilter");
                json.WriteNumber("value", filter.Value);
                json.WriteString("comparison", Name(filter.Comparison));
                json.WriteNumber("operand", filter.Operand);
                if (filter.Operand2 is { } operand2)
                    json.WriteNumber("operand2", operand2);
                if (filter.Basis is { } basis)
                    json.WriteString("basis", Name(basis));
                json.WriteEndObject();
            }
            if (placement.DateFilter is { } date)
            {
                json.WriteStartObject("dateFilter");
                json.WriteString("comparison", Name(date.Comparison));
                if (date.Value is { } day)
                    json.WriteString("value", DayText(day));
                if (date.Value2 is { } last)
                    json.WriteString("value2", DayText(last));
                json.WriteEndObject();
            }
            if (placement.Slicer is not null)
                json.WriteString("slicer", placement.Slicer.ToString()!.ToLowerInvariant());
            if (placement.ShowItemsWithNoData)
                json.WriteBoolean("showItemsWithNoData", true);
            json.WriteEndObject();
        }
        json.WriteEndArray();
    }

    private static void WriteKeys(Utf8JsonWriter json, string name, IReadOnlyList<PivotItemKey> keys)
    {
        if (keys.Count == 0)
            return;
        json.WriteStartArray(name);
        foreach (var key in keys)
            WriteKey(json, key);
        json.WriteEndArray();
    }

    private static void WriteKey(Utf8JsonWriter json, PivotItemKey key)
    {
        json.WriteStartObject();
        json.WriteString("kind", Name(key.Kind));
        if (key.Value is not null)
            json.WriteString("value", key.Value);
        json.WriteEndObject();
    }

    private static PivotFieldPlacement[] ReadPlacements(JsonElement root, string name, bool several)
        => Array(root, name).Select(element =>
        {
            var placement = new PivotFieldPlacement(String(element, "field"))
            {
                Subtotals = Boolean(element, "subtotals", true),
                Collapsed = Boolean(element, "collapsed", false),
                HiddenItems = ReadKeys(element, "hiddenItems"),
                ToggledItems = ReadKeys(element, "toggledItems"),
            };
            if (element.TryGetProperty("sort", out var sort))
            {
                if (sort.ValueKind != JsonValueKind.Object)
                    throw new FormatException("'sort' is an object.");
                var direction = Parse(sort, "direction", text => text switch
                {
                    "ascending" => PivotSortDirection.Ascending,
                    "descending" => PivotSortDirection.Descending,
                    _ => throw Unknown("direction", text),
                }, PivotSortDirection.Ascending);
                int? byValue = sort.TryGetProperty("byValue", out var index)
                    ? index.ValueKind == JsonValueKind.Number && index.TryGetInt32(out var at) ? at : throw new FormatException("'byValue' is an integer.")
                    : null;
                placement = placement with { Sort = new PivotSort(direction, byValue) };
            }
            if (element.TryGetProperty("labelFilter", out var label))
            {
                if (label.ValueKind != JsonValueKind.Object)
                    throw new FormatException("'labelFilter' is an object.");
                var comparison = ParseComparison(String(label, "comparison"));
                var value = String(label, "value");
                var two = comparison is PivotLabelComparison.Between or PivotLabelComparison.NotBetween;
                var value2 = OptionalString(label, "value2");
                if (two != (value2 is not null))
                    throw new FormatException($"A 'labelFilter' that is {Name(comparison)} has {(two ? "two operands" : "one operand")}.");
                if (!several && placement.HiddenItems.Count > 0)
                    throw new FormatException("A field has 'hiddenItems' or a 'labelFilter', not both.");
                placement = placement with { LabelFilter = new PivotLabelFilter(comparison, value, value2) };
            }
            if (ReadValueFilter(element) is { } valueFilter)
            {
                if (!several && (placement.LabelFilter is not null || placement.HiddenItems.Count > 0))
                    throw new FormatException("A field with a 'valueFilter' has no 'hiddenItems' and no 'labelFilter'.");
                placement = placement with { ValueFilter = valueFilter };
            }
            if (ReadDateFilter(element) is { } dateFilter)
            {
                if (!several && placement.FiltersCarried > 0)
                    throw new FormatException("A field with a 'dateFilter' has no other filter, unless the layout says 'multipleFilters'.");
                placement = placement with { DateFilter = dateFilter };
            }
            if (OptionalString(element, "slicer") is { } slicer)
                placement = placement with
                {
                    Slicer = slicer switch
                    {
                        "buttons" => PivotSlicer.Buttons,
                        "years" => PivotSlicer.Years,
                        "quarters" => PivotSlicer.Quarters,
                        "months" => PivotSlicer.Months,
                        "days" => PivotSlicer.Days,
                        _ => throw new FormatException($"'{slicer}' is not a slicer this reader knows."),
                    },
                };
            if (Boolean(element, "showItemsWithNoData", false))
                placement = placement with { ShowItemsWithNoData = true };
            return placement;
        }).ToArray();

    private static PivotDateFilter? ReadDateFilter(JsonElement element)
    {
        if (!element.TryGetProperty("dateFilter", out var json))
            return null;
        if (json.ValueKind != JsonValueKind.Object)
            throw new FormatException("'dateFilter' is an object.");
        var comparison = System.Array.IndexOf(DateComparisons, String(json, "comparison")) is >= 0 and var at
            ? (PivotDateComparison)at
            : throw Unknown("comparison", String(json, "comparison"));
        var (value, value2) = (OptionalString(json, "value"), OptionalString(json, "value2"));
        try
        {
            PivotDateFilter.CheckOperands(comparison, value is not null, value2 is not null);
            return new PivotDateFilter(comparison, value is null ? null : Day(value), value2 is null ? null : Day(value2));
        }
        catch (ArgumentException error)
        {
            throw new FormatException($"A 'dateFilter' that cannot be: {Sentence(error)}", error);
        }
    }

    private static string DayText(DateOnly day) => day.ToString(DayFormat, CultureInfo.InvariantCulture);

    private static DateOnly Day(string text)
        => DateReading.TryExact(text, DayFormat, CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime day) ? DateOnly.FromDateTime(day)
            : throw new ArgumentException($"'{text}' is not a day, which is written yyyy-MM-dd (ADR-0882).");

    private const string DayFormat = "yyyy-MM-dd";

    private static readonly string[] DateComparisons = [.. Enum.GetNames<PivotDateComparison>().Select(name => JsonNamingPolicy.CamelCase.ConvertName(name))];

    internal static string Name(PivotDateComparison comparison)
        => Enum.IsDefined(comparison) ? DateComparisons[(int)comparison]
            : throw new ArgumentOutOfRangeException(nameof(comparison), comparison, "Unknown Date Filter comparison.");

    private static PivotValueFilter? ReadValueFilter(JsonElement element)
    {
        if (!element.TryGetProperty("valueFilter", out var json))
            return null;
        if (json.ValueKind != JsonValueKind.Object)
            throw new FormatException("'valueFilter' is an object.");
        if (!json.TryGetProperty("value", out var index) || index.ValueKind != JsonValueKind.Number || !index.TryGetInt32(out var value))
            throw new FormatException("A 'valueFilter' names its Value Field by an integer 'value'.");
        var comparison = System.Array.IndexOf(ValueComparisons, String(json, "comparison")) is >= 0 and var at
            ? (PivotValueComparison)at
            : throw Unknown("comparison", String(json, "comparison"));
        double? Number(string name)
        {
            if (!json.TryGetProperty(name, out var given))
                return null;
            if (given.ValueKind != JsonValueKind.Number)
                throw new FormatException($"A 'valueFilter's '{name}' is a number.");
            return given.GetDouble();
        }
        var operand = Number("operand") ?? throw new FormatException("A 'valueFilter' has an 'operand'.");
        var operand2 = Number("operand2");
        PivotTopBasis? basis = null;
        if (json.TryGetProperty("basis", out _))
        {
            var named = String(json, "basis");
            basis = System.Array.IndexOf(TopBases, named) is >= 0 and var b ? (PivotTopBasis)b : throw Unknown("Top 10 basis", named);
        }
        try
        {
            return new PivotValueFilter(value, comparison, operand, operand2, basis);
        }
        catch (ArgumentException error)
        {
            throw new FormatException($"A 'valueFilter' that cannot be: {Sentence(error)}", error);
        }
    }

    // An ArgumentException's own sentence, without the parameter's name and value .NET appends to it.
    internal static string Sentence(ArgumentException error)
        => error.Message.IndexOf(" (Parameter '", StringComparison.Ordinal) is >= 0 and var cut ? error.Message[..cut] : error.Message;

    private static PivotItemKey[] ReadKeys(JsonElement element, string name)
        => Array(element, name).Select(ReadKey).ToArray();

    private static PivotItemKey ReadKey(JsonElement key)
    {
        var kind = Parse(key, "kind", ParseKind, PivotItemKind.Blank);
        string? value = key.TryGetProperty("value", out var text)
            ? text.ValueKind == JsonValueKind.String ? text.GetString() : throw new FormatException("An Item's 'value' is a string.")
            : null;
        return new PivotItemKey(kind, value);
    }

    // A Base Item (ADR-0780): previous, next, or an Item's key as hiddenItems writes one.
    private static PivotBaseItem? ReadBaseItem(JsonElement element)
        => !element.TryGetProperty("baseItem", out var value) ? null
            : value.ValueKind == JsonValueKind.Object ? PivotBaseItem.Of(ReadKey(value))
            : value.ValueKind == JsonValueKind.String && value.GetString() is { } place && place is "previous" or "next"
                ? place == "previous" ? PivotBaseItem.Previous : PivotBaseItem.Next
            : throw new FormatException("A 'baseItem' is previous, next or an Item.");

    private static PivotValueField ReadValue(JsonElement element)
    {
        var value = new PivotValueField(String(element, "field"), Parse(element, "aggregation", ParseAggregation, PivotAggregation.Sum))
        {
            CustomAggregation = ReadCustomAggregation(element),
            Caption = OptionalString(element, "caption"),
            ShowValuesAs = Parse(element, "showValuesAs", ParseShowValuesAs, PivotShowValuesAs.NoCalculation),
            BaseField = OptionalString(element, "baseField"),
            BaseItem = ReadBaseItem(element),
            NumberFormat = OptionalString(element, "numberFormat"),
            ConditionalFormats = [.. Array(element, "conditionalFormats").Select(PivotConditionalFormatJson.Read)],
        };
        return value.BaseProblem is { } problem ? throw new FormatException(problem) : value;
    }

    // A Custom Aggregation (ADR-0888): one this reader cannot evaluate whole is refused, and says why.
    private static PivotCustomAggregation? ReadCustomAggregation(JsonElement element)
    {
        if (!element.TryGetProperty("customAggregation", out var value))
            return null;
        if (value.ValueKind != JsonValueKind.Object)
            throw new FormatException("'customAggregation' is an object.");
        if (element.TryGetProperty("aggregation", out _))
            throw new FormatException("A Value Field has an 'aggregation' or a 'customAggregation', not both.");
        var name = String(value, "name");
        try
        {
            return new PivotCustomAggregation(name, value.TryGetProperty("expression", out var expression)
                ? PivotExpression.Read(expression)
                : throw new FormatException("An expression is a number, the name of an Aggregation, or an object of one member (ADR-0888)."));
        }
        catch (Exception error) when (error is ArgumentException or FormatException)
        {
            throw new FormatException($"A 'customAggregation' cannot be: {error.Message}", error);
        }
    }

    private static IEnumerable<JsonElement> Array(JsonElement element, string name)
    {
        if (!element.TryGetProperty(name, out var array))
            return [];
        if (array.ValueKind != JsonValueKind.Array)
            throw new FormatException($"'{name}' is an array.");
        return array.EnumerateArray().ToArray();
    }

    private static string String(JsonElement element, string name)
        => element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString()!
            : throw new FormatException($"'{name}' is a string, and is required.");

    private static string? OptionalString(JsonElement element, string name)
        => !element.TryGetProperty(name, out var value) ? null
            : value.ValueKind == JsonValueKind.String ? value.GetString()
            : throw new FormatException($"'{name}' is a string.");

    private static bool Boolean(JsonElement element, string name, bool fallback)
        => !element.TryGetProperty(name, out var value) ? fallback
            : value.ValueKind switch
            {
                JsonValueKind.True => true,
                JsonValueKind.False => false,
                _ => throw new FormatException($"'{name}' is true or false."),
            };

    private static T Parse<T>(JsonElement element, string name, Func<string, T> parse, T fallback)
        => !element.TryGetProperty(name, out var value) ? fallback
            : value.ValueKind == JsonValueKind.String ? parse(value.GetString()!)
            : throw new FormatException($"'{name}' is a string.");

    internal static FormatException Unknown(string name, string text) => new($"'{text}' is not a {name} this reader knows.");

    private static string Name(PivotReportForm form) => form switch
    {
        PivotReportForm.Compact => "compact",
        PivotReportForm.Outline => "outline",
        PivotReportForm.Tabular => "tabular",
        _ => throw new ArgumentOutOfRangeException(nameof(form), form, "Unknown report form."),
    };

    private static PivotReportForm ParseForm(string text) => text switch
    {
        "compact" => PivotReportForm.Compact,
        "outline" => PivotReportForm.Outline,
        "tabular" => PivotReportForm.Tabular,
        _ => throw Unknown("form", text),
    };

    private static readonly (PivotAggregation Value, string Name)[] Aggregations =
    [
        (PivotAggregation.Sum, "sum"), (PivotAggregation.Count, "count"), (PivotAggregation.Average, "average"),
        (PivotAggregation.Max, "max"), (PivotAggregation.Min, "min"), (PivotAggregation.Product, "product"),
        (PivotAggregation.CountNumbers, "countNumbers"), (PivotAggregation.StdDev, "stdDev"),
        (PivotAggregation.StdDevp, "stdDevp"), (PivotAggregation.Var, "var"), (PivotAggregation.Varp, "varp"),
        (PivotAggregation.DistinctCount, "distinctCount"), (PivotAggregation.Median, "median"),
    ];

    internal static string Name(PivotAggregation aggregation)
        => Aggregations.FirstOrDefault(a => a.Value == aggregation).Name
            ?? throw new ArgumentOutOfRangeException(nameof(aggregation), aggregation, "Unknown Aggregation.");

    /// <summary>The Aggregation a name names, or null for a name this version does not know.</summary>
    internal static PivotAggregation? AggregationNamed(string text)
    {
        foreach (var (value, name) in Aggregations)
        {
            if (name == text)
                return value;
        }
        return null;
    }

    private static PivotAggregation ParseAggregation(string text) => AggregationNamed(text) ?? throw Unknown("aggregation", text);

    private static readonly string[] ShowValuesAsNames =
    [
        "noCalculation", "percentOfGrandTotal", "percentOfColumnTotal", "percentOfRowTotal", "percentOf", "percentOfParentRowTotal",
        "percentOfParentColumnTotal", "percentOfParentTotal", "differenceFrom", "percentDifferenceFrom", "runningTotalIn",
        "percentRunningTotalIn", "rankSmallestToLargest", "rankLargestToSmallest", "index",
    ];

    private static string Name(PivotShowValuesAs showAs)
        => Enum.IsDefined(showAs) ? ShowValuesAsNames[(int)showAs]
            : throw new ArgumentOutOfRangeException(nameof(showAs), showAs, "Unknown Show Values As.");

    private static PivotShowValuesAs ParseShowValuesAs(string text)
        => System.Array.IndexOf(ShowValuesAsNames, text) is >= 0 and var index ? (PivotShowValuesAs)index : throw Unknown("showValuesAs", text);

    private static readonly string[] Comparisons =
    [
        "equals", "doesNotEqual", "beginsWith", "doesNotBeginWith", "endsWith", "doesNotEndWith", "contains", "doesNotContain",
        "greaterThan", "greaterThanOrEqual", "lessThan", "lessThanOrEqual", "between", "notBetween",
    ];

    private static readonly string[] ValueComparisons =
    [
        "equals", "doesNotEqual", "greaterThan", "greaterThanOrEqual", "lessThan", "lessThanOrEqual", "between", "notBetween", "top", "bottom",
    ];

    private static readonly string[] TopBases = ["items", "percent", "sum"];

    internal static string Name(PivotValueComparison comparison)
        => Enum.IsDefined(comparison) ? ValueComparisons[(int)comparison]
            : throw new ArgumentOutOfRangeException(nameof(comparison), comparison, "Unknown Value Filter comparison.");

    internal static string Name(PivotTopBasis basis)
        => Enum.IsDefined(basis) ? TopBases[(int)basis]
            : throw new ArgumentOutOfRangeException(nameof(basis), basis, "Unknown Top 10 basis.");

    // A number as a message names it: the shortest text that reads back as it, as a script writes one.
    internal static string NumberText(double number) => number.ToString("R", System.Globalization.CultureInfo.InvariantCulture);

    internal static string Name(PivotLabelComparison comparison)
        => Enum.IsDefined(comparison) ? Comparisons[(int)comparison]
            : throw new ArgumentOutOfRangeException(nameof(comparison), comparison, "Unknown Label Filter comparison.");

    internal static PivotLabelComparison ParseComparison(string text)
        => System.Array.IndexOf(Comparisons, text) is >= 0 and var index ? (PivotLabelComparison)index : throw Unknown("comparison", text);

    internal static string Name(PivotItemKind kind) => kind switch
    {
        PivotItemKind.Number => "number",
        PivotItemKind.Date => "date",
        PivotItemKind.Text => "text",
        PivotItemKind.Boolean => "boolean",
        PivotItemKind.Error => "error",
        PivotItemKind.Blank => "blank",
        _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, "Unknown Item kind."),
    };

    internal static PivotItemKind ParseKind(string text) => text switch
    {
        "number" => PivotItemKind.Number,
        "date" => PivotItemKind.Date,
        "text" => PivotItemKind.Text,
        "boolean" => PivotItemKind.Boolean,
        "error" => PivotItemKind.Error,
        "blank" => PivotItemKind.Blank,
        _ => throw Unknown("kind", text),
    };
}
