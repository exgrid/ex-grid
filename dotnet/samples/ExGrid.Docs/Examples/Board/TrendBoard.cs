namespace ExGrid.Docs.Examples.Board;

using ExBoard;
using ExGrid.Data;

/// <summary>A <c>draw_board</c> call whose grids draw a small line, or small columns, beside a number: a long table's by its
/// months, and a wide one's from its columns.</summary>
public static class TrendBoard
{
    public const string Call = """
        {"board": {"version": 1, "title": "How each one got there",
          "inputs": {
            "trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "trader", "type": "text"}, {"name": "day", "type": "date"},
              {"name": "pnl", "type": "decimal"}, {"name": "notional", "type": "decimal"}]},
            "flows": {"columns": [{"name": "client", "type": "text"}, {"name": "jan", "type": "decimal"}, {"name": "feb", "type": "decimal"},
              {"name": "mar", "type": "decimal"}, {"name": "apr", "type": "decimal"}, {"name": "may", "type": "decimal"}, {"name": "jun", "type": "decimal"}]}},
          "views": [
            {"id": "desks", "title": "Desks, 2026 by month", "grid": {"data": "trades", "groupBy": ["desk"],
              "columns": [{"column": "desk", "header": "Desk", "width": 140}, {"column": "trader", "header": "Trader"}, {"column": "day", "header": "Day", "format": "yyyy-mm-dd"},
                {"column": "pnl", "header": "P&L", "format": "#,##0", "aggregation": "sum", "trend": {"by": "day", "every": "month"}},
                {"column": "notional", "header": "Notional", "format": "#,##0", "aggregation": "sum", "trend": {"by": "day", "every": "month", "as": "columns"}}]}},
            {"id": "clients", "title": "Net flow by client, January to June", "grid": {"data": "flows",
              "columns": [{"column": "client", "header": "Client", "width": 140},
                {"column": "jun", "header": "June", "format": "#,##0", "trend": {"of": ["jan", "feb", "mar", "apr", "may", "jun"], "as": "columns"}}]}}],
          "layout": [{"views": ["desks"], "height": 260}, {"views": ["clients"], "height": 190}]},
         "data": {"trades": "h-7d20", "flows": "h-7d21"}}
        """;

    // The tables behind the handles: a trade a day, and a client's flow in six columns, one of them without its March.
    private static readonly Snapshot Trades = BuildTrades();
    private static readonly Snapshot Flows = BuildFlows();

    private static Snapshot BuildTrades()
    {
        string[] desks = ["Rates", "FX", "Credit"];
        string[] traders = ["Ann", "Bob", "Cho", "Dan", "Eve", "Fay"];
        var builder = new SnapshotColumnsBuilder();
        var (desk, trader, day) = (builder.Text("desk"), builder.Text("trader"), builder.Date("day"));
        var (pnl, notional) = (builder.Decimal("pnl"), builder.Decimal("notional"));
        for (var i = 0; i < 360; i++)
        {
            desk.Append(desks[i % 3]);
            trader.Append(traders[i % 6]);
            day.Append(new DateTime(2026, 1, 1).AddDays(i));
            var noise = (i * 7_919 % 20_001) - 10_000;
            // Rates climbs, FX falls, and Credit comes back from the middle of the year.
            pnl.Append(noise + (i % 3) switch { 0 => (i * 120) - 12_000, 1 => 26_000 - (i * 130), _ => (Math.Abs(i - 180) * 200) - 15_000 });
            notional.Append((1 + (i * 31 % 9)) * (100_000 + (i % 3 * i * 500)));
        }
        return builder.Build();
    }

    private static Snapshot BuildFlows()
    {
        string[] clients = ["Alder", "Birch", "Cedar", "Elm", "Fir"];
        decimal?[][] months = [[120, -80, 40, -60, 90], [150, -20, 60, -90, 70], [140, 30, null, -40, 20], [180, 60, -50, -30, -10], [210, 90, 30, 20, -40], [260, 130, 80, 45, -75]];
        string[] names = ["jan", "feb", "mar", "apr", "may", "jun"];
        var builder = new SnapshotColumnsBuilder();
        var client = builder.Text("client");
        var flows = names.Select(name => builder.Decimal(name)).ToArray();
        for (var i = 0; i < clients.Length; i++)
        {
            client.Append(clients[i]);
            for (var m = 0; m < flows.Length; m++)
            {
                if (months[m][i] is { } flow)
                    flows[m].Append(flow * 1_000);
                else
                    flows[m].AppendBlank();
            }
        }
        return builder.Build();
    }

    /// <summary>What the tool answers the model: the Board said in words, each trend with what it is of and at how many places; or
    /// one sentence naming the path and the reason.</summary>
    public static BoardSpecAnswer Answer(string call) => BoardSpec.Answer(call, handle => handle switch { "h-7d20" => Trades, "h-7d21" => Flows, _ => null });
}
