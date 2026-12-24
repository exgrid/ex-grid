namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>Six months of sales, and figures that read them by an array constant, each reference operator and <c>@</c>, as a Workbook Document.</summary>
public static class HalfYear
{
    private static readonly string[][] Rows =
    [
        ["Month", "Tea", "Coffee", "Milk", "", "Months so far", "3"],
        ["Jan", "120", "310", "95", "", "Tea to date", "=SUM(B2:INDEX(B2:B7,G1))"],
        ["Feb", "135", "295", "90", "", "Best of tea and milk", "=LARGE((B2:B7,D2:D7),1)"],
        ["Mar", "150", "280", "105", "", "Coffee in March", "=B4:D4 C2:C7"],
        ["Apr", "140", "260", "98", "", "Weighted June", "=SUMPRODUCT(B7:D7*{0.5,0.3,0.2})"],
        ["May", "165", "240", "110", "", "Tea on this row", "=@B2:B7"],
        ["Jun", "180", "225", "120"],
        ["", "", "", "", "", "={\"Quarter 1\",\"Quarter 2\"}"],
        ["", "", "", "", "", "=SUM(B2:D4)", "=SUM(B5:D7)"],
    ];

    /// <summary>The months in A1:D7, and beside them the Formulas.</summary>
    public static WorkbookDocument Workbook()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"), ["Half year"]);
        for (var r = 0; r < Rows.Length; r++)
            for (var c = 0; c < Rows[r].Length; c++)
                workbook.Do("Half year", SheetEdit.Enter(new CellAddress(r, c), Rows[r][c]));
        foreach (var (columns, width) in new[] { ("A:D", 7), ("E:E", 2), ("F:F", 19) })
            workbook.Do("Half year", SheetEdit.SetColumnWidth(CellRange.Parse(columns), width));
        return workbook.ToDocument();
    }
}
