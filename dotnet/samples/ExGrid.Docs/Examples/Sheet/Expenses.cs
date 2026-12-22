namespace ExGrid.Docs.Examples.Sheet;

using System.Globalization;
using ExSheet.Engine;

/// <summary>A quarter's travel and expenses claim, as a Sheet Document: what the Examples open on.</summary>
public static class Expenses
{
    /// <summary>The claim. Entries only: the Values are computed when the Sheet opens.</summary>
    public static SheetDocument Document()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        var sheet = workbook.Sheets[0];
        string[][] rows =
        [
            ["Item", "Qty", "Unit cost", "Amount"],
            ["Flights LHR-JFK", "2", "1240", "=B2*C2"],
            ["Hotel, nights", "6", "289.5", "=B3*C3"],
            ["Client dinner", "1", "412.8", "=B4*C4"],
            ["Taxis", "9", "38.25", "=B5*C5"],
            ["Conference pass", "1", "1650", "=B6*C6"],
            ["Total", "", "", "=SUM(D2:D6)"],
        ];
        for (var r = 0; r < rows.Length; r++)
            for (var c = 0; c < rows[r].Length; c++)
                if (rows[r][c].Length > 0)
                    workbook.Do(sheet.Name, SheetEdit.Enter(new CellAddress(r, c), rows[r][c]));

        workbook.Do(sheet.Name, SheetEdit.SetColumnWidth(CellRange.Parse("A:A"), 18));
        workbook.Do(sheet.Name, SheetEdit.SetNumberFormat(CellRange.Parse("C2:D7"), NumberFormat.Parse("#,##0.00")));
        workbook.Do(sheet.Name, SheetEdit.SetCellFormat([CellRange.Parse("A1:D1"), CellRange.Parse("A7:D7")], new CellFormatChange { Bold = true }));
        return workbook.ToDocument(sheet.Name);
    }

    /// <summary>The claim as an application hands it over: the quantities and unit costs are the inputs, unlocked and
    /// given a Fill so that they show, and the Sheet is protected.</summary>
    public static SheetDocument Protected()
    {
        var workbook = global::ExSheet.Engine.Workbook.Open(Document());
        var sheet = workbook.Sheets[0].Name;
        // Every cell is Locked until a format says otherwise, as in Excel. Locked is not painted: the Fill is what
        // tells the user where to type.
        workbook.Do(sheet, SheetEdit.SetCellFormat([CellRange.Parse("B2:C6")],
            new CellFormatChange { Locked = false, Fill = CellFill.Solid(CellColour.FromRgb(0xFFF2CC)) }));
        // Protection is the Sheet's state, recorded in its document. It is no step on the undo stack.
        workbook.Protect(sheet);
        return workbook.ToDocument(sheet);
    }

    /// <summary>The claim and a summary that reads it, as a Workbook Document of two Sheets.</summary>
    public static WorkbookDocument Workbook()
    {
        var workbook = global::ExSheet.Engine.Workbook.Open(Document());
        workbook.Do(workbook.Sheets[0].Name, SheetEdit.Rename("Claim"));
        workbook.Do("Claim", SheetEdit.InsertSheet("Summary"));
        string[][] rows =
        [
            ["Claimed", "=Claim!D7"],
            ["Travel", "=Claim!D2+Claim!D5"],
            ["Approved limit", "6000"],
            ["Over the limit", "=MAX(0, B1-B3)"],
        ];
        for (var r = 0; r < rows.Length; r++)
            for (var c = 0; c < rows[r].Length; c++)
                workbook.Do("Summary", SheetEdit.Enter(new CellAddress(r, c), rows[r][c]));
        workbook.Do("Summary", SheetEdit.SetColumnWidth(CellRange.Parse("A:A"), 18));
        workbook.Do("Summary", SheetEdit.SetNumberFormat(CellRange.Parse("B1:B4"), NumberFormat.Parse("#,##0.00")));
        return workbook.ToDocument();
    }

    /// <summary>The claim and its summary with coloured tabs, the summary reading its limit from a third Sheet, Limits,
    /// which is hidden (ADR-0735).</summary>
    public static WorkbookDocument Tabbed()
    {
        var workbook = global::ExSheet.Engine.Workbook.Open(Workbook());
        workbook.Do("Summary", SheetEdit.InsertSheet("Limits"));
        workbook.Do("Limits", SheetEdit.Enter(new CellAddress(0, 0), "Approved limit"));
        workbook.Do("Limits", SheetEdit.Enter(new CellAddress(0, 1), "6000"));
        workbook.Do("Limits", SheetEdit.SetColumnWidth(CellRange.Parse("A:A"), 18));
        workbook.Do("Summary", SheetEdit.Enter(new CellAddress(2, 1), "=Limits!B1"));
        // A tab's colour and whether its Sheet is hidden are the Sheet's, recorded in its document. Neither is a step
        // on the undo stack.
        workbook.SetTabColour("Claim", "#00B050");
        workbook.SetTabColour("Summary", "#0070C0");
        workbook.SetTabColour("Limits", "#FFC000");
        workbook.HideSheet("Limits");
        return workbook.ToDocument();
    }

    /// <summary>What the tabs carry, read from a Workbook Document: the Sheets hidden and each tab's colour.</summary>
    public static string TabsSaid(WorkbookDocument document)
    {
        var hidden = document.Sheets.Where(sheet => sheet.IsHidden).Select(sheet => sheet.Name).ToList();
        var coloured = document.Sheets.Where(sheet => sheet.TabColour is not null).Select(sheet => $"{sheet.Name} {sheet.TabColour}").ToList();
        return $"Hidden: {(hidden.Count == 0 ? "none" : string.Join(", ", hidden))}. "
            + $"Colours: {(coloured.Count == 0 ? "none" : string.Join(", ", coloured))}.";
    }
}
