namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>Sales by region and month, worked out by functions the Formulas write themselves.</summary>
public static class RegionTargets
{
    private static readonly (string Address, string Typed)[] Cells =
    [
        ("A1", "Region"), ("B1", "Jan"), ("C1", "Feb"), ("D1", "Mar"), ("E1", "Total"), ("F1", "Best month"), ("G1", "Growth"), ("H1", "Commission"),
        ("A2", "North"), ("B2", "120"), ("C2", "135"), ("D2", "150"), ("E2", "=BYROW(B2:D5,SUM)"), ("F2", "=BYROW(B2:D5,LAMBDA(row,XLOOKUP(MAX(row),row,B1:D1)))"), ("G2", "=BYROW(B2:D5,LAMBDA(row,TAKE(row,,-1)/TAKE(row,,1)-1))"), ("H2", "=LET(pay,LAMBDA(sales,[bonus],sales*B10+MAX(sales-B11,0)*(B12-B10)+IF(ISOMITTED(bonus),0,bonus)),MAP(E2#,LAMBDA(total,IF(total>B13,pay(total,B14),pay(total)))))"),
        ("A3", "South"), ("B3", "90"), ("C3", "80"), ("D3", "95"),
        ("A4", "East"), ("B4", "200"), ("C4", "240"), ("D4", "180"),
        ("A5", "West"), ("B5", "60"), ("C5", "75"), ("D5", "110"),
        ("A6", "All regions"), ("B6", "=BYCOL(B2:D5,SUM)"),
        ("A7", "Running total"), ("B7", "=SCAN(0,B6#,LAMBDA(sum,month,sum+month))"),
        ("A9", "Commission"),
        ("A10", "Rate"), ("B10", "5%"),
        ("A11", "Higher from"), ("B11", "300"),
        ("A12", "Higher rate"), ("B12", "8%"),
        ("A13", "Bonus above"), ("B13", "500"),
        ("A14", "Bonus"), ("B14", "10"),
    ];

    /// <summary>The sheet, as a Sheet Document.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0];
        foreach (var (address, typed) in Cells) workbook.Do(sheet.Name, SheetEdit.Enter(CellAddress.Parse(address), typed));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("A:A"), 12));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("B:D"), 7));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("E:E"), 8));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("F:F"), 11));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("G:G"), 8));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("H:H"), 10));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("G2:G5"), NumberFormat.Parse("0.0%")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("H2:H5"), NumberFormat.Parse("0.00")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("B10"), NumberFormat.Parse("0%")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("B12"), NumberFormat.Parse("0%")));
        workbook.Do(sheet.Name, SheetEdit.SetCellFormat([CellRange.Parse("A1:H1"), CellRange.Parse("A6:A7"), CellRange.Parse("A9")], new CellFormatChange { Bold = true }));
        return workbook.ToDocument(sheet.Name);
    }
}
