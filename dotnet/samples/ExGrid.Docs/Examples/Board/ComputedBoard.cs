namespace ExGrid.Docs.Examples.Board;

using ExBoard;
using ExGrid.Data;

/// <summary>A <c>draw_board</c> call whose input computes two columns its table does not hold: a variance against budget, and a
/// margin.</summary>
public static class ComputedBoard
{
    public const string Call = """
        {"board": {"version": 1, "title": "Third quarter against budget",
          "inputs": {"results": {
            "columns": [{"name": "desk", "type": "text"}, {"name": "month", "type": "date"}, {"name": "pnl", "type": "decimal"},
                        {"name": "budget", "type": "decimal"}, {"name": "revenue", "type": "decimal"}],
            "computed": [{"name": "variance", "formula": "=[@pnl]-[@budget]"},
                         {"name": "margin", "formula": "=[@pnl]/[@revenue]"}]}},
          "views": [
            {"id": "total", "title": "Against budget", "figure": {"data": "results", "column": "variance", "format": "#,##0", "tone": "sign",
              "trend": {"by": "month", "every": "month"}}},
            {"id": "margin", "title": "Margin", "figure": {"data": "results", "column": "pnl", "per": {"column": "revenue"}, "format": "0.0%",
              "compare": {"label": "Best month", "column": "margin", "aggregation": "max"}}},
            {"id": "rows", "title": "By desk and month", "grid": {"data": "results", "groupBy": ["desk"], "openLevels": 1, "columns": [
              {"column": "desk", "header": "Desk"}, {"column": "month", "header": "Month", "format": "mmm yyyy"},
              {"column": "pnl", "header": "P&L", "format": "#,##0", "aggregation": "sum"},
              {"column": "revenue", "header": "Revenue", "format": "#,##0", "aggregation": "sum"},
              {"column": "variance", "header": "Variance", "format": "#,##0", "tone": "sign", "aggregation": "sum"},
              {"column": "margin", "header": "Margin", "format": "0.0%", "aggregation": "ratioOfSums"}]}},
            {"id": "byDesk", "title": "By desk", "pivot": {"data": "results", "layout": {"version": 1, "rows": [{"field": "desk"}],
              "values": [{"field": "variance", "caption": "Total variance", "aggregation": "sum", "numberFormat": "#,##0"},
                         {"field": "margin", "caption": "Best margin", "aggregation": "max", "numberFormat": "0.0%"}]}}},
            {"id": "months", "title": "Variance by month", "chart": {"version": 1, "axis": {"values": "dates"},
              "series": [{"id": "variance", "name": "Variance", "kind": "observation", "data": "results", "x": "month", "y": "variance", "label": "desk"}]}}],
          "layout": [{"views": ["total", "margin"]}, {"views": ["rows"], "height": 420}, {"views": ["byDesk", "months"], "height": 280}],
          "links": [{"from": "byDesk", "to": ["total", "margin", "rows", "months"], "on": ["desk"]}]},
         "data": {"results": "h-2b70"}}
        """;

    // The table behind the handle: a quarter of three desks by month. Credit agreed its budget in August, and FX booked no
    // revenue then, so one row has no variance and one no margin.
    private static readonly Snapshot Results = Build();

    private static Snapshot Build()
    {
        (string Desk, int Month, decimal Pnl, decimal? Budget, decimal Revenue)[] rows =
        [
            ("Rates", 7, 512_340.25m, 400_000m, 1_480_000m),
            ("FX", 7, -84_120.50m, 100_000m, 620_500m),
            ("Credit", 7, 121_900.00m, null, 410_000m),
            ("Rates", 8, 738_000.75m, 400_000m, 1_905_000m),
            ("FX", 8, -236_000.00m, 100_000m, 0m),
            ("Credit", 8, 330_450.10m, 150_000m, 760_000m),
            ("Rates", 9, 295_500.50m, 400_000m, 1_120_000m),
            ("FX", 9, 164_250.00m, 100_000m, 540_000m),
            ("Credit", 9, 88_200.00m, 150_000m, 395_000m),
        ];
        var builder = new SnapshotColumnsBuilder();
        var (desk, month) = (builder.Text("desk"), builder.Date("month"));
        var (pnl, budget, revenue) = (builder.Decimal("pnl"), builder.Decimal("budget"), builder.Decimal("revenue"));
        foreach (var row in rows)
        {
            desk.Append(row.Desk);
            month.Append(new DateOnly(2026, row.Month, 1));
            pnl.Append(row.Pnl);
            budget.Append(row.Budget);
            revenue.Append(row.Revenue);
        }
        return builder.Build();
    }

    /// <summary>What the tool answers the model: the Board said in words, with what it computes and the rows with no answer,
    /// then its key figures; or one sentence naming the path and the reason.</summary>
    public static BoardSpecAnswer Answer(string call) => BoardSpec.Answer(call, handle => handle == "h-2b70" ? Results : null);
}
