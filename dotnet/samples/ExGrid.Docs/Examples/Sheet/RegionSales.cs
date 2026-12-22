namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>A quarter's sales by region, two closed branches' rows and a working column hidden.</summary>
public static class RegionSales
{
    private static readonly string[] Regions = ["North", "North East", "East", "South East", "South", "South West", "West", "North West"];

    /// <summary>The sales, as a Sheet Document, with rows 5 and 6 and column F hidden.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0].Name;
        string[] headings = ["Region", "Jan", "Feb", "Mar", "Q1", "Cost basis"];
        for (var column = 0; column < headings.Length; column++)
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(0, column), headings[column]));
        for (var r = 0; r < Regions.Length; r++)
        {
            var row = r + 1;
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(row, 0), Regions[r]));
            for (var m = 0; m < 3; m++)
                workbook.Do(sheet, SheetEdit.Enter(new CellAddress(row, m + 1), (1200 + (((r * 7) + (m * 3)) % 11 * 150)).ToString(CultureInfo.InvariantCulture)));
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(row, 4), $"=SUM(B{row + 1}:D{row + 1})"));
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(row, 5), (800 + (r * 25)).ToString(CultureInfo.InvariantCulture)));
        }
        // SUM reads every row; SUBTOTAL 109 passes over the rows hidden, as Excel's does.
        workbook.Do(sheet, SheetEdit.Enter(CellAddress.Parse("A11"), "Every row"));
        workbook.Do(sheet, SheetEdit.Enter(CellAddress.Parse("E11"), "=SUM(E2:E9)"));
        workbook.Do(sheet, SheetEdit.Enter(CellAddress.Parse("A12"), "Shown rows"));
        workbook.Do(sheet, SheetEdit.Enter(CellAddress.Parse("E12"), "=SUBTOTAL(109,E2:E9)"));
        workbook.Do(sheet, SheetEdit.SetColumnWidth(CellRange.Parse("A:A"), 12));
        workbook.Do(sheet, SheetEdit.SetNumberFormat(CellRange.Parse("B2:F12"), NumberFormat.Parse("#,##0")));
        workbook.Do(sheet, SheetEdit.SetCellFormat([CellRange.Parse("A1:F1"), CellRange.Parse("A11:E12")], new CellFormatChange { Bold = true }));
        // Hidden rows and columns are the Sheet's, recorded in its document; hiding is no step on the undo stack.
        workbook.HideRows(sheet, 4, 2);
        workbook.HideColumns(sheet, 5, 1);
        return workbook.ToDocument(sheet);
    }

    /// <summary>What a document hides, as the line above the Sheet says it: <c>rows 5–6; column F</c>.</summary>
    public static string HiddenSaid(SheetDocument document)
    {
        static string? Said(HiddenPositions hidden, Func<int, string> name, string what)
        {
            if (hidden.Runs.Count == 0)
                return null;
            var runs = hidden.Runs.Select(run => run.First == run.Last ? name(run.First) : $"{name(run.First)}–{name(run.Last)}");
            return $"{what}{(hidden.Runs.Sum(run => run.Last - run.First + 1) == 1 ? "" : "s")} {string.Join(", ", runs)}";
        }
        var parts = new[]
        {
            Said(document.HiddenRows, at => (at + 1).ToString(CultureInfo.InvariantCulture), "row"),
            Said(document.HiddenColumns, CellAddress.ColumnName, "column"),
        }.OfType<string>().ToList();
        return parts.Count == 0 ? "Nothing is hidden." : $"Hidden: {string.Join("; ", parts)}.";
    }
}
