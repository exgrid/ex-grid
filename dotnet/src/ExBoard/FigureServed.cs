using System.Globalization;
using ExGrid.Data;
using ExGrid.Readings;
using ExPivot.Engine;

namespace ExBoard;

/// <summary>What a source is asked for a measure: what narrows its rows there, and the columns its leaves are grouped by
/// here.</summary>
/// <param name="Data">The input asked.</param>
/// <param name="Column">The column summarised.</param>
/// <param name="Aggregation">How.</param>
/// <param name="Lists">The lists of <c>where</c>, each handed to the source as a link's selection is.</param>
/// <param name="Ranges">The ranges the source executes; empty where it executes none, whose columns are then in
/// <paramref name="By"/>.</param>
/// <param name="By">The columns the leaves are asked by.</param>
internal sealed record ServedQuestion(
    string Data, string Column, Aggregation Aggregation, IReadOnlyList<LinkCondition> Lists, IReadOnlyList<BoardRange> Ranges, IReadOnlyList<string> By)
{
    /// <summary>Whether two questions are one: a figure, the one it is compared with and its trend often read the same
    /// leaves, and are then answered together, of one version of the data.</summary>
    public bool IsSame(ServedQuestion other) => (Data, Column, Aggregation) == (other.Data, other.Column, other.Aggregation)
        && By.SequenceEqual(other.By, StringComparer.Ordinal)
        && Lists.Count == other.Lists.Count && Lists.Zip(other.Lists).All(pair => pair.First.LetsThroughAs(pair.Second))
        && Ranges.Count == other.Ranges.Count && Ranges.Zip(other.Ranges).All(pair => pair.First.IsSame(pair.Second));
}

/// <summary>A source's answer that is no refusal, and the question it answers.</summary>
internal sealed record ServedAnswer(PivotQuery Query, PivotAnswer Answer);

/// <summary>
/// A Figure View's figure over a source held on a server (ADR-0762), by the Leaf Aggregates its Pivot Source answers any
/// pivot with: a range the source does not execute, and a trend, are asked as fields of the question, and the leaves in
/// the range, or of a month, are merged here. A total of leaves is what their records give, never a total of totals
/// (ADR-0066), so the figure is the one the rows would have given. The Script Core's <c>figure-served.ts</c>.
/// </summary>
internal static class FigureServed
{
    /// <summary>The question <paramref name="measure"/> is asked by, along <paramref name="along"/> for a trend, of a
    /// source that executes ranges or, <paramref name="within"/> false, one whose leaves are kept here.</summary>
    public static ServedQuestion QuestionOf(FigureMeasure measure, bool within, string? along = null)
    {
        var ranges = measure.Where.OfType<FigureRange>().ToArray();
        var by = (along is null ? [] : new[] { along }).Concat(within ? [] : ranges.Select(range => range.Column));
        return new ServedQuestion(measure.Data, measure.Column, measure.Aggregation,
            [.. measure.Where.OfType<FigureList>().Select(list => new LinkCondition([list.Column], list.Values.Select(value => new[] { value })))],
            within ? [.. ranges.Select(range => range.Range)] : [],
            [.. by.Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal)]);
    }

    /// <summary>What <paramref name="source"/> answers <paramref name="question"/>; one that refuses throws why.</summary>
    public static async Task<ServedAnswer> AskAsync(PivotSource source, ServedQuestion question, CancellationToken cancellationToken)
    {
        var by = question.By;
        var query = PivotQuery.For(PivotLayout.Empty with
        {
            Rows = [.. by.Select(field => new PivotFieldPlacement(field))],
            Values = [new PivotValueField(question.Column, Of(question.Aggregation))],
        });
        var answer = await source.AggregateAsync(query, cancellationToken).ConfigureAwait(false);
        if (answer.Refusal is { } refusal)
        {
            if (refusal.Kind != PivotSourceRefusalKind.TooManyLeaves || by.Count == 0)
                throw new InvalidOperationException(refusal.Message);
            var columns = string.Join(" and ", by.Select(name => $"'{name}'"));
            var most = query.MaxLeaves.ToString("N0", CultureInfo.InvariantCulture);
            var met = by.Count == 1 ? $"Column {columns} has more than {most} values" : $"Columns {columns} have more than {most} pairs of values";
            throw new InvalidOperationException($"{met} in the rows asked for, too many to read a range or a line from: use a column with fewer, such as the day of a time.");
        }
        // An answer to another question is refused by name before any leaf of it is read.
        answer.Merged(query, []);
        return new ServedAnswer(query, answer);
    }

    /// <summary>What <paramref name="measure"/> says, asked of its source.</summary>
    public static async Task<FigureAnswer> MeasureAsync(Func<ServedQuestion, Task<ServedAnswer>> ask, FigureMeasure measure, bool within)
    {
        var answered = await ask(QuestionOf(measure, within)).ConfigureAwait(false);
        var kept = KeptOf(answered.Answer, measure, within);
        return TotalOf(measure, answered, Enumerable.Range(0, answered.Answer.LeafCount).Where(kept));
    }

    /// <summary>What <paramref name="measure"/> says at each place of <paramref name="trend"/>, asked of its source; null
    /// past <see cref="Figure.TrendPositions"/>.</summary>
    public static async Task<IReadOnlyList<TrendMeasured>?> TrendAsync(Func<ServedQuestion, Task<ServedAnswer>> ask, FigureMeasure measure, FigureTrend trend, bool within)
    {
        var answered = await ask(QuestionOf(measure, within, trend.By)).ConfigureAwait(false);
        var kept = KeptOf(answered.Answer, measure, within);
        var by = ItemsOf(answered.Answer, trend.By, trend.Kind);
        var places = new TrendPlaces(trend.Every);
        var met = new List<(TrendPlace Place, List<int> Leaves)>();
        var held = new Dictionary<object, List<int>>();
        for (var leaf = 0; leaf < answered.Answer.LeafCount; leaf++)
        {
            if (!kept(leaf) || places.Of(by(leaf)) is not { } place)
                continue;
            if (!held.TryGetValue(place.Key, out var leaves))
            {
                if (met.Count == Figure.TrendPositions)
                    return null;
                leaves = [];
                held.Add(place.Key, leaves);
                met.Add((place, leaves));
            }
            leaves.Add(leaf);
        }
        return [.. met.Select(one => new TrendMeasured(one.Place, TotalOf(measure, answered, one.Leaves)))];
    }

    private static FigureAnswer TotalOf(FigureMeasure measure, ServedAnswer answered, IEnumerable<int> leaves)
    {
        var total = answered.Answer.Merged(answered.Query, leaves);
        return Figure.Answered(measure, total.Read(0, Of(measure.Aggregation)), total.RecordCount);
    }

    private static PivotAggregation Of(Aggregation aggregation) => Enum.Parse<PivotAggregation>(aggregation.ToString());

    // Whether a leaf lies in every range `measure` keeps, its Items being values of the ranges' columns; every leaf does
    // where the source executed them.
    private static Func<int, bool> KeptOf(PivotAnswer answer, FigureMeasure measure, bool within)
    {
        if (within)
            return _ => true;
        var ranges = measure.Where.OfType<FigureRange>().Select(condition => (Range: ItemRange(condition.Range), Value: ItemsOf(answer, condition.Column, condition.Kind))).ToArray();
        return leaf => Array.TrueForAll(ranges, one => one.Range.Keeps(one.Value(leaf)));
    }

    // A pivot tells its numbers apart as doubles (ADR-0060), so a number's Item is compared with the double nearest an end.
    private static BoardRange ItemRange(BoardRange range)
    {
        return new BoardRange(range.Column, End(range.From), End(range.To), End(range.Before));

        static object? End(object? value) => value switch
        {
            decimal number => (double)number,
            long number => (double)number,
            _ => value,
        };
    }

    // The value a leaf's Item of `field` stands for: a date, or a number as the double a pivot tells it apart by; null for a
    // Blank and for #NUM!, which lie in no range and stand at no place.
    private static Func<int, object?> ItemsOf(PivotAnswer answer, string field, SnapshotKind kind)
    {
        var axis = answer.Rows.First(one => string.Equals(one.Field, field, StringComparison.Ordinal));
        var values = axis.Items.Select(item => ValueOf(item, field, kind)).ToArray();
        return leaf => values[axis.ItemAt(leaf)];
    }

    private static object? ValueOf(PivotItemKey item, string field, SnapshotKind kind) => (item.Kind, kind == SnapshotKind.Date) switch
    {
        (PivotItemKind.Blank or PivotItemKind.Error, _) => null,
        (PivotItemKind.Date, true) => DateReading.Exact(item.Value!, "yyyy-MM-dd'T'HH:mm:ss.FFFFFFF", CultureInfo.InvariantCulture),
        (PivotItemKind.Number, false) => double.Parse(item.Value!, NumberStyles.Float, CultureInfo.InvariantCulture),
        // A source may name a field for a column it groups otherwise, a month by its number: read as days, its leaves would
        // be the wrong ones and look right.
        _ => throw new InvalidOperationException(
            $"The source answers field '{field}' with {item.Kind.ToString().ToLowerInvariant()} Items, and the Board declares column '{field}' {BoardInput.NameOf(kind)}."),
    };
}
