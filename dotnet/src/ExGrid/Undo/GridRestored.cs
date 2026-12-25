using ExGrid.Selection;

namespace ExGrid.Undo;

/// <summary>One row a step put back: as it stood, and as it stands now (ADR-0790).</summary>
/// <param name="Before">The row before the step; default for one the step brought back.</param>
/// <param name="After">The row now, the instance the source holds; default for one the step took away.</param>
/// <typeparam name="TRow">The row type.</typeparam>
public readonly record struct GridRestoredRow<TRow>(TRow? Before, TRow? After);

/// <summary>Where the cells a step put back stand, for a source that works them out itself (ADR-0790).</summary>
/// <param name="Ranges">The cells, under the Row Sequence Version the source says them with, top to bottom.</param>
/// <param name="Hidden">Whether some of what the step put back is shown nowhere: its row filtered out or in a closed group,
/// or its column hidden.</param>
public sealed record GridRestoredCells(IReadOnlyList<SelectionRange> Ranges, bool Hidden);

/// <summary>
/// What the last undo or redo put back (ADR-0790), as an <see cref="IRestoringSource{TRow}"/> says it: a new instance for
/// each step, kept until the next. A grid that reads one it has not seen selects the cells, brings the first into view and
/// says so. The source says the rows, and the grid finds the cells, or <see cref="Cells"/> where the source knows them.
/// </summary>
/// <typeparam name="TRow">The row type.</typeparam>
public sealed class GridRestored<TRow>
{
    /// <summary>What a step put back.</summary>
    /// <param name="direction">Which way the step went.</param>
    /// <param name="rows">The rows it put back. Copied.</param>
    /// <param name="cells">The cells, where the source works them out itself; the grid then reads no row.</param>
    public GridRestored(GridStepDirection direction, IReadOnlyList<GridRestoredRow<TRow>> rows, GridRestoredCells? cells = null)
    {
        ArgumentNullException.ThrowIfNull(rows);
        Direction = direction;
        Rows = Array.AsReadOnly(rows.ToArray());
        Cells = cells;
    }

    /// <summary>Which way the step went.</summary>
    public GridStepDirection Direction { get; }

    /// <summary>The rows the step put back.</summary>
    public IReadOnlyList<GridRestoredRow<TRow>> Rows { get; }

    /// <summary>The cells, where the source works them out itself, or null.</summary>
    public GridRestoredCells? Cells { get; }

    /// <summary>Where the step took rows out and put nothing else back, the position the first of them stood at: the grid takes
    /// the Focus to the row that stands there now, as after a deletion. Null otherwise.</summary>
    public int? WentFrom { get; init; }
}

/// <summary>
/// A Grid Source that says what an undo or a redo put back (ADR-0790 section 3), so the grid selects the cells, brings them
/// into view and says so, whoever asked for the step. <see cref="InMemoryGridSource{TRow}"/> is one.
/// </summary>
/// <typeparam name="TRow">The row type.</typeparam>
public interface IRestoringSource<TRow>
{
    /// <summary>What the last undo or redo put back, a new instance for each step and kept until the next; null while there
    /// has been none. <see cref="IGridSource{TRow}.StateChanged"/> is raised when it changes.</summary>
    GridRestored<TRow>? Restored { get; }
}
