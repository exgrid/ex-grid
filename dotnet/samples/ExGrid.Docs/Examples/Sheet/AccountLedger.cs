namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>A year of 60 accounts by month: taller and wider than the window, with its headings frozen.</summary>
public static class AccountLedger
{
    private static readonly string[] Months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    /// <summary>The ledger, as a Sheet Document, with row 1 and columns A and B frozen.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0].Name;
        workbook.Do(sheet, SheetEdit.Enter(new CellAddress(0, 0), "Account"));
        workbook.Do(sheet, SheetEdit.Enter(new CellAddress(0, 1), "Name"));
        for (var m = 0; m < Months.Length; m++)
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(0, m + 2), Months[m]));
        workbook.Do(sheet, SheetEdit.Enter(new CellAddress(0, 14), "Year"));
        for (var a = 0; a < 60; a++)
        {
            var row = a + 1;
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(row, 0), (4000 + (a * 10)).ToString(CultureInfo.InvariantCulture)));
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(row, 1), $"Account {a + 1}"));
            for (var m = 0; m < Months.Length; m++)
                workbook.Do(sheet, SheetEdit.Enter(new CellAddress(row, m + 2), (1000 + (((a * 37) + (m * 11)) % 90 * 100)).ToString(CultureInfo.InvariantCulture)));
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(row, 14), $"=SUM(C{row + 1}:N{row + 1})"));
        }
        workbook.Do(sheet, SheetEdit.SetColumnWidth(CellRange.Parse("B:B"), 14));
        workbook.Do(sheet, SheetEdit.SetNumberFormat(CellRange.Parse("C2:O61"), NumberFormat.Parse("#,##0")));
        workbook.Do(sheet, SheetEdit.SetCellFormat([CellRange.Parse("A1:O1")], new CellFormatChange { Bold = true }));
        // The headings stay in view: row 1 and columns A and B, as Freeze Panes at C2 keeps them. The panes are the
        // Sheet's, recorded in its document; freezing is no step on the undo stack.
        workbook.FreezePanes(sheet, 1, 2);
        return workbook.ToDocument(sheet);
    }
}
