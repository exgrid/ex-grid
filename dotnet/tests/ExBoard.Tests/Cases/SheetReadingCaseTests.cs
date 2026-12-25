using System.Text.Json.Nodes;

namespace ExBoard.Tests.Cases;

/// <summary>
/// The shared cases of read_sheet (<c>tests/cases/board</c>, kind <c>boardSheetReading</c>; ADR-0805), run against ExBoard's
/// <see cref="BoardSpec.ReadSheet"/>: the cells of a sheet told with what they come from, and what draw_board says is worth
/// checking in the same sheet, in the same words on both sides. The Script Core's runner is
/// <c>packages/board/test/sheet-reading-cases.test.ts</c>; <c>tests/cases/README.md</c> says what a file holds.
/// </summary>
public class SheetReadingCaseTests
{
    private static readonly string Root = Path.Combine(AppContext.BaseDirectory, "cases", "board");

    public static TheoryData<string, string> Cases()
    {
        var rows = new TheoryData<string, string>();
        foreach (var path in Directory.GetFiles(Root, "*.json").Order(StringComparer.Ordinal))
        {
            var document = Read(path);
            if ((string?)document["kind"] != "boardSheetReading")
                continue;
            foreach (var entry in document["cases"]!.AsArray())
                rows.Add(Path.GetFileName(path), (string)entry!["name"]!);
        }
        return rows;
    }

    [Theory, MemberData(nameof(Cases))] // ADR-0805: a sheet's cells are told to the AI with what they come from, alike on both sides
    public void Sheet_reading(string file, string name)
    {
        var entry = Read(Path.Combine(Root, file))["cases"]!.AsArray().Single(c => (string?)c!["name"] == name)!.AsObject();
        var diff = (string?)entry["diff"] is { } json ? BoardDiff.Read(json) : null;
        var drawn = BoardSpec.Answer((string)entry["board"]!, _ => null, new BoardAnswerOptions { Diff = diff });
        Assert.Equal((string)entry["said"]!, drawn.Text);
        var answer = BoardSpec.ReadSheet((string)entry["call"]!, drawn.Bound!);
        Assert.Equal((string)entry["text"]!, answer.Text);
        Assert.Equal((bool)entry["accepted"]!, answer.Accepted);
    }

    private static JsonObject Read(string path) => JsonNode.Parse(File.ReadAllText(path))!.AsObject();
}
