namespace ExGrid.Docs.Examples.Board;

using ExBoard;
using ExGrid.Data;

/// <summary>A <c>draw_board</c> call as a model makes it: the Board, and the Data Handle a capability
/// returned for its input this conversation.</summary>
public static class BoardToolCall
{
    public static readonly string Call = "{\"board\": " + DeskBoard.Json + ", \"data\": {\"trades\": \"h-7f3a\"}}";

    // The table behind the handle; what the model is told of it is its description, never its rows.
    private static readonly Snapshot Trades = BoardSpec.Read(DeskBoard.Json).Input("trades")!.FromJson(DeskBoard.Data);

    /// <summary>What describe_data told the model of the table: its rows counted, and each column's type and range.</summary>
    public static readonly string Told = BoardSpec.Describe(Trades);

    /// <summary>A call whose input is a small table the model worked out itself, written by value: each row an array of
    /// its values in the order the input declares its columns.</summary>
    public static readonly string ByValueCall = """
        {"board": {"version": 1, "title": "Daily P&L",
          "inputs": {"daily": {"columns": [{"name": "day", "type": "date"}, {"name": "pnl", "type": "decimal"}]}},
          "views": [
            {"id": "table", "title": "By day", "grid": {"data": "daily",
              "columns": [{"column": "day", "header": "Day"}, {"column": "pnl", "header": "P&L", "format": "#,##0;(#,##0)", "tone": "sign"}]}},
            {"id": "bars", "title": "P&L by day", "chart": {"version": 1, "axis": {"values": "dates"},
              "series": [{"id": "pnl", "name": "P&L", "kind": "amount", "data": "daily", "x": "day", "y": "pnl"}]}}],
          "layout": [{"views": ["table"], "height": 200}, {"views": ["bars"], "height": 280}]},
         "data": {"daily": [["2026-10-14", "120500"], ["2026-10-15", "-42000"], ["2026-10-16", "88250"],
                            ["2026-10-19", null], ["2026-10-20", "61000"]]}}
        """;

    /// <summary>What the tool answers the model, with the Board bound to draw when it is accepted.</summary>
    public static BoardSpecAnswer Answer(string call) => BoardSpec.Answer(call, handle => handle == "h-7f3a" ? Trades : null);

    /// <summary>The model's next call, the same Board sent again whole with its views titled anew (ADR-0722).</summary>
    public static readonly string NextCall = ByValueCall
        .Replace("\"title\": \"By day\"", "\"title\": \"By day, in USD\"", StringComparison.Ordinal)
        .Replace("\"title\": \"P&L by day\"", "\"title\": \"P&L by day, in USD\"", StringComparison.Ordinal);

    /// <summary>What the tool answers a call that sends the Board again: <paramref name="diff"/>, what the user changed on
    /// <paramref name="drawn"/>, is kept where the call sets nothing anew, and the answer says what was kept and dropped.</summary>
    public static BoardSpecAnswer Answer(string call, BoardDiff? diff, BoardReading? drawn)
        => BoardSpec.Answer(call, handle => handle == "h-7f3a" ? Trades : null, new BoardAnswerOptions { Diff = diff, Drawn = drawn });
}
