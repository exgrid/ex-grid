using System.Buffers;
using System.Text;
using System.Text.Json;

namespace ExChart.Engine;

/// <summary>The Sketches of a chart as the Script Core writes them (ADR-0942), which is also how a page keeps them. What of a Sketch makes no sense together, a note
/// without a text or a line with one end, the Script Core refuses as it draws.</summary>
internal static class SketchWire
{
    internal static string Json(ChartSketches sketches)
    {
        var buffer = new ArrayBufferWriter<byte>();
        using (var json = new Utf8JsonWriter(buffer))
            Write(json, sketches);
        return Encoding.UTF8.GetString(buffer.WrittenSpan);
    }

    internal static string Camel<TEnum>(TEnum value) where TEnum : struct, Enum
    {
        if (!Enum.IsDefined(value))
            throw new ArgumentOutOfRangeException(nameof(value), value, $"{value} is not a {typeof(TEnum).Name}.");
        var name = value.ToString();
        return string.Concat(char.ToLowerInvariant(name[0]).ToString(), name.AsSpan(1));
    }

    private static void Write(Utf8JsonWriter w, ChartSketches sketches)
    {
        w.WriteStartArray();
        foreach (var sketch in sketches.Items)
        {
            w.WriteStartObject();
            w.WriteString("id", sketch.Id);
            w.WriteString("kind", Camel(sketch.Kind));
            if (sketch.Panel != "")
                w.WriteString("panel", sketch.Panel);
            if (sketch.Axis != AxisSide.Left)
                w.WriteString("axis", Camel(sketch.Axis));
            WriteEnd(w, "from", sketch, sketch.From);
            if (sketch.To is { } to)
                WriteEnd(w, "to", sketch, to);
            if (sketch.Text is { } text)
                w.WriteString("text", text);
            if (sketch.Tone is { } tone)
                w.WriteString("tone", Camel(tone));
            w.WriteEndObject();
        }
        w.WriteEndArray();
    }

    private static void WriteEnd(Utf8JsonWriter w, string name, Sketch sketch, SketchEnd end)
    {
        w.WriteStartObject(name);
        if (end.At is { } at)
            w.WriteNumber("at", Finite(at, sketch, name));
        if (end.Name is { } named)
            w.WriteString("name", named);
        if (end.Value is { } value)
            w.WriteNumber("value", Finite(value, sketch, name));
        w.WriteEndObject();
    }

    private static double Finite(double value, Sketch sketch, string end) => double.IsFinite(value) ? value
        : throw new ArgumentException($"The Sketch '{sketch.Id}' has {value} in its {end}, which is no place on a chart (ADR-0942).", nameof(value));

    internal static ChartSketches Read(JsonElement json)
    {
        if (json.ValueKind != JsonValueKind.Array)
            throw new JsonException("The Sketches of a chart are a JSON array (ADR-0942).");
        return new ChartSketches(json.EnumerateArray().Select((item, i) => ReadSketch(item, $"[{i}]")).ToEquatableList());
    }

    private static Sketch ReadSketch(JsonElement json, string path)
    {
        var members = Members(json, path, "id", "kind", "panel", "axis", "from", "to", "text", "tone");
        return new Sketch(Text(members, "id", path) ?? throw Refused(path, "has no id"),
            Member<SketchKind>(members, "kind", path) ?? throw Refused(path, "has no kind"),
            End(members, "from", path) ?? throw Refused(path, "has no from"))
        {
            To = End(members, "to", path),
            Text = Text(members, "text", path),
            Tone = Member<ReferenceTone>(members, "tone", path),
            Panel = Text(members, "panel", path) ?? "",
            Axis = Member<AxisSide>(members, "axis", path) ?? AxisSide.Left,
        };
    }

    private static SketchEnd? End(Dictionary<string, JsonElement> members, string name, string path)
    {
        if (!members.TryGetValue(name, out var json))
            return null;
        var own = $"{path}.{name}";
        var ends = Members(json, own, "at", "name", "value");
        return new SketchEnd { At = Number(ends, "at", own), Name = Text(ends, "name", own), Value = Number(ends, "value", own) };
    }

    private static Dictionary<string, JsonElement> Members(JsonElement json, string path, params ReadOnlySpan<string> known)
    {
        if (json.ValueKind != JsonValueKind.Object)
            throw Refused(path, "is no object");
        var members = new Dictionary<string, JsonElement>(StringComparer.Ordinal);
        foreach (var member in json.EnumerateObject())
        {
            // Read on without it, and it is gone the next time the list is kept.
            if (!known.Contains(member.Name))
                throw Refused(path, $"has a member '{member.Name}', which this version does not know");
            members[member.Name] = member.Value;
        }
        return members;
    }

    private static string? Text(Dictionary<string, JsonElement> members, string name, string path) =>
        !members.TryGetValue(name, out var json) ? null : json.ValueKind == JsonValueKind.String ? json.GetString() : throw Refused($"{path}.{name}", "is no text");

    private static double? Number(Dictionary<string, JsonElement> members, string name, string path) =>
        !members.TryGetValue(name, out var json) ? null
        : json.ValueKind == JsonValueKind.Number && json.TryGetDouble(out var value) && double.IsFinite(value) ? value : throw Refused($"{path}.{name}", "is no number");

    private static TEnum? Member<TEnum>(Dictionary<string, JsonElement> members, string name, string path) where TEnum : struct, Enum
    {
        if (Text(members, name, path) is not { } text)
            return null;
        foreach (var member in Enum.GetValues<TEnum>())
        {
            if (Camel(member) == text)
                return member;
        }
        throw Refused($"{path}.{name}", $"is '{text}', which is none of {string.Join(", ", Enum.GetValues<TEnum>().Select(Camel))}");
    }

    private static JsonException Refused(string path, string why) => new($"The Sketch at {path} {why} (ADR-0942).");
}
