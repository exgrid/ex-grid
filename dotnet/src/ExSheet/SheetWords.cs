using ExGrid.Cells;
using ExGrid.Chrome;
using ExGrid.Clipboard;

namespace ExSheet;

/// <summary>
/// ExSheet's own English for the refusals a Consumer may put in other words, which <see cref="SheetCommandIds.EnglishFor"/>
/// answers by their ids. The Sheet itself says them, and every other sentence, from the Script Core's words
/// (<c>packages/sheet/src/sheet-words.ts</c>, ADR-0370). ExGrid writes no sentences of its own (ADR-0035).
/// </summary>
internal static class SheetWords
{
    /// <summary>
    /// ExSheet's English for <see cref="SheetCommandIds.SummaryRefused"/>, <c>{0}</c> standing for the cell and
    /// <c>{1}</c> for what it shows, <c>#VALUE!</c> or <c>#NAME?</c>: why the Selection Summary shows no figure
    /// over a refused cell (2026-10-13, decided with the user: no figure, and why).
    /// </summary>
    internal const string SummaryRefusedEnglish =
        "No figures: ExSheet refused the Formula in {0} with {1} because it cannot answer it as Excel does, so a figure over it would not be Excel's.";

    private static string PasteRefused(PasteRefusalReason reason) => reason switch
    {
        PasteRefusalReason.EmptySelection => "Select a cell to paste into.",
        PasteRefusalReason.SingleCellTarget => "Nothing was pasted: select a range of the copied block's shape.",
        PasteRefusalReason.ShapeMismatch =>
            "Nothing was pasted: the selection is not a whole multiple of the copied block. Select one cell, or a range the block repeats over exactly.",
        PasteRefusalReason.DisjointTarget =>
            "Nothing was pasted: a block of several cells cannot be pasted into a selection of several ranges. Select one range.",
        PasteRefusalReason.TargetNotEditable => "Nothing was pasted: the selection covers cells that cannot be written.",
        // ADR-0520: a column that asks the row. A Sheet's columns ask none, so these are said for truth's sake.
        PasteRefusalReason.TargetCellNotEditable => "Nothing was pasted: the selection covers cells that cannot be written.",
        PasteRefusalReason.TargetRowsUnavailable => "Nothing was pasted: the cells of the selection could not be read.",
        // Of a paste and of a fill key alike: what a fill would read, or a target's cells to ask, may be too large too.
        PasteRefusalReason.TooLarge => "Nothing was changed: that is more than the Sheet reads at once. Use a smaller block.",
        PasteRefusalReason.Unreadable => "Nothing was pasted: the clipboard could not be read. Paste again.",
        PasteRefusalReason.Cancelled => "Nothing was pasted: the paste was cancelled.",
        // ADR-0460: {0} is the Sheet's last cell, XFD1048576 or the Sheet Size's, which the Sheet fills in.
        PasteRefusalReason.SpillPastExtent => "Nothing was pasted: the block would run past the Sheet's edge ({0}).",
        PasteRefusalReason.NothingToFillFrom =>
            "Nothing was filled: there is no row above the selection, or column to its left, to fill from.",
        PasteRefusalReason.MultipleRanges => "Nothing was filled: a fill works on one range. Select one range.",
        PasteRefusalReason.SourceUnavailable => "Nothing was filled: the cells to fill from could not be read.",
        // ADR-0142: a grid Source replaced by another instance. ExSheet binds none, so it is said for truth's sake.
        PasteRefusalReason.SourceChanged =>
            "Nothing was entered: the data the Sheet shows was replaced before it landed, so nothing was written. Select the cells again.",
        // ADR-0142, ADR-0046: a Sheet's rows are places, and its Row Sequence Version moves only when
        // another Sheet Document is opened in place of the one shown, or another Sheet shown (ADR-0331).
        PasteRefusalReason.OrderMoved =>
            "Nothing was entered: another Sheet was shown, or another Sheet Document opened, after the cells were selected, so nothing was written. Select the cells again.",
        // A reason with no sentence here would be told as something it is not (principle 1).
        _ => throw new ArgumentOutOfRangeException(nameof(reason), reason, "A paste refusal the Sheet does not word."),
    };

    private static string CopyRefused(CopyRefusalReason reason) => reason switch
    {
        CopyRefusalReason.EmptySelection => "Select the cells to copy.",
        CopyRefusalReason.MisalignedShape =>
            "Nothing was copied: the selected ranges do not line up into one block. Select ranges that share their rows or their columns.",
        CopyRefusalReason.TooLarge => "Nothing was copied: the selection holds more cells than a copy carries.",
        CopyRefusalReason.RowsUnavailable => "Nothing was copied: the rows of the selection could not be read.",
        CopyRefusalReason.ClipboardUnavailable => "Nothing was copied: the browser refused the clipboard, which still holds what it held before.",
        _ => "Nothing was copied.",
    };

    // The grid's refusals by the id of their words (ADR-0203): the Sheet answers them through the
    // grid's label seam, so the grid announces a refusal on a Sheet once, in these words. A Sheet's
    // paste may spill (ADR-0050 item 3), so the grid asks for a shape mismatch by its may-spill id; the
    // Sheet's words for it already offer one cell, and answer both ids.
    private static readonly Dictionary<string, string> Refusals =
        Enum.GetValues<PasteRefusalReason>().Select(reason => (RefusalLabelIds.For(reason), PasteRefused(reason)))
            .Concat(Enum.GetValues<PasteRefusalReason>().Select(reason => (RefusalLabelIds.For(reason, pasteMaySpill: true), PasteRefused(reason))))
            .Concat(Enum.GetValues<CopyRefusalReason>().Select(reason => (RefusalLabelIds.For(reason), CopyRefused(reason))))
            .DistinctBy(pair => pair.Item1, StringComparer.Ordinal)
            .ToDictionary(pair => pair.Item1, pair => pair.Item2, StringComparer.Ordinal);

    /// <summary>The Sheet's words for a refusal's id, or null for an id that is not a refusal's.</summary>
    internal static string? RefusalWords(string id) => Refusals.GetValueOrDefault(id);
}
