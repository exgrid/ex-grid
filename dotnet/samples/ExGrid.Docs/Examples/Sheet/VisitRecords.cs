namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>Sales by month and region, summed under criteria, and the line through them.</summary>
public static class VisitRecords
{
    private static readonly (string Address, string Typed)[] Cells =
    [
        ("A1", "Region"), ("B1", "Visits"), ("C1", "Sales"),
        ("A2", "North"), ("B2", ">45"),
        ("A3", "South"), ("B3", ">50"),
        ("A5", "Month"), ("B5", "Region"), ("C5", "Visits"), ("D5", "Sales"),
        ("A6", "Jan"), ("B6", "North"), ("C6", "42"), ("D6", "310"),
        ("A7", "Jan"), ("B7", "South"), ("C7", "38"), ("D7", "295"),
        ("A8", "Feb"), ("B8", "North"), ("C8", "47"), ("D8", "342"),
        ("A9", "Feb"), ("B9", "South"), ("C9", "41"), ("D9", "301"),
        ("A10", "Mar"), ("B10", "North"), ("C10", "55"), ("D10", "398"),
        ("A11", "Mar"), ("B11", "South"), ("C11", "44"), ("D11", "325"),
        ("A12", "Apr"), ("B12", "North"), ("C12", "61"), ("D12", "431"),
        ("A13", "Apr"), ("B13", "South"), ("C13", "52"), ("D13", "377"),
        ("A15", "Formula"), ("B15", "Answer"),
        ("A16", "=FORMULATEXT(B16)"), ("B16", "=DSUM(A5:D13,\"Sales\",A1:B3)"),
        ("A17", "=FORMULATEXT(B17)"), ("B17", "=DCOUNT(A5:D13,\"Sales\",A1:B3)"),
        ("A18", "=FORMULATEXT(B18)"), ("B18", "=DMAX(A5:D13,\"Sales\",A1:B2)"),
        ("A19", "=FORMULATEXT(B19)"), ("B19", "=LINEST(D6:D13,C6:C13)"),
        ("A20", "=FORMULATEXT(B20)"), ("B20", "=TREND(D6:D13,C6:C13,70)"),
    ];

    /// <summary>The sheet, as a Sheet Document.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0];
        foreach (var (address, typed) in Cells) workbook.Do(sheet.Name, SheetEdit.Enter(CellAddress.Parse(address), typed));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("A:A"), 32));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("B:D"), 12));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("B19:C19"), NumberFormat.Parse("0.00")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("B20"), NumberFormat.Parse("0.0")));
        workbook.Do(sheet.Name, SheetEdit.SetCellFormat([CellRange.Parse("A1:C1"), CellRange.Parse("A5:D5"), CellRange.Parse("A15:B15")], new CellFormatChange { Bold = true }));
        return workbook.ToDocument(sheet.Name);
    }
}
