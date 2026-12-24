namespace ExGrid.Docs.Examples.Board;

using System.Globalization;
using ExBoard;
using ExGrid.Data;

/// <summary>A <c>draw_board</c> call whose grid opens on the rows its <c>where</c> keeps, written as the figure above it writes the
/// same.</summary>
public static class WhereBoard
{
    public const string Call = """
        {"board": {"version": 1, "title": "December, Rates and FX",
          "inputs": {"trades": {"columns": [
            {"name": "tradeId", "type": "text"}, {"name": "day", "type": "date"}, {"name": "desk", "type": "text"}, {"name": "pnl", "type": "decimal"}]}},
          "views": [
            {"id": "pnl", "title": "P&L of December", "figure": {"data": "trades", "column": "pnl", "format": "#,##0.00", "tone": "sign",
              "where": {"day": {"from": "2026-12-01", "to": "2026-12-31"}, "desk": ["Rates", "FX"]}}},
            {"id": "blotter", "title": "Its trades", "grid": {"data": "trades",
              "columns": [{"column": "tradeId", "header": "Trade"}, {"column": "day", "header": "Day"}, {"column": "desk", "header": "Desk"},
                          {"column": "pnl", "header": "P&L", "format": "#,##0.00", "tone": "sign"}],
              "where": {"day": {"from": "2026-12-01", "to": "2026-12-31"}, "desk": ["Rates", "FX"]},
              "sorts": [{"column": "day", "direction": "Ascending"}]}}],
          "layout": [{"views": ["pnl"], "height": 110}, {"views": ["blotter"], "height": 300}]},
         "data": {"trades": "h-12c4"}}
        """;

    // The table behind the handle: sixty trades of three desks, one every second day from 1 October.
    private static readonly Snapshot Trades = Build();

    private static Snapshot Build()
    {
        string[] desks = ["Rates", "FX", "Credit"];
        var builder = new SnapshotColumnsBuilder();
        var (id, day, desk, pnl) = (builder.Text("tradeId"), builder.Date("day"), builder.Text("desk"), builder.Decimal("pnl"));
        for (var i = 0; i < 60; i++)
        {
            id.Append(string.Create(CultureInfo.InvariantCulture, $"T-{2001 + i}"));
            day.Append(new DateTime(2026, 10, 1).AddDays(i * 2));
            desk.Append(desks[i % 3]);
            pnl.Append((i * 7_919 % 90_001) - 42_000 + 0.25m);
        }
        return builder.Build();
    }

    /// <summary>What the tool answers the model: the Board said in words, what the grid opens filtered on among them, then its key
    /// figures; or one sentence naming the path and the reason.</summary>
    public static BoardSpecAnswer Answer(string call) => BoardSpec.Answer(call, handle => handle == "h-12c4" ? Trades : null);
}
