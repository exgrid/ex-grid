namespace ExGrid.Docs.Examples.Board;

using ExBoard;
using ExGrid.Data;

/// <summary>A <c>draw_board</c> call whose Board answers with figures: a total beside its budget and the quarter before, a
/// margin, and a cost, whose rise is a loss.</summary>
public static class FigureBoard
{
    public const string Call = """
        {"board": {"version": 1, "title": "Fourth quarter",
          "inputs": {"results": {"columns": [
            {"name": "desk", "type": "text"}, {"name": "month", "type": "date"}, {"name": "pnl", "type": "decimal"},
            {"name": "budget", "type": "decimal"}, {"name": "revenue", "type": "decimal"}, {"name": "cost", "type": "decimal"}]}},
          "views": [
            {"id": "pnl", "title": "P&L", "figure": {"data": "results", "column": "pnl", "format": "#,##0", "tone": "sign",
              "where": {"month": {"from": "2026-10-01", "to": "2026-12-31"}},
              "compare": [{"label": "Budget", "column": "budget", "tone": "sign"},
                          {"label": "Q3", "where": {"month": {"from": "2026-07-01", "to": "2026-09-30"}}, "tone": "sign"}],
              "trend": {"by": "month", "every": "month", "where": {"month": null}}}},
            {"id": "margin", "title": "Margin", "figure": {"data": "results", "column": "pnl", "per": {"column": "revenue"}, "format": "0.0%",
              "where": {"month": {"from": "2026-10-01", "to": "2026-12-31"}},
              "compare": {"label": "Q3", "where": {"month": {"from": "2026-07-01", "to": "2026-09-30"}}, "tone": "sign"},
              "trend": {"by": "month", "every": "month", "where": {"month": null}}}},
            {"id": "cost", "title": "Cost", "figure": {"data": "results", "column": "cost", "format": "#,##0",
              "where": {"month": {"from": "2026-10-01", "to": "2026-12-31"}},
              "compare": {"label": "Q3", "where": {"month": {"from": "2026-07-01", "to": "2026-09-30"}}, "tone": "reversed"}}},
            {"id": "byDesk", "title": "The year by desk", "pivot": {"data": "results", "layout": {"version": 1, "rows": [{"field": "desk"}],
              "values": [{"field": "pnl", "caption": "P&L", "aggregation": "sum", "numberFormat": "#,##0"},
                         {"field": "budget", "caption": "Budgeted", "aggregation": "sum", "numberFormat": "#,##0"},
                         {"field": "cost", "caption": "Costs", "aggregation": "sum", "numberFormat": "#,##0"}]}}}],
          "layout": [{"views": ["pnl", "margin", "cost"]}, {"views": ["byDesk"], "height": 200}],
          "links": [{"from": "byDesk", "to": ["pnl", "margin", "cost"], "on": ["desk"]}]},
         "data": {"results": "h-5c21"}}
        """;

    // The table behind the handle: a year of three desks by month, in thousands here and in whole units in the table.
    private static readonly Snapshot Results = Build();

    private static Snapshot Build()
    {
        (string Desk, int[] Pnl, int Budget, int Cost)[] desks =
        [
            ("Rates", [310, 280, 395, 420, 365, 300, 410, 455, 380, 240, 325, 290], 360, 210),
            ("FX", [150, 175, 120, 90, 140, 165, 185, 130, 160, 95, -60, 110], 140, 95),
            ("Credit", [90, 60, 105, 130, 85, 70, -45, 95, 120, 140, 155, 160], 90, 60),
        ];
        var builder = new SnapshotColumnsBuilder();
        var (desk, month) = (builder.Text("desk"), builder.Date("month"));
        var (pnl, budget, revenue, cost) = (builder.Decimal("pnl"), builder.Decimal("budget"), builder.Decimal("revenue"), builder.Decimal("cost"));
        foreach (var one in desks)
        {
            for (var m = 0; m < 12; m++)
            {
                // Costs creep up a little each month.
                var spent = one.Cost + (m * 3);
                desk.Append(one.Desk);
                month.Append(new DateOnly(2026, m + 1, 1));
                pnl.Append(one.Pnl[m] * 1_000m);
                budget.Append(one.Budget * 1_000m);
                revenue.Append((one.Pnl[m] + spent) * 1_000m);
                cost.Append(spent * 1_000m);
            }
        }
        return builder.Build();
    }

    /// <summary>What the tool answers the model: the Board said in words, then its key figures as the views show them; or
    /// one sentence naming the path and the reason.</summary>
    public static BoardSpecAnswer Answer(string call) => BoardSpec.Answer(call, handle => handle == "h-5c21" ? Results : null);
}
