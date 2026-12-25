using System.Globalization;
using ExGrid.Data;
using ExSheet.Engine;
using static ExBoard.Words;

namespace ExBoard;

/// <summary>A cell a Board sent again changes, of what the user had before them (ADR-0890).</summary>
/// <param name="View">The sheet view's id.</param>
/// <param name="Sheet">The Sheet's name.</param>
/// <param name="At">The cell's address on it, as <c>C3</c>.</param>
/// <param name="Before">What it held, in the JSON a Board writes a cell in: <c>90</c>, <c>"=B2*2"</c>, or <c>null</c> for an
/// empty one.</param>
/// <param name="After">What it holds now, in the same form.</param>
/// <param name="Restyled">Whether the Board changes its look: its number format, alignment, font, fill or borders.</param>
public sealed record BoardCellRevision(string View, string Sheet, string At, string Before, string After, bool Restyled);

/// <summary>What a Board sent again changes of its sheets' cells (ADR-0890), told to the host and to the AI. The Script Core's
/// <c>sheet-revision.ts</c>, held to the same words by the shared cases.</summary>
internal static class SheetRevision
{
    /// <summary>What the Board changes of each sheet the Board before had, which the user had as <paramref name="diff"/>
    /// says.</summary>
    public static IReadOnlyList<BoardCellRevision> Of(BoundBoard bound, BoardReading drawn, BoardDiff? diff, CultureInfo culture)
    {
        var inputs = drawn.Inputs.ToDictionary(input => input.Name, StringComparer.Ordinal);
        return [.. bound.Views.OfType<BoundSheetView>().SelectMany(view =>
        {
            var id = view.View.Id;
            if (drawn.Views.FirstOrDefault(one => one.Id == id) is not BoardSheetView was)
                return [];
            var user = diff is not null && diff.Sheets.TryGetValue(id, out var change) ? change.Workbook : SheetViewWorkbook.WrittenBy(was.Sheet, inputs, culture);
            return Cells(id, user, view.Document);
        })];
    }

    // The cells that hold or look otherwise in `after` than in `before`, in the order of the Sheets and of their rows.
    private static IReadOnlyList<BoardCellRevision> Cells(string view, WorkbookDocument before, WorkbookDocument after)
    {
        var (was, now) = (Workbook.Open(before), Workbook.Open(after));
        var restyled = SheetMerge.Restyled(before, after).ToHashSet();
        var contents = SheetViewWorkbook.ChangedCells(before, after).ToLookup(cell => cell.Sheet, cell => cell.Address, StringComparer.Ordinal);
        var revisions = new List<BoardCellRevision>();
        foreach (var sheet in now.Sheets)
        {
            var looks = restyled.Where(cell => cell.Sheet == sheet.Name).Select(cell => CellAddress.Parse(cell.At)).ToHashSet();
            foreach (var address in contents[sheet.Name].Concat(looks).Distinct().Order())
            {
                revisions.Add(new BoardCellRevision(view, sheet.Name, address.ToString(),
                    was.Find(sheet.Name) is { } old ? SheetViewWorkbook.CellJson(old, address) : "null", SheetViewWorkbook.CellJson(sheet, address), looks.Contains(address)));
            }
        }
        return revisions;
    }

    /// <summary>What a call changes of a sheet, as the AI that made it is told, so that what it did not mean is seen.</summary>
    public static string Say(string view, IReadOnlyList<BoardCellRevision> revisions, bool severalSheets)
    {
        var contents = revisions.Where(cell => cell.Before != cell.After).ToList();
        var looks = revisions.Count - contents.Count;
        var parts = new List<string>();
        if (contents.Count > 0)
        {
            parts.Add(Told(contents, cell =>
                $"{(severalSheets ? FormulaEntry.ReferenceText(new CellRange(CellAddress.Parse(cell.At)), cell.Sheet) : cell.At)} from {OrEmpty(cell.Before)} to {OrEmpty(cell.After)}"));
        }
        if (looks > 0)
            parts.Add($"the look of {Count(looks, contents.Count == 0 ? "cell" : "other cell")}");
        return $"Of the sheet {view}, this call changes {string.Join("; and ", parts)}.";
    }

    private static string OrEmpty(string json) => json == "null" ? "empty" : json;
}
