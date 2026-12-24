namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>A day's P&amp;L with what each desk says of it: a tall title, an outline by indent, and text wrapped in its column.</summary>
public static class DeskCommentary
{
    /// <summary>The commentary, as a Sheet Document. It records which cells wrap, and no height for the rows that grew to them.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0].Name;
        string[][] rows =
        [
            ["Desk commentary, 23 December 2026"],
            ["Desk", "P&L", "What happened"],
            ["Rates", "=SUM(B4:B5)", "Quiet into the holiday; the curve steepened late in the afternoon."],
            ["EUR swaps", "418200", "Long the ten-year point. Repriced twice at the close: the broker sent the 23 December curve again at 17:40, and ours is the later one."],
            ["USD swaps", "-96500", "Hedge rolled to March."],
            ["Credit", "=SUM(B7:B8)", "Two names moved it:\nHarbour Bank, new five-year issue\nNorthline, spread 12 tighter"],
            ["Financials", "152750"],
            ["Industrials", "61300", "Flat."],
            ["Total", "=B3+B6"],
        ];
        for (var r = 0; r < rows.Length; r++)
            for (var c = 0; c < rows[r].Length; c++)
                workbook.Do(sheet, SheetEdit.Enter(new CellAddress(r, c), rows[r][c]));

        void Format(string ranges, CellFormatChange change) =>
            workbook.Do(sheet, SheetEdit.SetCellFormat([.. ranges.Split(' ').Select(CellRange.Parse)], change));

        workbook.Do(sheet, SheetEdit.SetColumnWidth(CellRange.Parse("A:A"), 18));
        workbook.Do(sheet, SheetEdit.SetColumnWidth(CellRange.Parse("B:B"), 12));
        workbook.Do(sheet, SheetEdit.SetColumnWidth(CellRange.Parse("C:C"), 42));
        workbook.Do(sheet, SheetEdit.SetNumberFormat(CellRange.Parse("B3:B9"), NumberFormat.Parse("#,##0;[Red](#,##0)")));

        // The title's row is 36 points tall, set by hand, and its text stands in the middle of it.
        workbook.Do(sheet, SheetEdit.SetRowHeight(CellRange.Parse("1:1"), 36));
        Format("A1", new CellFormatChange { Bold = true, VerticalAlignment = VerticalAlignment.Center });
        Format("A2:C2 A3:B3 A6:B6 A9:B9", new CellFormatChange { Bold = true });

        // The text wraps, and what stands beside them is read from the top. No height is set: each row is as tall as its text.
        Format("C:C", new CellFormatChange { Wrap = true });
        Format("A3:C9", new CellFormatChange { VerticalAlignment = VerticalAlignment.Top });
        Format("A4:A5 A7:A8", new CellFormatChange { Indent = 2 });
        return workbook.ToDocument(sheet);
    }
}
