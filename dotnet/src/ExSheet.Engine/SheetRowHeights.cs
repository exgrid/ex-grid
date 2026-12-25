namespace ExSheet.Engine;

/// <summary>A run of rows of one height set by hand, from <see cref="First"/> to <see cref="Last"/>, both 0-based and both that tall (ADR-0873).</summary>
/// <param name="First">The run's first row, 0-based.</param>
/// <param name="Last">The run's last row, 0-based and not before the first.</param>
/// <param name="Height">The height, in points: more than 0 and at most <see cref="SheetRowHeights.MaxHeight"/>.</param>
public readonly record struct SheetRowHeightRun(int First, int Last, double Height);

/// <summary>
/// The heights set by hand on a Sheet's rows (<c>CONTEXT.md</c>, Row Height; ADR-0873): runs of 0-based rows, in order,
/// none overlapping, and two that touch of different heights, so a height set on every row of a Sheet holds three
/// numbers, not a million. A row in none of them is automatic: it is as tall as what it shows. Immutable: setting a
/// height makes another. The Script Core's <c>SheetRowHeights</c> (<c>packages/sheet-engine/src/row-heights.ts</c>) is
/// its twin.
/// </summary>
public sealed class SheetRowHeights : IEquatable<SheetRowHeights>
{
    /// <summary>The tallest a row is, in points: Excel's most (ADR-0873).</summary>
    public const double MaxHeight = 409.5;

    /// <summary>No height set: every row is automatic.</summary>
    public static SheetRowHeights None { get; } = new([]);

    private readonly SheetRowHeightRun[] _runs;

    private SheetRowHeights(SheetRowHeightRun[] runs) => _runs = runs;

    /// <summary>The runs, in order.</summary>
    public IReadOnlyList<SheetRowHeightRun> Runs => _runs;

    /// <summary>Whether no row has a height set by hand.</summary>
    public bool IsEmpty => _runs.Length == 0;

    /// <summary>The heights <paramref name="runs"/> set, in any order, as a Sheet Document takes them (<see cref="SheetDocument.RowHeights"/>).</summary>
    /// <exception cref="ArgumentOutOfRangeException">
    /// A run is not two rows from 0 with its first at most its last, or a height is not more than 0 and at most
    /// <see cref="MaxHeight"/>.
    /// </exception>
    /// <exception cref="ArgumentException">A row is given two heights.</exception>
    public static SheetRowHeights Of(IEnumerable<SheetRowHeightRun> runs)
    {
        ArgumentNullException.ThrowIfNull(runs);
        var sorted = runs.OrderBy(run => run.First).ToList();
        for (var i = 0; i < sorted.Count; i++)
        {
            CheckRun(sorted[i].First, sorted[i].Last);
            CheckHeight(sorted[i].Height);
            if (i > 0 && sorted[i - 1].Last >= sorted[i].First) throw new ArgumentException($"Row {sorted[i].First + 1} is given a height twice.", nameof(runs));
        }
        return new SheetRowHeights(Joined(sorted));
    }

    /// <summary>The height set on <paramref name="row"/>, in points, or <see langword="null"/> for a row that is automatic.</summary>
    public double? At(int row)
    {
        int low = 0, high = _runs.Length - 1;
        while (low <= high)
        {
            var middle = (low + high) >> 1;
            var run = _runs[middle];
            if (row < run.First) high = middle - 1;
            else if (row > run.Last) low = middle + 1;
            else return run.Height;
        }
        return null;
    }

    /// <summary>These with the rows <paramref name="first"/> to <paramref name="last"/> given <paramref name="height"/>, in points, or made automatic again for <see langword="null"/>.</summary>
    internal SheetRowHeights Set(int first, int last, double? height)
    {
        CheckRun(first, last);
        CheckHeight(height);
        var kept = new List<SheetRowHeightRun>();
        foreach (var run in _runs)
        {
            if (run.Last < first || run.First > last)
            {
                kept.Add(run);
                continue;
            }
            if (run.First < first) kept.Add(run with { Last = first - 1 });
            if (run.Last > last) kept.Add(run with { First = last + 1 });
        }
        if (height is { } set) kept.Add(new SheetRowHeightRun(first, last, set));
        return new SheetRowHeights(Joined(kept.OrderBy(run => run.First)));
    }

    /// <summary>
    /// These after <paramref name="count"/> rows are inserted at <paramref name="start"/>: a row at or after it moves down
    /// with its height, and the inserted rows take the one of the row before them where <paramref name="taken"/>, as a
    /// column's width is taken (ADR-0046).
    /// </summary>
    internal SheetRowHeights Inserted(int start, int count, bool taken)
    {
        var runs = new List<SheetRowHeightRun>();
        foreach (var run in _runs)
        {
            if (run.Last < start) runs.Add(run);
            else if (run.First >= start) runs.Add(new SheetRowHeightRun(run.First + count, run.Last + count, run.Height));
            else
            {
                runs.Add(run with { Last = start - 1 });
                runs.Add(new SheetRowHeightRun(start + count, run.Last + count, run.Height));
            }
        }
        var moved = new SheetRowHeights(Joined(runs));
        return taken && start > 0 && At(start - 1) is { } above ? moved.Set(start, start + count - 1, above) : moved;
    }

    /// <summary>These after <paramref name="count"/> rows are deleted from <paramref name="start"/>: a deleted row's height goes with it, and those after move up.</summary>
    internal SheetRowHeights Deleted(int start, int count)
    {
        var end = start + count;
        var runs = new List<SheetRowHeightRun>();
        foreach (var run in _runs)
        {
            if (run.First < start) runs.Add(run with { Last = Math.Min(run.Last, start - 1) });
            if (run.Last >= end) runs.Add(new SheetRowHeightRun(Math.Max(run.First, end) - count, run.Last - count, run.Height));
        }
        return new SheetRowHeights(Joined(runs));
    }

    /// <summary>These with nothing past the row <paramref name="last"/>, a Sheet's edge.</summary>
    internal SheetRowHeights Within(int last) =>
        _runs.Length == 0 || _runs[^1].Last <= last ? this : last < 0 ? None : Set(last + 1, _runs[^1].Last, null);

    /// <summary>Whether <paramref name="other"/> sets the same heights on the same rows.</summary>
    public bool Equals(SheetRowHeights? other) => other is not null && _runs.AsSpan().SequenceEqual(other._runs);

    /// <inheritdoc/>
    public override bool Equals(object? obj) => Equals(obj as SheetRowHeights);

    /// <inheritdoc/>
    public override int GetHashCode()
    {
        var hash = new HashCode();
        foreach (var run in _runs) hash.Add(run);
        return hash.ToHashCode();
    }

    /// <summary><paramref name="height"/>, checked: in points, more than 0 and at most <see cref="MaxHeight"/>, or <see langword="null"/> for automatic.</summary>
    internal static double? CheckHeight(double? height) =>
        height is null or (> 0 and <= MaxHeight)
            ? height
            : throw new ArgumentOutOfRangeException(nameof(height), height, $"A row's height is more than 0 and at most {MaxHeight} points; a row of no height is a hidden one (ADR-0731).");

    private static void CheckRun(int first, int last)
    {
        if (first < 0 || last < first)
        {
            throw new ArgumentOutOfRangeException(nameof(first), first, $"A run of rows goes from a row of at least 0 to one not before it, not {first} to {last}.");
        }
    }

    // Sorted runs with those that touch and are of one height made one.
    private static SheetRowHeightRun[] Joined(IEnumerable<SheetRowHeightRun> runs)
    {
        var list = new List<SheetRowHeightRun>();
        foreach (var run in runs)
        {
            if (list.Count > 0 && list[^1].Last + 1 == run.First && list[^1].Height.Equals(run.Height)) list[^1] = list[^1] with { Last = run.Last };
            else list.Add(run);
        }
        return [.. list];
    }
}
