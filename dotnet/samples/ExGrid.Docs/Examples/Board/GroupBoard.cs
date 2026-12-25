namespace ExGrid.Docs.Examples.Board;

using System.Globalization;
using ExBoard;
using ExGrid.Data;

/// <summary>A <c>draw_board</c> call whose grid gathers its trades by desk and trader, each group and the grand total with
/// its figures; a selected group narrows a pivot, and the selected trades are handed on.</summary>
public static class GroupBoard
{
    public const string Call = """
        {"board": {"version": 1, "title": "Trades of the week",
          "inputs": {"trades": {"columns": [
            {"name": "tradeId", "type": "text"}, {"name": "desk", "type": "text"}, {"name": "trader", "type": "text"}, {"name": "product", "type": "text"},
            {"name": "pnl", "type": "decimal"}, {"name": "days", "type": "integer"}]}},
          "views": [
            {"id": "byDesk", "title": "Trades by desk and trader", "grid": {"data": "trades",
              "columns": [{"column": "desk", "header": "Desk"}, {"column": "trader", "header": "Trader"},
                          {"column": "tradeId", "header": "Trades", "aggregation": "count"},
                          {"column": "pnl", "header": "P&L", "format": "#,##0.00", "tone": "sign", "aggregation": "sum"},
                          {"column": "days", "header": "Days", "format": "0.0", "aggregation": "average"}],
              "groupBy": ["desk", "trader"], "openLevels": 1,
              "sorts": [{"column": "pnl", "direction": "Descending"}]}},
            {"id": "byProduct", "title": "P&L by product, of the rows selected", "pivot": {"data": "trades", "layout": {"version": 1,
              "rows": [{"field": "product"}], "values": [{"field": "pnl", "caption": "Sum of P&L", "aggregation": "sum", "numberFormat": "#,##0.00"}]}}}],
          "layout": [{"views": ["byDesk"], "height": 300}, {"views": ["byProduct"], "height": 180}],
          "links": [{"from": "byDesk", "to": ["byProduct"], "on": ["desk", "trader"]}],
          "outputs": {"review": {"from": "byDesk", "on": ["tradeId"], "confirm": "Send to review"}}},
         "data": {"trades": "h-8d30"}}
        """;

    // The table behind the handle: forty-eight trades of three desks, each value worked out from the trade's number.
    private static readonly Snapshot Trades = Build();

    private static Snapshot Build()
    {
        string[] desks = ["Rates", "FX", "Credit"];
        string[] traders = ["Ann", "Cho", "Eve", "Bob", "Dan", "Fay"];
        string[] products = ["Swap", "Bond", "Future", "Option"];
        var builder = new SnapshotColumnsBuilder();
        var (id, desk, trader, product) = (builder.Text("tradeId"), builder.Text("desk"), builder.Text("trader"), builder.Text("product"));
        var (pnl, days) = (builder.Decimal("pnl"), builder.Integer("days"));
        for (var i = 0; i < 48; i++)
        {
            id.Append(string.Create(CultureInfo.InvariantCulture, $"T-{1001 + i}"));
            desk.Append(desks[i % 3]);
            trader.Append(traders[(i % 3) + (i * 5 % 7 % 2 * 3)]);
            product.Append(products[i * 11 % 13 % 4]);
            pnl.Append((i * 7_919 % 90_001) - 42_000 + 0.25m);
            days.Append(1 + (i * 7 % 30));
        }
        return builder.Build();
    }

    /// <summary>What the tool answers the model: the Board said in words, then its key figures, those of the desks and of the
    /// total among them; or one sentence naming the path and the reason.</summary>
    public static BoardSpecAnswer Answer(string call) => BoardSpec.Answer(call, handle => handle == "h-8d30" ? Trades : null);
}
