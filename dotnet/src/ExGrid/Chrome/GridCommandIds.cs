namespace ExGrid.Chrome;

/// <summary>
/// The ids of the commands the core defines (ADR-0010/0036/0044), in one place: the core
/// builds its menus with them, and a Chrome — the built-in one's labels, a Wrapper's words
/// and icons — resolves its rendering from them. A Consumer's own command carries an id of
/// its own choosing, which none of these is.
/// </summary>
public static class GridCommandIds
{
    /// <summary>Sorts the column ascending. Excel's S.</summary>
    public const string SortAscending = "sort-ascending";

    /// <summary>Sorts the column descending. Excel's O.</summary>
    public const string SortDescending = "sort-descending";

    /// <summary>Removes the column's filter; enabled only while it has one. Excel's C.</summary>
    public const string ClearFilter = "clear-filter";

    /// <summary>Hides the column.</summary>
    public const string Hide = "hide";

    /// <summary>Pins the columns up to this one.</summary>
    public const string Pin = "pin";

    /// <summary>Pins this column and those after it at the right edge (ADR-0857).</summary>
    public const string PinTrailing = "pin-trailing";

    /// <summary>Unpins all columns, at both edges.</summary>
    public const string Unpin = "unpin";

    /// <summary>Sizes the column to fit what the Window holds (ADR-0016).</summary>
    public const string SizeToFit = "size-to-fit";

    /// <summary>Moves the column one place left among the places a header's drag could drop it (ADR-0581);
    /// enabled only where a reorder is heard and the column can go further left.</summary>
    public const string MoveLeft = "move-left";

    /// <summary>Moves the column one place right among the places a header's drag could drop it (ADR-0581);
    /// enabled only where a reorder is heard and the column can go further right.</summary>
    public const string MoveRight = "move-right";

    /// <summary>Opens the Column width form, where a width is typed rather than dragged (ADR-0581); enabled only
    /// where a width change is heard. Its words are <see cref="ColumnWidthLabelIds"/>.</summary>
    public const string ColumnWidth = "column-width";

    /// <summary>Groups the rows by the column, inside those they are grouped by already; shown on a grid that hears a
    /// grouping (ADR-0862).</summary>
    public const string GroupBy = "group-by";

    /// <summary>Takes the column out of those the rows are grouped by; shown in place of <see cref="GroupBy"/> on one of them
    /// (ADR-0862).</summary>
    public const string Ungroup = "ungroup";

    /// <summary>Opens the form of a new Computed Column, after this one (ADR-0894); shown where its answer is heard. The
    /// form's words are <see cref="ComputedColumnLabelIds"/>.</summary>
    public const string AddComputedColumn = "add-computed-column";

    /// <summary>Opens the form of this Computed Column (ADR-0894); shown on one, where a change is heard.</summary>
    public const string EditComputedColumn = "edit-computed-column";

    /// <summary>Asks for this Computed Column to be taken away (ADR-0894); shown on one, where a change is heard, and
    /// disabled while another Computed Column of the grid reads it.</summary>
    public const string RemoveComputedColumn = "remove-computed-column";

    /// <summary>Opens the Column Panel, which shows, hides and orders every column in one place; shown where the grid is
    /// given <c>ColumnChoices</c> (ADR-0856). Its words are <see cref="ColumnPanelLabelIds"/>.</summary>
    public const string Columns = "columns";

    /// <summary>Selects the whole column: ExGrid's explicit column selection, for an input with no Shift+click
    /// (ADR-0700 section 10).</summary>
    public const string SelectColumn = "select-column";

    /// <summary>Stands a handle on the column's right edge that a drag resizes it by; shown while touch is the input
    /// (ADR-0700 section 10).</summary>
    public const string ResizeColumn = "resize-column";

    /// <summary>Stands a handle on the column that a drag moves it by; shown while touch is the input (ADR-0700
    /// section 10).</summary>
    public const string MoveColumn = "move-column";

    /// <summary>The Context Menu's copy of the selection (ADR-0036).</summary>
    public const string Copy = "copy";

    /// <summary>The Context Menu's copy of the selection with its headers (ADR-0005/0036).</summary>
    public const string CopyWithHeaders = "copy-with-headers";

    /// <summary>The Context Menu's paste onto the selection, read from the clipboard in the tap or click that chose it:
    /// the path a phone, which has no Ctrl+V, pastes by (ADR-0700). Shown on a grid that edits.</summary>
    public const string Paste = "paste";

    /// <summary>Begins a Fill by touch from the Selection: its handle chooses the cells, a preview shows them, and
    /// nothing is written until Apply (ADR-0045 Q10, ADR-0700 section 11). Shown while touch is the input, on a grid
    /// that fills.</summary>
    public const string Fill = "fill";

    /// <summary>Edits the Focus, as a double tap does: the editing dialog by touch (ADR-0045 Q5, ADR-0700 section 14).
    /// Shown while touch is the input, on a grid that edits.</summary>
    public const string Edit = "edit";

    /// <summary>Clears the Selection's contents, as Delete does (ADR-0054, ADR-0700 section 14). Shown while touch is the
    /// input, on a grid that hears a clear.</summary>
    public const string Clear = "clear";

    /// <summary>Adds rows above the ones selected, on a grid that takes them (ADR-0858).</summary>
    public const string InsertRowsAbove = "insert-rows-above";

    /// <summary>Adds rows below the ones selected.</summary>
    public const string InsertRowsBelow = "insert-rows-below";

    /// <summary>Deletes the rows selected, on a grid that takes it.</summary>
    public const string DeleteRows = "delete-rows";

    /// <summary>Opens the Row height form, where a height is typed (ADR-0871); shown on a grid that hears a row's height.
    /// Its words are <see cref="RowHeightLabelIds"/>.</summary>
    public const string RowHeight = "row-height";

    /// <summary>Gives the row back the height it needs, as a double click on its heading's edge does (ADR-0871); shown on
    /// a grid that hears a row's height.</summary>
    public const string FitRowHeight = "fit-row-height";
}
