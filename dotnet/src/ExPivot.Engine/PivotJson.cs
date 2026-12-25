using System.Globalization;
using System.Numerics;
using System.Text;
using System.Text.Json;
using ExGrid.Data;

namespace ExPivot.Engine;

/// <summary>
/// Every Pivot Source question and answer as JSON (ADR-0066), so it crosses to a server unchanged:
/// <see cref="PivotQuery"/> and <see cref="PivotAnswer"/>, <see cref="PivotItemsQuery"/> and
/// <see cref="PivotItemPage"/>, <see cref="PivotDetailsQuery"/> and <see cref="PivotDetailPage"/>,
/// <see cref="PivotSourceChanged"/>, <see cref="PivotServerChangeBatch"/>, and <see cref="PivotItemCounts"/>. Each document names its format's <c>version</c> and its
/// <c>type</c>, and a reader refuses a version it does not know rather than half-read it.
///
/// <para>Written and read by hand, member by member, as <see cref="PivotLayoutJson"/> is, so that
/// nothing depends on reflection a trimmed WebAssembly build may have removed. What must survive
/// the trip does: a <c>decimal</c> is written as its exact digits, without trailing zeros (ADR-0064:
/// a Decimal is a value, not the places it was written with), and a number no decimal holds exactly
/// is refused rather than rounded; a <c>double</c> in its shortest
/// round-trip form, and a non-finite one as the named literal <c>"NaN"</c>, <c>"Infinity"</c> or
/// <c>"-Infinity"</c>, as System.Text.Json's <c>AllowNamedFloatingPointLiterals</c> writes it. A
/// part that is exact or not — a sum, an extreme — is a JSON number when it is an exact
/// <c>decimal</c> and a JSON string when it is a <c>double</c>. An answer's leaves are written
/// column by column: one array per level and per part, never an object per leaf.</para>
/// </summary>
public static class PivotJson
{
    /// <summary>The format version this writer writes and the only one this reader reads.</summary>
    public const int Version = 1;

    private const string QueryType = "query";
    private const string AnswerType = "answer";
    private const string ItemsQueryType = "itemsQuery";
    private const string ItemPageType = "itemPage";
    private const string DetailsQueryType = "detailsQuery";
    private const string DetailPageType = "detailPage";
    private const string SourceChangedType = "sourceChanged";
    private const string ItemCountsType = "itemCounts";
    private const string ChangeBatchType = "changeBatch";

    // ---- Writing -------------------------------------------------------------------------------

    /// <summary>A question for the Leaf Aggregates, as JSON.</summary>
    public static string Write(PivotQuery query)
    {
        ArgumentNullException.ThrowIfNull(query);
        return Document(QueryType, json =>
        {
            WriteFields(json, "rows", query.Rows);
            WriteFields(json, "columns", query.Columns);
            WriteFields(json, "filters", query.Filters);
            json.WriteStartArray("values");
            foreach (var value in query.Values)
            {
                json.WriteStartObject();
                json.WriteString("field", value.Field);
                WriteParts(json, value.Parts);
                json.WriteEndObject();
            }
            json.WriteEndArray();
            json.WriteNumber("maxLeaves", query.MaxLeaves);
            if (query.Levels is { } levels)
            {
                json.WriteStartObject("levels");
                WriteRules(json, "rows", levels.Rows);
                WriteRules(json, "columns", levels.Columns);
                if (levels.Window is { } window)
                {
                    json.WriteStartObject("window");
                    json.WriteNumber("limit", window.Limit);
                    json.WriteStartArray("starts");
                    foreach (var start in window.Starts)
                    {
                        json.WriteStartObject();
                        WriteKeys(json, "rows", start.Rows);
                        json.WriteNumber("start", start.Start);
                        json.WriteEndObject();
                    }
                    json.WriteEndArray();
                    json.WriteEndObject();
                }
                json.WriteEndObject();
            }
            PivotFieldGroupJson.WriteGroups(json, query.Groups);
        });
    }

    /// <summary>The Leaf Aggregates, or a refusal, as JSON: the leaves column by column.</summary>
    public static string Write(PivotAnswer answer)
    {
        ArgumentNullException.ThrowIfNull(answer);
        return Document(AnswerType, json =>
        {
            if (answer.Refusal is { } refusal)
            {
                WriteRefusal(json, refusal);
                return;
            }
            var leaves = answer.LeafCount;
            json.WriteString("sourceVersion", answer.SourceVersion);
            if (answer.IsLevels)
                json.WriteBoolean("levels", true);
            WriteAxes(json, "rows", answer.RowAxes, leaves);
            WriteAxes(json, "columns", answer.ColumnAxes, leaves);
            json.WriteStartArray("records");
            for (var leaf = 0; leaf < leaves; leaf++)
                json.WriteNumberValue(answer.Records[leaf]);
            json.WriteEndArray();
            json.WriteStartArray("values");
            foreach (var values in answer.ValueColumns)
                WriteValues(json, values, leaves, answer.IsLevels);
            json.WriteEndArray();
            // Its windows and each cell's rest code, written only where it has a window.
            if (answer.WindowArray.Length > 0)
            {
                json.WriteStartArray("windows");
                foreach (var window in answer.WindowArray)
                {
                    json.WriteStartObject();
                    json.WriteStartArray("parent");
                    foreach (var item in window.Parent)
                        json.WriteNumberValue(item);
                    json.WriteEndArray();
                    json.WriteNumber("before", window.Before);
                    json.WriteNumber("after", window.After);
                    json.WriteEndObject();
                }
                json.WriteEndArray();
                json.WriteStartArray("rests");
                for (var leaf = 0; leaf < leaves; leaf++)
                    json.WriteNumberValue(answer.Rests![leaf]);
                json.WriteEndArray();
            }
        });
    }

    /// <summary>A question for a field's Items, as JSON.</summary>
    public static string Write(PivotItemsQuery query)
    {
        ArgumentNullException.ThrowIfNull(query);
        return Document(ItemsQueryType, json =>
        {
            json.WriteString("field", query.Field);
            json.WriteString("sourceVersion", query.SourceVersion);
            if (query.Search is not null)
                json.WriteString("search", query.Search);
            json.WriteNumber("max", query.Max);
            if (query.Group is { } group)
            {
                json.WritePropertyName("group");
                PivotFieldGroupJson.Write(json, group);
            }
        });
    }

    /// <summary>A page of Items, or a refusal, as JSON.</summary>
    public static string Write(PivotItemPage page)
    {
        ArgumentNullException.ThrowIfNull(page);
        return Document(ItemPageType, json =>
        {
            if (page.Refusal is { } refusal)
            {
                WriteRefusal(json, refusal);
                return;
            }
            json.WriteString("sourceVersion", page.SourceVersion);
            WriteKeys(json, "items", page.Items);
            json.WriteNumber("total", page.Total);
            // Written only where it is so (ADR-0783), as an answer's is.
            if (page.WholeNumbers)
                json.WriteBoolean("wholeNumbers", true);
        });
    }

    /// <summary>A question for the records behind a cell, as JSON.</summary>
    public static string Write(PivotDetailsQuery query)
    {
        ArgumentNullException.ThrowIfNull(query);
        return Document(DetailsQueryType, json =>
        {
            json.WriteString("sourceVersion", query.SourceVersion);
            WritePath(json, "rowItems", query.RowItems);
            WritePath(json, "columnItems", query.ColumnItems);
            WriteFields(json, "hiddenItems", query.HiddenItems);
            // Written only when a Value Filter hides paths (ADR-0641), so that a question without is as before.
            if (query.HiddenPaths.Count > 0)
            {
                json.WriteStartArray("hiddenPaths");
                foreach (var path in query.HiddenPaths)
                    WritePath(json, null, path);
                json.WriteEndArray();
            }
            json.WriteNumber("start", query.Start);
            json.WriteNumber("count", query.Count);
            PivotFieldGroupJson.WriteGroups(json, query.Groups);
        });
    }

    /// <summary>A page of the records behind a cell, or a refusal, as JSON. Each value is written by
    /// its field's declared type; the Consumer's own record objects are not written.</summary>
    public static string Write(PivotDetailPage page)
    {
        ArgumentNullException.ThrowIfNull(page);
        return Document(DetailPageType, json =>
        {
            if (page.Refusal is { } refusal)
            {
                WriteRefusal(json, refusal);
                return;
            }
            json.WriteString("sourceVersion", page.SourceVersion);
            json.WriteStartArray("fields");
            foreach (var field in page.Fields)
            {
                json.WriteStartObject();
                json.WriteString("name", field.Name);
                json.WriteString("type", Name(field.Type));
                if (field.Caption != field.Name)
                    json.WriteString("caption", field.Caption);
                if (field.Format is not null)
                    json.WriteString("format", field.Format);
                json.WriteEndObject();
            }
            json.WriteEndArray();
            json.WriteNumber("start", page.Start);
            json.WriteNumber("total", page.Total);
            WriteRecords(json, "records", page.Fields, page.Records);
        });
    }

    /// <summary>A source's notice that its data moved on, as JSON.</summary>
    public static string Write(PivotSourceChanged change)
    {
        ArgumentNullException.ThrowIfNull(change);
        return Document(SourceChangedType, json =>
        {
            if (change.SourceVersion is not null)
                json.WriteString("sourceVersion", change.SourceVersion);
        });
    }

    /// <summary>A server's Change Batch (ADR-0370 section 3), as JSON: its records, each value by its
    /// field's declared type, under the names and types of the fields they are in, so that a reader
    /// whose fields differ refuses the batch rather than place its values in the wrong ones.</summary>
    public static string Write(PivotServerChangeBatch batch)
    {
        ArgumentNullException.ThrowIfNull(batch);
        return Document(ChangeBatchType, json =>
        {
            json.WriteString("from", batch.From);
            json.WriteString("to", batch.To);
            json.WriteStartArray("fields");
            foreach (var field in batch.Fields)
            {
                json.WriteStartObject();
                json.WriteString("name", field.Name);
                json.WriteString("type", Name(field.Type));
                if (field.DatePart is { } part)
                    json.WriteString("datePart", Name(part));
                json.WriteEndObject();
            }
            json.WriteEndArray();
            WriteRecords(json, "removed", batch.Fields, batch.Removed);
            WriteRecords(json, "added", batch.Fields, batch.Added);
        });
    }

    private static string Name(PivotDatePart part) => part switch
    {
        PivotDatePart.Year => "year",
        PivotDatePart.Quarter => "quarter",
        PivotDatePart.Month => "month",
        _ => throw new ArgumentOutOfRangeException(nameof(part), part, "Unknown PivotDatePart."),
    };

    private static PivotDatePart ParseDatePart(string text) => text switch
    {
        "year" => PivotDatePart.Year,
        "quarter" => PivotDatePart.Quarter,
        "month" => PivotDatePart.Month,
        _ => throw new FormatException($"'{text}' is not a date part this reader knows."),
    };

    // Records, each value by its field's declared type.
    private static void WriteRecords(Utf8JsonWriter json, string name, IReadOnlyList<PivotField> fields, IReadOnlyList<PivotDetailRecord> records)
    {
        json.WriteStartArray(name);
        foreach (var record in records)
        {
            json.WriteStartArray();
            for (var f = 0; f < fields.Count; f++)
                WriteDetailValue(json, fields[f].Type, DatePartValue(fields[f], record.Values[f]));
            json.WriteEndArray();
        }
        json.WriteEndArray();
    }

    // A date part crosses as its whole number, a decimal, however the record carries it, as the Script Core
    // writes it: a year a double holds is the same year.
    private static object? DatePartValue(PivotField field, object? value)
        => field.DatePart is not null && value is double number && double.IsInteger(number) && Math.Abs(number) <= 9007199254740991
            ? DecimalReading.Of(number)
            : value;

    /// <summary>Each field's count of Items (ADR-0370 section 3), as JSON: <c>counts</c> holds a member
    /// per counted field.</summary>
    public static string Write(PivotItemCounts counts)
    {
        ArgumentNullException.ThrowIfNull(counts);
        return Document(ItemCountsType, json =>
        {
            json.WriteString("sourceVersion", counts.SourceVersion);
            json.WriteStartObject("counts");
            foreach (var (field, count) in counts.Counts)
                json.WriteNumber(field, count);
            json.WriteEndObject();
        });
    }

    private static string Document(string type, Action<Utf8JsonWriter> write)
    {
        using var buffer = new MemoryStream();
        using (var json = new Utf8JsonWriter(buffer))
        {
            json.WriteStartObject();
            json.WriteNumber("version", Version);
            json.WriteString("type", type);
            write(json);
            json.WriteEndObject();
        }
        return Encoding.UTF8.GetString(buffer.GetBuffer(), 0, (int)buffer.Length);
    }

    private static void WriteRefusal(Utf8JsonWriter json, PivotSourceRefusal refusal)
    {
        json.WriteStartObject("refusal");
        json.WriteString("kind", Name(refusal.Kind));
        json.WriteString("message", refusal.Message);
        if (refusal.Field is not null)
            json.WriteString("field", refusal.Field);
        if (refusal.Limit is { } limit)
            json.WriteNumber("limit", limit);
        json.WriteEndObject();
    }

    private static void WriteFields(Utf8JsonWriter json, string name, IReadOnlyList<PivotQueryField> fields)
    {
        json.WriteStartArray(name);
        foreach (var field in fields)
        {
            json.WriteStartObject();
            json.WriteString("field", field.Field);
            if (field.HiddenItems.Count > 0)
                WriteKeys(json, "hiddenItems", field.HiddenItems);
            if (field.HiddenPaths.Count > 0)
            {
                json.WriteStartArray("hiddenPaths");
                foreach (var path in field.HiddenPaths)
                    WriteKeys(json, null, path);
                json.WriteEndArray();
            }
            json.WriteEndObject();
        }
        json.WriteEndArray();
    }

    // A field's rule of a question's levels: written only where it is not every Item expanded.
    private static void WriteRules(Utf8JsonWriter json, string name, IReadOnlyList<PivotLevelRule> rules)
    {
        json.WriteStartArray(name);
        foreach (var rule in rules)
        {
            json.WriteStartObject();
            if (rule.Collapsed)
                json.WriteBoolean("collapsed", true);
            if (rule.ToggledItems.Count > 0)
                WriteKeys(json, "toggledItems", rule.ToggledItems);
            if (rule.Order is { } order)
            {
                json.WriteStartObject("order");
                json.WriteNumber("value", order.Value);
                json.WriteString("aggregation", PivotLayoutJson.Name(order.Aggregation));
                json.WriteBoolean("descending", order.Descending);
                json.WriteEndObject();
            }
            json.WriteEndObject();
        }
        json.WriteEndArray();
    }

    // A path as a member named `name`, or as an entry of an array when `name` is null.
    private static void WritePath(Utf8JsonWriter json, string? name, IReadOnlyList<PivotFieldItem> path)
    {
        if (name is null)
            json.WriteStartArray();
        else
            json.WriteStartArray(name);
        foreach (var step in path)
        {
            json.WriteStartObject();
            json.WriteString("field", step.Field);
            json.WritePropertyName("item");
            WriteKey(json, step.Item);
            json.WriteEndObject();
        }
        json.WriteEndArray();
    }

    // Keys as a member named `name`, or as an entry of an array when `name` is null.
    private static void WriteKeys(Utf8JsonWriter json, string? name, IReadOnlyList<PivotItemKey> keys)
    {
        if (name is null)
            json.WriteStartArray();
        else
            json.WriteStartArray(name);
        foreach (var key in keys)
            WriteKey(json, key);
        json.WriteEndArray();
    }

    // An Item as a Pivot Layout writes it (ADR-0060): its kind and its invariant text.
    private static void WriteKey(Utf8JsonWriter json, PivotItemKey key)
    {
        json.WriteStartObject();
        json.WriteString("kind", PivotLayoutJson.Name(key.Kind));
        if (key.Value is not null)
            json.WriteString("value", key.Value);
        json.WriteEndObject();
    }

    private static void WriteParts(Utf8JsonWriter json, PivotParts parts)
    {
        json.WriteStartArray("parts");
        foreach (var (part, name) in PartNames)
        {
            if ((parts & part) != 0)
                json.WriteStringValue(name);
        }
        json.WriteEndArray();
    }

    private static void WriteAxes(Utf8JsonWriter json, string name, PivotAnswerAxis[] axes, int leaves)
    {
        json.WriteStartArray(name);
        foreach (var axis in axes)
        {
            json.WriteStartObject();
            json.WriteString("field", axis.Field);
            WriteKeys(json, "items", axis.ItemArray);
            json.WriteStartArray("leaves");
            for (var leaf = 0; leaf < leaves; leaf++)
                json.WriteNumberValue(axis.ItemOfLeaf[leaf]);
            json.WriteEndArray();
            // Written only where it is so (ADR-0783), so that an answer with no field in ranges is as before.
            if (axis.WholeNumbers)
                json.WriteBoolean("wholeNumbers", true);
            json.WriteEndObject();
        }
        json.WriteEndArray();
    }

    private static void WriteValues(Utf8JsonWriter json, PivotAnswerValues values, int leaves, bool levels)
    {
        var columns = values.Columns;
        json.WriteStartObject();
        json.WriteString("field", values.Field);
        WriteParts(json, columns.Parts);
        json.WriteStartArray("values");
        for (var leaf = 0; leaf < leaves; leaf++)
            json.WriteNumberValue(columns.Counts[leaf].Values);
        json.WriteEndArray();
        json.WriteStartArray("numbers");
        for (var leaf = 0; leaf < leaves; leaf++)
            json.WriteNumberValue(columns.Counts[leaf].Numbers);
        json.WriteEndArray();
        // Rare, so written as the leaves that have one.
        json.WriteStartArray("nonFinite");
        for (var leaf = 0; leaf < leaves; leaf++)
        {
            if (columns.Counts[leaf].NonFinite)
                json.WriteNumberValue(leaf);
        }
        json.WriteEndArray();
        if (columns.Sums is { } sums)
        {
            json.WriteStartArray("sum");
            for (var leaf = 0; leaf < leaves; leaf++)
            {
                var sum = sums[leaf];
                if (sum.Inexact)
                    json.WriteStringValue(DoubleText(sum.Double + sum.Compensation));
                else
                    json.WriteNumberValue(AggregateArithmetic.Canonical(sum.Exact));
            }
            json.WriteEndArray();
            // A level answer's double sum is carried with its magnitudes (ADR-0370 section 3); an
            // exact one with none.
            if (levels)
            {
                json.WriteStartArray("absoluteSum");
                for (var leaf = 0; leaf < leaves; leaf++)
                {
                    // A cell of #NUM! may carry none: its parts are not read.
                    if (sums[leaf].Inexact && !double.IsNaN(columns.Absolutes![leaf]))
                        WriteDouble(json, columns.Absolutes[leaf]);
                    else
                        json.WriteNullValue();
                }
                json.WriteEndArray();
            }
        }
        if (columns.Extremes is { } extremes)
        {
            json.WriteStartArray("min");
            for (var leaf = 0; leaf < leaves; leaf++)
            {
                if (extremes[leaf].Inexact)
                    json.WriteStringValue(DoubleText(extremes[leaf].Min));
                else
                    json.WriteNumberValue(AggregateArithmetic.Canonical(extremes[leaf].ExactMin));
            }
            json.WriteEndArray();
            json.WriteStartArray("max");
            for (var leaf = 0; leaf < leaves; leaf++)
            {
                if (extremes[leaf].Inexact)
                    json.WriteStringValue(DoubleText(extremes[leaf].Max));
                else
                    json.WriteNumberValue(AggregateArithmetic.Canonical(extremes[leaf].ExactMax));
            }
            json.WriteEndArray();
        }
        if (columns.Products is { } products)
            WriteDoubles(json, "product", products, leaves, static (products, leaf) => products[leaf]);
        if (columns.Variances is { } variances)
        {
            WriteDoubles(json, "mean", variances, leaves, static (variances, leaf) => variances[leaf].Mean);
            WriteDoubles(json, "m2", variances, leaves, static (variances, leaf) => variances[leaf].M2);
        }
        if (columns.ItemTallies is { } items)
            WriteTally(json, "itemTally", "items", leaves, leaf => items[leaf], static (json, item) => WriteKey(json, item));
        // The Tally of a leaf of #NUM! is not read, and is not sent.
        if (columns.NumberTallies is { } numbers)
            WriteTally(json, "numberTally", "numbers", leaves, leaf => columns.Counts[leaf].NonFinite ? null : numbers[leaf], WriteExactOrDouble);
        // A level answer's cells carry what their Tallies answer (ADR-0880).
        if (columns.DistinctCounts is { } distinct)
        {
            json.WriteStartArray("distinctCount");
            for (var leaf = 0; leaf < leaves; leaf++)
                json.WriteNumberValue(distinct[leaf]);
            json.WriteEndArray();
        }
        if (columns.Medians is { } medians)
        {
            json.WriteStartArray("median");
            for (var leaf = 0; leaf < leaves; leaf++)
            {
                if (medians[leaf] is { } median)
                    WriteExactOrDouble(json, median);
                else
                    json.WriteNullValue();
            }
            json.WriteEndArray();
        }
        json.WriteEndObject();
    }

    private static void WriteExactOrDouble(Utf8JsonWriter json, PivotNumber number)
    {
        if (number.IsExact)
            json.WriteNumberValue(AggregateArithmetic.Canonical(number.ExactValue));
        else
            json.WriteStringValue(DoubleText(number.Value));
    }

    // A field's Tallies (ADR-0880): the distinct values of every leaf once, in the order the leaves first
    // hold them, and each leaf's as the places of its values among them, each followed by how many records
    // carry it.
    private static void WriteTally<T>(Utf8JsonWriter json, string name, string valuesName, int leaves, Func<int, Tally<T>?> tallyAt, Action<Utf8JsonWriter, T> write)
        where T : notnull
    {
        var placeOf = new Dictionary<T, int>();
        var values = new List<T>();
        json.WriteStartObject(name);
        json.WriteStartArray(valuesName);
        for (var leaf = 0; leaf < leaves; leaf++)
        {
            foreach (var (value, _) in tallyAt(leaf)?.Entries ?? [])
            {
                if (placeOf.TryAdd(value, values.Count))
                {
                    values.Add(value);
                    write(json, value);
                }
            }
        }
        json.WriteEndArray();
        json.WriteStartArray("leaves");
        for (var leaf = 0; leaf < leaves; leaf++)
        {
            json.WriteStartArray();
            foreach (var (value, count) in tallyAt(leaf)?.Entries ?? [])
            {
                json.WriteNumberValue(placeOf[value]);
                json.WriteNumberValue(count);
            }
            json.WriteEndArray();
        }
        json.WriteEndArray();
        json.WriteEndObject();
    }

    private static void WriteDoubles<T>(Utf8JsonWriter json, string name, T[] parts, int leaves, Func<T[], int, double> read)
    {
        json.WriteStartArray(name);
        for (var leaf = 0; leaf < leaves; leaf++)
            WriteDouble(json, read(parts, leaf));
        json.WriteEndArray();
    }

    // A double that is always one: a JSON number, or a named literal when it is not finite.
    private static void WriteDouble(Utf8JsonWriter json, double value)
    {
        if (double.IsFinite(value))
            json.WriteNumberValue(value);
        else
            json.WriteStringValue(DoubleText(value));
    }

    // The shortest text that reads back as the same double; NaN, Infinity and -Infinity by name.
    private static string DoubleText(double value) => value.ToString("R", CultureInfo.InvariantCulture);

    // A detail value by its field's declared type; a value of another type is tagged with its own.
    private static void WriteDetailValue(Utf8JsonWriter json, PivotFieldType type, object? value)
    {
        switch (type, value)
        {
            case (_, null):
                json.WriteNullValue();
                return;
            case (PivotFieldType.Text, string text):
                json.WriteStringValue(text);
                return;
            case (PivotFieldType.Number, decimal number):
                json.WriteNumberValue(AggregateArithmetic.Canonical(number));
                return;
            case (PivotFieldType.Number, double number):
                json.WriteStringValue(DoubleText(number));
                return;
            case (PivotFieldType.Date, DateTime date):
                json.WriteStringValue(DateText(date));
                return;
            case (PivotFieldType.Boolean, bool boolean):
                json.WriteBooleanValue(boolean);
                return;
        }
        json.WriteStartObject();
        switch (value)
        {
            case string text:
                json.WriteString("text", text);
                break;
            case decimal number:
                json.WriteNumber("number", AggregateArithmetic.Canonical(number));
                break;
            case double number:
                json.WriteString("double", DoubleText(number));
                break;
            case DateTime date:
                json.WriteString("date", DateText(date));
                break;
            case bool boolean:
                json.WriteBoolean("boolean", boolean);
                break;
            default:
                throw new InvalidOperationException($"A detail value of type {value.GetType()} cannot be written; a PivotDetailRecord normalises its values.");
        }
        json.WriteEndObject();
    }

    private static string DateText(DateTime date) => date.ToString(PivotItemKey.DateFormat, CultureInfo.InvariantCulture);

    // ---- Reading -------------------------------------------------------------------------------

    /// <summary>A question read back from <see cref="Write(PivotQuery)"/>'s JSON.</summary>
    public static PivotQuery ReadQuery(string json) => Read(json, QueryType, root => new PivotQuery(
        ReadFields(root, "rows"),
        ReadFields(root, "columns"),
        ReadFields(root, "filters"),
        Objects(root, "values").Select(value => new PivotQueryValue(String(value, "field"), ReadParts(value))).ToArray(),
        Int(root, "maxLeaves"))
    {
        Levels = ReadLevels(root),
        Groups = Array(root, "groups").Select(PivotFieldGroupJson.Read).ToArray(),
    });

    /// <summary>
    /// An answer read back from <see cref="Write(PivotAnswer)"/>'s JSON. Refuses by name a leaf
    /// array of the wrong length, an Item index out of range, two Items of one field that are one
    /// Item, counts that cannot be — more numbers than values, more values than records — and a
    /// part in a form it cannot be.
    /// </summary>
    public static PivotAnswer ReadAnswer(string json) => Read(json, AnswerType, root =>
    {
        if (ReadRefusal(root) is { } refusal)
            return PivotAnswer.Refused(refusal);
        var sourceVersion = String(root, "sourceVersion");
        var levels = OptionalBool(root, "levels");
        var records = Array(root, "records").Select(element => LongValue(element, "records")).ToArray();
        var leaves = records.Length;
        for (var leaf = 0; leaf < leaves; leaf++)
        {
            if (records[leaf] < 1)
                throw new FormatException($"{(levels ? "Cell" : "Leaf")} {leaf} holds {records[leaf]} records; a {(levels ? "cell" : "leaf")} has records.");
        }
        var rows = ReadAxes(root, "rows", leaves, levels);
        var columns = ReadAxes(root, "columns", leaves, levels);
        var values = Objects(root, "values").Select(element => ReadValues(element, records, levels)).ToArray();
        var (windows, rests) = ReadWindowing(root, leaves, levels);
        return new PivotAnswer(sourceVersion, rows, columns, leaves, records, values, levels, windows, rests);
    });

    // An answer's windows and rest codes: none where it has no window.
    private static (PivotAnswerWindow[]? Windows, int[]? Rests) ReadWindowing(JsonElement root, int leaves, bool levels)
    {
        if (!root.TryGetProperty("windows", out _))
        {
            if (root.TryGetProperty("rests", out _))
                throw new FormatException("The answer has 'rests' and no 'windows' (ADR-0370 section 3).");
            return (null, null);
        }
        if (!levels)
            throw new FormatException("An answer of leaves has no window (ADR-0370 section 3).");
        var windows = Objects(root, "windows").Select(window => new PivotAnswerWindow(
            Array(window, "parent").Select(element => IntValue(element, "parent")).ToArray(),
            Int(window, "before"),
            Int(window, "after"))).ToArray();
        if (windows.Length == 0)
            throw new FormatException("'windows' is left out where the answer has none.");
        return (windows, Column(root, "rests", leaves, element => IntValue(element, "rests")));
    }

    /// <summary>A question for a field's Items read back from <see cref="Write(PivotItemsQuery)"/>'s JSON.</summary>
    public static PivotItemsQuery ReadItemsQuery(string json) => Read(json, ItemsQueryType, root => new PivotItemsQuery(
        String(root, "field"),
        String(root, "sourceVersion"),
        OptionalString(root, "search"),
        Int(root, "max"))
    {
        Group = root.TryGetProperty("group", out var group) ? PivotFieldGroupJson.Read(group) : null,
    });

    /// <summary>A page of Items read back from <see cref="Write(PivotItemPage)"/>'s JSON.</summary>
    public static PivotItemPage ReadItemPage(string json) => Read(json, ItemPageType, root =>
        ReadRefusal(root) is { } refusal
            ? PivotItemPage.Refused(refusal)
            : new PivotItemPage(String(root, "sourceVersion"), ReadKeys(root, "items"), Int(root, "total"), OptionalBool(root, "wholeNumbers")));

    /// <summary>A question for the records behind a cell read back from
    /// <see cref="Write(PivotDetailsQuery)"/>'s JSON.</summary>
    public static PivotDetailsQuery ReadDetailsQuery(string json) => Read(json, DetailsQueryType, root => new PivotDetailsQuery(
        String(root, "sourceVersion"),
        ReadPath(root, "rowItems"),
        ReadPath(root, "columnItems"),
        ReadFields(root, "hiddenItems"),
        Int(root, "start"),
        Int(root, "count"))
    {
        HiddenPaths = Array(root, "hiddenPaths").Select(path => path.ValueKind == JsonValueKind.Array
            ? (IReadOnlyList<PivotFieldItem>)path.EnumerateArray().Select(ReadStep).ToArray()
            : throw new FormatException("A hidden path is an array of steps, the outermost first.")).ToArray(),
        Groups = Array(root, "groups").Select(PivotFieldGroupJson.Read).ToArray(),
    });

    /// <summary>A page of the records behind a cell read back from
    /// <see cref="Write(PivotDetailPage)"/>'s JSON, each value read by its field's declared type.
    /// The records carry no object of the Consumer's: those never left the process.</summary>
    public static PivotDetailPage ReadDetailPage(string json) => Read(json, DetailPageType, root =>
    {
        if (ReadRefusal(root) is { } refusal)
            return PivotDetailPage.Refused(refusal);
        var fields = Objects(root, "fields").Select(field => new PivotField(
            String(field, "name"),
            Parse(field, "type", ParseType),
            OptionalString(field, "caption"),
            OptionalString(field, "format"))).ToArray();
        var records = ReadRecords(root, "records", fields, "page", required: false);
        return new PivotDetailPage(String(root, "sourceVersion"), fields, Int(root, "start"), Long(root, "total"), records);
    });

    /// <summary>A source's notice read back from <see cref="Write(PivotSourceChanged)"/>'s JSON.</summary>
    public static PivotSourceChanged ReadSourceChanged(string json)
        => Read(json, SourceChangedType, root => new PivotSourceChanged(OptionalString(root, "sourceVersion")));

    /// <summary>A server's Change Batch read back from <see cref="Write(PivotServerChangeBatch)"/>'s JSON,
    /// each value read by its field's declared type.</summary>
    public static PivotServerChangeBatch ReadServerChangeBatch(string json) => Read(json, ChangeBatchType, root =>
    {
        var from = String(root, "from");
        var to = String(root, "to");
        PivotServerChangeBatch.CheckVersions(from, to);
        var fields = Objects(root, "fields").Select(field => new PivotField(String(field, "name"), Parse(field, "type", ParseType))
        {
            DatePart = field.TryGetProperty("datePart", out _) ? Parse(field, "datePart", ParseDatePart) : null,
        }).ToArray();
        var removed = ReadRecords(root, "removed", fields, "batch", required: true);
        var added = ReadRecords(root, "added", fields, "batch", required: true);
        return new PivotServerChangeBatch(from, to, fields, removed, added);
    });

    /// <summary>Each field's count of Items read back from <see cref="Write(PivotItemCounts)"/>'s JSON.</summary>
    public static PivotItemCounts ReadItemCounts(string json) => Read(json, ItemCountsType, root =>
    {
        if (!root.TryGetProperty("counts", out var counts) || counts.ValueKind != JsonValueKind.Object)
            throw new FormatException("'counts' is an object, and is required.");
        var read = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var member in counts.EnumerateObject())
        {
            if (!read.TryAdd(member.Name, IntValue(member.Value, "counts")))
                throw new FormatException($"'counts' names '{member.Name}' twice.");
        }
        return new PivotItemCounts(String(root, "sourceVersion"), read);
    });

    /// <summary>
    /// Opens a document: a JSON object naming its version — refused with
    /// <see cref="NotSupportedException"/> when it is not one this reader reads — and its type,
    /// refused with <see cref="FormatException"/> when it is not the one expected.
    /// </summary>
    private static T Read<T>(string json, string type, Func<JsonElement, T> read)
    {
        ArgumentNullException.ThrowIfNull(json);
        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(json);
        }
        catch (JsonException error)
        {
            throw new FormatException("A Pivot Source document is JSON.", error);
        }
        using (document)
        {
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
                throw new FormatException("A Pivot Source document is a JSON object.");
            if (!root.TryGetProperty("version", out var version) || version.ValueKind != JsonValueKind.Number)
                throw new FormatException("A Pivot Source document names its version.");
            if (!version.TryGetInt32(out var number) || number != Version)
                throw new NotSupportedException($"A Pivot Source document of version {version.GetRawText()} cannot be read; this reader reads version {Version}.");
            var actual = OptionalString(root, "type");
            if (actual != type)
                throw new FormatException($"The document is a Pivot Source '{actual ?? "(untyped)"}' document, not a '{type}'.");
            try
            {
                return read(root);
            }
            catch (ArgumentException error)
            {
                // A value the model refuses — a key naming no Item, a count out of range — is a
                // document this reader cannot take, said in the model's own sentence.
                throw new FormatException("The document holds a value that cannot be: " + Sentence(error), error);
            }
        }
    }

    // An argument exception's message without what .NET appends to it: the parameter's name, the value.
    private static string Sentence(ArgumentException error)
    {
        var message = error.Message;
        if (error is ArgumentOutOfRangeException { ActualValue: { } actual })
        {
            var actualSuffix = $"{Environment.NewLine}Actual value was {actual}.";
            if (message.EndsWith(actualSuffix, StringComparison.Ordinal))
                message = message[..^actualSuffix.Length];
        }
        if (error.ParamName is { } param)
        {
            var suffix = $" (Parameter '{param}')";
            if (message.EndsWith(suffix, StringComparison.Ordinal))
                message = message[..^suffix.Length];
        }
        return message;
    }

    private static PivotSourceRefusal? ReadRefusal(JsonElement root)
    {
        if (!root.TryGetProperty("refusal", out var refusal))
            return null;
        if (refusal.ValueKind != JsonValueKind.Object)
            throw new FormatException("'refusal' is an object.");
        return new PivotSourceRefusal(Parse(refusal, "kind", ParseRefusalKind), String(refusal, "message"))
        {
            Field = OptionalString(refusal, "field"),
            Limit = refusal.TryGetProperty("limit", out var limit) ? LongValue(limit, "limit") : null,
        };
    }

    private static PivotLevels? ReadLevels(JsonElement root)
    {
        if (!root.TryGetProperty("levels", out var levels))
            return null;
        if (levels.ValueKind != JsonValueKind.Object)
            throw new FormatException("'levels' is an object.");
        return new PivotLevels(ReadRules(levels, "rows"), ReadRules(levels, "columns"), ReadWindow(levels));
    }

    private static PivotLevelWindow? ReadWindow(JsonElement levels)
    {
        if (!levels.TryGetProperty("window", out var window))
            return null;
        if (window.ValueKind != JsonValueKind.Object)
            throw new FormatException("'window' is an object.");
        return new PivotLevelWindow(
            Int(window, "limit"),
            Objects(window, "starts").Select(start => new PivotWindowStart(ReadKeys(start, "rows"), Int(start, "start"))).ToArray());
    }

    private static PivotLevelRule[] ReadRules(JsonElement element, string name)
        => Objects(element, name).Select(rule => new PivotLevelRule(OptionalBool(rule, "collapsed"), ReadKeys(rule, "toggledItems"), ReadOrder(rule))).ToArray();

    private static PivotLevelOrder? ReadOrder(JsonElement rule)
    {
        if (!rule.TryGetProperty("order", out var order))
            return null;
        if (order.ValueKind != JsonValueKind.Object)
            throw new FormatException("'order' is an object.");
        var name = String(order, "aggregation");
        var aggregation = PivotLayoutJson.AggregationNamed(name) ?? throw new FormatException($"'{name}' is not an Aggregation this reader knows.");
        if (!order.TryGetProperty("descending", out var descending) || descending.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
            throw new FormatException("'descending' is true or false, and is required.");
        return new PivotLevelOrder(Int(order, "value"), aggregation, descending.GetBoolean());
    }

    // A flag, written only when it is true; false when it is left out.
    private static bool OptionalBool(JsonElement element, string name)
        => !element.TryGetProperty(name, out var value) ? false
            : value.ValueKind is JsonValueKind.True or JsonValueKind.False ? value.GetBoolean()
            : throw new FormatException($"'{name}' is true or false.");

    private static PivotQueryField[] ReadFields(JsonElement element, string name)
        => Objects(element, name).Select(field => new PivotQueryField(String(field, "field"), ReadKeys(field, "hiddenItems"),
            Array(field, "hiddenPaths").Select(path => path.ValueKind == JsonValueKind.Array
                ? (IReadOnlyList<PivotItemKey>)path.EnumerateArray().Select(ReadKey).ToArray()
                : throw new FormatException("A hidden path is an array of Items, the outermost first.")).ToArray())).ToArray();

    private static PivotFieldItem[] ReadPath(JsonElement element, string name)
        => Objects(element, name).Select(ReadStep).ToArray();

    private static PivotFieldItem ReadStep(JsonElement step)
        => step.ValueKind != JsonValueKind.Object
            ? throw new FormatException("A step of a cell's path is an object.")
            : new PivotFieldItem(
                String(step, "field"),
                step.TryGetProperty("item", out var item) ? ReadKey(item) : throw new FormatException("A step of a cell's path names its 'item'."));

    private static PivotItemKey[] ReadKeys(JsonElement element, string name) => Array(element, name).Select(ReadKey).ToArray();

    private static PivotItemKey ReadKey(JsonElement key)
    {
        if (key.ValueKind != JsonValueKind.Object)
            throw new FormatException("An Item is an object with its 'kind' and its 'value'.");
        return new PivotItemKey(Parse(key, "kind", PivotLayoutJson.ParseKind), OptionalString(key, "value"));
    }

    private static PivotParts ReadParts(JsonElement element)
    {
        var parts = PivotParts.Counts;
        foreach (var part in Array(element, "parts"))
        {
            if (part.ValueKind != JsonValueKind.String)
                throw new FormatException("A part is named by a string.");
            var text = part.GetString()!;
            var known = PartNames.FirstOrDefault(p => p.Name == text);
            if (known.Name is null)
                throw PivotLayoutJson.Unknown("part", text);
            parts |= known.Part;
        }
        return parts;
    }

    private static PivotAnswerAxis[] ReadAxes(JsonElement root, string name, int leaves, bool levels)
        => Objects(root, name).Select(axis =>
        {
            var field = String(axis, "field");
            var items = ReadKeys(axis, "items");
            var distinct = new HashSet<PivotItemKey>();
            foreach (var item in items)
            {
                if (!distinct.Add(item))
                    throw new FormatException($"'{field}' lists the Item {item} twice; text Items are told apart ignoring case (ADR-0060).");
            }
            var itemOfLeaf = Column(axis, "leaves", leaves, element => IntValue(element, "leaves"));
            return new PivotAnswerAxis(field, items, itemOfLeaf, leaves, levels, OptionalBool(axis, "wholeNumbers"));
        }).ToArray();

    private static PivotAnswerValues ReadValues(JsonElement element, long[] records, bool levels)
    {
        var field = String(element, "field");
        var leaves = records.Length;
        var columns = new PartColumns(ReadParts(element), Math.Max(1, leaves), levels);
        var values = Column(element, "values", leaves, value => LongValue(value, "values"));
        var numbers = Column(element, "numbers", leaves, value => LongValue(value, "numbers"));
        for (var leaf = 0; leaf < leaves; leaf++)
        {
            if (numbers[leaf] < 0 || numbers[leaf] > values[leaf] || values[leaf] > records[leaf])
                throw new FormatException($"Leaf {leaf} of '{field}' holds {records[leaf]} records, {values[leaf]} values and {numbers[leaf]} numbers.");
            columns.Counts[leaf] = new CountsPart { Values = values[leaf], Numbers = numbers[leaf] };
        }
        foreach (var leafElement in Array(element, "nonFinite"))
        {
            var leaf = IntValue(leafElement, "nonFinite");
            if ((uint)leaf >= (uint)leaves)
                throw new FormatException($"'nonFinite' names leaf {leaf}, and the answer has {leaves}.");
            columns.Counts[leaf].NonFinite = true;
        }
        if (columns.Sums is { } sums)
        {
            var read = Column(element, "sum", leaves, ReadExactOrDouble);
            for (var leaf = 0; leaf < leaves; leaf++)
            {
                sums[leaf] = read[leaf].IsExact
                    ? new SumPart { Exact = read[leaf].ExactValue }
                    : new SumPart { Double = read[leaf].Value, Inexact = true };
            }
            if (levels)
            {
                columns.TrackAbsolutes();
                var absolutes = Column(element, "absoluteSum", leaves, value =>
                {
                    if (value.ValueKind == JsonValueKind.Null)
                        return (double?)null;
                    var absolute = ReadDouble(value);
                    return double.IsNaN(absolute) || absolute < 0
                        ? throw new FormatException($"A sum of magnitudes of '{field}' is {value.GetRawText()}; it is a number not below 0, or null for none (ADR-0370 section 3).")
                        : absolute;
                });
                for (var leaf = 0; leaf < leaves; leaf++)
                {
                    if (read[leaf].IsExact && absolutes[leaf] is not null)
                        throw new FormatException($"Cell {leaf}'s sum of '{field}' is exact, and carries a sum of magnitudes; only a double's does (ADR-0370 section 3).");
                    columns.Absolutes![leaf] = absolutes[leaf] ?? double.NaN;
                }
            }
        }
        if (columns.Extremes is { } extremes)
        {
            var min = Column(element, "min", leaves, ReadExactOrDouble);
            var max = Column(element, "max", leaves, ReadExactOrDouble);
            for (var leaf = 0; leaf < leaves; leaf++)
            {
                if (min[leaf].IsExact != max[leaf].IsExact)
                    throw new FormatException($"Leaf {leaf} of '{field}' has one extreme exact and the other a double.");
                extremes[leaf] = min[leaf].IsExact
                    ? new ExtremesPart { ExactMin = min[leaf].ExactValue, ExactMax = max[leaf].ExactValue }
                    : new ExtremesPart { Min = min[leaf].Value, Max = max[leaf].Value, Inexact = true };
            }
        }
        if (columns.Products is { } products)
            Column(element, "product", leaves, ReadDouble).CopyTo(products, 0);
        if (columns.Variances is { } variances)
        {
            var mean = Column(element, "mean", leaves, ReadDouble);
            var m2 = Column(element, "m2", leaves, ReadDouble);
            for (var leaf = 0; leaf < leaves; leaf++)
                variances[leaf] = new VariancePart { Mean = mean[leaf], M2 = m2[leaf] };
        }
        ReadTallies(element, columns, leaves);
        for (var leaf = 0; leaf < leaves; leaf++)
        {
            if (columns.TallyProblem(leaf) is { } problem)
                throw new FormatException($"Leaf {leaf} of '{field}' {problem} (ADR-0880).");
        }
        return new PivotAnswerValues(field, columns, leaves);
    }

    // The Tallies of a leaf, or in a level answer the figures in their place (ADR-0880).
    private static void ReadTallies(JsonElement element, PartColumns columns, int leaves)
    {
        if (columns.ItemTallies is { } items)
        {
            var tally = Object(element, "itemTally");
            var keys = ReadKeys(tally, "items");
            if (keys.Any(key => key.Kind == PivotItemKind.Blank))
                throw new FormatException("A Tally of Items holds no Blank: a Blank is no value (ADR-0880).");
            ReadTally(tally, "items", leaves, items, [.. keys]);
        }
        if (columns.NumberTallies is { } numbers)
        {
            var tally = Object(element, "numberTally");
            ReadTally(tally, "numbers", leaves, numbers, [.. Array(tally, "numbers").Select(ReadFinite)]);
        }
        if (columns.DistinctCounts is { } distinct)
            Column(element, "distinctCount", leaves, value => LongValue(value, "distinctCount")).CopyTo(distinct, 0);
        if (columns.Medians is { } medians)
            Column(element, "median", leaves, value => value.ValueKind == JsonValueKind.Null ? (PivotNumber?)null : ReadFinite(value)).CopyTo(medians, 0);
    }

    private static JsonElement Object(JsonElement element, string name)
        => element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Object
            ? value
            : throw new FormatException($"'{name}' is an object, and is required.");

    private static PivotNumber ReadFinite(JsonElement element)
    {
        var number = ReadExactOrDouble(element);
        if (number.IsExact)
            return number;
        if (!double.IsFinite(number.Value))
            throw new FormatException($"{element.GetRawText()} is not finite, and is in no Tally and no median (ADR-0880).");
        return number.Value == 0 ? PivotNumber.Double(0) : number; // -0 is 0
    }

    private static void ReadTally<T>(JsonElement tally, string name, int leaves, Tally<T>?[] into, T[] values)
        where T : notnull
    {
        var numbering = new MetNumbering<T>();
        for (var place = 0; place < values.Length; place++)
        {
            if (numbering.NumberOf(values[place]) != place)
                throw new FormatException($"'{name}' lists one value of a Tally twice (ADR-0880).");
        }
        var column = Column(tally, "leaves", leaves, entry => entry.ValueKind == JsonValueKind.Array
            ? entry.EnumerateArray().Select(member => LongValue(member, "leaves")).ToArray()
            : throw new FormatException("A leaf's Tally is an array of its values' places and counts (ADR-0880)."));
        for (var leaf = 0; leaf < leaves; leaf++)
        {
            var pairs = column[leaf];
            if (pairs.Length % 2 != 0)
                throw new FormatException($"Leaf {leaf}'s Tally names a value and not its count (ADR-0880).");
            var counts = new Dictionary<int, long>();
            for (var at = 0; at < pairs.Length; at += 2)
            {
                if (pairs[at] < 0 || pairs[at] >= values.Length || pairs[at + 1] < 1 || !counts.TryAdd((int)pairs[at], pairs[at + 1]))
                    throw new FormatException($"Leaf {leaf}'s Tally counts {pairs[at + 1]} records of value {pairs[at]} of {values.Length}, or counts it twice (ADR-0880).");
            }
            into[leaf] = counts.Count == 0 ? null : new Tally<T>(numbering, counts);
        }
    }

    // One array of an answer's columns: exactly one entry per leaf.
    private static T[] Column<T>(JsonElement element, string name, int leaves, Func<JsonElement, T> read)
    {
        if (!element.TryGetProperty(name, out var array) || array.ValueKind != JsonValueKind.Array)
            throw new FormatException($"'{name}' is an array, and is required.");
        var length = array.GetArrayLength();
        if (length != leaves)
            throw new FormatException($"'{name}' has {length} entries, and the answer has {leaves} leaves.");
        var column = new T[leaves];
        var leaf = 0;
        foreach (var entry in array.EnumerateArray())
            column[leaf++] = read(entry);
        return column;
    }

    // A part that is exact or not: a JSON number is an exact decimal, a JSON string a double.
    private static PivotNumber ReadExactOrDouble(JsonElement element) => element.ValueKind switch
    {
        JsonValueKind.Number => PivotNumber.Exact(ExactDecimal(element)),
        JsonValueKind.String => PivotNumber.Double(ParseDouble(element.GetString()!)),
        _ => throw new FormatException("An exact part is a number, and a double one a string."),
    };

    // An exact number: the decimal its spelling writes, refused where no decimal holds that value exactly —
    // more than 28 places that are not trailing zeros, or digits past 2^96 — which TryGetDecimal would
    // round to one that looks plausible (ADR-0060).
    private static decimal ExactDecimal(JsonElement element)
    {
        var raw = element.GetRawText();
        if (element.TryGetDecimal(out var value) && Spells(raw, value))
            return value;
        throw new FormatException($"{raw} is not an exact decimal; a double is written as a string.");
    }

    // Whether a JSON number's spelling has the decimal's value: both as digits and a scale, the trailing
    // zeros taken off.
    private static bool Spells(string raw, decimal value)
    {
        var e = raw.AsSpan().IndexOfAny('e', 'E');
        var exponent = 0L;
        if (e >= 0 && !long.TryParse(raw.AsSpan(e + 1), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out exponent))
            return false;
        var digits = e < 0 ? raw : raw[..e];
        var negative = digits.StartsWith('-');
        if (negative)
            digits = digits[1..];
        var point = digits.IndexOf('.');
        var places = point < 0 ? 0 : digits.Length - point - 1;
        // Trailing zeros are taken off the text, where they cost nothing, before the digits are a number.
        var unpointed = point < 0 ? digits : digits.Remove(point, 1);
        var trimmed = unpointed.TrimEnd('0');
        if (trimmed.Length == 0)
            return value == 0m;
        var scale = places - exponent - (unpointed.Length - trimmed.Length);
        var whole = BigInteger.Parse(trimmed, CultureInfo.InvariantCulture);
        // A decimal's digits stand at most 28 places past the point, and lie below 10^29.
        if (scale < -29)
            return false;
        var written = Canonical(whole, scale);
        var bits = decimal.GetBits(value);
        var magnitude = ((BigInteger)(uint)bits[2] << 64) | ((BigInteger)(uint)bits[1] << 32) | (uint)bits[0];
        var held = Canonical(magnitude, (bits[3] >> 16) & 0xFF);
        return written == held && (held.Digits.IsZero || negative == (bits[3] < 0));
    }

    // Digits and a scale with the trailing zeros taken off, a negative scale carried into the digits.
    private static (BigInteger Digits, long Scale) Canonical(BigInteger digits, long scale)
    {
        if (digits.IsZero)
            return (digits, 0);
        if (scale < 0)
            return (digits * BigInteger.Pow(10, (int)-scale), 0);
        while (scale > 0 && digits % 10 == 0)
        {
            digits /= 10;
            scale--;
        }
        return (digits, scale);
    }

    // A double: a JSON number, or a named literal.
    private static double ReadDouble(JsonElement element) => element.ValueKind switch
    {
        JsonValueKind.Number => element.GetDouble(),
        JsonValueKind.String => element.GetString() switch
        {
            "NaN" => double.NaN,
            "Infinity" => double.PositiveInfinity,
            "-Infinity" => double.NegativeInfinity,
            var text => throw new FormatException($"'{text}' is not NaN, Infinity or -Infinity; a finite double is a number."),
        },
        _ => throw new FormatException("A double is a number, or NaN, Infinity or -Infinity."),
    };

    private static double ParseDouble(string text)
        => double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var value)
            ? value
            : throw new FormatException($"'{text}' is not the invariant text of a double.");

    private static object? ReadDetailValue(JsonElement element, PivotField field)
    {
        switch (element.ValueKind)
        {
            case JsonValueKind.Null:
                return null;
            case JsonValueKind.Object:
                return ReadTaggedValue(element);
            case JsonValueKind.String when field.Type == PivotFieldType.Text:
                return element.GetString();
            case JsonValueKind.String when field.Type == PivotFieldType.Number:
                return ParseDouble(element.GetString()!);
            case JsonValueKind.String when field.Type == PivotFieldType.Date:
                return ParseDate(element.GetString()!);
            case JsonValueKind.Number when field.Type == PivotFieldType.Number:
                return ExactDecimal(element);
            case JsonValueKind.True or JsonValueKind.False when field.Type == PivotFieldType.Boolean:
                return element.GetBoolean();
            default:
                throw new FormatException($"A {element.ValueKind} is not a value of '{field.Name}', declared {field.Type}; a value of another type is tagged with its own.");
        }
    }

    private static object ReadTaggedValue(JsonElement element)
    {
        var properties = element.EnumerateObject().ToArray();
        if (properties.Length != 1)
            throw new FormatException("A tagged detail value has one member: text, number, double, date or boolean.");
        var value = properties[0].Value;
        return properties[0].Name switch
        {
            "text" when value.ValueKind == JsonValueKind.String => value.GetString()!,
            "number" when value.ValueKind == JsonValueKind.Number => ExactDecimal(value),
            "double" when value.ValueKind == JsonValueKind.String => ParseDouble(value.GetString()!),
            "date" when value.ValueKind == JsonValueKind.String => ParseDate(value.GetString()!),
            "boolean" when value.ValueKind is JsonValueKind.True or JsonValueKind.False => value.GetBoolean(),
            var tag => throw new FormatException($"'{tag}' with a {value.ValueKind} is not a tagged detail value this reader knows."),
        };
    }

    private static DateTime ParseDate(string text)
        => DateReading.TryExact(text, PivotItemKey.DateFormat, CultureInfo.InvariantCulture, DateTimeStyles.None, out DateTime date)
            ? date
            : throw new FormatException($"'{text}' is not an ISO date ({PivotItemKey.DateFormat}).");

    // Records, each value read by its field's declared type: a page's ("A detail record … the page has") or a
    // batch's ("A batch record … the batch has"), whose sides are required.
    private static PivotDetailRecord[] ReadRecords(JsonElement root, string name, PivotField[] fields, string holder, bool required)
    {
        if (required && !root.TryGetProperty(name, out _))
            throw new FormatException($"'{name}' is an array, and is required.");
        var record = holder == "page" ? "detail record" : "batch record";
        return Array(root, name).Select(entry =>
        {
            if (entry.ValueKind != JsonValueKind.Array)
                throw new FormatException($"A {record} is an array of values.");
            var values = entry.EnumerateArray().ToArray();
            if (values.Length != fields.Length)
                throw new FormatException($"A {record} carries {values.Length} values, and the {holder} has {fields.Length} fields.");
            return new PivotDetailRecord(values.Select((value, f) => ReadDetailValue(value, fields[f])).ToArray());
        }).ToArray();
    }

    private static IEnumerable<JsonElement> Array(JsonElement element, string name)
    {
        if (!element.TryGetProperty(name, out var array))
            return [];
        if (array.ValueKind != JsonValueKind.Array)
            throw new FormatException($"'{name}' is an array.");
        return array.EnumerateArray().ToArray();
    }

    // An array whose entries are objects, each refused by name where it is not one.
    private static IEnumerable<JsonElement> Objects(JsonElement element, string name)
    {
        var entries = Array(element, name);
        foreach (var entry in entries)
        {
            if (entry.ValueKind != JsonValueKind.Object)
                throw new FormatException($"An entry of '{name}' is not an object.");
        }
        return entries;
    }

    private static string String(JsonElement element, string name)
        => element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString()!
            : throw new FormatException($"'{name}' is a string, and is required.");

    private static string? OptionalString(JsonElement element, string name)
        => !element.TryGetProperty(name, out var value) ? null
            : value.ValueKind == JsonValueKind.String ? value.GetString()
            : throw new FormatException($"'{name}' is a string.");

    // An integer member of an object.
    private static int Int(JsonElement element, string name)
        => element.TryGetProperty(name, out var member)
            ? IntValue(member, name)
            : throw new FormatException($"'{name}' is an integer, and is required.");

    // An integer value: a member's, or an entry of an array named by name.
    private static int IntValue(JsonElement value, string name)
        => value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var number)
            ? number
            : throw new FormatException($"'{name}' holds integers; {value.GetRawText()} is not one.");

    private static long Long(JsonElement element, string name)
        => element.TryGetProperty(name, out var member)
            ? LongValue(member, name)
            : throw new FormatException($"'{name}' is an integer, and is required.");

    private static long LongValue(JsonElement value, string name)
        => value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out var number)
            ? number
            : throw new FormatException($"'{name}' holds integers; {value.GetRawText()} is not one.");

    private static T Parse<T>(JsonElement element, string name, Func<string, T> parse)
        => element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            ? parse(value.GetString()!)
            : throw new FormatException($"'{name}' is a string, and is required.");

    private static readonly (PivotParts Part, string Name)[] PartNames =
    [
        (PivotParts.Sum, "sum"), (PivotParts.Extremes, "extremes"), (PivotParts.Product, "product"), (PivotParts.Variance, "variance"),
        (PivotParts.ItemTally, "itemTally"), (PivotParts.NumberTally, "numberTally"),
    ];

    private static string Name(PivotFieldType type) => type switch
    {
        PivotFieldType.Text => "text",
        PivotFieldType.Number => "number",
        PivotFieldType.Date => "date",
        PivotFieldType.Boolean => "boolean",
        _ => throw new ArgumentOutOfRangeException(nameof(type), type, "Unknown PivotFieldType."),
    };

    private static PivotFieldType ParseType(string text) => text switch
    {
        "text" => PivotFieldType.Text,
        "number" => PivotFieldType.Number,
        "date" => PivotFieldType.Date,
        "boolean" => PivotFieldType.Boolean,
        _ => throw PivotLayoutJson.Unknown("type", text),
    };

    private static string Name(PivotSourceRefusalKind kind) => kind switch
    {
        PivotSourceRefusalKind.TooManyLeaves => "tooManyLeaves",
        PivotSourceRefusalKind.UnknownField => "unknownField",
        PivotSourceRefusalKind.AggregationNotOffered => "aggregationNotOffered",
        PivotSourceRefusalKind.SourceVersionNotHeld => "sourceVersionNotHeld",
        PivotSourceRefusalKind.PathsNotExcluded => "pathsNotExcluded",
        PivotSourceRefusalKind.GroupsNotOffered => "groupsNotOffered",
        PivotSourceRefusalKind.FieldNotGroupable => "fieldNotGroupable",
        _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, "Unknown PivotSourceRefusalKind."),
    };

    private static PivotSourceRefusalKind ParseRefusalKind(string text) => text switch
    {
        "tooManyLeaves" => PivotSourceRefusalKind.TooManyLeaves,
        "unknownField" => PivotSourceRefusalKind.UnknownField,
        "aggregationNotOffered" => PivotSourceRefusalKind.AggregationNotOffered,
        "sourceVersionNotHeld" => PivotSourceRefusalKind.SourceVersionNotHeld,
        "pathsNotExcluded" => PivotSourceRefusalKind.PathsNotExcluded,
        "groupsNotOffered" => PivotSourceRefusalKind.GroupsNotOffered,
        "fieldNotGroupable" => PivotSourceRefusalKind.FieldNotGroupable,
        _ => throw PivotLayoutJson.Unknown("refusal kind", text),
    };
}
