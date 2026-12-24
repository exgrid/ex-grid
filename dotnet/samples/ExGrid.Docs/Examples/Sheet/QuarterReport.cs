namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>A quarter's revenue as a report heads it: a title and notes longer than their cells, and two headings each centred across three months.</summary>
public static class QuarterReport
{
    /// <summary>The report, as a Sheet Document.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0].Name;
        string[][] rows =
        [
            ["Revenue by desk in thousands of US dollars, third quarter and fourth-quarter forecast"],
            ["Source: desk returns filed on 23 December 2026"],
            [],
            ["", "Q3 2026", "", "", "Q4 2026 (forecast)"],
            ["Desk", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Note", "Checked"],
            ["Rates", "4120", "3875", "4410", "4300", "4350", "3900", "Restated for the Paris book"],
            ["Credit", "2980", "3110", "2870", "2900", "3050", "2600", "Includes a one-off fee on the Harbour Bank issue", "K. Mori"],
            ["Equities", "3540", "2990", "3720", "3600", "3800", "3100"],
            ["Total", "=SUM(B6:B8)", "=SUM(C6:C8)", "=SUM(D6:D8)", "=SUM(E6:E8)", "=SUM(F6:F8)", "=SUM(G6:G8)"],
        ];
        for (var r = 0; r < rows.Length; r++)
            for (var c = 0; c < rows[r].Length; c++)
                if (rows[r][c] is not "")
                    workbook.Do(sheet, SheetEdit.Enter(new CellAddress(r, c), rows[r][c]));

        void Format(string ranges, CellFormatChange change) =>
            workbook.Do(sheet, SheetEdit.SetCellFormat([.. ranges.Split(' ').Select(CellRange.Parse)], change));

        workbook.Do(sheet, SheetEdit.SetColumnWidth(CellRange.Parse("B:G"), 9));
        workbook.Do(sheet, SheetEdit.SetNumberFormat(CellRange.Parse("B6:G9"), NumberFormat.Parse("#,##0")));
        Format("A1 A5:I5 A9:G9", new CellFormatChange { Bold = true });
        Format("B5:G5", new CellFormatChange { Alignment = HorizontalAlignment.Right });

        // Nothing is merged: B4 is centred across the empty cells after it that are aligned the same, and so is E4.
        Format("B4:G4", new CellFormatChange { Bold = true, Alignment = HorizontalAlignment.CenterAcross });
        Format("B4:D4", new CellFormatChange { Fill = CellFill.Solid(CellColour.FromRgb(0xDDEBF7)) });
        Format("E4:G4", new CellFormatChange { Fill = CellFill.Solid(CellColour.FromRgb(0xE2EFDA)) });
        return workbook.ToDocument(sheet);
    }
}
