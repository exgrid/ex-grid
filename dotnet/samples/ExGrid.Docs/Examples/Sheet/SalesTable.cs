namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>Four fruits as a Sheet Table, and totals that read its columns by name, as a Workbook Document.</summary>
public static class SalesTable
{
    /// <summary>Sales over A1:D5, whose Profit reads its own row, and the figures beside it.</summary>
    public static WorkbookDocument Workbook()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"), ["Fruit"]);
        Fill(workbook,
        [
            ["Item", "Revenue", "Cost", "Profit"],
            ["Apples", "1200", "700"],
            ["Pears", "800", "520"],
            ["Plums", "450", "310"],
            ["Figs", "640", "200"],
        ]);
        workbook.Do("Fruit", SheetEdit.DefineTable("Sales", CellRange.Parse("A1:D5")));
        // Inside the table a Formula may leave the table's name out; it is kept as =Sales[@Revenue]-Sales[@Cost].
        Fill(workbook, [["=[@Revenue]-[@Cost]"], ["=[@Revenue]-[@Cost]"], ["=[@Revenue]-[@Cost]"], ["=[@Revenue]-[@Cost]"]], row: 1, column: 3);
        Fill(workbook,
        [
            ["Revenue", "=SUM(Sales[Revenue])"],
            ["Profit", "=SUM(Sales[Profit])"],
            ["Items", "=ROWS(Sales)"],
            ["Best", "=XLOOKUP(MAX(Sales[Profit]),Sales[Profit],Sales[Item])"],
        ], column: 5);
        return workbook.ToDocument();
    }

    /// <summary>The document's tables, in a line.</summary>
    public static string Said(WorkbookDocument document) =>
        string.Join("   ", document.Sheets.SelectMany(s => s.Tables).Select(t => $"{t.Name} is {t.Range}: {string.Join(", ", t.Columns)}"));

    private static void Fill(Workbook workbook, string[][] rows, int row = 0, int column = 0)
    {
        for (var r = 0; r < rows.Length; r++)
            for (var c = 0; c < rows[r].Length; c++)
                workbook.Do("Fruit", SheetEdit.Enter(new CellAddress(row + r, column + c), rows[r][c]));
    }
}
