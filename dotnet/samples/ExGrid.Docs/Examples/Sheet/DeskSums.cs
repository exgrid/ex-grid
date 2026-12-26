namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>A desk's fees, identifiers and repayments, computed by functions of the page's own.</summary>
public static class DeskSums
{
    private static readonly (string Address, string Typed)[] Cells =
    [
        ("A1", "Trade"), ("B1", "Desk"), ("C1", "Fee"), ("D1", "ISIN"), ("E1", "Valid"),
        ("A2", "1250000"), ("B2", "standard"), ("C2", "=DESK.FEE(A2,B2)"), ("D2", "US0378331005"), ("E2", "=DESK.ISIN(D2)"),
        ("A3", "80000"), ("B3", "client"), ("C3", "=DESK.FEE(A3,B3)"), ("D3", "US0378331006"), ("E3", "=DESK.ISIN(D3)"),
        ("A4", "2400000"), ("B4", "house"), ("C4", "=DESK.FEE(A4,B4)"), ("D4", "JP3435000009"), ("E4", "=DESK.ISIN(D4)"),
        ("A6", "Loan"), ("B6", "Payments"),
        ("A7", "12000"), ("B7", "4"),
        ("A9", "Payment"), ("B9", "Amount"), ("C9", "Left"),
        ("A10", "=DESK.REPAY(A7,B7)"),
    ];

    /// <summary>The sheet, as a Sheet Document.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0];
        foreach (var (address, typed) in Cells) workbook.Do(sheet.Name, SheetEdit.Enter(CellAddress.Parse(address), typed));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("A:E"), 15));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("A2:A4"), NumberFormat.Parse("#,##0")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("C2:C4"), NumberFormat.Parse("#,##0.00")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("A7"), NumberFormat.Parse("#,##0")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("B10:C21"), NumberFormat.Parse("#,##0.00")));
        workbook.Do(sheet.Name, SheetEdit.SetCellFormat([CellRange.Parse("A1:E1"), CellRange.Parse("A6:B6"), CellRange.Parse("A9:C9")], new CellFormatChange { Bold = true }));
        return workbook.ToDocument(sheet.Name);
    }
}
