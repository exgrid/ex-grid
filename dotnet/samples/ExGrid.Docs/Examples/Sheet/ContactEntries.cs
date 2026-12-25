namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>Entries of an address book in one cell each, and the parts of each.</summary>
public static class ContactEntries
{
    private static readonly (string Address, string Typed)[] Cells =
    [
        ("A1", "Entry"),
        ("A2", "A-1042 / Sato, Ken / 03-5555-0142"),
        ("A3", "B-77 / Mori, Aya / 06-5555-0199"),
        ("A4", "C-3150 / Ueda, Jun / no phone"),
        ("A6", "Split at the slashes"),
        ("A7", "=TEXTSPLIT(A2,\" / \")"),
        ("A8", "=TEXTSPLIT(A3,\" / \")"),
        ("A9", "=TEXTSPLIT(A4,\" / \")"),
        ("A11", "Before the comma"), ("B11", "Phone"), ("C11", "First name first"),
        ("A12", "=TEXTAFTER(TEXTBEFORE(A2,\",\"),\" / \")"), ("B12", "=IFNA(REGEXEXTRACT(A2,\"\\d{2}-\\d{4}-\\d{4}\"),\"none\")"), ("C12", "=REGEXREPLACE(B7,\"(\\w+), (\\w+)\",\"$2 $1\")"),
        ("A13", "=TEXTAFTER(TEXTBEFORE(A3,\",\"),\" / \")"), ("B13", "=IFNA(REGEXEXTRACT(A3,\"\\d{2}-\\d{4}-\\d{4}\"),\"none\")"), ("C13", "=REGEXREPLACE(B8,\"(\\w+), (\\w+)\",\"$2 $1\")"),
        ("A14", "=TEXTAFTER(TEXTBEFORE(A4,\",\"),\" / \")"), ("B14", "=IFNA(REGEXEXTRACT(A4,\"\\d{2}-\\d{4}-\\d{4}\"),\"none\")"), ("C14", "=REGEXREPLACE(B9,\"(\\w+), (\\w+)\",\"$2 $1\")"),
    ];

    /// <summary>The sheet, as a Sheet Document.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0];
        foreach (var (address, typed) in Cells) workbook.Do(sheet.Name, SheetEdit.Enter(CellAddress.Parse(address), typed));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("A:A"), 34));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("B:B"), 16));
        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("C:C"), 18));
        workbook.Do(sheet.Name, SheetEdit.SetCellFormat([CellRange.Parse("A1"), CellRange.Parse("A6"), CellRange.Parse("A11:C11")], new CellFormatChange { Bold = true }));
        return workbook.ToDocument(sheet.Name);
    }
}
