namespace ExGrid.Docs.Examples.Board;

using ExBoard;
using ExGrid.Data;

/// <summary>A Board whose pivot's slicers narrow its grid and its chart: the link narrows by the pivot's filters.</summary>
public static class SlicerBoard
{
    public static readonly BoardReading Board = BoardSpec.Read("""
        {"version": 1, "title": "P&L with slicers",
         "inputs": {"trades": {"columns": [
           {"name": "desk", "type": "text"}, {"name": "trader", "type": "text"},
           {"name": "day", "type": "date"}, {"name": "pnl", "type": "decimal"}]}},
         "views": [
           {"id": "byTrader", "title": "By trader", "pivot": {"data": "trades", "layout": {"version": 5,
             "rows": [{"field": "trader"}], "values": [{"field": "pnl", "aggregation": "sum", "numberFormat": "#,##0"}],
             "filters": [{"field": "desk", "slicer": "buttons"}, {"field": "day", "slicer": "months"}]}}},
           {"id": "blotter", "title": "Trades", "grid": {"data": "trades",
             "columns": [{"column": "day", "header": "Day", "width": 130}, {"column": "desk", "header": "Desk", "width": 80},
                         {"column": "trader", "header": "Trader", "width": 90}, {"column": "pnl", "header": "P&L", "format": "#,##0;(#,##0)", "width": 100}]}},
           {"id": "daily", "title": "P&L by day", "chart": {"version": 1, "axis": {"values": "dates"},
             "series": [{"id": "pnl", "name": "P&L", "kind": "observation", "data": "trades", "x": "day", "y": "pnl"}]}}],
         "layout": [{"views": ["byTrader", "blotter"], "widths": [1, 1], "height": 230}, {"views": ["daily"], "height": 260}],
         "links": [{"from": "byTrader", "to": ["blotter", "daily"], "on": ["desk", "day"], "by": "filters"}]}
        """);

    public static readonly IReadOnlyDictionary<string, Snapshot> Data = new Dictionary<string, Snapshot>
    {
        ["trades"] = Board.Input("trades")!.FromJson("""
            [{"desk": "Rates", "trader": "Chen", "day": "2026-05-08", "pnl": 32800},
             {"desk": "FX", "trader": "Brandt", "day": "2026-05-16", "pnl": 91700},
             {"desk": "Credit", "trader": "Dubois", "day": "2026-05-23", "pnl": 93700},
             {"desk": "Rates", "trader": "Aoki", "day": "2026-06-06", "pnl": -8300},
             {"desk": "FX", "trader": "Aoki", "day": "2026-06-14", "pnl": 19100},
             {"desk": "Credit", "trader": "Dubois", "day": "2026-06-21", "pnl": -42100},
             {"desk": "Rates", "trader": "Chen", "day": "2026-07-07", "pnl": -25200},
             {"desk": "FX", "trader": "Brandt", "day": "2026-07-15", "pnl": -4000},
             {"desk": "Credit", "trader": "Dubois", "day": "2026-07-22", "pnl": 41300},
             {"desk": "Rates", "trader": "Aoki", "day": "2026-08-08", "pnl": 147400},
             {"desk": "FX", "trader": "Aoki", "day": "2026-08-16", "pnl": 25700},
             {"desk": "Credit", "trader": "Dubois", "day": "2026-08-23", "pnl": 104100},
             {"desk": "Rates", "trader": "Chen", "day": "2026-09-06", "pnl": -47600},
             {"desk": "FX", "trader": "Brandt", "day": "2026-09-14", "pnl": 128000},
             {"desk": "Credit", "trader": "Dubois", "day": "2026-09-21", "pnl": 139600},
             {"desk": "Rates", "trader": "Aoki", "day": "2026-10-07", "pnl": 125600},
             {"desk": "FX", "trader": "Aoki", "day": "2026-10-15", "pnl": 99900},
             {"desk": "Credit", "trader": "Dubois", "day": "2026-10-22", "pnl": 142700}]
            """),
    };
}
