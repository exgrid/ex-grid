using ExGrid.Data;

namespace ExBoard.Tests;

/// <summary>What a Board's grid highlights by value (ADR-0896), where the shared cases of tests/cases/board/grid-highlight.json do not
/// reach: an input held on a server.</summary>
public class GridHighlightTests
{
    private const string Declaration = """{"columns": [{"name": "desk", "type": "text"}, {"name": "pnl", "type": "decimal"}]}""";

    private static readonly BoardReading Board = BoardSpec.Read($$"""
        {"version": 1, "inputs": {"trades": {{Declaration}}}, "layout": [{"views": ["t"]}],
         "views": [{"id": "t", "grid": {"data": "trades", "columns": [{"column": "pnl", "format": "0"}], "highlight": [{"when": {"pnl": {"to": 0} }, "look": "bad"}, {"columns": ["pnl"], "paint": "bar"}]} }]}
        """);

    [Fact] // ADR-0896: a page does not hold the lowest and the highest number, so a paint over it is refused, and a look is not
    public async Task ADR0896_a_grid_over_a_server_takes_a_look_and_no_paint()
    {
        var refused = await Assert.ThrowsAsync<BoardRefusedException>(async () => await BoundBoard.BindAsync(Board, new Dictionary<string, Snapshot>(), new Dictionary<string, BoardSource>
        {
            ["trades"] = new(_ => ValueTask.FromResult(Board.Inputs[0].Shape), (_, _) => throw new InvalidOperationException("A refused grid asks for no page.")),
        }, cancellationToken: TestContext.Current.CancellationToken));
        Assert.Equal("views[0].grid.highlight[1].paint", refused.Path);
        Assert.Equal("Input 'trades' is held on a server, whose rows a grid reads a page at a time, so it does not know the lowest and the highest to paint between; a 'look' with a limit says it of each row.", refused.Message);
    }
}
