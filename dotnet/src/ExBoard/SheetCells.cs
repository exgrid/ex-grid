using System.Globalization;
using ExSheet.Engine;
using static ExBoard.Words;

namespace ExBoard;

/// <summary>A cell on one Sheet of a Workbook.</summary>
internal readonly record struct CellPlace(Sheet Sheet, CellAddress Address);

/// <summary>What a Formula reads at one place in its text.</summary>
/// <param name="Text">As the Formula writes it.</param>
internal abstract record FormulaRead(string Text)
{
    /// <summary>Cells of a Sheet.</summary>
    public sealed record Cells(string Text, Sheet Sheet, CellRange Range) : FormulaRead(Text);

    /// <summary>A column of an input.</summary>
    public sealed record Column(string Text, string Table) : FormulaRead(Text);

    /// <summary>A span of Sheets, by its text alone.</summary>
    public sealed record Span(string Text) : FormulaRead(Text);
}

/// <summary>The cells of a sheet view's Workbook as an answer to an AI names and says them (ADR-0800, ADR-0805), and what a
/// Formula reads. The Script Core's <c>sheet-cells.ts</c>, held to the same words by the shared cases.</summary>
internal static class SheetCells
{
    /// <summary>The cell's address, with its Sheet's name where the Workbook has several.</summary>
    public static string NameOf(Workbook workbook, CellPlace place) => NameOf(workbook, place.Sheet, new CellRange(place.Address));

    /// <summary>The range's address, with its Sheet's name where the Workbook has several.</summary>
    public static string NameOf(Workbook workbook, Sheet sheet, CellRange range) =>
        workbook.Sheets.Count == 1 ? range.ToString() : FormulaEntry.ReferenceText(range, sheet.Name);

    /// <summary>The cells of the Sheet that hold a Formula, in the order they are read.</summary>
    public static List<CellAddress> FormulasOf(Sheet sheet) => [.. sheet.EntryAddresses.Where(address => sheet.GetEntry(address) is { IsFormula: true }).Order()];

    /// <summary>Whether the cell waits for the day the screen is shown on, which an answer does not know: <c>TODAY</c>'s,
    /// <c>NOW</c>'s.</summary>
    public static bool Waits(CellPlace place) => place.Sheet.GetValue(place.Address) is { IsError: true, Error: ErrorValue.GettingData };

    /// <summary>A cell's Value as it is shown, in the invariant culture, as every figure of an answer is written
    /// (ADR-0761).</summary>
    public static string Shown(CellPlace place)
    {
        var (sheet, address) = place;
        if (sheet.GetValue(address) is not { } value)
            return "empty";
        if (Waits(place))
            return "is computed on the screen";
        var shown = sheet.GetDisplayIn(address, CultureInfo.InvariantCulture);
        // What a cell shows as #### is said as the number it holds.
        return shown.CannotShow ? value.ToString() : shown.Text.Length == 0 ? "empty" : Label(shown.Text);
    }

    /// <summary>What the cell's Formula reads, in the order written, each once; nothing for a cell without one.</summary>
    public static List<FormulaRead> ReadsOf(Workbook workbook, CellPlace place)
    {
        var (sheet, address) = place;
        if (sheet.GetEntry(address)?.Formula is not { } formula)
            return [];
        var found = new SortedDictionary<int, FormulaRead>();
        // The Formula's own Sheet first: a Reference that names no Sheet is told for any, and is this one's.
        foreach (var one in workbook.Sheets.Where(other => other != sheet).Prepend(sheet))
        {
            foreach (var (start, length, cells, column) in FormulaEntry.References(formula, one.Name))
            {
                if (found.ContainsKey(start))
                    continue;
                var text = formula.Substring(start, length);
                // Jan:Mar!B2 reads a cell of each Sheet between the two, which no one range says.
                found.Add(start, text[..(text.LastIndexOf('!') + 1)].Contains(':', StringComparison.Ordinal) ? new FormulaRead.Span(text)
                    : cells is { } range ? new FormulaRead.Cells(text, one, range)
                    : new FormulaRead.Column(text, column!.Table));
            }
        }
        return [.. found.Values.DistinctBy(read => read.Text.Replace("$", "", StringComparison.Ordinal), StringComparer.Ordinal)];
    }

    /// <summary>The cells of <paramref name="range"/>, or of the whole Sheet, that hold or show anything, in the order they
    /// are read.</summary>
    public static List<CellAddress> UsedIn(Sheet sheet, CellRange? range) =>
        [.. sheet.EntryAddresses.Concat(sheet.ValueAddresses).Where(address => range is not { } within || within.Contains(address)).Distinct().Order()];

    /// <summary>The cell where the error <paramref name="place"/> shows began: the first, in the order each Formula reads
    /// them, that reads no error.</summary>
    public static CellPlace ErrorSource(Workbook workbook, CellPlace place)
    {
        var seen = new HashSet<CellPlace>();
        while (true)
        {
            seen.Add(place);
            var next = ReadsOf(workbook, place).OfType<FormulaRead.Cells>()
                .SelectMany(read => UsedIn(read.Sheet, read.Range).Select(address => new CellPlace(read.Sheet, address)))
                .Where(cell => cell.Sheet.GetValue(cell.Address) is { IsError: true })
                .Select(cell => (CellPlace?)cell).FirstOrDefault();
            if (next is not { } found || seen.Contains(found))
                return place;
            place = found;
        }
    }
}
