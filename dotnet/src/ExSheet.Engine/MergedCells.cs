using System.Diagnostics.CodeAnalysis;
using ExSheet.Engine.Formulas;

namespace ExSheet.Engine;

/// <summary>
/// The Merged Cells of a Sheet (<c>CONTEXT.md</c>, Merged Cell; ADR-0877): ranges of two cells or more, in the reading order
/// of their first cells, no two of which share a cell. The first cell of each, its top-left one, holds its Entry; the others
/// are covered and hold none. Immutable: merging or unmerging makes another.
/// </summary>
/// <remarks>
/// Found by the rows they span in a tree over their first rows, so one merge as tall as the Sheet costs a question about any
/// row no more than a short one does.
/// </remarks>
public sealed class MergedCells : IEquatable<MergedCells>
{
    private readonly CellRange[] _ranges;

    // The last row reached by each range and by those on either side of it in the tree the sorted list stands for.
    private readonly int[] _reaches;

    private MergedCells(CellRange[] sorted)
    {
        _ranges = sorted;
        _reaches = new int[sorted.Length];
        Reach(0, sorted.Length - 1);

        int Reach(int low, int high)
        {
            if (low > high) return -1;
            var middle = (low + high) >> 1;
            return _reaches[middle] = Math.Max(sorted[middle].Last.Row, Math.Max(Reach(low, middle - 1), Reach(middle + 1, high)));
        }
    }

    /// <summary>No Merged Cell.</summary>
    public static MergedCells None { get; } = new([]);

    /// <summary>The Merged Cells, in the reading order of their first cells.</summary>
    public IReadOnlyList<CellRange> Ranges => _ranges;

    /// <summary>Whether there is none.</summary>
    public bool IsEmpty => _ranges.Length == 0;

    /// <summary>The Merged Cells <paramref name="ranges"/> are, in any order.</summary>
    /// <exception cref="ArgumentException">A range is one cell, or two share one.</exception>
    public static MergedCells Of(IEnumerable<CellRange> ranges)
    {
        ArgumentNullException.ThrowIfNull(ranges);
        CellRange[] list = [.. ranges.OrderBy(range => range.First)];
        foreach (var range in list)
        {
            if (range.CellCount < 2) throw new ArgumentException($"{range} is one cell; a Merged Cell is made of two or more.", nameof(ranges));
        }
        if (Sharing(list) is var (a, b)) throw new ArgumentException($"{a} and {b} share a cell, and both are merged.", nameof(ranges));
        return new MergedCells(list);
    }

    /// <summary>The first two of <paramref name="ranges"/> that share a cell, in reading order, or <see langword="null"/>: what
    /// <see cref="Of"/> refuses.</summary>
    public static (CellRange First, CellRange Second)? Sharing(IEnumerable<CellRange> ranges)
    {
        ArgumentNullException.ThrowIfNull(ranges);
        var all = new MergedCells([.. ranges.OrderBy(range => range.First)]);
        for (var i = 0; i < all._ranges.Length; i++)
        {
            foreach (var other in all.Found(all._ranges[i]))
            {
                if (other != i) return (all._ranges[i], all._ranges[other]);
            }
        }
        return null;
    }

    /// <summary>The Merged Cell <paramref name="address"/> is a cell of, its first or a covered one; <see langword="null"/> for a cell of its own.</summary>
    public CellRange? At(CellAddress address)
    {
        foreach (var index in Found(new CellRange(address))) return _ranges[index];
        return null;
    }

    /// <summary>Whether <paramref name="address"/> is covered: a cell of a Merged Cell other than its first, which holds no Entry.</summary>
    public bool IsCovered(CellAddress address) => At(address) is { } merged && merged.First != address;

    /// <summary>The Merged Cells that share a cell with <paramref name="range"/>, in the reading order of their first cells.</summary>
    public IReadOnlyList<CellRange> Touching(CellRange range) => [.. Found(range).Select(index => _ranges[index])];

    /// <summary>The first Merged Cell <paramref name="range"/> holds a part of and not the whole, or <see langword="null"/>.</summary>
    public CellRange? CutBy(CellRange range)
    {
        foreach (var index in Found(range))
        {
            var merged = _ranges[index];
            if (!range.Contains(merged.First) || !range.Contains(merged.Last)) return merged;
        }
        return null;
    }

    /// <summary>These without those inside <paramref name="range"/>, which cuts none.</summary>
    internal MergedCells Cleared(CellRange range) =>
        CutBy(range) is { } cut ? throw new ArgumentException($"{range} holds a part of the Merged Cell {cut}.", nameof(range)) : Without([range]);

    /// <summary>These and <paramref name="ranges"/>, none of which shares a cell with them or with another.</summary>
    internal MergedCells Adding(IReadOnlyCollection<CellRange> ranges) => ranges.Count == 0 ? this : Of(_ranges.Concat(ranges));

    /// <summary>These without any that shares a cell with one of <paramref name="ranges"/>.</summary>
    internal MergedCells Without(IEnumerable<CellRange> ranges)
    {
        var gone = ranges.SelectMany(Found).ToHashSet();
        return gone.Count == 0 ? this : new MergedCells([.. _ranges.Where((_, index) => !gone.Contains(index))]);
    }

    /// <summary>
    /// These after <paramref name="count"/> rows or columns are inserted at <paramref name="start"/>: one that starts at or after
    /// it moves, one it lies inside grows, and one pushed past <paramref name="edge"/>, the Sheet's last, ends there, or is no longer merged.
    /// </summary>
    internal MergedCells Inserted(SheetAxis axis, int start, int count, int edge) =>
        Moved(axis, (first, last) => last < start ? (first, last) : (first >= start ? first + count : first, Math.Min(last + count, edge)));

    /// <summary>
    /// These after <paramref name="count"/> rows or columns are deleted from <paramref name="start"/>: each keeps the cells that
    /// are left, and one of one cell is no longer merged.
    /// </summary>
    internal MergedCells Deleted(SheetAxis axis, int start, int count)
    {
        var past = start + count;
        return Moved(axis, (first, last) => (first < start ? first : Math.Max(first, past) - count, last < start ? last : Math.Max(last, past - 1) - count));
    }

    /// <summary>Whether <paramref name="other"/> merges the same cells.</summary>
    public bool Equals([NotNullWhen(true)] MergedCells? other) => ReferenceEquals(this, other) || (other is not null && _ranges.AsSpan().SequenceEqual(other._ranges));

    /// <inheritdoc/>
    public override bool Equals([NotNullWhen(true)] object? obj) => Equals(obj as MergedCells);

    /// <inheritdoc/>
    public override int GetHashCode()
    {
        var hash = new HashCode();
        foreach (var range in _ranges) hash.Add(range);
        return hash.ToHashCode();
    }

    private MergedCells Moved(SheetAxis axis, Func<int, int, (int First, int Last)> move)
    {
        if (IsEmpty) return this;
        var rows = axis == SheetAxis.Rows;
        var moved = new List<CellRange>(_ranges.Length);
        foreach (var range in _ranges)
        {
            var (first, last) = rows ? move(range.First.Row, range.Last.Row) : move(range.First.Column, range.Last.Column);
            if (last < first) continue;
            var now = rows
                ? new CellRange(new CellAddress(first, range.First.Column), new CellAddress(last, range.Last.Column))
                : new CellRange(new CellAddress(range.First.Row, first), new CellAddress(range.Last.Row, last));
            if (now.CellCount > 1) moved.Add(now);
        }
        // Rows and columns keep their order as they move, and so do the first cells: two never come to share one.
        var after = new MergedCells([.. moved.OrderBy(range => range.First)]);
        return Equals(after) ? this : after;
    }

    // The indexes of the ranges that share a cell with one, in order.
    private List<int> Found(CellRange range)
    {
        var found = new List<int>();
        Search(0, _ranges.Length - 1);
        return found;

        void Search(int low, int high)
        {
            if (low > high) return;
            var middle = (low + high) >> 1;
            if (_reaches[middle] < range.First.Row) return;
            Search(low, middle - 1);
            var merged = _ranges[middle];
            if (merged.First.Row > range.Last.Row) return;
            if (merged.Last.Row >= range.First.Row && merged.First.Column <= range.Last.Column && merged.Last.Column >= range.First.Column) found.Add(middle);
            Search(middle + 1, high);
        }
    }
}
