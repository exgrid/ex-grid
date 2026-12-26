namespace ExGrid.Docs.Examples.Board;

using ExBoard;
using ExGrid.Data;

/// <summary>A Board whose two charts are read and narrowed together (ADR-0932).</summary>
public static class SyncedBoard
{
    public static readonly BoardReading Board = BoardSpec.Read("""
        {"version": 1, "title": "The desk and the market",
         "inputs": {"days": {"columns": [{"name": "day", "type": "date"}, {"name": "pnl", "type": "decimal"}]},
                    "weeks": {"columns": [{"name": "week", "type": "date"}, {"name": "vol", "type": "decimal"}]}},
         "views": [
           {"id": "pnl", "title": "P&L a day, USD millions", "chart": {"version": 1,
             "axis": {"values": "dates", "format": "d mmm", "periods": ["2 weeks", "1 month", "all"], "shows": "1 month", "navigator": true},
             "series": [{"id": "pnl", "name": "P&L", "kind": "amount", "data": "days", "x": "day", "y": "pnl", "format": "0.0"}]}},
           {"id": "volatility", "title": "Implied volatility each Friday, %", "chart": {"version": 1, "axis": {"values": "dates", "format": "d mmm", "shows": "1 month"},
             "series": [{"id": "vol", "name": "Volatility", "kind": "level", "data": "weeks", "x": "week", "y": "vol", "format": "0.0", "fromZero": false, "marker": "circle"}]}}],
         "layout": [{"views": ["pnl", "volatility"], "widths": [3, 2], "height": 300}],
         "sync": [["pnl", "volatility"]]}
        """);

    private const string Days = """
        [{"day": "2026-10-26", "pnl": -1.1}, {"day": "2026-10-27", "pnl": 0.6}, {"day": "2026-10-28", "pnl": -0.5}, {"day": "2026-10-29", "pnl": 1.2},
         {"day": "2026-10-30", "pnl": 0.1}, {"day": "2026-11-02", "pnl": -1.0}, {"day": "2026-11-03", "pnl": 0.7}, {"day": "2026-11-04", "pnl": -0.4},
         {"day": "2026-11-05", "pnl": -2.3}, {"day": "2026-11-06", "pnl": -0.8}, {"day": "2026-11-09", "pnl": -3.8}, {"day": "2026-11-10", "pnl": -1.9},
         {"day": "2026-11-11", "pnl": -1.0}, {"day": "2026-11-12", "pnl": -1.0}, {"day": "2026-11-13", "pnl": -1.9}, {"day": "2026-11-16", "pnl": -1.2},
         {"day": "2026-11-17", "pnl": -0.6}, {"day": "2026-11-18", "pnl": -1.5}, {"day": "2026-11-19", "pnl": 1.2}, {"day": "2026-11-20", "pnl": -0.5},
         {"day": "2026-11-23", "pnl": -1.1}, {"day": "2026-11-24", "pnl": 1.0}, {"day": "2026-11-25", "pnl": -0.2}, {"day": "2026-11-26", "pnl": -1.1},
         {"day": "2026-11-27", "pnl": 0.6}, {"day": "2026-11-30", "pnl": -0.5}, {"day": "2026-12-01", "pnl": 1.2}, {"day": "2026-12-02", "pnl": 0.1},
         {"day": "2026-12-03", "pnl": -1.0}, {"day": "2026-12-04", "pnl": 0.7}, {"day": "2026-12-07", "pnl": -0.4}, {"day": "2026-12-08", "pnl": 1.3},
         {"day": "2026-12-09", "pnl": 0.2}, {"day": "2026-12-10", "pnl": -0.8}, {"day": "2026-12-11", "pnl": 0.8}, {"day": "2026-12-14", "pnl": -0.2},
         {"day": "2026-12-15", "pnl": 1.4}, {"day": "2026-12-16", "pnl": 0.4}, {"day": "2026-12-17", "pnl": -0.7}, {"day": "2026-12-18", "pnl": 1.0}]
        """;

    private const string Weeks = """
        [{"week": "2026-10-30", "vol": 15.1}, {"week": "2026-11-06", "vol": 25.7}, {"week": "2026-11-13", "vol": 23.4}, {"week": "2026-11-20", "vol": 18.8},
         {"week": "2026-11-27", "vol": 14.8}, {"week": "2026-12-04", "vol": 14.2}, {"week": "2026-12-11", "vol": 15.8}, {"week": "2026-12-18", "vol": 15.1}]
        """;

    public static readonly IReadOnlyDictionary<string, Snapshot> Data =
        Board.Inputs.ToDictionary(i => i.Name, i => i.FromJson(i.Name == "days" ? Days : Weeks));
}
