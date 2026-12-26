namespace ExGrid.Docs.Examples.Board;

using System.Text.Json;
using ExBoard;
using ExGrid.Data;

/// <summary>A <c>draw_board</c> call whose Board holds a sheet: this year read from the data by Excel's formulas, and next
/// year from growth rates the user types over.</summary>
public static class SheetBoard
{
    public const string Call = """
        {"board": {"version": 1, "title": "Next year's plan",
          "inputs": {"results": {"columns": [
            {"name": "desk", "type": "text"}, {"name": "quarter", "type": "text"}, {"name": "pnl", "type": "decimal"}, {"name": "cost", "type": "decimal"}]}},
          "views": [
            {"id": "byDesk", "title": "This year", "pivot": {"data": "results", "layout": {"version": 1, "rows": [{"field": "desk"}, {"field": "quarter"}],
              "values": [{"field": "pnl", "caption": "P&L", "aggregation": "sum", "numberFormat": "#,##0"}]}}},
            {"id": "plan", "title": "Next year, by desk", "sheet": {"data": ["results"], "sheets": [{"name": "Plan",
              "cells": {
                "A1": [["Desk", "P&L", "Cost", "Growth", "Next year"], ["Rates", null, null, 0.05], ["FX", null, null, 0.12], ["Credit", null, null, -0.03], ["Total"]],
                "B2:B4": "=SUMIFS(results[pnl],results[desk],$A2)",
                "C2:C4": "=SUMIFS(results[cost],results[desk],$A2)",
                "E2:E4": "=B2*(1+D2)-C2",
                "B5:C5": "=SUM(B2:B4)",
                "D5": "=(E5+C5)/B5-1",
                "E5": "=SUM(E2:E4)"},
              "formats": [
                {"range": "A1:E1", "bold": true, "borders": {"bottom": "thin"}}, {"range": "B1:E1", "align": "right"},
                {"range": "B2:E5", "number": "#,##0;[Red]-#,##0"}, {"range": "D2:D5", "number": "0.0%"}, {"range": "D2:D4", "fill": "#FFF3C4", "colour": "#1F2937"},
                {"range": "A5:E5", "bold": true, "borders": {"top": "thin"}}],
              "frozen": {"rows": 1}}]}}],
          "layout": [{"views": ["byDesk", "plan"], "widths": [4, 9], "height": 300}],
          "links": [{"from": "byDesk", "to": ["plan"], "on": ["quarter"]}]},
         "data": {"results": "h-2b90"}}
        """;

    // The table behind the handle: a year of three desks by quarter, in thousands here and in whole units in the table.
    private static readonly Snapshot Results = Build();

    private static Snapshot Build()
    {
        (string Desk, int[] Pnl, int Cost)[] desks =
        [
            ("Rates", [985, 1085, 1245, 855], 640),
            ("FX", [445, 395, 475, 145], 300),
            ("Credit", [255, 285, 170, 455], 190),
        ];
        var builder = new SnapshotColumnsBuilder();
        var (desk, quarter, pnl, cost) = (builder.Text("desk"), builder.Text("quarter"), builder.Decimal("pnl"), builder.Decimal("cost"));
        foreach (var one in desks)
        {
            for (var q = 0; q < 4; q++)
            {
                desk.Append(one.Desk);
                quarter.Append($"Q{q + 1}");
                pnl.Append(one.Pnl[q] * 1_000m);
                cost.Append(one.Cost * 1_000m);
            }
        }
        return builder.Build();
    }

    /// <summary>What the tool answers the model: the Board said in words, then its key figures, a sheet's formulas each with
    /// what it comes to; or one sentence naming the path and the reason.</summary>
    /// <param name="call">The call the model made.</param>
    /// <param name="diff">What the user has changed on the Board drawn, or null.</param>
    /// <param name="drawn">The Board drawn, or null.</param>
    public static BoardSpecAnswer Answer(string call, BoardDiff? diff = null, BoardReading? drawn = null) =>
        BoardSpec.Answer(call, handle => handle == "h-2b90" ? Results : null, new BoardAnswerOptions { Diff = diff, Drawn = drawn });

    /// <summary>What the <c>read_sheet</c> tool answers the model about <paramref name="cells"/>, such as <c>plan!E3</c>, on
    /// the Board drawn as the user has it.</summary>
    /// <param name="cells">The view and the cells of it.</param>
    /// <param name="drawn">The Board drawn.</param>
    /// <param name="diff">What the user has changed on it.</param>
    public static string Read(string cells, BoardReading drawn, BoardDiff diff) => BoardSpec.ReadSheet(
        JsonSerializer.Serialize(new { cells }), BoundBoard.Bind(drawn, new Dictionary<string, Snapshot> { ["results"] = Results }, null, diff, null)).Text;
}
