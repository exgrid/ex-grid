namespace ExSheet.Engine;

/// <summary>What a paste and a fill do to a Sheet's Conditional Formats (ADR-0770 section 4).</summary>
internal static class ConditionalFormatPlacement
{
    /// <summary>
    /// <paramref name="rules"/> after a paste of a block copied from <paramref name="source"/>, with its top-left cell at each
    /// of <paramref name="origins"/>, over the cells of <paramref name="written"/>: the cells written leave the rules they
    /// were under, and take those of the cells copied. A rule judged on each cell is extended where the Sheet has one that
    /// says the same, and goes first where it has none; one that reads its ranges keeps the cells it covered already, and
    /// over the others is a rule of its own.
    /// </summary>
    public static IReadOnlyList<ConditionalFormat> AfterPaste(
        IReadOnlyList<ConditionalFormat> rules, IReadOnlyList<ConditionalFormat> copied, CellRange source, IReadOnlyList<CellAddress> origins, IReadOnlyList<CellRange> written)
    {
        List<(ConditionalFormat, IReadOnlyList<CellRange>)> placed = [];
        foreach (var rule in copied)
        {
            List<CellRange> inside = [.. rule.Ranges.Select(range => RangeSet.Overlap(range, source)).OfType<CellRange>()];
            placed.Add((rule, [.. origins.SelectMany(origin => inside.Select(range => Moved(range, origin.Row - source.First.Row, origin.Column - source.First.Column)))]));
        }
        return Written(rules, placed, written, extending: false);
    }

    /// <summary>
    /// <paramref name="rules"/> after a fill from <paramref name="source"/> over <paramref name="target"/>, which extends it
    /// along one axis: every rule of the source goes on over the cells its own cells are repeated on, and the target's own go.
    /// </summary>
    public static IReadOnlyList<ConditionalFormat> AfterFill(IReadOnlyList<ConditionalFormat> rules, CellRange source, CellRange target)
    {
        var vertical = target.First.Column == source.First.Column && target.Last.Column == source.Last.Column;
        List<(ConditionalFormat, IReadOnlyList<CellRange>)> placed = [];
        foreach (var rule in rules)
        {
            List<CellRange> ranges = [.. rule.Ranges.Select(range => RangeSet.Overlap(range, source)).OfType<CellRange>().SelectMany(range => Repeated(range, source, target, vertical))];
            if (ranges.Count > 0) placed.Add((rule, ranges));
        }
        return Written(rules, placed, [target], extending: true);
    }

    /// <summary>The cells written leave every rule, then each rule placed takes its ranges: into the rule that says the same, or as a rule before the rest.</summary>
    private static IReadOnlyList<ConditionalFormat> Written(
        IReadOnlyList<ConditionalFormat> rules, IReadOnlyList<(ConditionalFormat Rule, IReadOnlyList<CellRange> Ranges)> placed, IReadOnlyList<CellRange> written, bool extending)
    {
        if (rules.Count == 0 && placed.Count == 0) return rules;
        var left = rules.Select(rule => written.Aggregate(rule.Ranges, Cut)).ToList();
        List<ConditionalFormat> added = [];
        foreach (var (rule, ranges) in placed)
        {
            if (ranges.Count == 0) continue;
            var readsRanges = rule.Condition.ReadsItsRanges;
            // Whether it is the very rule a cell came from is told by the ranges it had.
            var own = rules.ToList().FindIndex(was => readsRanges ? was.Equals(rule) : was.SaysAs(rule));
            if (own >= 0 && (extending || !readsRanges))
            {
                left[own] = RangeSet.Joined([.. left[own], .. ranges]);
                continue;
            }
            var others = ranges;
            if (own >= 0)
            {
                // The cells the rule covered before stay in it; the rest are compared among themselves.
                var had = rules[own].Ranges;
                left[own] = RangeSet.Joined([.. left[own], .. ranges.SelectMany(range => had.Select(each => RangeSet.Overlap(each, range)).OfType<CellRange>())]);
                others = had.Aggregate(ranges, Cut);
            }
            if (others.Count > 0) added.Add(rule.Over(RangeSet.Joined(others)));
        }
        for (var i = 0; i < rules.Count; i++)
        {
            if (left[i].Count > 0) added.Add(rules[i].Ranges.SequenceEqual(left[i]) ? rules[i] : rules[i].Over(left[i]));
        }
        return added;
    }

    private static IReadOnlyList<CellRange> Cut(IReadOnlyList<CellRange> ranges, CellRange cut) => [.. ranges.SelectMany(range => RangeSet.Minus(range, cut))];

    private static CellRange Moved(CellRange range, int rows, int columns) =>
        new(new CellAddress(range.First.Row + rows, range.First.Column + columns), new CellAddress(range.Last.Row + rows, range.Last.Column + columns));

    /// <summary>The cells of <paramref name="target"/> a fill gives what the cells of <paramref name="range"/>, a part of <paramref name="source"/>, hold: the source repeated along the fill, on either side of it.</summary>
    private static IEnumerable<CellRange> Repeated(CellRange range, CellRange source, CellRange target, bool vertical)
    {
        int At(CellAddress address) => vertical ? address.Row : address.Column;
        CellRange Across(int first, int last) => vertical
            ? new CellRange(new CellAddress(first, range.First.Column), new CellAddress(last, range.Last.Column))
            : new CellRange(new CellAddress(range.First.Row, first), new CellAddress(range.Last.Row, last));
        if (At(range.First) == At(source.First) && At(range.Last) == At(source.Last))
        {
            yield return Across(At(target.First), At(target.Last));
            yield break;
        }
        var length = vertical ? source.RowCount : source.ColumnCount;
        // The first repeat of the source that reaches the target, wherever it stands before or after the source.
        for (var shift = (int)Math.Floor((At(target.First) - At(source.First)) / (double)length) * length; At(range.First) + shift <= At(target.Last); shift += length)
        {
            var first = Math.Max(At(range.First) + shift, At(target.First));
            var last = Math.Min(At(range.Last) + shift, At(target.Last));
            if (first <= last) yield return Across(first, last);
        }
    }
}
