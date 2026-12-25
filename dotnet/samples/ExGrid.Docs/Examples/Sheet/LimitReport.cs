namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>The day's use of each desk's limits, as a report is laid out: a title over the whole table, a heading over each
/// pair of columns, each desk's name beside its books, and a note under it all.</summary>
public static class LimitReport
{
    /// <summary>The report, as a Sheet Document.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0].Name;
        string[][] rows =
        [
            ["Risk limits by desk, 23 December 2026"],
            ["Desk", "Book", "VaR (USD)", "", "Stress (USD)", ""],
            ["", "", "Used", "Limit", "Used", "Limit"],
            ["Rates", "EUR swaps", "418200", "600000", "1950000", "2500000"],
            ["", "USD swaps", "265400", "400000", "1120000", "1500000"],
            ["", "Bunds", "96500", "250000", "610000", "1000000"],
            ["Credit", "Financials", "152750", "300000", "2240000", "2500000"],
            ["", "Industrials", "61300", "200000", "480000", "1000000"],
            ["All desks", "", "=SUM(C4:C8)", "=SUM(D4:D8)", "=SUM(E4:E8)", "=SUM(F4:F8)"],
            ["Financials stand at 90% of their stress limit. The desk has until 29 December to bring them under 80%, or to ask for a new one."],
        ];
        for (var r = 0; r < rows.Length; r++)
            for (var c = 0; c < rows[r].Length; c++)
                workbook.Do(sheet, SheetEdit.Enter(new CellAddress(r, c), rows[r][c]));

        static CellRange[] Over(string ranges) => [.. ranges.Split(' ').Select(CellRange.Parse)];
        void Format(string ranges, CellFormatChange change) => workbook.Do(sheet, SheetEdit.SetCellFormat(Over(ranges), change));

        workbook.Do(sheet, SheetEdit.SetColumnWidth(CellRange.Parse("A:B"), 13));
        workbook.Do(sheet, SheetEdit.SetColumnWidth(CellRange.Parse("C:F"), 12));
        workbook.Do(sheet, SheetEdit.SetNumberFormat(CellRange.Parse("C4:F9"), NumberFormat.Parse("#,##0")));

        // Merge & Centre over the title and the headings, Merge Cells over the desks' names and the note.
        workbook.Do(sheet, SheetEdit.MergeCells(Over("A1:F1 A2:A3 B2:B3 C2:D2 E2:F2"), new MergeOptions { Center = true }));
        workbook.Do(sheet, SheetEdit.MergeCells(Over("A4:A6 A7:A8 A9:B9 A10:F11")));

        var line = new BorderLine(BorderLineStyle.Thin, CellColour.FromRgb(0x9A, 0xA5, 0xB1));
        Format("A2:F9", new CellFormatChange
        {
            Borders = new BorderChange { Top = line, Bottom = line, Left = line, Right = line, InsideHorizontal = line, InsideVertical = line },
        });
        Format("A2:F3", new CellFormatChange { Bold = true, Fill = CellFill.Solid(CellColour.FromRgb(0xDC, 0xE6, 0xF1)), VerticalAlignment = VerticalAlignment.Center });
        Format("A4:A8", new CellFormatChange { Bold = true, VerticalAlignment = VerticalAlignment.Top });
        Format("A9:F9", new CellFormatChange { Bold = true, Fill = CellFill.Solid(CellColour.FromRgb(0xF2, 0xF2, 0xF2)) });
        Format("A1", new CellFormatChange { Bold = true, FontSize = 14 });
        Format("C3:F3", new CellFormatChange { Alignment = HorizontalAlignment.Right });
        // A merged cell's text wraps in the room its rows give it: they do not grow to it, so the note stands on two.
        Format("A10", new CellFormatChange { Wrap = true, VerticalAlignment = VerticalAlignment.Top });
        return workbook.ToDocument(sheet);
    }
}
