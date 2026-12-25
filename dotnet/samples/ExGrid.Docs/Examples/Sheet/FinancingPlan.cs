namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>A loan paid back month by month, a project's cash flows and a machine written down.</summary>
public static class FinancingPlan
{
    private static readonly (string Address, string Typed)[] Cells =
    [
        ("A1", "Loan"), ("B1", "30000"), ("D1", "Project"), ("E1", "Cash"),
        ("A2", "Yearly rate"), ("B2", "6%"), ("D2", "1/15/2026"), ("E2", "-40000"),
        ("A3", "Months"), ("B3", "6"), ("D3", "9/1/2026"), ("E3", "9500"),
        ("D4", "6/30/2027"), ("E4", "16000"),
        ("A5", "Month"), ("B5", "Interest"), ("C5", "Principal"), ("D5", "2/10/2028"), ("E5", "14000"),
        ("A6", "1"), ("B6", "=IPMT($B$2/12,A6,$B$3,$B$1)"), ("C6", "=PPMT($B$2/12,A6,$B$3,$B$1)"), ("D6", "12/20/2028"), ("E6", "12500"),
        ("A7", "2"), ("B7", "=IPMT($B$2/12,A7,$B$3,$B$1)"), ("C7", "=PPMT($B$2/12,A7,$B$3,$B$1)"),
        ("A8", "3"), ("B8", "=IPMT($B$2/12,A8,$B$3,$B$1)"), ("C8", "=PPMT($B$2/12,A8,$B$3,$B$1)"), ("D8", "IRR"), ("E8", "=IRR(E2:E6)"),
        ("A9", "4"), ("B9", "=IPMT($B$2/12,A9,$B$3,$B$1)"), ("C9", "=PPMT($B$2/12,A9,$B$3,$B$1)"), ("D9", "XIRR"), ("E9", "=XIRR(E2:E6,D2:D6)"),
        ("A10", "5"), ("B10", "=IPMT($B$2/12,A10,$B$3,$B$1)"), ("C10", "=PPMT($B$2/12,A10,$B$3,$B$1)"), ("D10", "NPV at 8%"), ("E10", "=E2+NPV(8%,E3:E6)"),
        ("A11", "6"), ("B11", "=IPMT($B$2/12,A11,$B$3,$B$1)"), ("C11", "=PPMT($B$2/12,A11,$B$3,$B$1)"), ("D11", "MIRR"), ("E11", "=MIRR(E2:E6,8%,5%)"),
        ("A12", "Total"), ("B12", "=CUMIPMT(B2/12,B3,B1,1,B3,0)"), ("C12", "=CUMPRINC(B2/12,B3,B1,1,B3,0)"),
        ("A14", "A machine"), ("B14", "30000"),
        ("A15", "Left after 5 years"), ("B15", "4000"),
        ("A16", "Year"), ("B16", "SLN"), ("C16", "DB"), ("D16", "DDB"),
        ("A17", "1"), ("B17", "=SLN($B$14,$B$15,5)"), ("C17", "=DB($B$14,$B$15,5,A17)"), ("D17", "=DDB($B$14,$B$15,5,A17)"),
        ("A18", "2"), ("B18", "=SLN($B$14,$B$15,5)"), ("C18", "=DB($B$14,$B$15,5,A18)"), ("D18", "=DDB($B$14,$B$15,5,A18)"),
        ("A19", "3"), ("B19", "=SLN($B$14,$B$15,5)"), ("C19", "=DB($B$14,$B$15,5,A19)"), ("D19", "=DDB($B$14,$B$15,5,A19)"),
        ("A20", "4"), ("B20", "=SLN($B$14,$B$15,5)"), ("C20", "=DB($B$14,$B$15,5,A20)"), ("D20", "=DDB($B$14,$B$15,5,A20)"),
        ("A21", "5"), ("B21", "=SLN($B$14,$B$15,5)"), ("C21", "=DB($B$14,$B$15,5,A21)"), ("D21", "=DDB($B$14,$B$15,5,A21)"),
    ];

    /// <summary>The sheet, as a Sheet Document.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0];
        foreach (var (address, typed) in Cells) workbook.Do(sheet.Name, SheetEdit.Enter(CellAddress.Parse(address), typed));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("A:A"), 20));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("B:C"), 14));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("D:D"), 14));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("E:E"), 14));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("B6:C12"), NumberFormat.Parse("#,##0.00;[Red]-#,##0.00")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("E2:E6"), NumberFormat.Parse("#,##0")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("E8:E9"), NumberFormat.Parse("0.000%")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("E10"), NumberFormat.Parse("#,##0.00;[Red]-#,##0.00")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("E11"), NumberFormat.Parse("0.000%")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("B17:D21"), NumberFormat.Parse("#,##0.00;[Red]-#,##0.00")));
        workbook.Do(sheet.Name, SheetEdit.SetCellFormat([CellRange.Parse("A5:C5"), CellRange.Parse("A12:C12"), CellRange.Parse("A16:D16"), CellRange.Parse("D1:E1")], new CellFormatChange { Bold = true }));
        return workbook.ToDocument(sheet.Name);
    }
}
