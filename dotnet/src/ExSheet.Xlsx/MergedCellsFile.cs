using ExGrid.Data.Xlsx;
using ExSheet.Engine;

namespace ExSheet.Xlsx;

/// <summary>
/// A Sheet's Merged Cells across a file (ADR-0877 section 7), as merged-cells-file.ts carries them: every merge that hides
/// nothing, both ways. A merge over cells that hold values opens as those cells, and the Open Report says so.
/// </summary>
internal static class MergedCellsFile
{
    /// <summary>The Merged Cells read from a file, and what of them the Open Report says: a <see cref="NotCarriedKind.MergedCells"/>
    /// entry's details.</summary>
    internal sealed record FileMergedCells(MergedCells Merged, IReadOnlyList<string> NotCarried);

    /// <summary>
    /// The Merged Cells a Sheet opens with: the file's, but for one a covered cell of which holds something, which Excel hides and
    /// counts and a Sheet never holds, or one over a table's cells (its range is the detail), and none at all where two share a cell (<c>shared</c>), as Excel
    /// drops them all from such a file. A reference the file layer could not read is <c>unread</c>.
    /// </summary>
    internal static FileMergedCells FromFile(IReadOnlyList<XlsxMergedCell> read, IReadOnlyList<string> notRead, IEnumerable<SheetDocumentCell> cells, IEnumerable<AnnotatedCell> annotations, IEnumerable<CellRange> tables)
    {
        string[] unread = notRead.Count > 0 ? ["unread"] : [];
        if (read.Count == 0) return new FileMergedCells(MergedCells.None, unread);
        CellRange[] ranges = [.. read.Select(cell => new CellRange(new CellAddress(cell.FirstRow, cell.FirstColumn), new CellAddress(cell.LastRow, cell.LastColumn)))];
        if (MergedCells.Sharing(ranges) is not null) return new FileMergedCells(MergedCells.None, ["shared", .. unread]);
        var all = MergedCells.Of(ranges);
        var hiding = new HashSet<CellRange>();
        foreach (var address in cells.Where(cell => cell.Entry is not null).Select(cell => cell.Address).Concat(annotations.Select(cell => cell.Address)))
        {
            if (all.At(address) is { } over && over.First != address) hiding.Add(over);
        }
        foreach (var table in tables) hiding.UnionWith(all.Touching(table));
        if (hiding.Count == 0) return new FileMergedCells(all, unread);
        // The first in reading order stands for them all, as a Sheet's first cell of a kind does.
        return new FileMergedCells(MergedCells.Of(all.Ranges.Where(range => !hiding.Contains(range))), [all.Ranges.First(hiding.Contains).ToString(), .. unread]);
    }

    /// <summary>The Merged Cells as the file layer writes them.</summary>
    internal static IReadOnlyList<XlsxMergedCell> ToFile(MergedCells merged) =>
        [.. merged.Ranges.Select(range => new XlsxMergedCell(range.First.Row, range.First.Column, range.Last.Row, range.Last.Column))];
}
