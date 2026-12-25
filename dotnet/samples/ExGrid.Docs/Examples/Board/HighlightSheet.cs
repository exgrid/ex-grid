namespace ExGrid.Docs.Examples.Board;

using ExBoard;

/// <summary>A <c>draw_board</c> call whose sheet says what stands out by value: looks by a Formula, which follow what the user types,
/// and a bar for each number.</summary>
public static class HighlightSheet
{
    public const string Call = """
        {"board": {"version": 1, "title": "Limits to work in", "inputs": {},
          "views": [{"id": "limits", "title": "Limits", "sheet": {"sheets": [{"name": "Limits",
            "cells": {
              "A1": [["Desk", "Trader", "Limit", "Exposure", "Room", "P&L"],
                ["Rates", "Ann", 600000, 640000, null, -18000], ["Rates", "Bob", 600000, 320000, null, 42000],
                ["FX", "Cho", 700000, 660000, null, 12500], ["FX", "Dan", 700000, 280000, null, -31000],
                ["Credit", "Eve", 800000, 830000, null, 27000], ["Credit", "Fay", 800000, 510000, null, 5000], ["Total"]],
              "E2:E8": "=C2-D2", "C8:D8": "=SUM(C2:C7)", "F8": "=SUM(F2:F7)"},
            "formats": [{"range": "A1:F1", "bold": true, "borders": {"bottom": "thin"}}, {"range": "C2:F8", "number": "#,##0"},
              {"range": "A8:F8", "bold": true, "borders": {"top": "thin"}}],
            "highlight": [
              {"range": "A2:E7", "when": "=$E2<0", "look": "bad"},
              {"range": "A2:E7", "when": "=$E2<$C2*10%", "look": "warning"},
              {"range": "F2:F7", "paint": "bar"}],
            "widths": {"F": 18}, "frozen": {"rows": 1}}]}}],
          "layout": [{"views": ["limits"], "height": 320}]},
         "data": {}}
        """;

    /// <summary>What the tool answers the model: the Board said in words, each look with how many cells it falls on; or one
    /// sentence naming the path and the reason.</summary>
    public static BoardSpecAnswer Answer(string call) => BoardSpec.Answer(call, _ => null);
}
