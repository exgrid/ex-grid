namespace ExGrid.Chrome;

/// <summary>
/// The built-in Chrome's wording for the commands the core defines (ADR-0036), for the
/// accessible names of the core's own fields (<see cref="GridLabelIds"/>, ADR-0036/0051), and for
/// every refusal of a paste or a copy (<see cref="RefusalLabelIds"/>, ADR-0203), which the root's live
/// region announces: where a next step exists, the words say it.
///
/// These strings live in this assembly and belong to the <b>default Chrome</b>, not to the
/// core's decisions: the core says which commands exist by <c>Id</c>, and what they are
/// called is rendering. A substituted Chrome resolves its own wording from the same
/// ids and never sees this table — except a refusal's, which the grid says itself and leaves to
/// this table where the Chrome answers no words of its own (<see cref="IGridChrome.Words"/>); a
/// Consumer keeping the built-in menu replaces it a command at a time through
/// <c>ExGrid.CommandLabel</c>, which is what makes the menu translatable without reimplementing
/// it.
///
/// English is the default because a default has to be something, not because the grid
/// has an opinion about the reader's language.
/// </summary>
public static class BuiltInCommandLabels
{
    /// <summary>The wording for a command id, or the id itself when it is one this
    /// table does not know — a Consumer's own command reaching the built-in menu
    /// without a label is shown by name rather than blank, which says what happened.</summary>
    public static string For(string id) => id switch
    {
        GridCommandIds.SortAscending => "Sort ascending",
        GridCommandIds.SortDescending => "Sort descending",
        GridCommandIds.ClearFilter => "Clear filter",
        GridCommandIds.Hide => "Hide this column",
        GridCommandIds.Pin => "Pin up to this column",
        GridCommandIds.PinTrailing => "Pin from this column to the right",
        GridCommandIds.Unpin => "Unpin all columns",
        GridCommandIds.SizeToFit => "Size to fit",
        GridCommandIds.MoveLeft => "Move left",
        GridCommandIds.MoveRight => "Move right",
        GridCommandIds.ColumnWidth => "Column width…",
        GridCommandIds.GroupBy => "Group by this column",
        GridCommandIds.Ungroup => "Stop grouping by this column",
        GridCommandIds.AddComputedColumn => "Add computed column…",
        GridCommandIds.EditComputedColumn => "Edit computed column…",
        GridCommandIds.RemoveComputedColumn => "Remove computed column",
        GridLabelIds.GroupPanel => "Grouped by",
        GridLabelIds.GroupPanelEmpty => "Drag a column header here to group by it",
        GridLabelIds.GroupPanelRemove => "Stop grouping by {label}",
        GridCommandIds.Columns => "Columns…",
        GridCommandIds.SelectColumn => "Select column",
        GridCommandIds.ResizeColumn => "Resize by dragging",
        GridCommandIds.MoveColumn => "Move by dragging",
        ColumnPanelLabelIds.Title => "Columns",
        ColumnPanelLabelIds.Search => "Find a column",
        ColumnPanelLabelIds.All => "All columns",
        ColumnPanelLabelIds.Pinned => "Pinned",
        ColumnPanelLabelIds.Scrolling => "Not pinned",
        ColumnPanelLabelIds.PinnedTrailing => "Pinned at the right",
        ColumnPanelLabelIds.MoveUp => "Move {column} up",
        ColumnPanelLabelIds.MoveDown => "Move {column} down",
        ColumnPanelLabelIds.Moved => "{column}: {position} of {count}",
        ColumnPanelLabelIds.NoneFound => "No column has these words.",
        ColumnPanelLabelIds.NoneShown => "Show at least one column.",
        ColumnPanelLabelIds.Apply => "OK",
        ColumnPanelLabelIds.Cancel => "Cancel",
        FilterBuilderLabelIds.Open => "Conditions…",
        FilterBuilderLabelIds.Title => "Conditions",
        FilterBuilderLabelIds.Clear => "Clear the conditions",
        FilterBuilderLabelIds.All => "All of these hold",
        FilterBuilderLabelIds.Any => "Any of these holds",
        FilterBuilderLabelIds.Combinator => "How the conditions combine",
        FilterBuilderLabelIds.AddCondition => "Add condition",
        FilterBuilderLabelIds.AddGroup => "Add group",
        FilterBuilderLabelIds.RemoveCondition => "Remove this condition",
        FilterBuilderLabelIds.RemoveGroup => "Remove this group",
        FilterBuilderLabelIds.Column => "Column",
        FilterBuilderLabelIds.Operator => "Operator",
        FilterBuilderLabelIds.Value => "Value",
        FilterBuilderLabelIds.ValueMissing => "Enter a value.",
        FilterBuilderLabelIds.And => "and",
        FilterBuilderLabelIds.Or => "or",
        ColumnWidthLabelIds.Title => "Column width, " + ColumnWidthLabelIds.ColumnPlaceholder,
        ColumnWidthLabelIds.Field => "Width in pixels",
        ColumnWidthLabelIds.Apply => "OK",
        ColumnWidthLabelIds.Cancel => "Cancel",
        ColumnWidthLabelIds.OutOfRange =>
            "Enter a whole number from " + ColumnWidthLabelIds.MinPlaceholder + " to " + ColumnWidthLabelIds.MaxPlaceholder + ".",
        ComputedColumnLabelIds.AddTitle => "New computed column",
        ComputedColumnLabelIds.EditTitle => "Computed column, " + ComputedColumnLabelIds.ColumnPlaceholder,
        ComputedColumnLabelIds.Name => "Column name",
        ComputedColumnLabelIds.Formula => "Formula",
        ComputedColumnLabelIds.Insert => "Insert a column",
        ComputedColumnLabelIds.Format => "Number format",
        ComputedColumnLabelIds.Plain => "As computed",
        ComputedColumnLabelIds.Apply => "OK",
        ComputedColumnLabelIds.Cancel => "Cancel",
        ComputedColumnLabelIds.NoName => "Give the column a name.",
        ComputedColumnLabelIds.NoColumn => "The formula reads no column. Press a column to insert it.",
        ComputedColumnLabelIds.UnknownColumn => "There is no column “" + ComputedColumnLabelIds.ColumnPlaceholder + "”.",
        ComputedColumnLabelIds.NotANumber => "The column “" + ComputedColumnLabelIds.ColumnPlaceholder + "” holds no numbers.",
        ComputedColumnLabelIds.Circle => "“" + ComputedColumnLabelIds.ColumnPlaceholder + "” is itself computed from this column.",
        ComputedColumnLabelIds.ZeroDivisor => "The formula divides by 0.",
        ComputedColumnLabelIds.OpenParenthesis => "A parenthesis is not closed.",
        ComputedColumnLabelIds.Function => ComputedColumnLabelIds.NamePlaceholder + " cannot be used here. The formula takes + - * / and parentheses.",
        ComputedColumnLabelIds.WholeColumn => "[" + ComputedColumnLabelIds.ColumnPlaceholder + "] is the whole column. Write [@" + ComputedColumnLabelIds.ColumnPlaceholder + "] for this row's value.",
        ComputedColumnLabelIds.Unfinished => "The formula is not finished.",
        ComputedColumnLabelIds.Unread => "The formula cannot be read at character " + ComputedColumnLabelIds.AtPlaceholder + ".",
        ColumnEditorLabelIds.NotAChoice => "“" + ColumnEditorLabelIds.TextPlaceholder + "” is not one of the choices.",
        ColumnEditorLabelIds.BelowMin =>
            ColumnEditorLabelIds.TextPlaceholder + " is below the smallest number allowed, " + ColumnEditorLabelIds.MinPlaceholder + ".",
        ColumnEditorLabelIds.AboveMax =>
            ColumnEditorLabelIds.TextPlaceholder + " is above the largest number allowed, " + ColumnEditorLabelIds.MaxPlaceholder + ".",
        ColumnEditorLabelIds.BeforeMin =>
            ColumnEditorLabelIds.TextPlaceholder + " is before the first day allowed, " + ColumnEditorLabelIds.MinPlaceholder + ".",
        ColumnEditorLabelIds.AfterMax =>
            ColumnEditorLabelIds.TextPlaceholder + " is after the last day allowed, " + ColumnEditorLabelIds.MaxPlaceholder + ".",
        ColumnEditorLabelIds.PreviousMonth => "Previous month",
        ColumnEditorLabelIds.NextMonth => "Next month",
        ColumnEditorLabelIds.MoreChoices =>
            ColumnEditorLabelIds.ShownPlaceholder + " of " + ColumnEditorLabelIds.CountPlaceholder + " choices. Type to narrow the list.",
        ColumnEditorLabelIds.ChoicesNotArrived =>
            "The choices for this cell could not be read, so nothing was written. Press Escape and edit the cell again.",
        GridLabelIds.CellEditor => GridLabelIds.ColumnPlaceholder + ", row " + GridLabelIds.RowPlaceholder,
        GridLabelIds.EditorModeEnter => "Enter mode",
        GridLabelIds.EditorModeEdit => "Edit mode",
        GridLabelIds.EditorModePoint => "Point mode",
        GridLabelIds.EditDialogCommit => "OK",
        GridLabelIds.EditDialogCancel => "Cancel",
        GridCommandIds.Copy => "Copy",
        GridCommandIds.Paste => "Paste",
        GridCommandIds.Fill => "Fill",
        GridCommandIds.Edit => "Edit",
        GridCommandIds.Clear => "Clear contents",
        GridCommandIds.InsertRowsAbove => "Insert rows above",
        GridCommandIds.InsertRowsBelow => "Insert rows below",
        GridCommandIds.DeleteRows => "Delete rows",
        EmptyLabelIds.NoRows => "There are no rows.",
        EmptyLabelIds.NoMatch => "No row matches the filter.",
        EmptyLabelIds.Clear => "Clear the filter",
        CopyNoticeLabelIds.UnderWay => "Copying…",
        CopyNoticeLabelIds.Progress => "Copying… {percent}%",
        CopyNoticeLabelIds.Started => "Copying. Press Escape to cancel.",
        CopyNoticeLabelIds.Cancel => "Cancel",
        CopyNoticeLabelIds.Landed => "Copied {count} cells.",
        CopyNoticeLabelIds.LandedOne => "Copied 1 cell.",
        CopyNoticeLabelIds.Cancelled => "The copy was cancelled. The clipboard holds what it held before.",
        RowLabelIds.Added => "Rows added: {count}.",
        RowLabelIds.AddedHidden => "Rows added: {count}. Not all of them are shown: a filter leaves them out.",
        RowLabelIds.Deleted => "Rows deleted: {count}.",
        RowLabelIds.RefusedEmptySelection => "No row is selected. Select a cell in the row first.",
        RowLabelIds.RefusedWholeColumns => "Nothing was done: whole columns are selected. Select the rows first.",
        GridCommandIds.RowHeight => "Row height…",
        GridCommandIds.FitRowHeight => "Fit row height",
        RowHeightLabelIds.Title => "Row height, " + RowHeightLabelIds.RowPlaceholder,
        RowHeightLabelIds.Field => "Height in pixels",
        RowHeightLabelIds.FieldInPoints => "Height in points",
        RowHeightLabelIds.Apply => "OK",
        RowHeightLabelIds.Cancel => "Cancel",
        RowHeightLabelIds.OutOfRange =>
            "Enter a whole number from " + RowHeightLabelIds.MinPlaceholder + " to " + RowHeightLabelIds.MaxPlaceholder + ".",
        RowHeightLabelIds.OutOfRangeInPoints => "Enter a number from " + RowHeightLabelIds.MinPlaceholder + " to " + RowHeightLabelIds.MaxPlaceholder + ".",
        GridLabelIds.FillBar => "Drag the handle over the cells to fill",
        GridLabelIds.FillApply => "Apply",
        GridLabelIds.FillCancel => "Cancel",
        GridLabelIds.EditDialogPoint => "Select cells",
        GridLabelIds.EditDialogPointing => "Tap a cell, or drag its handle over a range",
        GridLabelIds.EditDialogPointDone => "Done",
        GridLabelIds.EditDialogPointCancel => "Cancel",
        GridCommandIds.CopyWithHeaders => "Copy with headers",
        GridLabelIds.Grid => "Grid",
        GridLabelIds.NameBox => "Name Box",
        GridLabelIds.SearchBox => "Search the rows",
        GridLabelIds.SearchBoxClear => "Clear the search",
        GridLabelIds.FilterRowField => "Filter {label}",
        GridLabelIds.FormulaBar => "Formula Bar",
        GridLabelIds.PasteUnderWay => "Pasting. Press Escape to cancel.",
        GridLabelIds.PasteAlreadyLanded => "The paste had already been made, so it was not cancelled.",
        ReloadNoticeLabelIds.Script => "This page holds another version of the grid's script. Reload the page.",
        ReloadNoticeLabelIds.Stylesheet => "This page holds another version's stylesheet. Reload the page.",
        KeyRefusalLabelIds.TabBeforeRelease =>
            "Tab was pressed before Escape had let the keyboard leave the grid, so the keyboard stayed. Press Tab again to leave.",
        KeyRefusalLabelIds.RowCommandTargetLeft => "The row is no longer available. Repeat the command on the current data.",
        KeyRefusalLabelIds.ActionWithheld => "Nothing was done: the row no longer offers that action.",
        KeyRefusalLabelIds.KeyboardDidNotArrive =>
            "Keys typed while the grid was still answering were not carried out: the keyboard did not arrive where they could be.",
        KeyRefusalLabelIds.LostOnTheWay =>
            "Input made while the connection to the server was lost was not carried out. Make it again.",
        FindPanelLabelIds.Title => "Find",
        SummaryLabelIds.Average => "Average",
        SummaryLabelIds.Count => "Count",
        SummaryLabelIds.NumericalCount => "Numerical Count",
        SummaryLabelIds.Min => "Min",
        SummaryLabelIds.Max => "Max",
        SummaryLabelIds.Sum => "Sum",
        SummaryLabelIds.Pending => "Calculating…",
        SummaryLabelIds.Menu => "Status bar figures",
        FindPanelLabelIds.Field => "Find what",
        FindPanelLabelIds.MatchCase => "Match case",
        FindPanelLabelIds.WholeCell => "Match entire cell contents",
        FindPanelLabelIds.Next => "Find next",
        FindPanelLabelIds.Previous => "Find previous",
        FindPanelLabelIds.NotFound => "No match",
        FindPanelLabelIds.FoundInHeader => "Found in the header " + FindPanelLabelIds.ColumnPlaceholder,
        FindPanelLabelIds.OrderChanged => "The rows moved; find again",
        FindPanelLabelIds.SourceChanged => "The data was replaced; find again",
        FindPanelLabelIds.ReplaceTitle => "Find and Replace",
        FindPanelLabelIds.ReplaceField => "Replace with",
        FindPanelLabelIds.Replace => "Replace",
        FindPanelLabelIds.ReplaceAll => "Replace All",
        FindPanelLabelIds.Replaced => "Replaced " + FindPanelLabelIds.CountPlaceholder + " cells.",
        FindPanelLabelIds.ReplacedOne => "Replaced 1 cell.",
        FindPanelLabelIds.ReplaceRefused => "Nothing was replaced.",
        FindPanelLabelIds.ReplaceRefusedCell =>
            "Row " + FindPanelLabelIds.RowPlaceholder + ", " + FindPanelLabelIds.ColumnPlaceholder + ": "
            + FindPanelLabelIds.ReasonPlaceholder + ".",
        FindPanelLabelIds.ReplaceRefusedMore => "And " + FindPanelLabelIds.CountPlaceholder + " more.",
        FindPanelLabelIds.NotEditable => "this column cannot be edited",
        FindPanelLabelIds.CellNotEditable => "this cell cannot be edited",
        FindPanelLabelIds.FindAll => "Find All",
        FindPanelLabelIds.FindAllList => "Matches",
        FindPanelLabelIds.FindAllFound => FindPanelLabelIds.CountPlaceholder + " cells found",
        FindPanelLabelIds.FindAllFoundOne => "1 cell found",
        FindPanelLabelIds.FindAllNone => "No cells found",
        FindPanelLabelIds.FindAllInRow => "Row " + FindPanelLabelIds.RowPlaceholder + ", " + FindPanelLabelIds.ColumnPlaceholder,
        FindPanelLabelIds.FindAllInLabelledRow => FindPanelLabelIds.RowPlaceholder + ", " + FindPanelLabelIds.ColumnPlaceholder,
        FindPanelLabelIds.FindAllInHeader => "Header " + FindPanelLabelIds.ColumnPlaceholder,
        // ADR-0203: a paste, a fill and Delete go through one gate (ADR-0035), so a reason any of
        // them can meet is worded for all three; one only a paste or a fill meets says which.
        RefusalLabelIds.PasteEmptySelection => "Nothing was changed: no cell is selected. Select the cells first.",
        RefusalLabelIds.PasteSingleCellTarget =>
            "Nothing was pasted: the copied block would spill out of the one selected cell. Select a range of the copied block's shape.",
        RefusalLabelIds.PasteShapeMismatch =>
            "Nothing was pasted: the selection is not a whole multiple of the copied block. Select a range of the copied block's shape, or one it repeats over exactly.",
        // Where a paste may spill, one cell takes the block from its top-left (ADR-0050 item 3).
        RefusalLabelIds.PasteShapeMismatchMaySpill =>
            "Nothing was pasted: the selection is not a whole multiple of the copied block. Select a range of the copied block's shape, one it repeats over exactly, or a single cell.",
        RefusalLabelIds.PasteDisjointTarget =>
            "Nothing was pasted: a block of several cells goes into one range, not several. Select one range.",
        RefusalLabelIds.PasteTargetNotEditable =>
            "Nothing was changed: the selection covers " + RefusalLabelIds.ColumnPlaceholder
            + ", which cannot be edited. Select cells only in columns that can be edited.",
        RefusalLabelIds.PasteTargetCellNotEditable =>
            "Nothing was changed: " + RefusalLabelIds.ColumnPlaceholder + " cannot be edited in row " + RefusalLabelIds.RowPlaceholder
            + ". Select only cells that can be edited.",
        RefusalLabelIds.PasteTargetRowsUnavailable =>
            "Nothing was changed: the rows of the selection could not all be read, to see whether their cells can be edited.",
        RefusalLabelIds.PasteTooLarge => "Nothing was changed: that is more than the grid reads at once. Use a smaller block.",
        RefusalLabelIds.PasteUnreadable => "Nothing was pasted: the clipboard could not be read. Paste again.",
        RefusalLabelIds.PasteCancelled => "Nothing was pasted: the paste was cancelled.",
        RefusalLabelIds.PasteSpillPastExtent =>
            "Nothing was pasted: the copied block would run past the last row or column. Select a cell further from the edge.",
        RefusalLabelIds.PasteNothingToFillFrom =>
            "Nothing was filled: there is no row above the selection, or column to its left, to fill from. Select the cells to fill from together with the cells to fill.",
        RefusalLabelIds.PasteMultipleRanges => "Nothing was filled: a fill works on one range. Select one range.",
        RefusalLabelIds.PasteSourceUnavailable => "Nothing was filled: the cells to fill from could not all be read.",
        RefusalLabelIds.PasteOrderMoved => "Nothing was changed: the rows moved after the cells were selected. Select the cells again.",
        RefusalLabelIds.PasteSourceChanged =>
            "Nothing was changed: the data was replaced after the cells were selected. Select the cells again.",
        RefusalLabelIds.CopyEmptySelection => "Nothing was copied: no cell is selected. Select the cells to copy.",
        RefusalLabelIds.CopyMisalignedShape =>
            "Nothing was copied: the selected ranges do not line up into one block. Select ranges that share their rows or their columns.",
        // ADR-0005: past the cap a copy points at export, never at a smaller selection — a part of
        // the rows pasted elsewhere is the quietly wrong total the cap exists to prevent.
        RefusalLabelIds.CopyTooLarge =>
            "Nothing was copied: the selection holds more cells than one copy carries. Export the data instead.",
        RefusalLabelIds.CopyRowsUnavailable => "Nothing was copied: the rows of the selection could not all be read.",
        RefusalLabelIds.CopyClipboardUnavailable =>
            "Nothing was copied: the browser refused the clipboard, which still holds what it held before.",
        RefusalLabelIds.CopyRefusedByConsumer => "Nothing was copied.",
        HistoryLabelIds.UndoNothing => "There is nothing to undo.",
        HistoryLabelIds.UndoDone => "Undone.",
        HistoryLabelIds.UndoCells => "Undone. Cells: " + HistoryLabelIds.CountPlaceholder,
        HistoryLabelIds.UndoPartHidden => "Undone. Cells: " + HistoryLabelIds.CountPlaceholder + ". Some of what changed is not shown.",
        HistoryLabelIds.UndoHidden => "Undone. What changed is not shown.",
        HistoryLabelIds.UndoRefused => "Nothing was undone: the data has changed since.",
        HistoryLabelIds.UndoRefusedColumn => "Nothing was undone: " + HistoryLabelIds.ColumnPlaceholder + " has changed since.",
        HistoryLabelIds.UndoRefusedCell =>
            "Nothing was undone: " + HistoryLabelIds.ColumnPlaceholder + " in row " + HistoryLabelIds.RowPlaceholder + " has changed since.",
        HistoryLabelIds.RedoNothing => "There is nothing to redo.",
        HistoryLabelIds.RedoDone => "Redone.",
        HistoryLabelIds.RedoCells => "Redone. Cells: " + HistoryLabelIds.CountPlaceholder,
        HistoryLabelIds.RedoPartHidden => "Redone. Cells: " + HistoryLabelIds.CountPlaceholder + ". Some of what changed is not shown.",
        HistoryLabelIds.RedoHidden => "Redone. What changed is not shown.",
        HistoryLabelIds.RedoRefused => "Nothing was redone: the data has changed since.",
        HistoryLabelIds.RedoRefusedColumn => "Nothing was redone: " + HistoryLabelIds.ColumnPlaceholder + " has changed since.",
        HistoryLabelIds.RedoRefusedCell =>
            "Nothing was redone: " + HistoryLabelIds.ColumnPlaceholder + " in row " + HistoryLabelIds.RowPlaceholder + " has changed since.",
        _ => id,
    };
}
