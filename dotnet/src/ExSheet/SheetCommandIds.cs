namespace ExSheet;

/// <summary>
/// The ids of the commands ExSheet adds to the grid's Context Menu (ADR-0036). A command carries
/// no label: the menu asks <c>ExSheet.CommandLabel</c> for the wording of an id, and ExSheet's
/// own English stands where that says nothing. The ids are stable, so a Consumer can translate
/// them.
/// </summary>
public static class SheetCommandIds
{
    /// <summary>Inserts as many rows as the Selection spans, above it (ADR-0046).</summary>
    public const string InsertRows = "exsheet.insert-rows";

    /// <summary>Deletes the rows the Selection spans (ADR-0046).</summary>
    public const string DeleteRows = "exsheet.delete-rows";

    /// <summary>Inserts as many columns as the Selection spans, to its left (ADR-0046).</summary>
    public const string InsertColumns = "exsheet.insert-columns";

    /// <summary>Deletes the columns the Selection spans (ADR-0046).</summary>
    public const string DeleteColumns = "exsheet.delete-columns";

    /// <summary>Merges each range of the Selection into one Merged Cell (ADR-0877), as <see cref="MergeCellsItem"/>'s Merge Cells
    /// does. It stands where the Selection holds more than one cell to merge.</summary>
    public const string MergeCells = "exsheet.merge-cells";

    /// <summary>Unmerges every Merged Cell the Selection reaches (ADR-0877). It stands where there is one.</summary>
    public const string UnmergeCells = "exsheet.unmerge-cells";

    /// <summary>Hides the rows of a Selection of whole rows (ADR-0731), as <c>ExSheet.HideRowsAsync</c> does.</summary>
    public const string HideRows = "exsheet.hide-rows";

    /// <summary>Shows the rows hidden inside a Selection of whole rows (ADR-0731), as <c>ExSheet.UnhideRowsAsync</c> does.</summary>
    public const string UnhideRows = "exsheet.unhide-rows";

    /// <summary>Hides the columns of a Selection of whole columns (ADR-0731), as <c>ExSheet.HideColumnsAsync</c> does.</summary>
    public const string HideColumns = "exsheet.hide-columns";

    /// <summary>Shows the columns hidden inside a Selection of whole columns (ADR-0731), as <c>ExSheet.UnhideColumnsAsync</c> does.</summary>
    public const string UnhideColumns = "exsheet.unhide-columns";

    /// <summary>Sorts the Selection's range, or the current region round one cell, A to Z by the Focus's column (ADR-0732).</summary>
    public const string SortAscending = "exsheet.sort-ascending";

    /// <summary>Sorts as <see cref="SortAscending"/> does, Z to A (ADR-0732).</summary>
    public const string SortDescending = "exsheet.sort-descending";

    /// <summary>Opens the Sort dialog over the Selection's range, or the current region round one cell (ADR-0732).</summary>
    public const string CustomSort = "exsheet.custom-sort";

    /// <summary>Begins a Comment Thread on the Focus's cell, offered where the cell has neither a Note nor a thread (ADR-0776).</summary>
    public const string NewComment = "exsheet.new-comment";

    /// <summary>Writes a Note on the Focus's cell, offered where the cell has neither a Note nor a thread (ADR-0776).</summary>
    public const string NewNote = "exsheet.new-note";

    /// <summary>Opens the Comment Thread of the Focus's cell for a reply (ADR-0776).</summary>
    public const string ReplyToComment = "exsheet.reply-to-comment";

    /// <summary>Takes the Comment Thread of the Focus's cell away, its replies with it (ADR-0776).</summary>
    public const string DeleteComment = "exsheet.delete-comment";

    /// <summary>Opens the Note of the Focus's cell (ADR-0776).</summary>
    public const string EditNote = "exsheet.edit-note";

    /// <summary>Takes the Note of the Focus's cell away (ADR-0776).</summary>
    public const string DeleteNote = "exsheet.delete-note";

    /// <summary>Opens Format Cells over the Selection (ADR-0071), as <c>ExSheet.OpenFormatCellsAsync</c> does.</summary>
    public const string FormatCells = "exsheet.format-cells";

    /// <summary>
    /// The words the Selection Summary shows in place of its figures when the Selection holds a cell
    /// whose Formula ExSheet refused (a Refused Formula, its cell <c>#VALUE!</c> or <c>#NAME?</c>): no figure is shown
    /// over it, since Excel would answer that Formula. Not a command; asked as a refusal's words are
    /// (ADR-0203) — a substituted Chrome's, else <c>ExSheet.CommandLabel</c> — so a Consumer can
    /// translate it. In the words,
    /// <c>{0}</c> stands for the refused cell's address, the first in reading order, and <c>{1}</c> for
    /// what that cell shows.
    /// </summary>
    public const string SummaryRefused = "exsheet.summary-refused";

    /// <summary>
    /// ExSheet's own English for one of its ids, or null for an id that is not ExSheet's: what the
    /// menu shows where <c>ExSheet.CommandLabel</c> says nothing, and what a substituted Chrome,
    /// which words a command from its id (ADR-0036), falls back to for ExSheet's. It also words the
    /// grid's refusals of a paste or a copy (<c>RefusalLabelIds</c>) in the Sheet's terms, so that the
    /// grid announces a refusal on a Sheet once, in the Sheet's words (ADR-0203). The words of a paste refused for
    /// running past the Sheet's edge hold <c>{0}</c>, which the Sheet fills with its last cell: <c>XFD1048576</c>, or
    /// the last cell of a smaller <c>SheetSize</c> (ADR-0460).
    /// </summary>
    /// <param name="id">The id of a command, or of a refusal's words.</param>
    public static string? EnglishFor(string id) => id switch
    {
        InsertRows => "Insert rows above",
        DeleteRows => "Delete rows",
        InsertColumns => "Insert columns to the left",
        DeleteColumns => "Delete columns",
        HideRows => "Hide rows",
        UnhideRows => "Unhide rows",
        HideColumns => "Hide columns",
        UnhideColumns => "Unhide columns",
        MergeCells => "Merge cells",
        UnmergeCells => "Unmerge cells",
        SortAscending => "Sort A to Z",
        SortDescending => "Sort Z to A",
        CustomSort => "Custom Sort…",
        NewComment => "New Comment",
        NewNote => "New Note",
        ReplyToComment => "Reply to Comment",
        DeleteComment => "Delete Comment",
        EditNote => "Edit Note",
        DeleteNote => "Delete Note",
        FormatCells => "Format Cells…",
        SummaryRefused => SheetWords.SummaryRefusedEnglish,
        _ => SheetFindLabelIds.EnglishFor(id) ?? SheetWords.RefusalWords(id),
    };
}
