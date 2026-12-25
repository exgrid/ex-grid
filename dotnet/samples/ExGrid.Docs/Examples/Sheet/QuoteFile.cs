namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>A quote as its .xlsx opens: its rates are another workbook's, and one amount has a format ExSheet does not read.</summary>
public static class QuoteFile
{
    /// <summary>The document <c>XlsxWorkbookReader.ReadAsync</c> answers for such a file, made here without one.</summary>
    public static WorkbookDocument Workbook()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"), ["Quote"]);
        string[][] typed =
        [
            ["Item", "EUR", "Rate", "JPY"],
            ["Keyboard", "120", "", "=B2*C2"],
            ["Monitor", "480", "", "=B3*C3"],
            ["Total", "=SUM(B2:B3)", "", "=SUM(D2:D3)"],
            ["Deposit", "150"],
        ];
        for (var row = 0; row < typed.Length; row++)
            for (var column = 0; column < typed[row].Length; column++)
                workbook.Do("Quote", SheetEdit.Enter(new CellAddress(row, column), typed[row][column]));

        // What the file holds in C2 and C3: a Formula that reads another workbook, and the Value Excel saved for it.
        var rate = Entry.FromUnread("=[1]Rates!$B$2", new UnreadFormula(UnreadReason.OtherWorkbook, [[Value.FromNumber(162.5)]]));
        workbook.Do("Quote", SheetEdit.SetEntries([new(CellAddress.Parse("C2"), rate), new(CellAddress.Parse("C3"), rate)]));
        workbook.Do("Quote", SheetEdit.SetNumberFormat(CellRange.Parse("B5"), NumberFormat.Unread("[Color10]#,##0.00")));
        return workbook.ToDocument();
    }
}
