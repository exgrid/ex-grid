using System.Globalization;
using System.Text;
using System.Text.Json;
using ExGrid.Data;

namespace ExBoard;

/// <summary>A tool a host hands its model: its name, what it does, and the JSON Schema of its input (ADR-0720).</summary>
/// <param name="Name">The tool's name.</param>
/// <param name="Description">What it does, for the model.</param>
/// <param name="InputSchema">The JSON Schema of its input.</param>
public sealed record DescribeDataTool(string Name, string Description, string InputSchema);

/// <summary>What describe_data answers the AI (ADR-0720).</summary>
/// <param name="Accepted">Whether the handle was known.</param>
/// <param name="Text">The description, JSON; or the refusal, one sentence naming the path and the reason.</param>
public sealed record DataDescriptionAnswer(bool Accepted, string Text);

public static partial class BoardSpec
{
    /// <summary>The longest a text value is told in full; a longer one is cut there and ends in "...".</summary>

    /// <summary>How many of a text column's most frequent values are told.</summary>
    private const int Frequent = 3;

    /// <summary>
    /// The tool an AI calls to learn what a Data Handle holds before it draws it (ADR-0720): its answer grows with the
    /// columns, never with the rows.
    /// </summary>
    public static DescribeDataTool DescribeTool { get; } = new("describe_data",
        "Says what a Data Handle holds without its rows: how many rows, and each column's name and type as a Board "
        + "declares an input, with its Blanks and its least and greatest value, or for text its count of distinct values and "
        + "the three most frequent. Its length grows with the columns, never with the rows: read it instead of the data.",
        """
        {
          "type": "object",
          "required": ["data"],
          "additionalProperties": false,
          "properties": { "data": { "type": "string", "description": "A Data Handle a capability returned." } }
        }
        """);

    /// <summary>
    /// Reads the tool's input and answers with what that handle's Snapshot holds (<see cref="Describe(Snapshot)"/>), or
    /// refuses with the path and the reason.
    /// </summary>
    /// <param name="json">The tool's input: <c>{"data": "h-7f3a"}</c>.</param>
    /// <param name="tables">The host's lookup from a Data Handle to its table, null for a handle it does not know.</param>
    public static DataDescriptionAnswer Describe(string json, Func<string, Snapshot?> tables)
    {
        ArgumentNullException.ThrowIfNull(json);
        ArgumentNullException.ThrowIfNull(tables);
        try
        {
            JsonDocument document;
            try
            {
                document = JsonDocument.Parse(json, new JsonDocumentOptions { AllowDuplicateProperties = false });
            }
            catch (JsonException e)
            {
                throw new BoardRefusedException("", $"The call is not JSON: {e.Message}");
            }
            using (document)
            {
                var root = document.RootElement;
                if (root.ValueKind != JsonValueKind.Object)
                    throw new BoardRefusedException("", "The call is a JSON object of 'data'.");
                Members(root, ["data"], "", "The call");
                if (!root.TryGetProperty("data", out var named) || named.ValueKind != JsonValueKind.String || named.GetString() is not { Length: > 0 } handle)
                    throw new BoardRefusedException("data", "The call names a Data Handle, a string, in 'data'.");
                var table = tables(handle)
                    ?? throw new BoardRefusedException("data", $"\"{handle}\" is not known: name a Data Handle a capability returned.");
                return new DataDescriptionAnswer(true, Describe(table));
            }
        }
        catch (BoardRefusedException e)
        {
            return new DataDescriptionAnswer(false, e.Path.Length == 0 ? e.Message : $"{e.Path}: {e.Message}");
        }
    }

    /// <summary>
    /// What <paramref name="snapshot"/> holds, without its rows (ADR-0720): <c>{"rows":3,"columns":[…]}</c>, each column its
    /// <c>name</c> and <c>type</c> as a Board declares an input, then its <c>blanks</c> where it has any, and by its kind:
    /// a number's or a date's (with no time at midnight) <c>min</c> and <c>max</c>, written as the data's JSON writes them; text's <c>distinct</c>
    /// count and its <c>top</c> three values with their counts, the most frequent first, a tie in the order first met,
    /// each cut at forty characters; a boolean's <c>true</c> and <c>false</c> counts. A double's NaN and infinities are
    /// counted as <c>nonFinite</c> and left out of its least and greatest.
    /// </summary>
    /// <param name="snapshot">The table to describe.</param>
    public static string Describe(Snapshot snapshot)
    {
        ArgumentNullException.ThrowIfNull(snapshot);
        var text = new StringBuilder();
        text.Append(CultureInfo.InvariantCulture, $"{{\"rows\":{snapshot.RowCount},\"columns\":[");
        var first = true;
        foreach (var column in snapshot.Columns)
        {
            text.Append(first ? "{" : ",{");
            first = false;
            text.Append("\"name\":").Append(JsonSerializer.Serialize(column.Name))
                .Append(",\"type\":").Append(JsonSerializer.Serialize(BoardInput.NameOf(column.Kind)));
            var blanks = snapshot.Rows.Count(row => snapshot.IsBlank(row, column));
            if (blanks > 0)
                text.Append(CultureInfo.InvariantCulture, $",\"blanks\":{blanks}");
            var values = snapshot.Rows.Select(row => snapshot.ValueAt(row, column)).OfType<object>().ToList();
            foreach (var part in Profile(column.Kind, values))
                text.Append(',').Append(part);
            text.Append('}');
        }
        return text.Append("]}").ToString();
    }

    private static IEnumerable<string> Profile(SnapshotKind kind, List<object> values)
    {
        switch (kind)
        {
            case SnapshotKind.Decimal:
                return Extremes(values.Cast<decimal>().ToList(), v => Canonical(v));
            case SnapshotKind.Integer:
                return Extremes(values.Cast<long>().ToList(), v => v.ToString(CultureInfo.InvariantCulture));
            case SnapshotKind.Date:
                return Extremes(values.Cast<DateTime>().ToList(), DayText);
            case SnapshotKind.Double:
                var all = values.Cast<double>().ToList();
                var finite = all.Where(double.IsFinite).ToList();
                var parts = Extremes(finite, v => v.ToString("R", CultureInfo.InvariantCulture)).ToList();
                if (finite.Count < all.Count)
                    parts.Add(string.Create(CultureInfo.InvariantCulture, $"\"nonFinite\":{all.Count - finite.Count}"));
                return parts;
            case SnapshotKind.Boolean:
                var yes = values.Cast<bool>().Count(v => v);
                return [string.Create(CultureInfo.InvariantCulture, $"\"true\":{yes}"), string.Create(CultureInfo.InvariantCulture, $"\"false\":{values.Count - yes}")];
            case SnapshotKind.Text:
                var counts = new Dictionary<string, (int Count, int Order)>(StringComparer.Ordinal);
                foreach (var value in values.Cast<string>())
                    counts[value] = counts.TryGetValue(value, out var seen) ? (seen.Count + 1, seen.Order) : (1, counts.Count);
                var top = counts.OrderByDescending(p => p.Value.Count).ThenBy(p => p.Value.Order).Take(Frequent)
                    .Select(p => string.Create(CultureInfo.InvariantCulture,
                        $"[{JsonSerializer.Serialize(p.Key.Length > Words.LabelLength ? $"{p.Key[..Words.LabelLength]}..." : p.Key)},{p.Value.Count}]"));
                return [string.Create(CultureInfo.InvariantCulture, $"\"distinct\":{counts.Count}"), $"\"top\":[{string.Join(",", top)}]"];
            default:
                throw new InvalidOperationException($"{kind} is not a kind of column.");
        }
    }

    /// <summary>A date as an AI is told it: with its time, unless that is midnight.</summary>
    internal static string DayText(DateTime date) => date.TimeOfDay == TimeSpan.Zero
        ? date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
        : date.ToString("yyyy-MM-dd'T'HH:mm:ss.FFFFFFF", CultureInfo.InvariantCulture);

    private static IEnumerable<string> Extremes<T>(List<T> values, Func<T, string> text)
        where T : IComparable<T>
    {
        if (values.Count == 0)
            return [];
        var least = values[0];
        var most = values[0];
        foreach (var value in values)
        {
            if (value.CompareTo(least) < 0)
                least = value;
            if (value.CompareTo(most) > 0)
                most = value;
        }
        return [$"\"min\":{JsonSerializer.Serialize(text(least))}", $"\"max\":{JsonSerializer.Serialize(text(most))}"];
    }
}
