namespace ExGrid.Chrome;

/// <summary>
/// The ids of what the grid says of an undo or a redo asked of its <c>History</c> (ADR-0790 section 3): what the step put
/// back, or why it did not. Resolved as every word of the grid's is: the grid's <c>CommandLabel</c>, else
/// <see cref="BuiltInCommandLabels"/>. The root's live region announces the words, since what an undo changes may be
/// nowhere on screen. A Consumer silences one by answering the empty string.
/// </summary>
public static class HistoryLabelIds
{
    /// <summary>There is no step to undo.</summary>
    public const string UndoNothing = "undo-nothing";

    /// <summary>The step was undone, and the source named no cell of it.</summary>
    public const string UndoDone = "undo-done";

    /// <summary>The step was undone: <see cref="CountPlaceholder"/> cells changed.</summary>
    public const string UndoCells = "undo-cells";

    /// <summary>The step was undone: <see cref="CountPlaceholder"/> cells changed, and more that a Filter, a closed group
    /// or a hidden column hides.</summary>
    public const string UndoPartHidden = "undo-part-hidden";

    /// <summary>The step was undone, and nothing it changed is shown.</summary>
    public const string UndoHidden = "undo-hidden";

    /// <summary>The undo was refused, and nothing says which cell stopped it.</summary>
    public const string UndoRefused = "undo-refused";

    /// <summary>The undo was refused over the column at <see cref="ColumnPlaceholder"/>, in a row that is not shown.</summary>
    public const string UndoRefusedColumn = "undo-refused-column";

    /// <summary>The undo was refused over the cell at <see cref="ColumnPlaceholder"/> in the row numbered
    /// <see cref="RowPlaceholder"/>.</summary>
    public const string UndoRefusedCell = "undo-refused-cell";

    /// <summary>There is no step to redo.</summary>
    public const string RedoNothing = "redo-nothing";

    /// <summary>The step was redone, and the source named no cell of it.</summary>
    public const string RedoDone = "redo-done";

    /// <summary>The step was redone: <see cref="CountPlaceholder"/> cells changed.</summary>
    public const string RedoCells = "redo-cells";

    /// <summary>The step was redone: <see cref="CountPlaceholder"/> cells changed, and more that a Filter, a closed group
    /// or a hidden column hides.</summary>
    public const string RedoPartHidden = "redo-part-hidden";

    /// <summary>The step was redone, and nothing it changed is shown.</summary>
    public const string RedoHidden = "redo-hidden";

    /// <summary>The redo was refused, and nothing says which cell stopped it.</summary>
    public const string RedoRefused = "redo-refused";

    /// <summary>The redo was refused over the column at <see cref="ColumnPlaceholder"/>, in a row that is not shown.</summary>
    public const string RedoRefusedColumn = "redo-refused-column";

    /// <summary>The redo was refused over the cell at <see cref="ColumnPlaceholder"/> in the row numbered
    /// <see cref="RowPlaceholder"/>.</summary>
    public const string RedoRefusedCell = "redo-refused-cell";

    /// <summary>Where the words put how many cells changed.</summary>
    public const string CountPlaceholder = "{count}";

    /// <summary>Where the words put the column's header.</summary>
    public const string ColumnPlaceholder = "{column}";

    /// <summary>Where the words put the row's number in the result, counted from 1.</summary>
    public const string RowPlaceholder = "{row}";
}
