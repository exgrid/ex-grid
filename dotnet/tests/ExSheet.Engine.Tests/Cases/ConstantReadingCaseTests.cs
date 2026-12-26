using System.Globalization;
using System.Text.Json.Nodes;
using Xunit;

namespace ExSheet.Engine.Tests.Cases;

/// <summary>
/// The shared cases of a text file's field as a cell holds it (<c>tests/cases/sheet/constant-reading.json</c>; ADR-1003), run
/// against <see cref="ConstantReading"/>. The Script Core's runner is
/// <c>packages/sheet-engine/test/constant-reading-cases.test.ts</c>.
/// </summary>
public class ConstantReadingCaseTests
{
    private static readonly JsonArray All = JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "cases", "sheet", "constant-reading.json")))!["cases"]!.AsArray();

    public static TheoryData<string> Cases() => [.. All.Select(entry => (string)entry!["name"]!)];

    [Theory, MemberData(nameof(Cases))] // ADR-1003: a file's field is read, or kept as text, alike on both platforms
    public void Constant_reading(string name)
    {
        var entry = All.Single(c => (string?)c!["name"] == name)!;
        var culture = CultureInfo.GetCultureInfo((string)entry["culture"]!);
        var expected = entry["fields"]!.AsArray();
        var answer = new JsonArray([.. expected.Select(field => Answer((string)field!["field"]!, culture))]);
        Assert.Equal(expected.Select(Written), answer.Select(Written));
    }

    /// <summary>The keys in the order a case may write them in, a number as it reads.</summary>
    private static string Written(JsonNode? field) => string.Join(", ", field!.AsObject().Select(p => $"{p.Key}: {(p.Key == "number" ? ((double)p.Value!).ToString("R", CultureInfo.InvariantCulture) : p.Value!.ToString())}").Order(StringComparer.Ordinal));

    private static JsonObject Answer(string field, CultureInfo culture)
    {
        var (value, format, kept) = ConstantReading.Read(field, culture);
        var answer = new JsonObject { ["field"] = field };
        switch (value.Kind)
        {
            case ValueKind.Number: answer["number"] = value.Number + 0.0; break;
            case ValueKind.Boolean: answer["boolean"] = value.Boolean; break;
            case ValueKind.Error: answer["error"] = value.ToString(); break;
            default: answer["text"] = value.Text; break;
        }
        if (format is not null) answer["format"] = format.Code;
        if (kept is { } reason) answer["kept"] = char.ToLowerInvariant(reason.ToString()[0]) + reason.ToString()[1..];
        return answer;
    }
}
