using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using ExGrid.Data;

namespace ExBoard;

/// <summary>
/// A grid's <c>where</c> (ADR-0807): the rows it opens with, written as a figure's are and read as the grid's filter, which the
/// user sees on the column and lifts. The Script Core's <c>grid-where.ts</c>, in the same words.
/// </summary>
internal static class GridWhere
{
    /// <summary><paramref name="spec"/>, a grid's standing at <paramref name="path"/>, with its <c>where</c> written as the
    /// <c>filter</c> a grid's reader takes; as it is where it has none, and without it where the reader refuses the spec for the input
    /// it names.</summary>
    public static JsonElement AsFilter(JsonElement spec, Func<string, DataShape?> inputs, string path)
    {
        if (spec.ValueKind != JsonValueKind.Object || !spec.TryGetProperty("where", out _))
            return spec;
        var written = JsonObject.Create(spec)!;
        written.Remove("where");
        var data = spec.TryGetProperty("data", out var named) && named.ValueKind == JsonValueKind.String ? named.GetString()! : null;
        if (data is null || inputs(data) is not { } shape)
            return JsonSerializer.SerializeToElement(written);
        if (spec.TryGetProperty("filter", out _))
            throw new BoardRefusedException($"{path}.where", "A grid keeps rows by 'where' or by 'filter', and not by both.");
        // A list that is no list, and a column that is no column, are the reader's to refuse.
        var shown = spec.TryGetProperty("columns", out var listed) && listed.ValueKind == JsonValueKind.Array
            ? listed.EnumerateArray().Select(NameOf).ToHashSet(StringComparer.Ordinal)
            : null;
        var conditions = FigureSpec.GridWhere(spec, path, data, shape);
        if (shown is not null && conditions.FirstOrDefault(condition => !shown.Contains(condition.Column)) is { } unseen)
        {
            throw new BoardRefusedException($"{path}.where.{unseen.Column}",
                $"The grid keeps rows by column '{unseen.Column}', which it does not show: list it in 'columns', so that the user sees what the rows are kept by.");
        }
        var columns = new JsonObject();
        foreach (var condition in conditions)
            columns.Add(condition.Column, new JsonObject { ["combinator"] = "And", ["clauses"] = Clauses(condition) });
        if (columns.Count > 0)
            written.Add("filter", new JsonObject { ["columns"] = columns });
        return JsonSerializer.SerializeToElement(written);
    }

    private static string? NameOf(JsonElement column) => column.ValueKind == JsonValueKind.Object
        && column.TryGetProperty("column", out var name) && name.ValueKind == JsonValueKind.String ? name.GetString() : null;

    private static JsonArray Clauses(FigureCondition condition)
    {
        if (condition is FigureList list)
            return [new JsonObject { ["operator"] = "In", ["values"] = new JsonArray([.. list.Values.Select(Operand)]) }];
        var range = ((FigureRange)condition).Range;
        return new JsonArray([.. new[] { ("GreaterThanOrEqual", range.From), ("LessThanOrEqual", range.To), ("LessThan", range.Before) }
            .Where(end => end.Item2 is not null)
            .Select(end => (JsonNode)new JsonObject { ["operator"] = end.Item1, ["value"] = Operand(end.Item2) })]);
    }

    // A value as the View State's JSON writes an operand, its type beside it (ADR-0207).
    private static JsonNode? Operand(object? value) => value switch
    {
        null => null,
        string text => Typed("String", text),
        bool flag => Typed("Boolean", flag ? "true" : "false"),
        double number => Typed("Double", number.ToString("R", CultureInfo.InvariantCulture)),
        long number => Typed("Int64", number.ToString(CultureInfo.InvariantCulture)),
        decimal number => Typed("Decimal", number.ToString(CultureInfo.InvariantCulture)),
        DateTime date => new JsonObject
        {
            ["type"] = "DateTime", ["value"] = date.ToString("yyyy-MM-dd'T'HH:mm:ss.fffffff", CultureInfo.InvariantCulture), ["kind"] = "Unspecified",
        },
        _ => throw new InvalidOperationException($"Internal: {value.GetType().Name} is no value a Snapshot holds."),
    };

    private static JsonObject Typed(string type, string value) => new() { ["type"] = type, ["value"] = value };
}
