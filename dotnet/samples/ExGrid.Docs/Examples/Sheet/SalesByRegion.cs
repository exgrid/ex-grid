namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>Sales by region, product and quarter, and three Formulas that group them.</summary>
public static class SalesByRegion
{
    private static readonly (string Address, string Typed)[] Cells =
    [
        ("A1", "Region"), ("B1", "Product"), ("C1", "Quarter"), ("D1", "Sales"), ("F1", "=GROUPBY(A1:A13,D1:D13,SUM,3,,-2)"),
        ("A2", "North"), ("B2", "Tea"), ("C2", "Q1"), ("D2", "120"),
        ("A3", "North"), ("B3", "Coffee"), ("C3", "Q1"), ("D3", "210"),
        ("A4", "South"), ("B4", "Tea"), ("C4", "Q1"), ("D4", "90"),
        ("A5", "South"), ("B5", "Coffee"), ("C5", "Q1"), ("D5", "160"),
        ("A6", "West"), ("B6", "Tea"), ("C6", "Q1"), ("D6", "75"),
        ("A7", "North"), ("B7", "Tea"), ("C7", "Q2"), ("D7", "135"),
        ("A8", "North"), ("B8", "Coffee"), ("C8", "Q2"), ("D8", "190"), ("F8", "=PIVOTBY(A2:A13,C2:C13,D2:D13,SUM)"),
        ("A9", "South"), ("B9", "Tea"), ("C9", "Q2"), ("D9", "110"),
        ("A10", "South"), ("B10", "Coffee"), ("C10", "Q2"), ("D10", "175"),
        ("A11", "West"), ("B11", "Tea"), ("C11", "Q2"), ("D11", "60"),
        ("A12", "West"), ("B12", "Coffee"), ("C12", "Q3"), ("D12", "95"),
        ("A13", "North"), ("B13", "Coffee"), ("C13", "Q3"), ("D13", "230"),
        ("F14", "=GROUPBY(A2:B13,D2:D13,HSTACK(SUM,PERCENTOF),0,2)"),
    ];

    /// <summary>The sheet, as a Sheet Document.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0];
        foreach (var (address, typed) in Cells) workbook.Do(sheet.Name, SheetEdit.Enter(CellAddress.Parse(address), typed));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("A:B"), 7));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("C:C"), 8));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("D:D"), 6));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("E:E"), 1));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("F:F"), 11));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("G:G"), 7));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("H:H"), 5));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("I:I"), 10));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("J:J"), 5));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("I15:I24"), NumberFormat.Parse("0.0%")));
        workbook.Do(sheet.Name, SheetEdit.SetCellFormat([CellRange.Parse("A1:D1"), CellRange.Parse("F1:G1"), CellRange.Parse("G8:J8"), CellRange.Parse("F12:J12"), CellRange.Parse("G14:I14"), CellRange.Parse("F24:I24")], new CellFormatChange { Bold = true }));
        return workbook.ToDocument(sheet.Name);
    }
}
