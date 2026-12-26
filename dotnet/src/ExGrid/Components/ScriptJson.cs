using System.Globalization;
using System.Text.Json;
using ExGrid.Selection;

namespace ExGrid.Components;

/// <summary>
/// The spellings the bridge and .NET share: an enum's member is the Script Core's string of the same name in
/// camelCase, and a position, a range and a Selection are the core's objects as JSON. A name the bridge sends
/// that no member answers is refused, never read as another.
/// </summary>
internal static class ScriptJson
{
    /// <summary>A member's name as the Script Core spells it.</summary>
    internal static string Camel<TEnum>(TEnum value) where TEnum : struct, Enum
    {
        var name = Enum.GetName(value) ?? throw new ArgumentOutOfRangeException(nameof(value), value, $"Not a member of {typeof(TEnum).Name}.");
        return char.ToLowerInvariant(name[0]) + name[1..];
    }

    /// <summary>The member the Script Core's string names.</summary>
    internal static TEnum Member<TEnum>(JsonElement text) where TEnum : struct, Enum => Member<TEnum>(text.GetString());

    /// <summary>The member the Script Core's string names.</summary>
    internal static TEnum Member<TEnum>(string? name) where TEnum : struct, Enum
    {
        if (string.IsNullOrEmpty(name)
            || !Enum.TryParse<TEnum>(char.ToUpperInvariant(name[0]) + name[1..], ignoreCase: false, out var member)
            || !Enum.IsDefined(member)
            || Camel(member) != name)
        {
            throw new InvalidOperationException($"Internal: the Script Core sent '{name}', which no {typeof(TEnum).Name} names.");
        }
        return member;
    }

    /// <summary>A range as the Script Core's <c>SelectionRange</c>.</summary>
    internal static Dictionary<string, int> Range(SelectionRange range)
        => new() { ["topRow"] = range.TopRow, ["leftColumn"] = range.LeftColumn, ["rowCount"] = range.RowCount, ["columnCount"] = range.ColumnCount };

    /// <summary>A cell as the Script Core's <c>CellPosition</c>.</summary>
    internal static Dictionary<string, int> Cell(CellPosition cell) => new() { ["row"] = cell.Row, ["column"] = cell.Column };

    /// <summary>A Consumer's completion as the Script Core builds its <c>EditorCompletion</c> from it (ADR-0051).</summary>
    internal static string Completion(Cells.EditorCompletion completion)
    {
        ArgumentNullException.ThrowIfNull(completion);
        var buffer = new System.Buffers.ArrayBufferWriter<byte>();
        using (var json = new Utf8JsonWriter(buffer))
        {
            json.WriteStartObject();
            json.WriteStartArray("candidates");
            foreach (var candidate in completion.Candidates)
            {
                json.WriteStartObject();
                json.WriteString("label", candidate.Label);
                json.WriteNumber("start", candidate.Start);
                json.WriteNumber("length", candidate.Length);
                json.WriteString("insert", candidate.Insert);
                json.WriteEndObject();
            }
            json.WriteEndArray();
            if (completion.Hint is { } hint)
            {
                json.WriteStartObject("hint");
                json.WriteString("text", hint.Text);
                json.WriteNumber("emphasisStart", hint.EmphasisStart);
                json.WriteNumber("emphasisLength", hint.EmphasisLength);
                json.WriteEndObject();
            }
            json.WriteEndObject();
        }
        return System.Text.Encoding.UTF8.GetString(buffer.WrittenSpan);
    }

    internal static CellPosition Cell(JsonElement json) => new(json.GetProperty("row").GetInt32(), json.GetProperty("column").GetInt32());

    internal static SelectionRange Range(JsonElement json) => new(
        json.GetProperty("topRow").GetInt32(), json.GetProperty("leftColumn").GetInt32(),
        json.GetProperty("rowCount").GetInt32(), json.GetProperty("columnCount").GetInt32());

    internal static IReadOnlyList<SelectionRange> Ranges(JsonElement json) => [.. json.EnumerateArray().Select(Range)];

    internal static IReadOnlyList<string> Texts(JsonElement json) => [.. json.EnumerateArray().Select(text => text.GetString()
        ?? throw new InvalidOperationException("Internal: the Script Core sent null among texts."))];

    /// <summary>Texts of which some may be missing, each sent as null.</summary>
    internal static IReadOnlyList<string?> TextsOrNulls(JsonElement json) => [.. json.EnumerateArray().Select(text => text.GetString())];

    /// <summary>A text member the Script Core always sends.</summary>
    internal static string Text(JsonElement json, string name)
        => json.GetProperty(name).GetString() ?? throw new InvalidOperationException($"Internal: the Script Core sent no {name}.");

    /// <summary>A member that may be absent or null.</summary>
    internal static bool Present(JsonElement json, string name, out JsonElement value)
        => json.TryGetProperty(name, out value) && value.ValueKind != JsonValueKind.Null;

    /// <summary>What the browser read an entry as (ADR-0850), or false where it read nothing, or a number a
    /// <see cref="decimal"/> does not hold whole.</summary>
    internal static bool EntryRead(JsonElement json, out object? value)
    {
        value = null;
        if (!Present(json, "read", out var read))
            return false;
        if (Present(read, "number", out var number))
        {
            var text = number.GetString() ?? throw new InvalidOperationException("Internal: the Script Core read a number and sent no text of it.");
            // The browser reads no more digits than a decimal holds: past its scale alone would a digit go unseen, and then
            // the number written back is not the one read.
            if (!decimal.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var held)
                || !HoldsWhole(text, held))
                return false;
            value = held;
            return true;
        }
        // A date crosses by its ticks, as a filter's operand does (ADR-0207), so no text of one is read here (ADR-0560).
        if (Present(read, "ticks", out var ticks))
        {
            var at = new DateTime(long.Parse(ticks.GetString()!, NumberStyles.None, CultureInfo.InvariantCulture));
            value = read.GetProperty("dateOnly").GetBoolean() ? DateOnly.FromDateTime(at) : at;
            return true;
        }
        var other = read.GetProperty("value");
        value = other.ValueKind switch
        {
            JsonValueKind.Null => null,
            JsonValueKind.True => true,
            JsonValueKind.False => false,
            JsonValueKind.String => other.GetString(),
            _ => throw new InvalidOperationException($"Internal: the Script Core read an entry as {other.ValueKind}."),
        };
        return true;
    }

    // Whether a decimal holds the number a text says, digit for digit: a decimal rounds what lies past its 28 places.
    private static bool HoldsWhole(string text, decimal held)
    {
        var exponentAt = text.IndexOf('e', StringComparison.Ordinal);
        var exponent = exponentAt < 0 ? 0 : int.Parse(text.AsSpan(exponentAt + 1), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture);
        var digits = exponentAt < 0 ? text : text[..exponentAt];
        var point = digits.IndexOf('.', StringComparison.Ordinal);
        var places = (point < 0 ? 0 : digits.Length - point - 1) - exponent;
        return places <= 28 && (held != 0 || digits.AsSpan().IndexOfAnyInRange('1', '9') < 0);
    }

    /// <summary>A Selection as the bridge writes it: its ranges, its Focus, and which range holds it.</summary>
    internal static GridSelection Selection(JsonElement json)
    {
        var ranges = Ranges(json.GetProperty("ranges"));
        // An empty Selection has no Focus to read.
        if (ranges.Count == 0)
            return GridSelection.Empty;
        return GridSelection.Reported(ranges, Cell(json.GetProperty("focus")), json.GetProperty("focusRangeIndex").GetInt32());
    }
}
