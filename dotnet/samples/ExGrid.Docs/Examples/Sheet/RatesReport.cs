namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>A quarter's P&amp;L laid out as a report: a large title, larger headings, and small print under it.</summary>
public static class RatesReport
{
    /// <summary>The report, as a Sheet Document. It records the fonts that are not the Workbook's own, and no height for the rows that grew to them.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0].Name;
        string[][] rows =
        [
            ["Rates desk, first quarter"],
            ["In thousands of US dollars. January to March 2026."],
            [],
            ["Book", "January", "February", "March", "Quarter"],
            ["EUR swaps", "4182", "-965", "2310", "=SUM(B5:D5)"],
            ["USD swaps", "-1204", "3377", "1846", "=SUM(B6:D6)"],
            ["JPY bonds", "613", "742", "-88", "=SUM(B7:D7)"],
            ["Total", "=SUM(B5:B7)", "=SUM(C5:C7)", "=SUM(D5:D7)", "=SUM(E5:E7)"],
            [],
            ["Source: trade ledger, closed 31 March 2026. Unaudited."],
        ];
        for (var r = 0; r < rows.Length; r++)
            for (var c = 0; c < rows[r].Length; c++)
                workbook.Do(sheet, SheetEdit.Enter(new CellAddress(r, c), rows[r][c]));

        void Format(string ranges, CellFormatChange change) =>
            workbook.Do(sheet, SheetEdit.SetCellFormat([.. ranges.Split(' ').Select(CellRange.Parse)], change));

        workbook.Do(sheet, SheetEdit.SetColumnWidth(CellRange.Parse("A:A"), 16));
        workbook.Do(sheet, SheetEdit.SetColumnWidth(CellRange.Parse("B:E"), 13));
        workbook.Do(sheet, SheetEdit.SetNumberFormat(CellRange.Parse("B5:E8"), NumberFormat.Parse("#,##0;[Red](#,##0)")));

        // Sizes are in points, against the Workbook's Normal Font, which is 11 here. Rows 1, 4 and 8 grow to theirs.
        Format("A1", new CellFormatChange { FontName = "Georgia", FontSize = 24 });
        Format("A2 A10", new CellFormatChange { FontSize = 9, Italic = true });
        Format("A4:E4 A8:E8", new CellFormatChange { FontSize = 14, Bold = true });
        Format("B4:E4", new CellFormatChange { Alignment = HorizontalAlignment.Right });
        return workbook.ToDocument(sheet);
    }
}
