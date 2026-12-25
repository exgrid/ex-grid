using System.Globalization;
using System.Text.Json;

namespace ExPivot.Engine;

/// <summary>
/// A Field Group as a Pivot Layout's JSON and a Pivot Source's documents write it (ADR-0783):
/// <c>{"name":"Age","field":"Age","kind":"range","width":10,"start":0}</c>, or
/// <c>{"name":"Years (Date)","field":"Date","kind":"date","unit":"year"}</c>. The Script Core's
/// <c>layout/field-group-json.ts</c>.
/// </summary>
internal static class PivotFieldGroupJson
{
    /// <summary>A question's or a layout's groups, written only where there are any, so that a document without is as
    /// before.</summary>
    public static void WriteGroups(Utf8JsonWriter json, IReadOnlyList<PivotFieldGroup> groups)
    {
        if (groups.Count == 0)
            return;
        json.WriteStartArray("groups");
        foreach (var group in groups)
            Write(json, group);
        json.WriteEndArray();
    }

    public static void Write(Utf8JsonWriter json, PivotFieldGroup group)
    {
        json.WriteStartObject();
        json.WriteString("name", group.Name);
        json.WriteString("field", group.Field);
        if (group is PivotRangeGroup range)
        {
            json.WriteString("kind", "range");
            json.WriteNumber("width", range.Width);
            if (range.Start is { } start)
                json.WriteNumber("start", start);
            if (range.End is { } end)
                json.WriteNumber("end", end);
        }
        else
        {
            var date = (PivotDateGroup)group;
            json.WriteString("kind", "date");
            json.WriteString("unit", PivotDateGroup.UnitName(date.Unit));
            if (date.Days is { } days)
                json.WriteNumber("days", days);
            if (date.Start is { } start)
                json.WriteString("start", PivotDateGroup.DateText(start));
            if (date.End is { } end)
                json.WriteString("end", PivotDateGroup.DateText(end));
        }
        json.WriteEndObject();
    }

    /// <summary>A group read back; one that cannot be is refused with a <see cref="FormatException"/>.</summary>
    public static PivotFieldGroup Read(JsonElement json)
    {
        if (json.ValueKind != JsonValueKind.Object)
            throw new FormatException("A Field Group is an object.");
        string Text(string name) => json.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString()!
            : throw new FormatException($"A Field Group's '{name}' is a string, and is required.");
        double? Number(string name) => !json.TryGetProperty(name, out var value) ? null
            : value.ValueKind == JsonValueKind.Number ? value.GetDouble()
            : throw new FormatException($"A Field Group's '{name}' is a number.");
        DateTime? Date(string name, string what) => json.TryGetProperty(name, out _) ? PivotDateGroup.DateOf(Text(name), what, Text("field")) : null;
        var kind = Text("kind");
        if (kind is not ("range" or "date"))
            throw new FormatException($"'{kind}' is not a kind of Field Group this reader knows.");
        try
        {
            if (kind == "range")
            {
                var width = Number("width") ?? throw new FormatException("A Field Group of ranges has a 'width'.");
                return new PivotRangeGroup(Text("field"), width, Number("start"), Number("end"), Text("name"));
            }
            var named = Text("unit");
            var unit = Enum.GetValues<PivotDateUnit>().Cast<PivotDateUnit?>().FirstOrDefault(each => PivotDateGroup.UnitName(each!.Value) == named)
                ?? throw new FormatException($"'{named}' is not a unit of dates this reader knows.");
            return new PivotDateGroup(Text("field"), unit, Days(Number("days"), unit, Text("field")), Date("start", "The start"), Date("end", "The end"), Text("name"));
        }
        catch (ArgumentException error)
        {
            throw new FormatException($"A Field Group that cannot be: {PivotLayoutJson.Sentence(error)}", error);
        }
    }

    // A number of days as the document writes it: one that is not whole is refused as one out of bounds is.
    private static int? Days(double? days, PivotDateUnit unit, string field)
        => days is not { } count ? null
            : Math.Floor(count) == count && Math.Abs(count) <= int.MaxValue ? (int)count
            : unit != PivotDateUnit.Day ? throw new ArgumentException(PivotDateGroup.NoDays(unit, field), nameof(days))
            : throw new ArgumentOutOfRangeException(nameof(days), PivotDateGroup.DaysProblem(PivotLayoutJson.NumberText(count)));
}
