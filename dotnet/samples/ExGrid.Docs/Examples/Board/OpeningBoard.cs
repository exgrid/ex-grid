namespace ExGrid.Docs.Examples.Board;

using ExBoard;
using ExGrid.Data;

/// <summary>A Board whose bars open into what is under them, and whose table follows (ADR-0937).</summary>
public static class OpeningBoard
{
    public static readonly BoardReading Board = BoardSpec.Read("""
        {"version": 1, "title": "Whose P&L it is",
         "inputs": {"results": {"columns": [{"name": "region", "type": "text"}, {"name": "desk", "type": "text"},
                                            {"name": "trader", "type": "text"}, {"name": "pnl", "type": "decimal"}]}},
         "views": [
           {"id": "byRegion", "title": "P&L, USD millions", "chart": {"version": 1, "axis": {"values": "labels", "drill": ["desk", "trader"]},
             "series": [{"id": "pnl", "name": "P&L", "kind": "amount", "data": "results", "x": "region", "y": "pnl", "format": "0.0"}]}},
           {"id": "rows", "title": "Traders", "grid": {"data": "results", "columns": [
             {"column": "region", "header": "Region", "width": 90}, {"column": "desk", "header": "Desk", "width": 110},
             {"column": "trader", "header": "Trader", "width": 90}, {"column": "pnl", "header": "P&L", "format": "0.0;(0.0)", "width": 70}]}}],
         "layout": [{"views": ["byRegion", "rows"], "widths": [3, 2], "height": 360}],
         "links": [{"from": "byRegion", "to": ["rows"], "on": ["region", "desk", "trader"]}]}
        """);

    /// <summary>The JSON a query returned: a row a trader. The chart adds them up, and no table of regions is asked for.</summary>
    private const string Rows = """
        [{"region": "Americas", "desk": "Rates", "trader": "Alvarez", "pnl": 8.4}, {"region": "Americas", "desk": "Rates", "trader": "Brandt", "pnl": -2.1},
         {"region": "Americas", "desk": "Rates", "trader": "Chen", "pnl": 5.6}, {"region": "Americas", "desk": "Credit", "trader": "Dubois", "pnl": 7.2},
         {"region": "Americas", "desk": "Credit", "trader": "Evans", "pnl": 3.9}, {"region": "Americas", "desk": "Equities", "trader": "Flores", "pnl": -4.8},
         {"region": "Americas", "desk": "Equities", "trader": "Garcia", "pnl": 1.7}, {"region": "Americas", "desk": "FX", "trader": "Hall", "pnl": 2.5},
         {"region": "EMEA", "desk": "Rates", "trader": "Ivanov", "pnl": 4.1}, {"region": "EMEA", "desk": "Rates", "trader": "Jensen", "pnl": 3.3},
         {"region": "EMEA", "desk": "Credit", "trader": "Keller", "pnl": -1.4}, {"region": "EMEA", "desk": "Credit", "trader": "Laurent", "pnl": 2.2},
         {"region": "EMEA", "desk": "Commodities", "trader": "Moretti", "pnl": 6.7}, {"region": "EMEA", "desk": "Commodities", "trader": "Novak", "pnl": -0.9},
         {"region": "Asia", "desk": "FX", "trader": "Okada", "pnl": 5.2}, {"region": "Asia", "desk": "FX", "trader": "Park", "pnl": 1.1},
         {"region": "Asia", "desk": "Equities", "trader": "Rao", "pnl": 3.4}, {"region": "Asia", "desk": "Equities", "trader": "Sato", "pnl": -2.6}]
        """;

    public static readonly IReadOnlyDictionary<string, Snapshot> Data = Board.Inputs.ToDictionary(i => i.Name, i => i.FromJson(Rows));
}
