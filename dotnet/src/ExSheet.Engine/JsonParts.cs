using System.Text.Json;

namespace ExSheet.Engine;

/// <summary>The properties of one object, each read by name once: one left unread when the reading ends is not part of it.</summary>
internal sealed class JsonParts
{
    private readonly string _what;
    private readonly Dictionary<string, JsonElement> _given = new(StringComparer.Ordinal);
    private readonly HashSet<string> _read = new(StringComparer.Ordinal);

    public JsonParts(JsonElement element, string what)
    {
        if (element.ValueKind != JsonValueKind.Object) throw new SheetDocumentException($"'{element.GetRawText()}' is not {what}.");
        _what = what;
        foreach (var property in element.EnumerateObject())
        {
            if (!_given.TryAdd(property.Name, property.Value)) throw new SheetDocumentException($"'{property.Name}' is written twice in {what}.");
        }
    }

    public JsonElement? Optional(string name)
    {
        _read.Add(name);
        return _given.TryGetValue(name, out var value) ? value : null;
    }

    public JsonElement Required(string name) => Optional(name) ?? throw new SheetDocumentException($"'{name}' is missing from {_what}.");

    public string Text(string name) => Required(name) is { ValueKind: JsonValueKind.String } text ? text.GetString()! : throw Not(name);

    public string? TextIfGiven(string name) => Optional(name) is null ? null : Text(name);

    public IEnumerable<JsonElement> Items(string name) => Required(name) is { ValueKind: JsonValueKind.Array } array ? array.EnumerateArray() : throw Not(name);

    public int Whole(string name) => Required(name) is { ValueKind: JsonValueKind.Number } number && number.TryGetInt32(out var whole) ? whole : throw Not(name);

    public double Number(string name) => Required(name) is { ValueKind: JsonValueKind.Number } number && double.IsFinite(number.GetDouble()) ? number.GetDouble() : throw Not(name);

    public bool? FlagIfGiven(string name) => Optional(name) is not { } value ? null
        : value.ValueKind is JsonValueKind.True or JsonValueKind.False ? value.GetBoolean()
        : throw Not(name);

    /// <summary>A flag written only where it is not <paramref name="usual"/>.</summary>
    public bool Flag(string name, bool usual) => FlagIfGiven(name) ?? usual;

    public bool Flag(string name) => FlagIfGiven(name) ?? throw new SheetDocumentException($"'{name}' is missing from {_what}.");

    /// <summary>The <c>"ranges"</c> a rule applies to.</summary>
    public IReadOnlyList<CellRange> Ranges() => [.. Items("ranges").Select(range => range.ValueKind == JsonValueKind.String && CellRange.TryParse(range.GetString(), out var read)
        ? read : throw new SheetDocumentException($"'{range.GetRawText()}' is not a range {_what} applies to."))];

    /// <summary>What <paramref name="make"/> makes of what was read: a rule that is not one is the document's fault, said as one.</summary>
    /// <exception cref="SheetDocumentException">It made none.</exception>
    public static T Made<T>(Func<T> make)
    {
        try
        {
            return make();
        }
        catch (Exception e) when (e is ArgumentException or FormulaSyntaxException)
        {
            throw new SheetDocumentException(e.Message, e);
        }
    }

    public T OneOf<T>(string name) where T : struct, Enum
    {
        var text = Text(name);
        foreach (var value in Enum.GetValues<T>())
        {
            if (SheetWire.Camel(value) == text) return value;
        }
        throw new SheetDocumentException($"'{text}' is not the '{name}' of {_what}.");
    }

    public void End()
    {
        foreach (var name in _given.Keys)
        {
            if (!_read.Contains(name)) throw new SheetDocumentException($"'{name}' is not part of {_what}.");
        }
    }

    private SheetDocumentException Not(string name) => new($"'{_given[name].GetRawText()}' is not the '{name}' of {_what}.");
}
