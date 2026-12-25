namespace ExGrid.Docs.Examples.Board;

using ExBoard;
using ExGrid.Data;
using ExSheet.Xlsx;

/// <summary>A <c>draw_board</c> call whose sheet is written as an Excel file and drawn nowhere: what an endpoint, a scheduled job or
/// a chat that takes files does with it.</summary>
public static class FileBoard
{
    public const string Call = """
        {"board": {"version": 1, "title": "Next year by desk",
          "inputs": {"results": {"columns": [
            {"name": "desk", "type": "text"}, {"name": "day", "type": "date"}, {"name": "pnl", "type": "decimal"}]}},
          "views": [{"id": "plan", "title": "Next year", "sheet": {"data": ["results"], "sheets": [{"name": "Plan",
            "cells": {
              "A1": [["Desk", "P&L this year", "Growth", "Next year"], ["Rates"], ["FX"], ["Credit"], ["Total"]],
              "B2:B4": "=SUMIFS(results[pnl],results[desk],A2)", "C2:C4": 0.05, "D2:D4": "=B2*(1+C2)",
              "B5": "=SUM(B2:B4)", "D5": "=SUM(D2:D4)", "A7": "Made on", "B7": "=TODAY()"},
            "formats": [
              {"range": "A1:D1", "bold": true, "borders": {"bottom": "thin"}}, {"range": "B1:D1", "align": "right"},
              {"range": "B2:B5", "number": "#,##0"}, {"range": "D2:D5", "number": "#,##0"},
              {"range": "C2:C4", "number": "0.0%", "fill": "#FFF3C4"}, {"range": "A5:D5", "bold": true},
              {"range": "B7", "number": "yyyy-mm-dd"}]}]}}],
          "layout": [{"views": ["plan"]}]},
         "data": {"results": "h-12c4"}}
        """;

    // The table behind the handle: sixty days of three desks.
    private static readonly Snapshot Results = Build();

    private static Snapshot Build()
    {
        string[] desks = ["Rates", "FX", "Credit"];
        var builder = new SnapshotColumnsBuilder();
        var (desk, day, pnl) = (builder.Text("desk"), builder.Date("day"), builder.Decimal("pnl"));
        for (var i = 0; i < 180; i++)
        {
            desk.Append(desks[i % 3]);
            day.Append(new DateTime(2026, 10, 1).AddDays(i / 3));
            pnl.Append((i * 7_919 % 90_001) - 30_000 + 0.25m);
        }
        return builder.Build();
    }

    /// <summary>What the tool answers the model: the key figures of the sheet it wrote, or one sentence naming the path and the
    /// reason.</summary>
    public static BoardSpecAnswer Answer(string call) => BoardSpec.Answer(call, handle => handle == "h-12c4" ? Results : null);

    /// <summary>Writes the first sheet of the Board to <paramref name="stream"/>, a response's body or a file. No component and no
    /// browser is needed.</summary>
    /// <exception cref="XlsxSaveException">The file cannot hold something, named by its cell. Nothing is written.</exception>
    public static async Task WriteAsync(BoundBoard bound, DateTime now, Stream stream, CancellationToken cancellationToken = default)
    {
        var sheet = bound.Views.OfType<BoundSheetView>().First();
        await XlsxWorkbookWriter.WriteAsync(sheet.ToWorkbook(now), stream, new XlsxSaveOptions
        {
            // The rows a sheet reads hold a date as a number: this writes it as a date.
            LinkedTableFormat = sheet.LinkedTableFormat,
        }, cancellationToken);
    }
}
