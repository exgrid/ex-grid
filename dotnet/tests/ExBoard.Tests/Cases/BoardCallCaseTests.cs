using System.Text.Json.Nodes;
using ExSheet.Engine;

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
    public void Board_call(string path, string name)
    {
        var entry = Read(Path.Combine(Root, path))["cases"]!.AsArray().Single(c => (string?)c!["name"] == name)!.AsObject();
        // These cases' host knows no Data Handle: every input is bound by value, or refused.
        // A case with `drawn` and `diff` answers a Board sent again over one the user changed (ADR-0722).
        // One with `asks` is of a host that has an AI for AI Columns (ADR-0893).
        var asks = (bool?)entry["asks"] ?? false;
        var drawn = entry["drawn"] is { } previous ? BoardSpec.Answer((string)previous!, _ => null, new BoardAnswerOptions { Asks = asks }).Board : null;
        var diff = entry["diff"] is { } changed ? BoardDiff.Read((string)changed!) : null;
        var answer = BoardSpec.Answer((string)entry["call"]!, _ => null, new BoardAnswerOptions { Diff = diff, Drawn = drawn, Width = (double?)entry["width"], Asks = asks });
        Assert.Equal((string)entry["text"]!, answer.Text);
        Assert.Equal((bool)entry["accepted"]!, answer.Accepted);
        // What the host is told of the cells the call changes (ADR-0890).
        if (entry["revisions"] is { } revisions)
        {
            Assert.Equal(revisions.AsArray().Select(cell => new BoardCellRevision((string)cell!["view"]!, (string)cell["sheet"]!, (string)cell["at"]!,
                (string)cell["before"]!, (string)cell["after"]!, (bool)cell["restyled"]!)), answer.Revisions);
        }
        // The sheet as a file writes it (ADR-0891): each column's width, what cells show, and the format each table's column takes.
        if (entry["file"] is { } file)
        {
            var view = (BoundSheetView)answer.Bound![(string)file["view"]!];
            var workbook = view.ToWorkbook((DateTime?)file["now"]);
            var widths = workbook.Sheets.SelectMany(sheet => Enumerable.Range(0, 26).Where(column => sheet.GetColumnWidth(column) is not null)
                .Select(column => KeyValuePair.Create($"{sheet.Name}!{CellAddress.ColumnName(column)}", Math.Round(sheet.GetColumnWidth(column)!.Value.Width, 6)))).ToDictionary();
            Assert.Equal(file["widths"]!.AsObject().ToDictionary(one => one.Key, one => (double)one.Value!), widths);
            foreach (var (at, shown) in file["shown"]!.AsObject())
                Assert.Equal((string)shown!, workbook.Sheets[0].GetDisplay(CellAddress.Parse(at), 60).Text);
            foreach (var (column, format) in file["formats"]!.AsObject())
                Assert.Equal((string?)format, view.LinkedTableFormat(column.Split('.')[0], column.Split('.')[1])?.Code);
        }
    }

    private static JsonObject Read(string path) => JsonNode.Parse(File.ReadAllText(path))!.AsObject();
}
