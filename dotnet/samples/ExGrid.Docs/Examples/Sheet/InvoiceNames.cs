namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>An invoice whose Formulas read their rates and amounts by Defined Names, as a Workbook Document.</summary>
public static class InvoiceNames
{
    /// <summary>Invoice, which reads TaxRate and Discount from Rates, and its own lines as Amounts.</summary>
    public static WorkbookDocument Workbook()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"), ["Invoice", "Rates"]);
        Fill(workbook, "Rates", [["Tax rate", "8%"], ["Discount", "5%"]]);
        workbook.Do("Rates", SheetEdit.DefineName("TaxRate", "=$B$1"));
        workbook.Do("Rates", SheetEdit.DefineName("Discount", "=$B$2"));

        Fill(workbook, "Invoice",
        [
            ["Item", "Units", "Price", "Amount"],
            ["Desk", "4", "320", "=B2*C2"],
            ["Chair", "12", "85", "=B3*C3"],
            ["Lamp", "9", "42", "=B4*C4"],
        ]);
        workbook.Do("Invoice", SheetEdit.DefineName("Amounts", "=$D$2:$D$4"));
        // A name stands for any Formula, other names in it.
        workbook.Do("Invoice", SheetEdit.DefineName("Net", "=SUM(Amounts)*(1-Discount)"));
        Fill(workbook, "Invoice", [["Sum", "=SUM(Amounts)"], ["Net", "=Net"], ["Tax", "=Net*TaxRate"], ["Due", "=Net*(1+TaxRate)"]], row: 5, column: 2);
        workbook.Do("Invoice", SheetEdit.SetNumberFormat(CellRange.Parse("C2:D9"), NumberFormat.Parse("#,##0.00")));
        return workbook.ToDocument();
    }

    /// <summary>What the document's names stand for, in a line.</summary>
    public static string Said(WorkbookDocument document) =>
        string.Join("   ", document.Names.Where(n => !n.IsHidden).Select(n => n.Name + n.RefersTo));

    private static void Fill(Workbook workbook, string sheet, string[][] rows, int row = 0, int column = 0)
    {
        for (var r = 0; r < rows.Length; r++)
            for (var c = 0; c < rows[r].Length; c++)
                workbook.Do(sheet, SheetEdit.Enter(new CellAddress(row + r, column + c), rows[r][c]));
    }
}
