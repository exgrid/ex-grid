namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>Three bonds and a Treasury bill, and what their terms give.</summary>
public static class BondDesk
{
    private static readonly (string Address, string Typed)[] Cells =
    [
        ("A1", "Bond"), ("B1", "A"), ("C1", "B"), ("D1", "C"),
        ("A2", "Settlement"), ("B2", "3/10/2026"), ("C2", "3/10/2026"), ("D2", "3/10/2026"),
        ("A3", "Maturity"), ("B3", "8/15/2031"), ("C3", "6/30/2029"), ("D3", "12/20/2045"),
        ("A4", "Coupon"), ("B4", "4.25%"), ("C4", "1.5%"), ("D4", "3%"),
        ("A5", "Price"), ("B5", "101.35"), ("C5", "94.8"), ("D5", "88.25"),
        ("A6", "Coupons a year"), ("B6", "2"), ("C6", "2"), ("D6", "1"),
        ("A7", "Basis"), ("B7", "1"), ("C7", "0"), ("D7", "4"),
        ("A9", "Yield"), ("B9", "=YIELD(B2,B3,B4,B5,100,B6,B7)"), ("C9", "=YIELD(C2,C3,C4,C5,100,C6,C7)"), ("D9", "=YIELD(D2,D3,D4,D5,100,D6,D7)"),
        ("A10", "Price, yield +1 pt"), ("B10", "=PRICE(B2,B3,B4,B9+1%,100,B6,B7)"), ("C10", "=PRICE(C2,C3,C4,C9+1%,100,C6,C7)"), ("D10", "=PRICE(D2,D3,D4,D9+1%,100,D6,D7)"),
        ("A11", "Duration, years"), ("B11", "=DURATION(B2,B3,B4,B9,B6,B7)"), ("C11", "=DURATION(C2,C3,C4,C9,C6,C7)"), ("D11", "=DURATION(D2,D3,D4,D9,D6,D7)"),
        ("A12", "Last coupon"), ("B12", "=COUPPCD(B2,B3,B6,B7)"), ("C12", "=COUPPCD(C2,C3,C6,C7)"), ("D12", "=COUPPCD(D2,D3,D6,D7)"),
        ("A13", "Next coupon"), ("B13", "=COUPNCD(B2,B3,B6,B7)"), ("C13", "=COUPNCD(C2,C3,C6,C7)"), ("D13", "=COUPNCD(D2,D3,D6,D7)"),
        ("A14", "Coupons left"), ("B14", "=COUPNUM(B2,B3,B6,B7)"), ("C14", "=COUPNUM(C2,C3,C6,C7)"), ("D14", "=COUPNUM(D2,D3,D6,D7)"),
        ("A15", "Accrued interest"), ("B15", "=B4*100/B6*COUPDAYBS(B2,B3,B6,B7)/COUPDAYS(B2,B3,B6,B7)"), ("C15", "=C4*100/C6*COUPDAYBS(C2,C3,C6,C7)/COUPDAYS(C2,C3,C6,C7)"), ("D15", "=D4*100/D6*COUPDAYBS(D2,D3,D6,D7)/COUPDAYS(D2,D3,D6,D7)"),
        ("A17", "Treasury bill"),
        ("A18", "Settlement"), ("B18", "3/10/2026"),
        ("A19", "Maturity"), ("B19", "6/9/2026"),
        ("A20", "Discount rate"), ("B20", "4.1%"),
        ("A21", "Price"), ("B21", "=TBILLPRICE(B18,B19,B20)"),
        ("A22", "As a bond's yield"), ("B22", "=TBILLEQ(B18,B19,B20)"),
    ];

    /// <summary>The sheet, as a Sheet Document.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0];
        foreach (var (address, typed) in Cells) workbook.Do(sheet.Name, SheetEdit.Enter(CellAddress.Parse(address), typed));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("A:A"), 20));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("B:D"), 14));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("B9:D9"), NumberFormat.Parse("0.0000%")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("B10:D11"), NumberFormat.Parse("0.0000")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("B12:D13"), NumberFormat.Parse("m/d/yyyy")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("B15:D15"), NumberFormat.Parse("0.0000")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("B21"), NumberFormat.Parse("0.0000")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("B22"), NumberFormat.Parse("0.0000%")));
        workbook.Do(sheet.Name, SheetEdit.SetCellFormat([CellRange.Parse("A1:D1"), CellRange.Parse("A9:A15"), CellRange.Parse("A17")], new CellFormatChange { Bold = true }));
        return workbook.ToDocument(sheet.Name);
    }
}
