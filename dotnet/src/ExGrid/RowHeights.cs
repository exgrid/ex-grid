namespace ExGrid;

/// <summary>One run of rows that stand at one height of their own (ADR-0870).</summary>
/// <param name="Row">The position in the whole result of the run's first row, from 0.</param>
/// <param name="HeightPx">The height of each of them, in CSS pixels: at least 1.</param>
/// <param name="Count">How many rows it holds.</param>
public readonly record struct RowHeightRun(int Row, double HeightPx, int Count = 1);

/// <summary>
/// The heights of a result's rows, where some of them are not the grid's row height (ADR-0870): by position in the
/// result as it is sorted and filtered now, named by the source, which knows every row. A row not named stands at the
/// grid's row height. Immutable: a source whose heights change hands another one, and one that hands the same instance
/// says that none did.
/// </summary>
public sealed class RowHeights : IEquatable<RowHeights>
{
    // Heights are held in 64ths of a pixel, the browser's own layout unit, as the Script Core holds them.
    private const double UnitsPerPx = 64;

    // The first row of each run, rising from 0 with no gap, and its height; a height of 0 stands for the grid's.
    private readonly int[] _starts;
    private readonly double[] _heights;

    private RowHeights(int[] starts, double[] heights, int end)
    {
        _starts = starts;
        _heights = heights;
        End = end;
    }

    /// <summary>No row has a height of its own.</summary>
    public static RowHeights None { get; } = new([], [], 0);

    /// <summary>The first position past the last row named: every row from it on stands at the grid's height.</summary>
    public int End { get; }

    /// <summary>The heights of the runs given, in the order of their rows. A run that starts inside the one before it, or
    /// a height that is not a number of at least 1, is refused by name.</summary>
    /// <param name="runs">The runs, in the order of their rows.</param>
    public static RowHeights Of(IEnumerable<RowHeightRun> runs)
    {
        ArgumentNullException.ThrowIfNull(runs);
        var starts = new List<int>();
        var heights = new List<double>();
        var end = 0;
        foreach (var run in runs)
        {
            ArgumentOutOfRangeException.ThrowIfNegative(run.Row, nameof(runs));
            ArgumentOutOfRangeException.ThrowIfLessThan(run.Count, 1, nameof(runs));
            if (run.Row < end)
            {
                throw new ArgumentOutOfRangeException(nameof(runs), run.Row,
                    $"Runs of row heights stand in the order of their rows and never overlap; the one at row {run.Row} starts before {end} (ADR-0870).");
            }
            if (run.Row > end)
                Append(starts, heights, end, 0);
            Append(starts, heights, run.Row, Held(run.HeightPx, run.Row));
            end = checked(run.Row + run.Count);
        }
        return end == 0 ? None : new RowHeights([.. starts], [.. heights], end);
    }

    /// <summary>The heights <paramref name="heightOf"/> answers for each of <paramref name="count"/> rows, by position; null
    /// leaves the row at the grid's.</summary>
    /// <param name="count">How many rows the result has.</param>
    /// <param name="heightOf">Answers the height of the row at a position, in CSS pixels, or null.</param>
    public static RowHeights OfRows(int count, Func<int, double?> heightOf)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(count);
        ArgumentNullException.ThrowIfNull(heightOf);
        var starts = new List<int>();
        var heights = new List<double>();
        var end = 0;
        for (var row = 0; row < count; row++)
        {
            var height = heightOf(row) is { } answered ? Held(answered, row) : 0;
            if (height != 0)
                end = row + 1;
            Append(starts, heights, row, height);
        }
        if (end == 0)
            return None;
        // A tail at the grid's height is what every row past the end is already.
        if (heights[^1] == 0)
        {
            starts.RemoveAt(starts.Count - 1);
            heights.RemoveAt(heights.Count - 1);
        }
        return new RowHeights([.. starts], [.. heights], end);
    }

    /// <summary>The height of its own the row at a position has, or null for one that stands at the grid's.</summary>
    /// <param name="row">The position in the whole result, from 0.</param>
    public double? HeightOf(int row)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(row);
        if (row >= End)
            return null;
        var at = Array.BinarySearch(_starts, row);
        var height = _heights[at >= 0 ? at : ~at - 1];
        return height == 0 ? null : height;
    }

    /// <summary>The runs, in the order of their rows, as <see cref="Of"/> takes them: one for each stretch of rows at one
    /// height of their own.</summary>
    public IReadOnlyList<RowHeightRun> Runs()
    {
        var named = new List<RowHeightRun>();
        for (var at = 0; at < _starts.Length; at++)
        {
            if (_heights[at] != 0)
                named.Add(new RowHeightRun(_starts[at], _heights[at], (at + 1 < _starts.Length ? _starts[at + 1] : End) - _starts[at]));
        }
        return named;
    }

    /// <summary>Whether another names the same height for every row.</summary>
    /// <param name="other">The other heights.</param>
    public bool Equals(RowHeights? other)
        => ReferenceEquals(this, other)
           || (other is not null && other.End == End && _starts.AsSpan().SequenceEqual(other._starts) && _heights.AsSpan().SequenceEqual(other._heights));

    /// <inheritdoc/>
    public override bool Equals(object? obj) => Equals(obj as RowHeights);

    /// <inheritdoc/>
    public override int GetHashCode() => HashCode.Combine(End, _starts.Length);

    // One more run, or the last one longer where it stands at the same height.
    private static void Append(List<int> starts, List<double> heights, int row, double height)
    {
        if (heights.Count > 0 && heights[^1] == height)
            return;
        starts.Add(row);
        heights.Add(height);
    }

    private static double Held(double heightPx, int row)
    {
        if (!double.IsFinite(heightPx) || heightPx < 1)
        {
            throw new ArgumentOutOfRangeException(nameof(heightPx), heightPx,
                $"The height of row {row} is a finite number of pixels, at least 1: a row that is not shown is left out of the result (ADR-0870).");
        }
        return Math.Floor((heightPx * UnitsPerPx) + 0.5) / UnitsPerPx;
    }
}
