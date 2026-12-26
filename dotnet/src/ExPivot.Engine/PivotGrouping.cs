namespace ExPivot.Engine;

/// <summary>What Group… is given (ADR-0783): ranges of numbers (<see cref="PivotRangeGrouping"/>), or units of dates
/// (<see cref="PivotDateGrouping"/>). <see cref="PivotLayoutEdits.SetGrouping"/> makes the Field Groups of it, and
/// <see cref="PivotLayoutEdits.GroupingOf"/> reads it back.</summary>
public abstract record PivotGrouping
{
    private protected PivotGrouping()
    {
    }
}

/// <summary>Numbers in ranges of one width (ADR-0783).</summary>
/// <param name="Width">How wide a range is, above 0.</param>
/// <param name="Start">Where the first range starts, or null for no start.</param>
/// <param name="End">Where the last range ends, itself in it, or null for no end.</param>
public sealed record PivotRangeGrouping(double Width, double? Start = null, double? End = null) : PivotGrouping;

/// <summary>Dates in the units chosen (ADR-0783).</summary>
/// <param name="Units">The units, at least one, in any order.</param>
/// <param name="Days">For <see cref="PivotDateUnit.Day"/>, how many days a group holds; null for each day of the
/// year.</param>
/// <param name="Start">The first date grouped, or null for no start.</param>
/// <param name="End">The last date grouped, the whole of its day where it is a midnight, or null for no end.</param>
public sealed record PivotDateGrouping(IReadOnlyList<PivotDateUnit> Units, int? Days = null, DateTime? Start = null, DateTime? End = null) : PivotGrouping
{
    /// <summary>Equal when the units and every setting are.</summary>
    public bool Equals(PivotDateGrouping? other)
        => other is not null && Units.SequenceEqual(other.Units) && Days == other.Days && Start == other.Start && End == other.End;

    /// <inheritdoc />
    public override int GetHashCode()
    {
        var hash = new HashCode();
        foreach (var unit in Units)
            hash.Add(unit);
        hash.Add(Days);
        hash.Add(Start);
        hash.Add(End);
        return hash.ToHashCode();
    }
}
