namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>Six orders, and figures that give a function an array where it wants one Value, as a Workbook Document.</summary>
public static class RegionUnits
{
    private static readonly string[][] Rows =
    [
        ["Region", "Product", "Units", "", "Size", "", "East and West", "=SUM(SUMIF(A2:A7,{\"East\",\"West\"},C2:C7))"],
        ["East", "Tea", "120", "", "=IF(C2:C7>=150,\"Large\",\"Small\")", "", "Best three", "=SUM(LARGE(C2:C7,{1,2,3}))"],
        ["West", "Coffee", "310", "", "", "", "Largest tea order", "=MAX(IF(B2:B7=\"Tea\",C2:C7))"],
        ["East", "Coffee", "95", "", "", "", "Regions sold to", "=SUM(1/COUNTIF(A2:A7,A2:A7))"],
        ["North", "Tea", "140", "", "", "", "Names longer than 4", "=SUM(--(LEN(A2:A7)>4))"],
        ["West", "Tea", "180"],
        ["South", "Coffee", "225", "", "", "", "={\"North\",\"South\"}"],
        ["", "", "", "", "", "", "=SUMIF(A2:A7,G7:H7,C2:C7)"],
    ];

    /// <summary>The orders in A1:C7, and beside them the Formulas.</summary>
    public static WorkbookDocument Workbook()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"), ["Orders"]);
        for (var r = 0; r < Rows.Length; r++)
            for (var c = 0; c < Rows[r].Length; c++)
                workbook.Do("Orders", SheetEdit.Enter(new CellAddress(r, c), Rows[r][c]));
        foreach (var (columns, width) in new[] { ("A:C", 8), ("D:D", 2), ("E:E", 8), ("F:F", 2), ("G:G", 19) })
            workbook.Do("Orders", SheetEdit.SetColumnWidth(CellRange.Parse(columns), width));
        return workbook.ToDocument();
    }
}
