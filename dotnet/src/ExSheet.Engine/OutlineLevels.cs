namespace ExSheet.Engine;

/// <summary>
/// A run of rows, or of columns, grouped alike (ADR-0820): positions <paramref name="First"/> to <paramref name="Last"/>, both
/// 0-based and both inside it.
/// </summary>
/// <param name="First">The run's first position.</param>
/// <param name="Last">The run's last position, not before <paramref name="First"/>.</param>
/// <param name="Level">How many groups hold it, 1 to 7; 0 for one in no group, which a run names only because a collapsed group is marked on it.</param>
/// <param name="Collapsed">Whether the group beside it is collapsed: the mark a file keeps on the row or column that summarises the group.</param>
public readonly record struct OutlineRun(int First, int Last, int Level, bool Collapsed = false);

/// <summary>
/// The groups of a Sheet's rows, or of its columns (<c>CONTEXT.md</c>, Outline Level; ADR-0820): runs of 0-based positions, in
/// order, none overlapping another, and on which side of a group its summary stands. ExSheet carries them and draws no
/// outline. Immutable: an insertion or a deletion makes another. The Script Core's <c>OutlineLevels</c>
/// (<c>packages/sheet-engine/src/outline-levels.ts</c>) is its twin.
/// </summary>
public sealed class OutlineLevels : IEquatable<OutlineLevels>
{
    /// <summary>The deepest a row or column is grouped, as Excel's (ADR-0820).</summary>
    internal const int DeepestLevel = 7;

    /// <summary>Nothing grouped, and a summary after its group, as Excel's default is.</summary>
    public static OutlineLevels None { get; } = new([], false);

    private readonly OutlineRun[] _runs;

    private OutlineLevels(OutlineRun[] runs, bool summaryBefore)
    {
        _runs = runs;
        SummaryBefore = summaryBefore;
    }

    /// <summary>The runs, in order, none overlapping another; two that touch differ in their level or their mark.</summary>
    public IReadOnlyList<OutlineRun> Runs => _runs;

    /// <summary>Whether a group's summary stands before it, above its rows or left of its columns; after it otherwise.</summary>
    public bool SummaryBefore { get; }

    /// <summary>The groups <paramref name="runs"/> name, in any order, those that touch and are grouped alike made one.</summary>
    /// <param name="runs">The runs grouped, or that mark a group collapsed.</param>
    /// <param name="summaryBefore">Whether a group's summary stands before it.</param>
    /// <exception cref="ArgumentOutOfRangeException">A run is not two positions from 0 with its first at most its last, its level is not
    /// 0 to 7, it names neither a level nor a mark, or it overlaps another.</exception>
    public static OutlineLevels Of(IEnumerable<OutlineRun> runs, bool summaryBefore = false)
    {
        ArgumentNullException.ThrowIfNull(runs);
        var sorted = runs.OrderBy(run => run.First).ToList();
        var last = -1;
        foreach (var run in sorted)
        {
            if (run.First < 0 || run.Last < run.First) throw new ArgumentOutOfRangeException(nameof(runs), $"{run.First} to {run.Last} is not a run of positions (ADR-0820).");
            if (run.Level is < 0 or > DeepestLevel) throw new ArgumentOutOfRangeException(nameof(runs), $"{run.Level} is not an outline level; a level is a whole number from 0 to {DeepestLevel} (ADR-0820).");
            if (run.Level == 0 && !run.Collapsed) throw new ArgumentOutOfRangeException(nameof(runs), $"The run {run.First} to {run.Last} is in no group and marks none collapsed; leave it out (ADR-0820).");
            if (run.First <= last) throw new ArgumentOutOfRangeException(nameof(runs), $"The run {run.First} to {run.Last} overlaps another, which ends at {last} (ADR-0820).");
            last = run.Last;
        }
        return new OutlineLevels(Joined(sorted), summaryBefore);
    }

    /// <summary>Whether nothing is grouped, nothing marked, and a summary stands where Excel's default puts it: what a document records nothing for.</summary>
    public bool IsEmpty => _runs.Length == 0 && !SummaryBefore;

    /// <summary>The run that holds <paramref name="position"/>, or <see langword="null"/> where it is in no group and marks none.</summary>
    public OutlineRun? At(int position)
    {
        var (low, high) = (0, _runs.Length - 1);
        while (low <= high)
        {
            var middle = (low + high) / 2;
            var run = _runs[middle];
            if (position < run.First) high = middle - 1;
            else if (position > run.Last) low = middle + 1;
            else return run;
        }
        return null;
    }

    /// <summary>How many groups hold <paramref name="position"/>.</summary>
    public int LevelAt(int position) => At(position) is { } run ? run.Level : 0;

    /// <summary>
    /// These after <paramref name="count"/> positions are inserted at <paramref name="start"/> (ADR-0820 section 3): a position at or
    /// after it moves on by <paramref name="count"/>, and the inserted ones are in every group that has a position on both sides of them.
    /// </summary>
    internal OutlineLevels Inserted(int start, int count)
    {
        var runs = new List<OutlineRun>(_runs.Length + 2);
        foreach (var run in _runs)
        {
            if (run.First < start) runs.Add(run with { Last = Math.Min(run.Last, start - 1) });
        }
        var level = start == 0 ? 0 : Math.Min(LevelAt(start - 1), LevelAt(start));
        if (level > 0) runs.Add(new OutlineRun(start, start + count - 1, level));
        foreach (var run in _runs)
        {
            if (run.Last >= start) runs.Add(run with { First = Math.Max(run.First, start) + count, Last = run.Last + count });
        }
        return new OutlineLevels(Joined(runs), SummaryBefore);
    }

    /// <summary>These after <paramref name="count"/> positions are deleted from <paramref name="start"/> (ADR-0820 section 3): one deleted is gone, and those after move up.</summary>
    internal OutlineLevels Deleted(int start, int count)
    {
        var end = start + count;
        var runs = new List<OutlineRun>(_runs.Length + 1);
        foreach (var run in _runs)
        {
            if (run.First < start) runs.Add(run with { Last = Math.Min(run.Last, start - 1) });
            if (run.Last >= end) runs.Add(run with { First = Math.Max(run.First, end) - count, Last = run.Last - count });
        }
        return new OutlineLevels(Joined(runs), SummaryBefore);
    }

    /// <summary>These with nothing past <paramref name="last"/> (a Sheet Size's edge).</summary>
    internal OutlineLevels Within(int last) =>
        new([.. _runs.Where(run => run.First <= last).Select(run => run.Last <= last ? run : run with { Last = last })], SummaryBefore);

    /// <summary>Whether these group what <paramref name="other"/> groups, with the same marks and the summary on the same side.</summary>
    /// <param name="other">The groups to compare with.</param>
    public bool Equals(OutlineLevels? other) => other is not null && SummaryBefore == other.SummaryBefore && _runs.AsSpan().SequenceEqual(other._runs);

    /// <inheritdoc/>
    public override bool Equals(object? obj) => Equals(obj as OutlineLevels);

    /// <inheritdoc/>
    public override int GetHashCode()
    {
        var hash = new HashCode();
        hash.Add(SummaryBefore);
        foreach (var run in _runs) hash.Add(run);
        return hash.ToHashCode();
    }

    /// <summary><paramref name="runs"/>, in order and none overlapping, with those that touch and are grouped alike made one.</summary>
    private static OutlineRun[] Joined(List<OutlineRun> runs)
    {
        var joined = new List<OutlineRun>(runs.Count);
        foreach (var run in runs)
        {
            if (joined.Count > 0 && joined[^1] is var before && before.Last + 1 == run.First && before.Level == run.Level && before.Collapsed == run.Collapsed)
                joined[^1] = before with { Last = run.Last };
            else joined.Add(run);
        }
        return [.. joined];
    }
}
