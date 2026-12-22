namespace ExSheet.Engine;

/// <summary>A run of hidden positions, from <see cref="First"/> to <see cref="Last"/>, both 0-based and both hidden (ADR-0731).</summary>
/// <param name="First">The first position of the run.</param>
/// <param name="Last">The last position of the run.</param>
public readonly record struct HiddenRun(int First, int Last);

/// <summary>
/// The rows, or the columns, a Sheet hides (<c>CONTEXT.md</c>, Hidden Rows and Columns; ADR-0731): runs of
/// 0-based positions, in order, none touching another, so a Sheet that hides every row below its data holds two
/// numbers, not a million. Immutable: hiding or showing makes another. ExSheet shows the grid the positions this
/// does not hold, so it also turns a position into its index among the shown ones and back. The Script Core's
/// <c>HiddenPositions</c> (<c>packages/sheet-engine/src/hidden-positions.ts</c>) is its twin.
/// </summary>
public sealed class HiddenPositions : IEquatable<HiddenPositions>
{
    /// <summary>Nothing hidden.</summary>
    public static HiddenPositions None { get; } = new([]);

    private readonly HiddenRun[] _runs;

    private HiddenPositions(HiddenRun[] runs)
    {
        _runs = runs;
        Count = runs.Sum(run => (long)run.Last - run.First + 1);
    }

    /// <summary>The runs, in order, none touching another.</summary>
    public IReadOnlyList<HiddenRun> Runs => _runs;

    /// <summary>How many positions are hidden.</summary>
    public long Count { get; }

    /// <summary>Whether no position is hidden.</summary>
    public bool IsEmpty => _runs.Length == 0;

    /// <summary>
    /// The positions <paramref name="runs"/> hide, in any order, overlapping or touching: merged, as a Sheet Document takes
    /// them (<see cref="SheetDocument.HiddenRows"/>).
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">A run is not two positions from 0 with its first at most its last.</exception>
    public static HiddenPositions Of(IEnumerable<HiddenRun> runs)
    {
        var list = runs.ToList();
        foreach (var run in list) CheckRun(run.First, run.Last);
        return new HiddenPositions(Merged(list));
    }

    /// <summary>Whether <paramref name="position"/> is hidden.</summary>
    public bool Has(int position) => RunAtOrBefore(position) is { } run && position <= run.Last;

    /// <summary>Whether every position from <paramref name="first"/> to <paramref name="last"/> is hidden.</summary>
    public bool HasAll(int first, int last) => RunAtOrBefore(first) is { } run && last <= run.Last;

    /// <summary>Whether any position from <paramref name="first"/> to <paramref name="last"/> is hidden.</summary>
    public bool HasAny(int first, int last) => _runs.Any(run => run.First <= last && run.Last >= first);

    /// <summary>These with the positions <paramref name="first"/> to <paramref name="last"/> hidden too.</summary>
    internal HiddenPositions Hide(int first, int last)
    {
        CheckRun(first, last);
        return new HiddenPositions(Merged([.. _runs, new HiddenRun(first, last)]));
    }

    /// <summary>These with the positions <paramref name="first"/> to <paramref name="last"/> shown.</summary>
    internal HiddenPositions Show(int first, int last)
    {
        CheckRun(first, last);
        var kept = new List<HiddenRun>();
        foreach (var run in _runs)
        {
            if (run.Last < first || run.First > last)
            {
                kept.Add(run);
                continue;
            }
            if (run.First < first) kept.Add(new HiddenRun(run.First, first - 1));
            if (run.Last > last) kept.Add(new HiddenRun(last + 1, run.Last));
        }
        return new HiddenPositions([.. kept]);
    }

    /// <summary>
    /// These after <paramref name="count"/> positions are inserted at <paramref name="start"/> (ADR-0731 section
    /// 2): a position at or after the start moves down, and the inserted positions are shown, so a run they fall
    /// inside is split.
    /// </summary>
    internal HiddenPositions Inserted(int start, int count)
    {
        var runs = new List<HiddenRun>();
        foreach (var run in _runs)
        {
            if (run.Last < start) runs.Add(run);
            else if (run.First >= start) runs.Add(new HiddenRun(run.First + count, run.Last + count));
            else
            {
                runs.Add(new HiddenRun(run.First, start - 1));
                runs.Add(new HiddenRun(start + count, run.Last + count));
            }
        }
        return new HiddenPositions([.. runs]);
    }

    /// <summary>These after <paramref name="count"/> positions are deleted from <paramref name="start"/> (ADR-0731 section 2): a hidden one deleted is gone, and those after move up.</summary>
    internal HiddenPositions Deleted(int start, int count)
    {
        var end = start + count;
        var runs = new List<HiddenRun>();
        foreach (var run in _runs)
        {
            if (run.First < start) runs.Add(new HiddenRun(run.First, Math.Min(run.Last, start - 1)));
            if (run.Last >= end) runs.Add(new HiddenRun(Math.Max(run.First, end) - count, run.Last - count));
        }
        return new HiddenPositions(Merged(runs));
    }

    /// <summary>These with nothing past <paramref name="last"/> (a Sheet Size's edge).</summary>
    internal HiddenPositions Within(int last) => last < 0 ? None : last == int.MaxValue ? this : Show(last + 1, int.MaxValue);

    /// <summary>How many positions before <paramref name="position"/> are hidden.</summary>
    public int HiddenBefore(int position)
    {
        var hidden = 0;
        foreach (var run in _runs)
        {
            if (run.First >= position) break;
            hidden += Math.Min(run.Last, position - 1) - run.First + 1;
        }
        return hidden;
    }

    /// <summary>
    /// The index among the shown positions of <paramref name="position"/>, the first shown at or after it when
    /// it is hidden: what the grid calls it, as ExSheet shows the grid the positions not hidden (ADR-0731 section 3).
    /// </summary>
    public int ShownIndexOf(int position) => position - HiddenBefore(position);

    /// <summary>The position shown at <paramref name="index"/> among the shown positions: <see cref="ShownIndexOf"/>'s inverse over shown positions.</summary>
    public int PositionOfShown(int index)
    {
        var position = index;
        foreach (var run in _runs)
        {
            if (run.First > position) break;
            position += run.Last - run.First + 1;
        }
        return position;
    }

    /// <summary>Whether these hide what <paramref name="other"/> hides.</summary>
    public bool Equals(HiddenPositions? other) => other is not null && _runs.AsSpan().SequenceEqual(other._runs);

    /// <inheritdoc/>
    public override bool Equals(object? obj) => Equals(obj as HiddenPositions);

    /// <inheritdoc/>
    public override int GetHashCode()
    {
        var hash = new HashCode();
        foreach (var run in _runs) hash.Add(run);
        return hash.ToHashCode();
    }

    private HiddenRun? RunAtOrBefore(int position)
    {
        int low = 0, high = _runs.Length - 1;
        HiddenRun? found = null;
        while (low <= high)
        {
            var middle = (low + high) >> 1;
            var run = _runs[middle];
            if (run.First <= position)
            {
                found = run;
                low = middle + 1;
            }
            else
            {
                high = middle - 1;
            }
        }
        return found;
    }

    private static void CheckRun(int first, int last)
    {
        if (first < 0 || last < first)
        {
            throw new ArgumentOutOfRangeException(nameof(first), first, $"{first} to {last} is not a run of positions (ADR-0731).");
        }
    }

    private static HiddenRun[] Merged(IEnumerable<HiddenRun> runs)
    {
        var output = new List<HiddenRun>();
        foreach (var run in runs.OrderBy(r => r.First))
        {
            if (output.Count > 0 && run.First <= (long)output[^1].Last + 1)
            {
                var last = output[^1];
                output[^1] = new HiddenRun(last.First, Math.Max(last.Last, run.Last));
            }
            else
            {
                output.Add(run);
            }
        }
        return [.. output];
    }
}
