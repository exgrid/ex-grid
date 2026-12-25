namespace ExSheet.Engine;

/// <summary>
/// Why a Sheet refused an operation. A refusal changes nothing: the engine says an operation
/// cannot be done rather than do something close to it (ADR-0047, ADR-0050).
/// </summary>
public enum SheetRefusalReason
{
    /// <summary>An insertion would push a cell holding an Entry off the Sheet's edge. Excel refuses this too.</summary>
    EntriesWouldLeaveSheet,

    /// <summary>A block written at a place would run past the Sheet's edge (ADR-0050).</summary>
    BlockWouldLeaveSheet,

    /// <summary>
    /// A copy reaches a cell whose Value is <c>#GETTING_DATA</c>: it would carry a wait that means
    /// nothing where it lands (ADR-0049). A sort keyed on one, whose row's place is not known (ADR-0732).
    /// </summary>
    WaitingForData,

    /// <summary>
    /// A fill whose source is a pattern ExSheet does not continue. Excel would continue a series
    /// there, and a column of copies would be a plausible, wrong series (ADR-0050).
    /// </summary>
    FillPatternNotSupported,

    /// <summary>A fill whose target does not extend its source along one axis (ADR-0050).</summary>
    FillShapeNotSupported,

    /// <summary>
    /// A command that changes the Sheet, given while an edit is open. The Cell Editor stands over
    /// a place, and a change under it — a row inserted above it — would carry the typing to
    /// another cell when it is committed. It is refused, as Excel greys out its ribbon while a
    /// cell is being edited. A Linked Table's data is not a command, and is never refused this
    /// way (ADR-0048, ADR-0049).
    /// </summary>
    EditIsOpen,

    /// <summary>A Sheet would be given a name another Sheet of the Workbook has, without regard to case, as Excel refuses (ADR-0331).</summary>
    SheetNameTaken,

    /// <summary>The Workbook's last Sheet would be deleted. A Workbook holds at least one Sheet, as Excel's does (ADR-0331).</summary>
    LastSheet,

    /// <summary>
    /// A command or an address that names no Sheet, given while the Workbook holds several (ADR-0331
    /// §6). Taken against the Sheet shown, its outcome would depend on whether a press on a tab reached
    /// the instance before it; it names its Sheet instead.
    /// </summary>
    SheetNotNamed,

    /// <summary>
    /// A change made from the Focus cell's Cell Format away from the Sheet, set once the Selection, or the Sheet shown,
    /// is no longer the one it was read from. Set where the Selection now stands, it would be a change made for other
    /// cells. Only the Script Core's ExSheet, which reads the Focus cell and sets the change over two round trips,
    /// meets it (ADR-0100, decided 2026-10-28).
    /// </summary>
    SelectionMoved,

    /// <summary>
    /// A change made from the Focus cell's Cell Format away from the Sheet, set once that format is no longer the one it
    /// was made from: a toggle made from it would go the other way. Met as <see cref="SelectionMoved"/> is (ADR-0100).
    /// </summary>
    FocusFormatChanged,

    /// <summary>
    /// A write that covers a Locked cell of a Protected Sheet (ADR-0650): an Entry typed, pasted, filled or
    /// cleared. The refusal names the first such cell in <see cref="SheetRefusal.Cell"/>.
    /// </summary>
    CellLocked,

    /// <summary>
    /// A change to a Cell Format, a column's width or the rows and columns of a Protected Sheet, which it
    /// refuses whatever cells it names (ADR-0650), and a sort of a Protected Sheet (ADR-0732).
    /// </summary>
    SheetProtected,

    /// <summary>A sort of a range that holds nothing below its header (ADR-0732).</summary>
    SortRangeEmpty,

    /// <summary>A sort of a range that holds a cell of a Spill Range: part of an array cannot be changed (ADR-0732).</summary>
    SortCutsArray,

    /// <summary>A Defined Name no Workbook can define, or that would stand for what it cannot (ADR-0832).</summary>
    NameCannotBeDefined,

    /// <summary>A Defined Name deleted that is not defined (ADR-0832).</summary>
    NameNotDefined,

    /// <summary>A Sheet Table no Workbook can hold (ADR-0833).</summary>
    TableCannotBeDefined,

    /// <summary>A Sheet Table renamed or made a range again that is not defined (ADR-0833).</summary>
    TableNotDefined,

    /// <summary>Rows deleted that would leave a Sheet Table without its header row or a row of data (ADR-0833).</summary>
    TableKeepsRows,

    /// <summary>A sort of a range that holds an Unread Cell: the Value the file saved for it is for its place alone (ADR-0835).</summary>
    SortMovesUnread,

    /// <summary>A merge of cells of which several hold an Entry, not told that the others may go (ADR-0877). The refusal names the first that would in <see cref="SheetRefusal.Cell"/>.</summary>
    MergeWouldDiscard,

    /// <summary>A merge over a cell of a Spill Range: part of an array cannot be merged (ADR-0877).</summary>
    MergeCutsArray,

    /// <summary>An Entry written into a covered cell of a Merged Cell, which holds its one Entry in its first (ADR-0877). The refusal names it in <see cref="SheetRefusal.Cell"/>.</summary>
    MergedCellCovered,

    /// <summary>A merge, a paste or a fill over a part of a Merged Cell, or a sort over one (ADR-0877).</summary>
    CutsMergedCell,

    /// <summary>A merge, or a paste or a fill that would merge, over a Sheet Table's cells (ADR-0877).</summary>
    MergeOverTable,

    /// <summary>A paste over ranges, a fill, or a text entered into ranges, that would write more cells than one whole column holds, 1,048,576 (ADR-0050).</summary>
    TooManyCells,
}

/// <summary>An operation a Sheet refused, and why. Nothing was changed.</summary>
/// <param name="Reason">Which refusal.</param>
/// <param name="Message">The refusal in words, naming what caused it.</param>
public sealed record SheetRefusal(SheetRefusalReason Reason, string Message)
{
    /// <summary>
    /// The first Locked cell a refused write covers (<see cref="SheetRefusalReason.CellLocked"/>; ADR-0650), the first Unread Cell
    /// a refused sort would move (<see cref="SheetRefusalReason.SortMovesUnread"/>; ADR-0835), the first cell whose Entry a merge
    /// would discard (<see cref="SheetRefusalReason.MergeWouldDiscard"/>), or the covered cell
    /// (<see cref="SheetRefusalReason.MergedCellCovered"/>; ADR-0877); <see langword="null"/> for every other refusal.
    /// </summary>
    public CellAddress? Cell { get; init; }
}

/// <summary>Thrown when an operation the caller asked for is refused (<see cref="SheetRefusal"/>). Nothing was changed.</summary>
public sealed class SheetRefusedException : InvalidOperationException
{
    /// <summary>Creates the exception for <paramref name="refusal"/>.</summary>
    public SheetRefusedException(SheetRefusal refusal)
        : base((refusal ?? throw new ArgumentNullException(nameof(refusal))).Message)
    {
        Refusal = refusal;
    }

    /// <summary>The refusal.</summary>
    public SheetRefusal Refusal { get; }
}
