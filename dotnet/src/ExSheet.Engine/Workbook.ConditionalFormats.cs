namespace ExSheet.Engine;

/// <summary>What the Conditional Formats of the Workbook's Sheets are judged from, and when they are judged again (ADR-0770).</summary>
public sealed partial class Workbook
{
    /// <summary>Whether what a Conditional Format shows may have moved since the operation under way began.</summary>
    private bool _looksMoved;

    private Sheet.SettledSheets? _settled;

    /// <summary>How many times what a Conditional Format shows may have moved: a look judged at another count is judged again.</summary>
    internal int LooksVersion { get; private set; }

    /// <summary>Every Sheet as its Conditional Formats' Formulas read it, until something they may read moves.</summary>
    internal Sheet.SettledSheets SettledReaders => _settled ??= new Sheet.SettledSheets(this);

    /// <summary>Counts what may have moved what a Conditional Format shows: a Value, a rule, a hidden row, the day.</summary>
    internal void ForgetLooks()
    {
        LooksVersion++;
        _looksMoved = true;
        _settled = null;
    }

    /// <summary>Computes <paramref name="readers"/> again after something moved that no cell holds: a row hidden or filtered, the Sheet Day, the seed.</summary>
    private WorkbookChange RecalculateReaders(HashSet<SheetCell> readers)
    {
        var shown = _shown;
        return Collecting(shown, () =>
        {
            ForgetLooks();
            return readers.Count == 0 ? SheetChange.None : shown.RecalculateCells(readers);
        });
    }
}
