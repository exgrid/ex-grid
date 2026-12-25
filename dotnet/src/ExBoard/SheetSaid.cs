using System.Globalization;
using System.Text;
using ExSheet.Engine;
using static ExBoard.Words;

namespace ExBoard;

/// <summary>
/// What <c>draw_board</c>'s answer says of a sheet (ADR-0800): what stands on it, what its Formulas come to, and what the
/// user has changed. The Script Core's <c>sheet-said.ts</c>, held to the same words by the shared cases.
/// </summary>
internal static class SheetSaid
{
    // How many cells of a sheet an answer names, whatever it says of them.
    private const int CellsTold = 40;

    /// <summary>A sheet said in words: its Sheets, each with the cells in use and its Formulas, then the Formulas that
    /// answer an error, and the values of its inputs no sheet number holds.</summary>
    public static string Say(BoundSheetView view)
    {
        var workbook = view.Computed;
        var data = view.View.Data;
        var sheets = workbook.Sheets.Select(sheet =>
        {
            var formulas = FormulasOf(sheet).Count;
            return UsedRange(sheet) is { } used
                ? $"{sheet.Name}, {used} with {(formulas == 0 ? "no Formula" : Count(formulas, "Formula"))}"
                : $"{sheet.Name}, empty";
        });
        var text = new StringBuilder($"a sheet{(data.Count == 0 ? "" : $" over {And(data)}")}: {string.Join("; ", sheets)}.");
        var errors = workbook.Sheets
            .SelectMany(sheet => FormulasOf(sheet).Select(address => (Name: NameOf(workbook, sheet, address), Value: sheet.GetValue(address))))
            .Where(answer => answer.Value is { IsError: true, Error: not ErrorValue.GettingData })
            .Select(answer => (answer.Name, Value: answer.Value!.Value))
            .ToList();
        var answered = errors.Where(answer => !answer.Value.IsRefused).Select(answer => $"{answer.Name} {answer.Value}").ToList();
        var refused = errors.Where(answer => answer.Value.IsRefused).Select(answer => answer.Name).ToList();
        if (answered.Count > 0)
            text.Append(CultureInfo.InvariantCulture, $" Formulas that answer an error: {Told(answered)}.");
        if (refused.Count > 0)
            text.Append(CultureInfo.InvariantCulture, $" Formulas ExSheet does not calculate as they are written, since its answer could differ from Excel's: {Told(refused)}.");
        if (view.Unheld is { Count: > 0 } unheld)
            text.Append(CultureInfo.InvariantCulture, $" Shown as #NUM!, since no number of a sheet holds them: {string.Join(", ", unheld.Select(one => $"{Count(one.Count, "value")} of {one.Column}"))}.");
        return text.ToString();
    }

    /// <summary>What a sheet's Formulas come to, in the order of their cells: each as its cell shows it, a Formula that
    /// spills with the cells it fills.</summary>
    public static string Figures(BoundSheetView view)
    {
        var workbook = view.Computed;
        var figures = workbook.Sheets.SelectMany(sheet =>
        {
            var spills = SpillsOf(sheet);
            return FormulasOf(sheet).Select(address =>
                $"{NameOf(workbook, sheet, address)} {Shown(sheet, address)}{(spills.TryGetValue(address, out var over) ? $" (spills over {over})" : "")}");
        }).ToList();
        return figures.Count == 0 ? ": no Formula." : $": {Told(figures)}.";
    }

    /// <summary>What the user has changed on a sheet, as the AI that drew it is told: each cell that now holds something
    /// else, or that nothing but its looks have changed.</summary>
    public static string SayChange(BoardSheetChange change)
    {
        var cells = SheetViewWorkbook.ChangedCells(change.Written, change.Workbook);
        var deleted = change.Written.Sheets.Select(sheet => sheet.Name)
            .Where(name => !change.Workbook.Sheets.Any(sheet => string.Equals(sheet.Name, name, StringComparison.OrdinalIgnoreCase))).ToList();
        if (cells.Count == 0 && deleted.Count == 0)
            return "no cell, but its formats, widths or rows and columns";
        var several = change.Workbook.Sheets.Count > 1;
        return Told([.. deleted.Select(name => $"the Sheet '{name}' is deleted"), .. cells.Select(cell =>
        {
            var name = several ? FormulaEntry.ReferenceText(new CellRange(cell.Address), cell.Sheet) : cell.Address.ToString();
            return cell.Json == "null" ? $"{name} is now empty" : $"{name} is now {cell.Json}";
        })]);
    }

    /// <summary>Why cells the user changed do not stand in the sheet a Board writes now (ADR-0804).</summary>
    /// <param name="change">The changes laid over it, which hold what the Board writes.</param>
    /// <param name="user">The Workbook as the user left it.</param>
    /// <param name="conflicts">What does not stand.</param>
    public static string SayConflicts(BoardSheetChange change, WorkbookDocument user, IReadOnlyList<SheetConflict> conflicts)
    {
        var (mine, sent) = (Workbook.Open(user), Workbook.Open(change.Written));
        var several = mine.Sheets.Count > 1 || sent.Sheets.Count > 1;
        string Cell(string sheet, string at) =>
            $"{(several ? FormulaEntry.ReferenceText(new CellRange(CellAddress.Parse(at)), sheet) : at)}, which the user set to {Held(mine, sheet, at)}";
        return Told([.. conflicts.Select(conflict => conflict switch
        {
            SheetConflict.Removed(var sheet) => $"the Sheet '{sheet}', which the user changed and the Board leaves out",
            SheetConflict.Deleted(var sheet) => $"the Sheet '{sheet}', which the user deleted and the Board changes",
            SheetConflict.Both(var sheet, var at) => $"{Cell(sheet, at)} and the Board to {Held(sent, sheet, at)}",
            SheetConflict.Label(var sheet, var at, var place, var was, var now) => $"{Cell(sheet, at)} {place} {was} and the Board puts {place} {now}",
            _ => throw new InvalidOperationException($"Internal: {conflict.GetType().Name} is no kind of conflict."),
        })]);
    }

    private static string Held(Workbook workbook, string sheet, string at) =>
        workbook.Find(sheet) is { } found && SheetViewWorkbook.CellJson(found, CellAddress.Parse(at)) is var json && json != "null" ? json : "empty";

    private static string Told(IReadOnlyList<string> items)
    {
        var more = items.Count - CellsTold;
        return string.Join("; ", items.Take(CellsTold)) + (more > 0 ? string.Create(CultureInfo.InvariantCulture, $"; and {more:N0} more") : "");
    }

    private static List<CellAddress> FormulasOf(Sheet sheet) => [.. sheet.EntryAddresses.Where(address => sheet.GetEntry(address) is { IsFormula: true }).Order()];

    // The cells from the first to the last that hold or show anything.
    private static CellRange? UsedRange(Sheet sheet)
    {
        var cells = sheet.EntryAddresses.Concat(sheet.ValueAddresses).ToList();
        return cells.Count == 0
            ? null
            : new CellRange(new CellAddress(cells.Min(c => c.Row), cells.Min(c => c.Column)), new CellAddress(cells.Max(c => c.Row), cells.Max(c => c.Column)));
    }

    // The cells each Formula's array fills, by its own cell.
    private static Dictionary<CellAddress, CellRange> SpillsOf(Sheet sheet)
    {
        var spills = new Dictionary<CellAddress, CellRange>();
        foreach (var address in sheet.ValueAddresses)
        {
            if (sheet.SpilledFrom(address) is not { } anchor)
                continue;
            var last = spills.TryGetValue(anchor, out var before) ? before.Last : anchor;
            spills[anchor] = new CellRange(anchor, new CellAddress(Math.Max(last.Row, address.Row), Math.Max(last.Column, address.Column)));
        }
        return spills;
    }

    private static string NameOf(Workbook workbook, Sheet sheet, CellAddress address) =>
        workbook.Sheets.Count == 1 ? address.ToString() : FormulaEntry.ReferenceText(new CellRange(address), sheet.Name);

    // A cell's Value as it is shown, in the invariant culture, as every figure of an answer is written (ADR-0761).
    private static string Shown(Sheet sheet, CellAddress address)
    {
        if (sheet.GetValue(address) is not { } value)
            return "empty";
        // TODAY and NOW wait for the day the screen is shown on, which the answer does not know.
        if (value is { IsError: true, Error: ErrorValue.GettingData })
            return "is computed on the screen";
        var shown = sheet.GetDisplayIn(address, CultureInfo.InvariantCulture);
        // What a cell shows as #### is said as the number it holds.
        return shown.CannotShow ? value.ToString() : shown.Text.Length == 0 ? "empty" : Label(shown.Text);
    }
}
