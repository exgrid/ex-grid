using System.Globalization;
using System.Text.Json.Nodes;
using Xunit;

namespace ExGrid.Data.Tests.Cases;

/// <summary>
/// The shared cases of a formula over one row (<c>tests/cases/data/row-formula.json</c>, kind <c>rowFormula</c>; ADR-0894), run
/// against ExGrid.Data. The Script Core's runner is <c>packages/data/test/row-formula-cases.test.ts</c>, which holds the
/// reason of a refusal as well: only the grid's form, which is the Script Core's, words one by it.
/// </summary>
public class RowFormulaCaseTests
{
    private static JsonArray File => JsonNode.Parse(System.IO.File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "cases", "data", "row-formula.json")))!["cases"]!.AsArray();

    public static TheoryData<string> Cases() => [.. File.Select(c => (string)c!["name"]!)];

    [Theory, MemberData(nameof(Cases))] // ADR-0894: a case of a formula over a row holds on ExGrid.Data
    public void Row_formula(string name)
    {
        var entry = File.Single(c => (string?)c!["name"] == name)!.AsObject();
        if (entry["rename"] is { } rename)
        {
            Assert.Equal((string)entry["renamed"]!, RowFormula.Renamed((string)rename!, column => (string?)entry["names"]![column] ?? column));
            return;
        }
        var read = RowFormula.TryRead((string)entry["text"]!, column => column switch
        {
            "revenue" or "cost" or "p&l [net]" => RowFormulaColumn.Number,
            "desk" => RowFormulaColumn.Other,
            _ => RowFormulaColumn.None,
        }, out var formula, out var reason);
        Assert.Equal((string?)entry["says"], reason);
        if (!read)
            return;
        Assert.Equal(entry["reads"]!.AsArray().Select(column => (string)column!), formula!.Reads);
        foreach (var row in entry["rows"]!.AsArray())
        {
            var is_ = formula.Over(column => (string?)row![0]![column] is { } value ? decimal.Parse(value, CultureInfo.InvariantCulture) : null);
            Assert.Equal((string?)row![1], is_?.ToString(CultureInfo.InvariantCulture));
        }
    }
}
