namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>The weights two filling lines give, and what the distributions say of them.</summary>
public static class FillingWeights
{
    private static readonly (string Address, string Typed)[] Cells =
    [
        ("A1", "Target"), ("B1", "500"),
        ("A2", "Deviation"), ("B2", "4"),
        ("A4", "Line A"), ("B4", "Line B"),
        ("A5", "502"), ("B5", "498"),
        ("A6", "499"), ("B6", "503"),
        ("A7", "505"), ("B7", "501"),
        ("A8", "497"), ("B8", "494"),
        ("A9", "501"), ("B9", "507"),
        ("A10", "503"), ("B10", "499"),
        ("A11", "500"), ("B11", "496"),
        ("A12", "504"), ("B12", "500"),
        ("A14", "Formula"), ("B14", "Answer"),
        ("A15", "=FORMULATEXT(B15)"), ("B15", "=NORM.DIST(495,B1,B2,TRUE)"),
        ("A16", "=FORMULATEXT(B16)"), ("B16", "=NORM.INV(0.99,B1,B2)"),
        ("A17", "=FORMULATEXT(B17)"), ("B17", "=BINOM.DIST(2,100,0.01,TRUE)"),
        ("A18", "=FORMULATEXT(B18)"), ("B18", "=POISSON.DIST(3,1.5,FALSE)"),
        ("A19", "=FORMULATEXT(B19)"), ("B19", "=T.TEST(A5:A12,B5:B12,2,3)"),
        ("A20", "=FORMULATEXT(B20)"), ("B20", "=CONFIDENCE.T(0.05,STDEV.S(A5:A12),8)"),
        ("A21", "=FORMULATEXT(B21)"), ("B21", "=CHISQ.INV.RT(0.05,7)"),
        ("A22", "=FORMULATEXT(B22)"), ("B22", "=NORM.S.DIST(-30,TRUE)"),
    ];

    /// <summary>The sheet, as a Sheet Document.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0];
        foreach (var (address, typed) in Cells) workbook.Do(sheet.Name, SheetEdit.Enter(CellAddress.Parse(address), typed));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("A:A"), 44));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("B:B"), 16));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("B15:B21"), NumberFormat.Parse("0.0000")));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("B22"), NumberFormat.Parse("0.00E+00")));
        workbook.Do(sheet.Name, SheetEdit.SetCellFormat([CellRange.Parse("A1:A2"), CellRange.Parse("A4:B4"), CellRange.Parse("A14:B14")], new CellFormatChange { Bold = true }));
        return workbook.ToDocument(sheet.Name);
    }
}
