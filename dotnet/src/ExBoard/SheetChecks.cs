using System.Globalization;
using System.Text.RegularExpressions;
using ExSheet.Engine;
using static ExBoard.SheetCells;

namespace ExBoard;

/// <summary>A cell worth looking at again, and why.</summary>
internal sealed record SheetCheck(CellPlace Place, string Text);

/// <summary>What looks wrong in a sheet's cells and gives no error (ADR-0805): Excel's Error Checking, for an AI to look at
/// again. The Script Core's <c>sheet-checks.ts</c>, held to the same words by the shared cases.</summary>
internal static partial class SheetChecks
{
    private static readonly (int Rows, int Columns)[] Axes = [(1, 0), (0, 1)];

    /// <summary>The cells of the sheet worth looking at again, in the order of its Sheets and of their rows.</summary>
    public static List<SheetCheck> Of(BoundSheetView view)
    {
        var workbook = view.Computed;
        // Where cells were moved, no address says what the Board wrote there.
        var written = view.Change is { Moved: false } change ? Workbook.Open(change.Written) : null;
        var checks = new List<SheetCheck>();
        foreach (var sheet in workbook.Sheets)
        {
            foreach (var address in sheet.EntryAddresses.Order())
            {
                var place = new CellPlace(sheet, address);
                var reads = ReadsOf(workbook, place).OfType<FormulaRead.Cells>().ToList();
                string?[] texts = [UnlikeNeighbours(workbook, place, reads), .. StopsShort(workbook, place, reads), ReadsEmpty(workbook, place, reads), TextOfNumber(workbook, place, written)];
                checks.AddRange(texts.OfType<string>().Select(text => new SheetCheck(place, text)));
            }
        }
        return checks;
    }

    private static CellAddress? At(int row, int column) =>
        row < 0 || column < 0 || row >= Sheet.RowCount || column >= Sheet.ColumnCount ? null : new CellAddress(row, column);

    // The cells on both sides hold one Formula filled along, and this one another, or a number typed over it.
    private static string? UnlikeNeighbours(Workbook workbook, CellPlace place, List<FormulaRead.Cells> reads)
    {
        var (sheet, address) = place;
        if (sheet.GetEntry(address) is not { } entry || entry.Constant is { Kind: not ValueKind.Number })
            return null;
        foreach (var (rows, columns) in Axes)
        {
            if (At(address.Row - rows, address.Column - columns) is not { } before || At(address.Row + rows, address.Column + columns) is not { } after
                || sheet.GetEntry(before) is not { IsFormula: true } first || sheet.GetEntry(after) is not { IsFormula: true } second)
                continue;
            var filled = first.MovedBy(rows, columns);
            if (!second.Equals(first.MovedBy(2 * rows, 2 * columns)) || entry.Equals(filled))
                continue;
            // Another number format is another kind of figure, and a Formula over its neighbour a subtotal.
            var format = sheet.GetNumberFormat(address);
            if (!format.Equals(sheet.GetNumberFormat(before)) || !format.Equals(sheet.GetNumberFormat(after)))
                continue;
            if (reads.Any(read => read.Sheet == sheet && (read.Range.Contains(before) || read.Range.Contains(after))))
                continue;
            return $"{NameOf(workbook, place)} holds {entry.Formula ?? SheetViewWorkbook.CellJson(sheet, address)} where "
                + $"{NameOf(workbook, new CellPlace(sheet, before))} and {NameOf(workbook, new CellPlace(sheet, after))} hold one Formula, here {filled.Formula}";
        }
        return null;
    }

    // Numbers stand between a range of the Formula's own column or row and the Formula, which reads none of them.
    private static IEnumerable<string> StopsShort(Workbook workbook, CellPlace place, List<FormulaRead.Cells> reads)
    {
        var (sheet, address) = place;
        var ranges = reads.Where(read => read.Sheet == sheet).ToList();
        foreach (var (text, _, range) in ranges)
        {
            var (first, last) = (range.First, range.Last);
            var down = first.Column == last.Column && first.Column == address.Column && first.Row < last.Row;
            var across = first.Row == last.Row && first.Row == address.Row && first.Column < last.Column;
            if (!down && !across)
                continue;
            var (rows, columns) = down ? (1, 0) : (0, 1);
            var isAfter = down ? last.Row < address.Row : last.Column < address.Column;
            var isBefore = down ? first.Row > address.Row : first.Column > address.Column;
            if (!isAfter && !isBefore)
                continue;
            var step = isAfter ? 1 : -1;
            var from = isAfter ? last : first;
            var left = new List<CellAddress>();
            for (var cell = At(from.Row + step * rows, from.Column + step * columns); cell is { } next && next != address; cell = At(next.Row + step * rows, next.Column + step * columns))
            {
                if (sheet.GetValue(next) is not { Kind: ValueKind.Number } || ranges.Any(read => read.Range.Contains(next)))
                    break;
                // A total above an average reads the same range, and is no part of it.
                if (ReadsOf(workbook, new CellPlace(sheet, next)).OfType<FormulaRead.Cells>().Any(read => read.Sheet == sheet && read.Range.Contains(first)))
                    break;
                left.Add(next);
            }
            if (left.Count == 0)
                continue;
            var (start, end) = isAfter ? (left[0], left[^1]) : (left[^1], left[0]);
            var omitted = NameOf(workbook, new CellPlace(sheet, start)) + (left.Count == 1 ? "" : $":{end}");
            yield return $"{NameOf(workbook, place)} reads {text.Replace("$", "", StringComparison.Ordinal)} and leaves out {omitted}, which {(left.Count == 1 ? "holds a number" : "hold numbers")} beside it";
        }
    }

    private static string? ReadsEmpty(Workbook workbook, CellPlace place, List<FormulaRead.Cells> reads)
    {
        if (place.Sheet.GetEntry(place.Address)?.Formula is not { } formula || AsksOfEmpty().IsMatch(formula))
            return null;
        var empty = reads.Where(read => read.Range.First == read.Range.Last && read.Sheet.GetValue(read.Range.First) is null)
            .Select(read => NameOf(workbook, new CellPlace(read.Sheet, read.Range.First))).ToList();
        return empty.Count == 0 ? null : $"{NameOf(workbook, place)} reads {string.Join(", ", empty)}, which {(empty.Count == 1 ? "is" : "are")} empty";
    }

    // A number the user set as text: one the Board wrote had to be said to be text (ADR-0800), and is meant.
    private static string? TextOfNumber(Workbook workbook, CellPlace place, Workbook? written)
    {
        var (sheet, address) = place;
        if (written is null || sheet.GetEntry(address) is not { Constant: { Kind: ValueKind.Text } constant } entry)
            return null;
        if (entry.Equals(written.Find(sheet.Name)?.GetEntry(address)) || Entry.Parse(constant.Text, CultureInfo.InvariantCulture)?.Constant is not { Kind: ValueKind.Number })
            return null;
        return $"{NameOf(workbook, place)} holds the text {Words.JsonText(constant.Text)}, which no sum adds";
    }

    // A Formula that asks whether a cell is empty reads one on purpose.
    [GeneratedRegex(@"\b(?:IFS?|IFERROR|IFNA|ISBLANK|COUNTA|COUNTBLANK|N|T)\(", RegexOptions.CultureInvariant | RegexOptions.ECMAScript)]
    private static partial Regex AsksOfEmpty();
}
