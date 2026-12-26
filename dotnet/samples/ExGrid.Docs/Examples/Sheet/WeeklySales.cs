namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>Twelve weeks of visits and sales, and the statistics over them: quartiles, a trimmed mean, a regression line and a frequency table that spills.</summary>
public static class WeeklySales
{
    private static readonly (string Address, string Typed)[] Cells =
    [
        ("A1", "Week"), ("B1", "Visits"), ("C1", "Sales"), ("E1", "Figure"), ("F1", "Sales"), ("H1", "Up to"), ("I1", "Weeks"),
        ("A2", "1"), ("B2", "120"), ("C2", "2400"), ("E2", "First quartile"), ("F2", "=QUARTILE.INC(C2:C13,1)"), ("H2", "2500"), ("I2", "=FREQUENCY(C2:C13,H2:H5)"),
        ("A3", "2"), ("B3", "135"), ("C3", "2810"), ("E3", "90th percentile"), ("F3", "=PERCENTILE.INC(C2:C13,0.9)"), ("H3", "3000"),
        ("A4", "3"), ("B4", "98"), ("C4", "1950"), ("E4", "Standard deviation"), ("F4", "=STDEV.S(C2:C13)"), ("H4", "3500"),
        ("A5", "4"), ("B5", "160"), ("C5", "3300"), ("E5", "Trimmed mean, 20%"), ("F5", "=TRIMMEAN(C2:C13,0.2)"), ("H5", "4000"),
        ("A6", "5"), ("B6", "142"), ("C6", "2900"), ("E6", "Geometric mean"), ("F6", "=GEOMEAN(C2:C13)"), ("H6", "More"),
        ("A7", "6"), ("B7", "175"), ("C7", "3650"), ("E7", "Correlation with visits"), ("F7", "=CORREL(C2:C13,B2:B13)"),
        ("A8", "7"), ("B8", "155"), ("C8", "3100"), ("E8", "Sales per visit"), ("F8", "=SLOPE(C2:C13,B2:B13)"),
        ("A9", "8"), ("B9", "190"), ("C9", "4020"), ("E9", "Forecast at 250 visits"), ("F9", "=FORECAST.LINEAR(250,C2:C13,B2:B13)"),
        ("A10", "9"), ("B10", "168"), ("C10", "3400"), ("E10", "Rank of week 6"), ("F10", "=RANK.AVG(C7,C2:C13)"),
        ("A11", "10"), ("B11", "205"), ("C11", "4300"), ("E11", "Percent rank of week 6"), ("F11", "=PERCENTRANK.INC(C2:C13,C7)"),
        ("A12", "11"), ("B12", "182"), ("C12", "3800"),
        ("A13", "12"), ("B13", "210"), ("C13", "4450"),
    ];

    /// <summary>The sheet, as a Sheet Document.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0];
        foreach (var (address, typed) in Cells) workbook.Do(sheet.Name, SheetEdit.Enter(CellAddress.Parse(address), typed));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("A:C"), 7));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("D:D"), 2));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("E:E"), 22));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("F:F"), 9));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("G:G"), 2));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("H:I"), 7));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("C2:C13"), NumberFormat.Parse("#,##0")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("F2:F6"), NumberFormat.Parse("#,##0.0")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("F7"), NumberFormat.Parse("0.000")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("F8"), NumberFormat.Parse("0.00")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("F9"), NumberFormat.Parse("#,##0")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("F11"), NumberFormat.Parse("0.0%")));
        workbook.Do(sheet.Name, SheetEdit.SetCellFormat([CellRange.Parse("A1:C1"), CellRange.Parse("E1:F1"), CellRange.Parse("H1:I1")], new CellFormatChange { Bold = true }));
        return workbook.ToDocument(sheet.Name);
    }
}
