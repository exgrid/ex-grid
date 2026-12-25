namespace ExGrid.Docs.Examples.Board;

using System.Globalization;
using ExBoard;
using ExGrid.Data;

/// <summary>A <c>draw_board</c> call whose chart names a pivot of the Board: the pivot's own figures, drawn, whatever the
/// user makes of the pivot.</summary>
public static class PivotChartBoard
{
    public const string Call = """
        {"board": {"version": 1, "title": "P&L by month and desk",
          "inputs": {"trades": {"columns": [
            {"name": "tradeId", "type": "text"}, {"name": "month", "type": "text"}, {"name": "desk", "type": "text"}, {"name": "trader", "type": "text"},
            {"name": "pnl", "type": "decimal"}]}},
          "views": [
            {"id": "byMonth", "title": "P&L by month and desk", "pivot": {"data": "trades", "layout": {"version": 1,
              "rows": [{"field": "month"}], "columns": [{"field": "desk"}],
              "values": [{"field": "pnl", "caption": "Sum of P&L", "aggregation": "sum", "numberFormat": "#,##0"}]}}},
            {"id": "chart", "title": "The same, drawn", "chart": {"pivot": "byMonth", "stack": true}},
            {"id": "byTrader", "title": "Traders", "grid": {"data": "trades",
              "columns": [{"column": "trader", "header": "Trader"}, {"column": "tradeId", "header": "Trades", "aggregation": "count"},
                          {"column": "pnl", "header": "P&L", "format": "#,##0", "aggregation": "sum"}],
              "groupBy": ["trader"]}}],
          "layout": [{"views": ["byMonth", "chart"], "widths": [6, 5], "height": 280}, {"views": ["byTrader"], "height": 240}],
          "links": [{"from": "byTrader", "to": ["byMonth"], "on": ["trader"]}]},
         "data": {"trades": "h-8d30"}}
        """;

    // The table behind the handle: ninety trades of three desks over four months, each value worked out from the trade's number.
    private static readonly Snapshot Trades = Build();

    private static Snapshot Build()
    {
        string[] months = ["2026-09", "2026-10", "2026-11", "2026-12"];
        string[] desks = ["Rates", "FX", "Credit"];
        string[] traders = ["Ann", "Cho", "Eve", "Bob", "Dan", "Fay"];
        var builder = new SnapshotColumnsBuilder();
        var (id, month, desk, trader) = (builder.Text("tradeId"), builder.Text("month"), builder.Text("desk"), builder.Text("trader"));
        var pnl = builder.Decimal("pnl");
        for (var i = 0; i < 90; i++)
        {
            id.Append(string.Create(CultureInfo.InvariantCulture, $"T-{1001 + i}"));
            month.Append(months[i * 7 % 4]);
            desk.Append(desks[i % 3]);
            trader.Append(traders[(i % 3) + (i * 5 % 7 % 2 * 3)]);
            pnl.Append((i * 7_919 % 90_001) - 30_000);
        }
        return builder.Build();
    }

    /// <summary>What the tool answers the model: the Board said in words, the pivot's figures and of which pivot the chart is;
    /// or one sentence naming the path and the reason.</summary>
    public static BoardSpecAnswer Answer(string call) => BoardSpec.Answer(call, handle => handle == "h-8d30" ? Trades : null);
}
