namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>Two teams' tables stacked into one, and the same figures in other shapes.</summary>
public static class StackingTables
{
    private static readonly (string Address, string Typed)[] Cells =
    [
        ("A1", "Rep"), ("B1", "East"), ("C1", "West"), ("E1", "Rep"), ("F1", "East"), ("G1", "West"),
        ("A2", "Aoki"), ("B2", "120"), ("C2", "95"), ("E2", "Doi"), ("F2", "64"), ("G2", "150"),
        ("A3", "Baba"), ("B3", "88"), ("C3", "130"), ("E3", "Endo"), ("F3", "101"), ("G3", "99"),
        ("A4", "Chiba"), ("B4", "142"), ("C4", "71"),
        ("A6", "VSTACK, then CHOOSECOLS"), ("E6", "The last two"),
        ("A7", "=CHOOSECOLS(VSTACK(A2:C4,E2:G3),1,3)"), ("E7", "=TAKE(VSTACK(A2:C4,E2:G3),-2)"),
        ("E10", "WRAPROWS"),
        ("E11", "=WRAPROWS(TOCOL(B2:C4),3)"),
        ("E14", "East share"),
        ("E15", "=PERCENTOF(VSTACK(B2:B4,F2:F3),VSTACK(B2:C4,F2:G3))"),
    ];

    /// <summary>The sheet, as a Sheet Document.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0];
        foreach (var (address, typed) in Cells) workbook.Do(sheet.Name, SheetEdit.Enter(CellAddress.Parse(address), typed));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("A:A"), 26));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("B:C"), 7));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("D:D"), 3));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("E:E"), 10));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("F:G"), 9));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("E15"), NumberFormat.Parse("0.0%")));
        workbook.Do(sheet.Name, SheetEdit.SetCellFormat([CellRange.Parse("A1:C1"), CellRange.Parse("E1:G1"), CellRange.Parse("A6"), CellRange.Parse("E6"), CellRange.Parse("E10"), CellRange.Parse("E14")], new CellFormatChange { Bold = true }));
        return workbook.ToDocument(sheet.Name);
    }
}
