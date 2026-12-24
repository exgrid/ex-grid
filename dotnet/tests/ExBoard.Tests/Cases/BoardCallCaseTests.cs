using System.Text.Json.Nodes;

namespace ExBoard.Tests.Cases;

/// <summary>
/// The shared cases of the draw_board tool's call (<c>tests/cases/board</c>, kind <c>boardCall</c>; ADR-0720, ADR-0370
/// section 3), run against ExBoard's <see cref="BoardSpec.Answer"/>: a call answered as the tool answers the AI,
/// accepted or refused, in the same words on both sides. The Script Core's runner is
/// <c>packages/board/test/board-call-cases.test.ts</c>; <c>tests/cases/README.md</c> says what a file holds.
/// </summary>
public class BoardCallCaseTests
{
    private static readonly string Root = Path.Combine(AppContext.BaseDirectory, "cases", "board");

    public static TheoryData<string, string> Cases()
    {
        var rows = new TheoryData<string, string>();
        foreach (var path in Directory.GetFiles(Root, "*.json").Order(StringComparer.Ordinal))
        {
            var document = Read(path);
            if ((string?)document["kind"] != "boardCall")
                continue;
            foreach (var entry in document["cases"]!.AsArray())
                rows.Add(Path.GetFileName(path), (string)entry!["name"]!);
        }
        return rows;
    }

    [Theory, MemberData(nameof(Cases))] // ADR-0720: a call bound by value is answered alike on both sides
    public void Board_call(string file, string name)
    {
        var entry = Read(Path.Combine(Root, file))["cases"]!.AsArray().Single(c => (string?)c!["name"] == name)!.AsObject();
        // These cases' host knows no Data Handle: every input is bound by value, or refused.
        // A case with `drawn` and `diff` answers a Board sent again over one the user changed (ADR-0722).
        var drawn = entry["drawn"] is { } previous ? BoardSpec.Answer((string)previous!, _ => null).Board : null;
        var diff = entry["diff"] is { } changed ? BoardDiff.Read((string)changed!) : null;
        var answer = BoardSpec.Answer((string)entry["call"]!, _ => null, null, diff, drawn);
        Assert.Equal((string)entry["text"]!, answer.Text);
        Assert.Equal((bool)entry["accepted"]!, answer.Accepted);
        // What the host is told of the cells the call changes (ADR-0890).
        if (entry["revisions"] is { } revisions)
        {
            Assert.Equal(revisions.AsArray().Select(cell => new BoardCellRevision((string)cell!["view"]!, (string)cell["sheet"]!, (string)cell["at"]!,
                (string)cell["before"]!, (string)cell["after"]!, (bool)cell["restyled"]!)), answer.Revisions);
        }
    }

    private static JsonObject Read(string path) => JsonNode.Parse(File.ReadAllText(path))!.AsObject();
}
