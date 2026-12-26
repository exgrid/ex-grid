namespace ExGrid.Docs.Examples.Board;

using ExBoard;
using ExGrid.Data;

/// <summary>A <c>draw_board</c> call whose grid says what stands out by value: looks where a condition holds, and paints of a
/// column's numbers against one another.</summary>
public static class HighlightBoard
{
    public const string Call = """
        {"board": {"version": 1, "title": "Positions against their limits",
          "inputs": {"positions": {"columns": [
              {"name": "desk", "type": "text"}, {"name": "trader", "type": "text"}, {"name": "status", "type": "text"},
              {"name": "exposure", "type": "decimal"}, {"name": "limit", "type": "decimal"}, {"name": "pnl", "type": "decimal"}],
            "computed": [{"name": "headroom", "formula": "=[@limit]-[@exposure]"}]}},
          "views": [{"id": "positions", "title": "Positions", "grid": {"data": "positions",
            "columns": [{"column": "desk", "header": "Desk"}, {"column": "trader", "header": "Trader"}, {"column": "status", "header": "Status"},
              {"column": "exposure", "header": "Exposure", "format": "#,##0", "width": 150}, {"column": "limit", "header": "Limit", "format": "#,##0"},
              {"column": "pnl", "header": "P&L", "format": "#,##0", "width": 120}],
            "highlight": [
              {"when": {"headroom": {"to": 0}}, "columns": ["desk", "trader", "limit"], "look": "bad"},
              {"when": {"status": ["Unconfirmed"]}, "columns": ["status"], "look": "warning"},
              {"columns": ["exposure"], "paint": "bar"},
              {"columns": ["pnl"], "paint": "highGood"}]}}],
          "layout": [{"views": ["positions"], "height": 380}]},
         "data": {"positions": "h-51c7"}}
        """;

    // The table behind the handle: twenty-four positions, each value worked out from the position's number.
    private static readonly Snapshot Positions = Build();

    private static Snapshot Build()
    {
        string[] desks = ["Rates", "FX", "Credit"];
        string[] traders = ["Ann", "Bob", "Cho", "Dan", "Eve", "Fay", "Gus", "Hal"];
        var builder = new SnapshotColumnsBuilder();
        var (desk, trader, status) = (builder.Text("desk"), builder.Text("trader"), builder.Text("status"));
        var (exposure, limit, pnl) = (builder.Decimal("exposure"), builder.Decimal("limit"), builder.Decimal("pnl"));
        for (var i = 0; i < 24; i++)
        {
            desk.Append(desks[i % 3]);
            trader.Append(traders[i % 8]);
            status.Append(i % 7 == 2 ? "Unconfirmed" : "Confirmed");
            exposure.Append(((i * 37 % 24) + 1) * 40_000);
            limit.Append(600_000 + (i % 3 * 100_000));
            pnl.Append((i * 7_919 % 90_001) - 40_000);
        }
        return builder.Build();
    }

    /// <summary>What the tool answers the model: the Board said in words, each look with how many rows it falls on; or one
    /// sentence naming the path and the reason.</summary>
    public static BoardSpecAnswer Answer(string call) => BoardSpec.Answer(call, handle => handle == "h-51c7" ? Positions : null);
}
