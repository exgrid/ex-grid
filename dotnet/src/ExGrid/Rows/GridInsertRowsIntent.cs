namespace ExGrid.Rows;

/// <summary>Which side of a row new rows come (ADR-0858).</summary>
public enum RowSide
{
    /// <summary>Above it, where Ctrl+Shift+Plus and <i>Insert rows above</i> ask for them.</summary>
    Above,

    /// <summary>Below it, where <i>Insert rows below</i> asks for them.</summary>
    Below,
}

/// <summary>
/// The user asked for new rows (ADR-0858): Ctrl+Shift+Plus, or <i>Insert rows above</i> and <i>Insert rows below</i> on
/// the Context Menu. As many as the rows selected, as in Excel. The Consumer makes them, puts them in its data, and says
/// so with <see cref="Added"/>, and the grid goes to the first of them. The grid adds nothing itself.
/// </summary>
/// <typeparam name="TRow">The grid's row type.</typeparam>
public sealed class GridInsertRowsIntent<TRow>
    where TRow : class
{
    internal GridInsertRowsIntent(RowSide side, TRow? beside, int position, int count, int rowSequenceVersion)
    {
        Side = side;
        Beside = beside;
        Position = position;
        Count = count;
        RowSequenceVersion = rowSequenceVersion;
    }

    /// <summary>Which side of <see cref="Beside"/> they come.</summary>
    public RowSide Side { get; }

    /// <summary>The row they come beside, the first selected or the last; null in a grid with no rows, or where the
    /// Window does not hold it.</summary>
    public TRow? Beside { get; }

    /// <summary>Where the first of them would stand in the result, under <see cref="RowSequenceVersion"/>.</summary>
    public int Position { get; }

    /// <summary>How many the user asked for, at least 1. Add fewer, or more, where that suits the data.</summary>
    public int Count { get; }

    /// <summary>The order the position is written in (ADR-0011).</summary>
    public int RowSequenceVersion { get; }

    internal IReadOnlyList<TRow>? AddedRows { get; private set; }

    internal (int? Position, int Count, bool Hidden)? AddedPlace { get; private set; }

    /// <summary>Says which rows were added, the instances the source holds, before the handler completes. The grid puts
    /// the Focus on the first of them it shows and says how many there are, and says so where a Filter hides some.</summary>
    /// <param name="rows">The rows added.</param>
    /// <exception cref="ArgumentException">No row was added: where none was, say nothing.</exception>
    public void Added(IReadOnlyList<TRow> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        if (rows.Count == 0)
            throw new ArgumentException("No row was added: where none was, say nothing (ADR-0858).", nameof(rows));
        AddedRows = [.. rows];
        AddedPlace = null;
    }

    /// <summary>Says where the first row added stands in the result now, for a source whose Window may not hold it.</summary>
    /// <param name="position">The position, or null where the Filter leaves every one of them out.</param>
    /// <param name="count">How many were added, where that is not <see cref="Count"/>.</param>
    /// <param name="hidden">Whether a Filter leaves some of them out.</param>
    /// <exception cref="ArgumentOutOfRangeException">The position is below 0, or the count below 1.</exception>
    public void AddedAt(int? position, int? count = null, bool hidden = false)
    {
        if (position is { } at)
            ArgumentOutOfRangeException.ThrowIfNegative(at, nameof(position));
        ArgumentOutOfRangeException.ThrowIfLessThan(count ?? Count, 1, nameof(count));
        AddedPlace = (position, count ?? Count, hidden || position is null);
        AddedRows = null;
    }
}
