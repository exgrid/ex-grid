namespace ExGrid.Undo;

/// <summary>One row a step put back: as it stood, and as it stands now (ADR-0790).</summary>
/// <param name="Before">The row before the step; default for one the step brought back.</param>
/// <param name="After">The row now, the instance the source holds; default for one the step took away.</param>
/// <typeparam name="TRow">The row type.</typeparam>
public readonly record struct GridRestoredRow<TRow>(TRow? Before, TRow? After);

/// <summary>Neighbouring rows of the result a step put the same columns back in (ADR-0790 section 8).</summary>
public sealed class GridRestoredRun
{
    /// <summary><paramref name="count"/> rows from position <paramref name="start"/> of the whole filtered result, under the
    /// Sort in force.</summary>
    /// <param name="start">The position of the first of them, 0 or more.</param>
    /// <param name="count">How many rows there are, one or more.</param>
    /// <param name="columns">The names of the columns put back in them, one or more and in any order. A grid that does not
    /// show one of them says that some of the step is not shown. Null for rows the step brought back: every column. Copied.</param>
    public GridRestoredRun(int start, int count, IReadOnlyList<string>? columns = null)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(start);
        ArgumentOutOfRangeException.ThrowIfLessThan(count, 1);
        if (columns is not null && (columns.Count == 0 || columns.Any(string.IsNullOrEmpty)))
        {
            throw new ArgumentException(
                "What a step put back names its columns, one or more, or is null for rows that came back (ADR-0790).", nameof(columns));
        }
        Start = start;
        Count = count;
        Columns = columns is null ? null : Array.AsReadOnly(columns.ToArray());
    }

    /// <summary>The position of the first row in the whole filtered result.</summary>
    public int Start { get; }

    /// <summary>How many rows there are.</summary>
    public int Count { get; }

    /// <summary>The names of the columns put back, or null for every column.</summary>
    public IReadOnlyList<string>? Columns { get; }
}

/// <summary>Where the cells a step put back stand, for a source that knows it: one whose rows are on a server, say
/// (ADR-0790 section 8).</summary>
public sealed class GridRestoredCells
{
    /// <summary>The cells of <paramref name="runs"/>, under the Row Sequence Version the source says them with.</summary>
    /// <param name="runs">The cells, in any order; one named twice is one. Copied.</param>
    /// <param name="hidden">Whether some of what the step put back is not in the result now: its row filtered out, or in a
    /// closed group.</param>
    public GridRestoredCells(IReadOnlyList<GridRestoredRun> runs, bool hidden)
    {
        ArgumentNullException.ThrowIfNull(runs);
        Runs = Array.AsReadOnly(runs.Select(run => run ?? throw new ArgumentException("A run is null.", nameof(runs))).ToArray());
        Hidden = hidden;
    }

    /// <summary>The cells, by position and column name.</summary>
    public IReadOnlyList<GridRestoredRun> Runs { get; }

    /// <summary>Whether some of what the step put back is not in the result now.</summary>
    public bool Hidden { get; }
}

/// <summary>
/// One answer to a Query asked after an undo or a redo the server took
/// (<see cref="FetchingGridSource{TRow}.ReadRestoredAsync"/>, ADR-0790 section 8): the page, and where what the step put back
/// stands in the same result. The two are read together, so they agree whatever else the server's data does meanwhile.
/// </summary>
/// <typeparam name="TRow">The row type.</typeparam>
public sealed class GridRestoredPage<TRow>
{
    /// <summary>The page, and the cells the step put back.</summary>
    /// <param name="page">The page, as the source's own fetch answers it.</param>
    /// <param name="restored">Where the cells the step put back stand under this Query. Refused when a run reaches past the
    /// page's total.</param>
    public GridRestoredPage(GridPage<TRow> page, GridRestoredCells restored)
    {
        ArgumentNullException.ThrowIfNull(page);
        ArgumentNullException.ThrowIfNull(restored);
        foreach (var run in restored.Runs)
        {
            if (run.Start > page.TotalCount - run.Count)
            {
                throw new ArgumentOutOfRangeException(nameof(restored),
                    $"What a step put back is {run.Count} rows at {run.Start}, in a result of {page.TotalCount} rows (ADR-0790).");
            }
        }
        Page = page;
        Restored = restored;
    }

    /// <summary>The page.</summary>
    public GridPage<TRow> Page { get; }

    /// <summary>Where the cells the step put back stand.</summary>
    public GridRestoredCells Restored { get; }

    /// <summary>Where the step only took rows out, <see cref="Restored"/> holding no run, the position the first of them
    /// stood at: the grid goes to the row that stands there now, as after a deletion. Null otherwise.</summary>
    /// <exception cref="ArgumentOutOfRangeException">It is below 0 or past the page's total.</exception>
    public int? WentFrom
    {
        get;
        init
        {
            if (value is < 0 || value > Page.TotalCount)
            {
                throw new ArgumentOutOfRangeException(nameof(value),
                    $"The rows a step took out stood at {value}, in a result of {Page.TotalCount} rows without them (ADR-0790).");
            }
            field = value;
        }
    }
}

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
    /// <param name="rows">The rows it put back; none from a source that says the <paramref name="cells"/> instead. Copied.</param>
    /// <param name="cells">Where the cells stand, from a source that knows it; the grid then reads no row.</param>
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

    /// <summary>Where the cells stand, from a source that knows it, or null.</summary>
    public GridRestoredCells? Cells { get; }

    /// <summary>Where the step took rows out and put nothing else back, the position the first of them stood at: the grid takes
    /// the Focus to the row that stands there now, as after a deletion. Null otherwise.</summary>
    public int? WentFrom { get; init; }
}

/// <summary>
/// A Grid Source that says what an undo or a redo put back (ADR-0790 section 3), so the grid selects the cells, brings them
/// into view and says so, whoever asked for the step. <see cref="InMemoryGridSource{TRow}"/> and
/// <see cref="FetchingGridSource{TRow}"/> are such sources.
/// </summary>
/// <typeparam name="TRow">The row type.</typeparam>
public interface IRestoringSource<TRow>
{
    /// <summary>What the last undo or redo put back, a new instance for each step and kept until the next; null while there
    /// has been none. <see cref="IGridSource{TRow}.StateChanged"/> is raised when it changes.</summary>
    GridRestored<TRow>? Restored { get; }
}
