using ExGrid.Data;

namespace ExBoard;

/// <summary>
/// The rows whose value in one column lies between two ends (ADR-0762), either left out and never both: what a figure
/// keeps, as the rows held in .NET are read by it and as a source that executes ranges is handed it
/// (<see cref="BoardSource.PivotWithin"/>). A row passes when its value is at least <see cref="From"/>, and at most
/// <see cref="To"/> or less than <see cref="Before"/>. A Blank and a NaN lie in no range.
/// </summary>
/// <remarks>An end is told as the comparison a database makes: a date the spec wrote without a time stands for its whole
/// day, so the rows up to 31 December are those before 1 January, whatever fraction of a second the column
/// holds.</remarks>
public sealed class BoardRange
{
    /// <summary>The range of <paramref name="column"/> between the ends given, each a value of the column's kind as a
    /// Snapshot hands it out: a <c>decimal</c>, a <c>double</c>, a <c>long</c> or a <c>DateTime</c>.</summary>
    /// <param name="column">The column.</param>
    /// <param name="from">The least value kept, or null for no least.</param>
    /// <param name="to">The greatest value kept, or null.</param>
    /// <param name="before">The value every one kept is less than, or null.</param>
    /// <exception cref="ArgumentException">There is no end, both a <paramref name="to"/> and a <paramref name="before"/>,
    /// or an end that is no number and no date.</exception>
    public BoardRange(string column, object? from = null, object? to = null, object? before = null)
    {
        ArgumentNullException.ThrowIfNull(column);
        if (from is null && to is null && before is null)
            throw new ArgumentException($"The range of column '{column}' has no end.");
        if (to is not null && before is not null)
            throw new ArgumentException($"The range of column '{column}' ends at a value or before one, not both.");
        foreach (var end in new[] { from, to, before })
        {
            if (end is not (null or decimal or double or long or DateTime))
                throw new ArgumentException($"The range of column '{column}' ends at a decimal, a double, a long or a DateTime, not at a {end.GetType().Name}.");
        }
        Column = column;
        From = from;
        To = to;
        Before = before;
    }

    /// <summary>The column.</summary>
    public string Column { get; }

    /// <summary>The least value kept, or null for no least.</summary>
    public object? From { get; }

    /// <summary>The greatest value kept, or null where <see cref="Before"/> says the end, or there is none.</summary>
    public object? To { get; }

    /// <summary>The value every one kept is less than, or null where <see cref="To"/> says the end, or there is none.</summary>
    public object? Before { get; }

    /// <summary>Whether <paramref name="value"/>, of the column's kind, lies in the range.</summary>
    public bool Keeps(object? value) => value is not (null or string or bool or double.NaN)
        && (From is null || Compare(value, From) >= 0) && (To is null || Compare(value, To) <= 0) && (Before is null || Compare(value, Before) < 0);

    /// <summary>Whether <paramref name="other"/> is the same range of the same column.</summary>
    internal bool IsSame(BoardRange other) => string.Equals(Column, other.Column, StringComparison.Ordinal)
        && Equals(From, other.From) && Equals(To, other.To) && Equals(Before, other.Before);

    // The order of two values of one kind, neither a Blank: negative where `a` is the lesser.
    private static int Compare(object a, object b) => a.GetType() == b.GetType() && a is IComparable comparable
        ? comparable.CompareTo(b)
        : throw new ArgumentException($"A {a.GetType().Name} and the end of a range of its column, a {b.GetType().Name}, are of two kinds.");
}
