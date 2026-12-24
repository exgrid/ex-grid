using ExGrid.Data.Xlsx;
using ExSheet.Engine;

namespace ExSheet.Xlsx;

/// <summary>The groups of a worksheet's rows and columns, between the file and the Sheet Document, as outline-file.ts reads and writes them (ADR-0820 §2).</summary>
internal static class OutlineFile
{
    /// <summary>The groups of a worksheet's rows, their summaries above them where <paramref name="above"/>.</summary>
    internal static OutlineLevels OfRows(IReadOnlyList<XlsxOutlineRun> runs, bool above) =>
        OutlineLevels.Of(runs.Select(run => new OutlineRun(run.First, run.Last, run.Level, run.Collapsed)), above);

    /// <summary>The groups of a worksheet's columns, their summaries left of them where <paramref name="left"/>. Of two ranges that name one column the first counts.</summary>
    internal static OutlineLevels OfColumns(IReadOnlyList<XlsxColumn> columns, bool left)
    {
        var runs = new List<OutlineRun>();
        var next = 0;
        foreach (var column in columns.OrderBy(c => c.First))
        {
            var from = Math.Max(column.First, next);
            if (column.Last < from) continue;
            next = column.Last + 1;
            if (column.OutlineLevel > 0 || column.Collapsed) runs.Add(new OutlineRun(from, column.Last, column.OutlineLevel, column.Collapsed));
        }
        return OutlineLevels.Of(runs, left);
    }

    /// <summary>
    /// The groups as they are written: a row or column keeps its mark that the group beside it is collapsed only while that group is
    /// hidden, since a mark left beside rows shown again would have Excel offer to open a group that is open.
    /// </summary>
    internal static OutlineLevels MarksInFile(OutlineLevels outline, HiddenPositions hidden)
    {
        if (!outline.Runs.Any(run => run.Collapsed)) return outline;
        var runs = new List<OutlineRun>();
        foreach (var run in outline.Runs)
        {
            if (!run.Collapsed)
            {
                runs.Add(run);
                continue;
            }
            for (var at = run.First; at <= run.Last; at++)
            {
                var beside = outline.SummaryBefore ? at + 1 : at - 1;
                var collapsed = hidden.Has(beside) && outline.LevelAt(beside) > run.Level;
                if (run.Level > 0 || collapsed) runs.Add(new OutlineRun(at, at, run.Level, collapsed));
            }
        }
        return OutlineLevels.Of(runs, outline.SummaryBefore);
    }
}
