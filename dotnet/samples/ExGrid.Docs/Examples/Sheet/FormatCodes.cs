namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>Number Formats as workbooks from Excel carry them, one to a row: its name, its code and three figures in it.</summary>
public static class FormatCodes
{
    private sealed record Line(string Name, string Code, string[] Typed);

    private static readonly Line[] Lines =
    [
        new("Accounting", "_($* #,##0.00_);_($* (#,##0.00);_($* \"-\"??_);_(@_)", ["1234.5", "-86.4", "0"]),
        new("Accounting, euro", "_-* #,##0.00 [$€-407]_-;-* #,##0.00 [$€-407]_-;_-* \"-\"?? [$€-407]_-;_-@_-", ["1234.5", "-86.4", "0"]),
        new("Dots to the edge", "\"p.\"*.0", ["7", "42", "128"]),
        new("Thousands above 1,000", "[>=1000000]0.0,,\"M\";[>=1000]0.0,\"K\";0", ["1250000", "8600", "320"]),
        new("Hours worked", "[h]:mm", ["1.75", "0.4", "2.3125"]),
        new("Lap time", "mm:ss.00", ["0.00098", "0.00102", "0.00095"]),
        new("Fraction", "# ?/?", ["0.5", "2.75", "1.3333"]),
        new("Sixteenths", "# ??/16", ["0.5", "2.75", "1.3125"]),
        new("Japanese era", "[$-411]ggge\"年\"m\"月\"d\"日\"", ["43585", "43586", "46380"]),
        new("Engineering", "##0.0E+0", ["12345", "0.00082", "6800000"]),
    ];

    /// <summary>The table, as a Sheet Document.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0].Name;
        for (var row = 0; row < Lines.Length; row++)
        {
            var (name, code, typed) = Lines[row];
            var figures = new CellRange(new CellAddress(row, 1), new CellAddress(row, typed.Length));
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(row, 0), name));
            for (var c = 0; c < typed.Length; c++) workbook.Do(sheet, SheetEdit.Enter(new CellAddress(row, c + 1), typed[c]));
            workbook.Do(sheet, SheetEdit.SetNumberFormat(figures, NumberFormat.Parse(code)));
            // An apostrophe keeps a code a text, as in Excel.
            workbook.Do(sheet, SheetEdit.Enter(new CellAddress(row, 4), "'" + code));
        }
        workbook.Do(sheet, SheetEdit.SetColumnWidth(CellRange.Parse("A:A"), 21));
        workbook.Do(sheet, SheetEdit.SetColumnWidth(CellRange.Parse("B:D"), 16));
        workbook.Do(sheet, SheetEdit.SetColumnWidth(CellRange.Parse("E:E"), 60));
        return workbook.ToDocument(sheet);
    }
}
