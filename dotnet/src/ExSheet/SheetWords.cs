using System.Globalization;
using ExGrid.Cells;
using ExGrid.Chrome;
using ExGrid.Clipboard;
using ExSheet.Engine;

namespace ExSheet;

/// <summary>
/// The sentences ExSheet says to the user, in one place. ExGrid writes no sentences of its own
/// (ADR-0035); ExSheet, as its Consumer, is where they come from.
/// </summary>
internal static class SheetWords
{
    internal static string FormulaUnreadable(FormulaSyntaxException error) =>
        string.Create(CultureInfo.InvariantCulture, $"This Formula cannot be read at character {error.Position + 1}: {error.Reason}");

    internal static string AddressUnreadable(string typed) =>
        $"'{typed}' is not a cell address. Type an address such as D200, a range such as A1:C3, a column such as B:B or a row such as 5:5.";

    internal static string Refused(SheetRefusal refusal) => refusal.Message;

    // ADR-0331 §6: taken against the Sheet shown, the command's outcome would depend on whether a press on a tab reached the instance first.
    internal static string SheetNotNamed(int sheets) =>
        $"Nothing was changed: the Workbook holds {sheets} Sheets, and the command names none. Name the Sheet it acts on.";

    internal static string EditIsOpen =>
        "Nothing was changed: a cell is being edited. Press Enter to commit the edit or Escape to cancel it, then try again.";

    // ADR-0330 §10: a save while an edit is open would quietly lack what is being typed.
    internal static string SaveWhileEditing =>
        "Nothing was saved: a cell is being edited. Press Enter to commit the edit or Escape to cancel it, then save again.";

    // ADR-0330 §10: an opening under way, said once as it starts, as a paste under way is (ADR-0240 §12).
    internal static string Opening => "Opening a file. Press Escape in the Sheet to cancel.";

    // ADR-0330 §10, as a save is refused (ADR-0048): what is being typed would be thrown away by the opening.
    internal static string OpenWhileEditing =>
        "Nothing was opened: a cell is being edited. Press Enter to commit the edit or Escape to cancel it, then open the file again.";

    internal static string Opened => "The file was opened.";

    internal static string OpeningCancelled => "Nothing was opened: the opening was cancelled. The Workbook is as it was.";

    internal static string OpeningRefused(string reason) => $"Nothing was opened, and the Workbook is as it was. {reason}";

    // ADR-0240 §12: the Escape that found the opening landed says so, in its own turn.
    internal static string OpeningAlreadyLanded => "The file had already opened: Escape cancelled nothing.";

    // ADR-0240 §12: an Escape that found the opening over — refused, or cancelled already — is said, never swallowed.
    internal static string OpeningNothingToCancel => "There was nothing to cancel: the opening had already ended.";

    internal static string EditDiscardedByOpening =>
        "What was typed was not entered: a file was opened while the cell was being edited.";

    // ADR-0071: in this state Excel formats the selected characters, and a Cell Format is per cell.
    internal static string FormatKeyWhileEditing =>
        "Nothing was formatted: a cell is being edited, and a format applies to whole cells, not to part of the text. Press Enter to commit the edit or Escape to cancel it, then try again.";

    // ADR-0050 item 14, 2026-10-02: the insert and delete keys while an edit is open.
    internal static string StructureKeyWhileEditing(bool insert) => insert
        ? "Nothing was inserted: a cell is being edited. Press Enter to commit the edit or Escape to cancel it, then try again."
        : "Nothing was deleted: a cell is being edited. Press Enter to commit the edit or Escape to cancel it, then try again.";

    // ADR-0050 item 14, 2026-10-02: Excel shifts cells over any other Selection, and ExSheet shifts none.
    internal static string StructureKeyNeedsWholeRowsOrColumns(bool insert) => insert
        ? "Nothing was inserted: select whole rows (Shift+Space) or whole columns (Ctrl+Space) to insert. A Sheet does not shift cells."
        : "Nothing was deleted: select whole rows (Shift+Space) or whole columns (Ctrl+Space) to delete. A Sheet does not shift cells.";

    // ADR-0100: the Sheet Toolbar's accessible name, and why its items cannot be pressed while an edit is open.
    internal static string ToolbarName => "Formatting";

    internal static string ToolbarWhileEditing =>
        "A cell is being edited. Press Enter to commit the edit or Escape to cancel it first.";

    // ADR-0331: the Sheet Tabs' accessible name, and why another Sheet is not shown while an edit is
    // open. A Formula shows another Sheet to point at its cells (§5); a constant does not, since what
    // Excel's tab does then is a question to Excel (ticket 12 of exsheet-workbook).
    internal static string SheetTabsName => "Sheets";

    internal static string EditSheetGone =>
        "The edit was not committed: the Sheet it was typed on is no longer in the Workbook.";

    internal static string SheetSwitchWhileEditing =>
        "Another Sheet was not shown: a cell is being edited. Press Enter to commit the edit or Escape to cancel it, then try again. While a Formula is typed, another Sheet can be shown to point at its cells.";

    // ADR-0331 §4 (exsheet-workbook ticket 06): what the Sheet Tabs add, rename, move, copy and delete,
    // said in the Sheet's live region as each is done, and why one is refused while an edit is open.
    internal static string SheetOperationWhileEditing =>
        "No Sheet was changed: a cell is being edited. Press Enter to commit the edit or Escape to cancel it, then try again.";

    internal static string SheetAdded(string name) => $"Sheet '{name}' was added.";

    internal static string SheetRenamed(string from, string to) => $"Sheet '{from}' was renamed '{to}'.";

    internal static string SheetDeleted(string name) => $"Sheet '{name}' was deleted. Ctrl+Z gives it back.";

    internal static string SheetMoved(string name, int position, int count) =>
        string.Create(CultureInfo.InvariantCulture, $"Sheet '{name}' was moved to position {position} of {count}.");

    internal static string SheetCopied(string name, string copy) => $"Sheet '{name}' was copied as '{copy}'.";

    internal static string SheetNotRenamed(string reason) => $"The Sheet was not renamed: {reason}";

    internal static string NewSheetName => "New sheet";

    internal static string SheetNameField => "Sheet name";

    internal static string SheetMenuName(string sheet) => $"Sheet '{sheet}'";

    internal static string OnlySheet => "A Workbook holds at least one Sheet.";

    internal static string SheetGone => "The Sheet is no longer in the Workbook.";

    internal static string SheetNotChanged(string reason) => $"No Sheet was changed: {reason}";

    internal static string FirstSheet => "The Sheet is already the first.";

    internal static string LastSheet => "The Sheet is already the last.";


    internal static string EditDiscardedByNewDocument =>
        "What was typed was not entered: another Sheet Document was opened while the cell was being edited.";

    internal static string EditDiscarded(EditDiscardReason reason) => reason switch
    {
        EditDiscardReason.RowLeftTheWindow =>
            "What was typed was not entered: the row being edited was scrolled too far away to be written. Go back to it and type it again.",
        EditDiscardReason.ColumnsChanged => "What was typed was not entered: the columns changed while the cell was being edited.",
        EditDiscardReason.ColumnNoLongerEditable => "What was typed was not entered: the cell stopped taking entries while it was being edited.",
        // ADR-0520: a column that asks the row. A Sheet's columns ask none, so it is said for truth's sake.
        EditDiscardReason.CellNoLongerEditable => "What was typed was not entered: the cell stopped taking entries while it was being edited.",
        // ADR-0142, decided 2026-10-08: typing that reached the Sheet after another Sheet Document was
        // opened or another Sheet shown, the two moves of order a Sheet has (ADR-0046, ADR-0331).
        EditDiscardReason.OrderMoved =>
            "What was typed was not entered: another Sheet was shown, or another Sheet Document opened, before the typing reached the Sheet, so nothing was written.",
        // ADR-0142: a grid Source replaced by another instance. ExSheet binds none, so it is said for truth's sake.
        EditDiscardReason.SourceChanged =>
            "What was typed was not entered: the data the Sheet shows was replaced while it was being typed, so nothing was written.",
        _ => "What was typed was not entered.",
    };

    internal static string PasteReadsDifferently(string field, CultureInfo culture) =>
        $"Nothing was pasted: '{field}' came as a value no culture changes, and typed under {culture.Name} it would not read as that value.";

    /// <summary>
    /// A paste of a Sheet's copy that holds a cell ExSheet marked refused, other than this Sheet's own
    /// copy of one range, whose Formulas are pasted (ADR-0047; 2026-10-12, decided with the user: a
    /// refusal is never caught, anywhere): pasted as a value, the refusal would become an Error Value a
    /// Formula can catch. <paramref name="refused"/> is the cell it was copied from.
    /// </summary>
    internal static string PasteRefusedFormula(CellAddress refused) =>
        $"Nothing was pasted: the copy holds {refused}, whose Formula ExSheet refused because it cannot answer it as Excel does. Pasted as a value, its refusal would become an Error Value a Formula can catch. To paste its Formula, copy one range alone, without the headers, and paste it into the Sheet it was copied from.";

    /// <summary>
    /// ExSheet's English for <see cref="SheetCommandIds.SummaryRefused"/>, <c>{0}</c> standing for the cell and
    /// <c>{1}</c> for what it shows, <c>#VALUE!</c> or <c>#NAME?</c>: why the Selection Summary shows no figure
    /// over a refused cell (2026-10-13, decided with the user: no figure, and why).
    /// </summary>
    internal const string SummaryRefusedEnglish =
        "No figures: ExSheet refused the Formula in {0} with {1} because it cannot answer it as Excel does, so a figure over it would not be Excel's.";

    /// <summary>
    /// Why the Selection Summary is declined over <paramref name="refused"/> (2026-10-13, decided with the
    /// user): the words for <see cref="SheetCommandIds.SummaryRefused"/> through <paramref name="label"/>,
    /// else ExSheet's English, with the cell's address for <c>{0}</c> and what it shows for <c>{1}</c>.
    /// </summary>
    internal static string SummaryRefused(CellAddress refused, string shown, Func<string, string?> label) =>
        (label(SheetCommandIds.SummaryRefused) ?? SummaryRefusedEnglish)
            .Replace("{0}", refused.ToString(), StringComparison.Ordinal)
            .Replace("{1}", shown, StringComparison.Ordinal);

    internal static string PasteTooNarrowToShow(string field, CellAddress at) =>
        $"Nothing was pasted: the field for {at} is '{field}', which is how the source shows a value too wide for its column. The source column was too narrow to show the value, so the value itself was not copied. Widen the column there and copy again.";

    internal static string PasteRefused(PasteRefusalReason reason) => reason switch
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
        PasteRefusalReason.TooLarge => "Nothing was pasted: the clipboard holds more than a paste reads at once.",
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

    /// <summary>A commit refused because the row it was opened on can no longer be found (ADR-0142,
    /// LV-20): the editor stands with the typing, and only Escape leaves it.</summary>
    internal static string CommitRefused(string address, CommitRefusalReason reason) => reason switch
    {
        // ADR-0046: in a Sheet only another Sheet Document opened in place of the one shown, or another
        // Sheet shown (ADR-0331), moves the order, and ExSheet discards an edit open across a document
        // and refuses to show another Sheet over one; said true all the same.
        CommitRefusalReason.OrderMoved =>
            $"What was typed was not entered: another Sheet was shown, or another Sheet Document opened, while {address} was being edited, so nothing was written. Press Escape to leave it.",
        CommitRefusalReason.RowLeftTheWindow =>
            $"What was typed was not entered: the row of {address} is not among the rows the Sheet holds now. Bring it back into view and press Enter again, or press Escape to leave it.",
        CommitRefusalReason.Cancelled =>
            $"What was typed was not entered: Escape called off the entry of {address} while it was being checked, so nothing was written. The text is still in the editor.",
        // A reason with no sentence here would be told as something it is not (principle 1).
        _ => throw new ArgumentOutOfRangeException(nameof(reason), reason, "A commit refusal the Sheet does not word."),
    };

    /// <summary>A commit that landed over a cell that changed while it was being edited (ADR-0142,
    /// LV-11): the editor covered the cell, so the sentence says what it replaced.</summary>
    internal static string Overwritten(string address, string seen, string replaced) =>
        $"{address} was entered over a change made while it was being edited: it showed {seen} when editing began and {replaced} just before.";

    internal static string CopyRefused(CopyRefusalReason reason) => reason switch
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

    internal static string FormatCellsTitle => "Format Cells";

    /// <summary>What a press on a grid of a Pointing Scope, or an arrow key after one, that wrote
    /// nothing tells (ADR-0058).</summary>
    internal static string PointingRefused(PointingRefusalReason reason, string table, string? column, bool tookBack) => reason switch
    {
        PointingRefusalReason.SeveralCells => tookBack
            ? $"What the press wrote was taken back: the drag reached another cell. A Formula reads one row of '{table}' by its key, and a range of cells cannot be written."
            : $"Nothing was written: more than one cell was pressed. A Formula reads one row of '{table}' by its key, and a range of cells cannot be written.",
        PointingRefusalReason.SeveralColumns => tookBack
            ? $"What the press wrote was taken back: the drag reached another column. A Formula names one column of '{table}' at a time."
            : $"Nothing was written: more than one column was pressed. A Formula names one column of '{table}' at a time.",
        PointingRefusalReason.HeaderGroup =>
            $"Nothing was written: a Header Group stands over several columns, and a Formula names one column of '{table}' at a time.",
        PointingRefusalReason.ColumnNotInTable =>
            $"Nothing was written: the column '{column}' is not a column of the Linked Table '{table}'.",
        PointingRefusalReason.NoKey =>
            $"Nothing was written: '{table}' was declared without a key, so a Formula cannot name one of its rows. Press a column's header to read the whole column.",
        PointingRefusalReason.BlankKey =>
            $"Nothing was written: this row's key in '{table}' is blank, so a Formula cannot name the row.",
        PointingRefusalReason.KeyIsAnError =>
            $"Nothing was written: this row's key in '{table}' is an error, which a lookup never finds.",
        PointingRefusalReason.RowNotArrived => "Nothing was written: this row has not arrived yet.",
        PointingRefusalReason.TableNotDeclared =>
            $"Nothing was written: this Sheet has no Linked Table '{table}' declared.",
        PointingRefusalReason.NotPointing =>
            "Nothing was written: the Formula no longer stood where a Reference can go when the press arrived.",
        PointingRefusalReason.DataEdge =>
            $"Nothing was written: Ctrl+arrow goes to the edge of the data, and the grid holds only the rows near those it shows, so where '{table}' ends is not known. Use the arrow alone.",
        PointingRefusalReason.CellNotHeld => column is null
            ? $"Nothing was written: the grid no longer holds the cell of '{table}' pointed at, so the arrow has no cell to move from. Press a cell to point again."
            : $"Nothing was written: the grid no longer shows the column '{column}' of '{table}' pointed at, so the arrow has no column to move from. Press a cell or a column's header to point again.",
        _ => "Nothing was written.",
    };

    /// <summary>What Shift and an arrow key tell after a press on a grid of a Pointing Scope
    /// (ADR-0058): refused as a range is.</summary>
    internal static string PointingExtendedByKey(string table) =>
        $"Nothing was written: Shift+arrow points at more than one cell. A Formula reads one row of '{table}' by its key, and a range of cells cannot be written.";

    internal static string NothingToUndo => "There is nothing to undo.";

    internal static string NothingToRedo => "There is nothing to redo.";
}
