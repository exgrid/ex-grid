namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>Orders by date and supplier, and what the lookup, information and calendar functions answer about them.</summary>
public static class SupplierOrders
{
    private static readonly (string Address, string Typed)[] Cells =
    [
        ("A1", "Ordered"), ("B1", "Supplier"), ("C1", "Price"), ("D1", "Week"), ("E1", "Arrives"),
        ("A2", "2026-10-01"), ("B2", "Aoki"), ("C2", "1200"), ("D2", "=ISOWEEKNUM(A2)"), ("E2", "=WORKDAY.INTL(A2,5,11)"),
        ("A3", "2026-10-05"), ("B3", "Brun"), ("C3", "980"), ("D3", "=ISOWEEKNUM(A3)"), ("E3", "=WORKDAY.INTL(A3,5,11)"),
        ("A4", "2026-10-08"), ("B4", "Aoki"), ("C4", "1180"), ("D4", "=ISOWEEKNUM(A4)"), ("E4", "=WORKDAY.INTL(A4,5,11)"),
        ("A5", "2026-10-14"), ("B5", "Costa"), ("C5", "1320"), ("D5", "=ISOWEEKNUM(A5)"), ("E5", "=WORKDAY.INTL(A5,5,11)"),
        ("A6", "2026-10-19"), ("B6", "Brun"), ("C6", "1010"), ("D6", "=ISOWEEKNUM(A6)"), ("E6", "=WORKDAY.INTL(A6,5,11)"),
        ("A7", "2026-10-23"), ("B7", "Aoki"), ("C7", "1240"), ("D7", "=ISOWEEKNUM(A7)"), ("E7", "=WORKDAY.INTL(A7,5,11)"),
        ("A8", "2026-10-30"), ("B8", "Costa"), ("C8", "1290"), ("D8", "=ISOWEEKNUM(A8)"), ("E8", "=WORKDAY.INTL(A8,5,11)"),
        ("A9", "2026-11-04"), ("B9", "Brun"), ("C9", "995"), ("D9", "=ISOWEEKNUM(A9)"), ("E9", "=WORKDAY.INTL(A9,5,11)"),
        ("A11", "Formula"), ("B11", "Answer"),
        ("A12", "=FORMULATEXT(B12)"), ("B12", "=LOOKUP(2,1/(B2:B9=\"Aoki\"),C2:C9)"),
        ("A13", "=FORMULATEXT(B13)"), ("B13", "=ADDRESS(7,3)"),
        ("A14", "=FORMULATEXT(B14)"), ("B14", "=NETWORKDAYS.INTL(A2,A9,11)"),
        ("A15", "=FORMULATEXT(B15)"), ("B15", "=DAYS360(A2,A9)"),
        ("A16", "=FORMULATEXT(B16)"), ("B16", "=DATEVALUE(\"31-OCT-2026\")"),
        ("A17", "=FORMULATEXT(B17)"), ("B17", "=ISFORMULA(D2)"),
    ];

    /// <summary>The sheet, as a Sheet Document.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0];
        foreach (var (address, typed) in Cells) workbook.Do(sheet.Name, SheetEdit.Enter(CellAddress.Parse(address), typed));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("A:A"), 36));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("B:B"), 11));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("C:D"), 8));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("E:E"), 11));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("A2:A9"), NumberFormat.Parse("yyyy-mm-dd")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("E2:E9"), NumberFormat.Parse("yyyy-mm-dd")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("C2:C9"), NumberFormat.Parse("#,##0")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("B12"), NumberFormat.Parse("#,##0")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("B16"), NumberFormat.Parse("yyyy-mm-dd")));
        workbook.Do(sheet.Name, SheetEdit.SetCellFormat([CellRange.Parse("A1:E1"), CellRange.Parse("A11:B11")], new CellFormatChange { Bold = true }));
        return workbook.ToDocument(sheet.Name);
    }
}
