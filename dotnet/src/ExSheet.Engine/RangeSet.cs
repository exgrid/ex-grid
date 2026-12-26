namespace ExSheet.Engine;

/// <summary>What the ranges of a Conditional Format are cut and joined by (ADR-0770 section 4).</summary>
internal static class RangeSet
{
    /// <summary>The part of <paramref name="a"/> inside <paramref name="b"/>, or <see langword="null"/> where they share no cell.</summary>
    public static CellRange? Overlap(CellRange a, CellRange b)
    {
        var top = Math.Max(a.First.Row, b.First.Row);
        var left = Math.Max(a.First.Column, b.First.Column);
        var bottom = Math.Min(a.Last.Row, b.Last.Row);
        var right = Math.Min(a.Last.Column, b.Last.Column);
        return top > bottom || left > right ? null : new CellRange(new CellAddress(top, left), new CellAddress(bottom, right));
    }

    /// <summary><paramref name="range"/> less the cells of <paramref name="cut"/>: the rows above it, those beside it left then right, and the rows below.</summary>
    public static IReadOnlyList<CellRange> Minus(CellRange range, CellRange cut)
    {
        if (Overlap(range, cut) is not { } shared) return [range];
        List<CellRange> left = [];
        Add(range.First.Row, range.First.Column, shared.First.Row - 1, range.Last.Column);
        Add(shared.First.Row, range.First.Column, shared.Last.Row, shared.First.Column - 1);
        Add(shared.First.Row, shared.Last.Column + 1, shared.Last.Row, range.Last.Column);
        Add(shared.Last.Row + 1, range.First.Column, range.Last.Row, range.Last.Column);
        return left;

        void Add(int top, int first, int bottom, int last)
        {
            if (top <= bottom && first <= last) left.Add(new CellRange(new CellAddress(top, first), new CellAddress(bottom, last)));
        }
    }

    /// <summary>
    /// <paramref name="ranges"/> with those that overlap or stand side by side over the same columns made one, and so over
    /// the same rows, until no two make one; each in the place of the first of those it is made of.
    /// </summary>
    public static IReadOnlyList<CellRange> Joined(IEnumerable<CellRange> ranges)
    {
        List<(CellRange Range, int At)> list = [.. ranges.Select((range, at) => (range, at))];
        for (var before = -1; before != list.Count;)
        {
            before = list.Count;
            list = JoinedAlong(JoinedAlong(list, rows: true), rows: false);
        }
        return [.. list.OrderBy(each => each.At).Select(each => each.Range)];
    }

    private static List<(CellRange Range, int At)> JoinedAlong(List<(CellRange Range, int At)> list, bool rows)
    {
        (int First, int Last) Across(CellRange range) => rows ? (range.First.Column, range.Last.Column) : (range.First.Row, range.Last.Row);
        (int First, int Last) Along(CellRange range) => rows ? (range.First.Row, range.Last.Row) : (range.First.Column, range.Last.Column);
        List<(CellRange Range, int At)> result = [];
        foreach (var next in list.OrderBy(each => Across(each.Range)).ThenBy(each => Along(each.Range).First).ThenBy(each => each.At))
        {
            if (result.Count == 0 || Across(result[^1].Range) != Across(next.Range) || Along(next.Range).First > Along(result[^1].Range).Last + 1)
            {
                result.Add(next);
                continue;
            }
            var last = result[^1];
            var end = Along(last.Range).Last >= Along(next.Range).Last ? last.Range.Last : next.Range.Last;
            result[^1] = (new CellRange(last.Range.First, end), Math.Min(last.At, next.At));
        }
        return result;
    }
}
