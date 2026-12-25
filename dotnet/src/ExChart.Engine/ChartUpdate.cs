using System.Collections.Frozen;
using System.Globalization;
using System.Runtime.CompilerServices;

namespace ExChart.Engine;

/// <summary>
/// What came for a chart since it was made (ADR-0938): points and rows by the identity of their series, and where what is held now begins. A point at a
/// position its series has a value at stands in its place, and any other is added to it, as though each had come alone, in the order they are given. An
/// Observation's are all added, its points sharing positions.
/// </summary>
public sealed record ChartUpdate
{
    /// <summary>The points that came, by series; none by default.</summary>
    public IReadOnlyDictionary<string, IReadOnlyList<ChartPoint>> Points { get; init; } = FrozenDictionary<string, IReadOnlyList<ChartPoint>>.Empty;

    /// <summary>The rows that came of a Price Range, by series: the period under way sent again as it moves, and the next as it opens. None by default.</summary>
    public IReadOnlyDictionary<string, IReadOnlyList<PriceBar>> Bars { get; init; } = FrozenDictionary<string, IReadOnlyList<PriceBar>>.Empty;

    /// <summary>The first position held from now on: every point and row before it is let go of, in every series. Null, the default, lets go of nothing.</summary>
    public double? From { get; init; }

    /// <summary>The lines its values are read against from now on, in place of those it had, such as one at the last price; null leaves them.</summary>
    public IReadOnlyList<ReferenceLine>? ReferenceLines { get; init; }

    /// <summary>What happened along the axis, in place of what it had; null leaves that.</summary>
    public IReadOnlyList<EventMark>? EventMarks { get; init; }

    /// <summary>The Consumer's Notes, in place of those it had; null leaves them.</summary>
    public IReadOnlyList<string>? Notes { get; init; }

    /// <summary>The points that came for one series.</summary>
    public static ChartUpdate Of(string seriesId, params IEnumerable<ChartPoint> points) =>
        new() { Points = new Dictionary<string, IReadOnlyList<ChartPoint>>(StringComparer.Ordinal) { [seriesId] = points.ToArray() } };

    /// <summary>The rows that came for one Price Range.</summary>
    public static ChartUpdate Of(string seriesId, params IEnumerable<PriceBar> bars) =>
        new() { Bars = new Dictionary<string, IReadOnlyList<PriceBar>>(StringComparer.Ordinal) { [seriesId] = bars.ToArray() } };

    // The update held apart from what the Consumer does with its lists afterwards.
    internal ChartUpdate Own() => this with
    {
        Points = Apart(Points), Bars = Apart(Bars), ReferenceLines = ReferenceLines?.ToArray(), EventMarks = EventMarks?.ToArray(), Notes = Notes?.ToArray(),
    };

    private static Dictionary<string, IReadOnlyList<T>> Apart<T>(IReadOnlyDictionary<string, IReadOnlyList<T>> lists)
    {
        var own = new Dictionary<string, IReadOnlyList<T>>(StringComparer.Ordinal);
        foreach (var (id, sent) in lists)
            own[id] = sent.ToArray();
        return own;
    }
}

/// <summary>The points and rows of a <see cref="ChartUpdate"/> put in their places (ADR-0938).</summary>
internal static class Updates
{
    /// <summary>The series of a chart after <paramref name="update"/>, or a refusal by name of what cannot be put into them.</summary>
    public static ChartSeries[] Of(IReadOnlyList<ChartSeries> series, ChartAxis axis, ChartUpdate update)
    {
        if (update.From is { } from && !double.IsFinite(from))
            throw new ChartRefusedException($"The update lets go of what stands before {from.ToString(CultureInfo.InvariantCulture)}, which is no position.");
        if (update.From is not null && axis.Values == AxisValues.Labels)
            throw new ChartRefusedException("The axis places labels, whose positions are their places among them: an update lets go of none.");
        if (update.Points.Keys.Concat(update.Bars.Keys).FirstOrDefault(id => !series.Any(s => s.Id == id)) is { } unknown)
            throw new ChartRefusedException($"The update is for the series '{unknown}', which the chart does not have.");
        return series.Select(s =>
        {
            var (points, bars) = (update.Points.GetValueOrDefault(s.Id), update.Bars.GetValueOrDefault(s.Id));
            if (points is null && bars is null)
                return LetGo(s, update.From);
            if (Refusal(s, points, bars) is { } refusal)
                throw new ChartRefusedException(refusal);
            return LetGo(bars is not null ? s with { Bars = Merged(s.Bars, bars, b => b.X) }
                : s with { Points = s.Kind == SeriesKind.Observation ? [.. s.Points, .. points!] : Merged(s.Points, points!, p => p.X) }, update.From);
        }).ToArray();
    }

    private static string? Refusal(ChartSeries s, IReadOnlyList<ChartPoint>? points, IReadOnlyList<PriceBar>? bars)
    {
        if (s.Kind == SeriesKind.PriceRange && points is not null)
            return $"'{s.Name}' is a Price Range, which is sent its rows (open, high, low, close), not points.";
        if (s.Kind != SeriesKind.PriceRange && bars is not null)
            return $"'{s.Name}' is sent rows of open, high, low and close, but is not a Price Range.";
        if (s.Kind is SeriesKind.Distribution or SeriesKind.Span or SeriesKind.Profile or SeriesKind.Part or SeriesKind.Flow or SeriesKind.Node or SeriesKind.Task)
            return $"'{s.Name}' is {(s.Kind == SeriesKind.Node ? "of Nodes" : s.Kind == SeriesKind.Task ? "of tasks" : $"a {(s.Kind == SeriesKind.Span ? "Span series" : s.Kind == SeriesKind.Profile ? "Profile series" : s.Kind == SeriesKind.Part ? "Part" : s.Kind == SeriesKind.Flow ? "Flow" : "Distribution")}")}, and an update brings points and prices: hand in a new definition.";
        if (s.Sampler is not null)
            return $"'{s.Name}' is a function, which has no points to add to.";
        if (s.Thinned.Count > 0)
            return $"'{s.Name}' holds the points its Chart Source kept, which is asked again for what is new: an update goes to a chart handed every point.";
        string[] more =
        [
            .. s.Interval is null && s.XInterval is null ? Array.Empty<string>() : ["an Interval"], .. s.ColourBy is null ? Array.Empty<string>() : ["a colour"],
            .. s.SizeBy is null ? Array.Empty<string>() : ["a size"], .. s.Details.Count == 0 ? Array.Empty<string>() : ["details"],
        ];
        if (more.Length > 0)
            return $"'{s.Name}' says more of each point than its value ({string.Join(", ", more)}), which an update does not bring: hand in a new definition.";
        if (s.Kind == SeriesKind.Observation)
            return null;
        var nowhere = (points?.Select(p => p.X) ?? bars!.Select(b => b.X)).Where(x => !double.IsFinite(x)).Select(x => (double?)x).FirstOrDefault();
        return nowhere is { } at ? $"'{s.Name}' is sent a value at {at.ToString(CultureInfo.InvariantCulture)}, which is no position." : null;
    }

    // What was sent in the places of those held at their positions, the last of two at one, and the others where the order of the positions puts them.
    private static T[] Merged<T>(IReadOnlyList<T> held, IReadOnlyList<T> sent, Func<T, double> at)
    {
        var own = new Dictionary<double, T>();
        foreach (var p in sent)
            own[at(p)] = p;
        var all = new List<T>(held.Count + own.Count);
        foreach (var p in held)
            all.Add(own.Remove(at(p), out var other) ? other : p);
        all.AddRange(own.Values);
        return all.OrderBy(at).ToArray();
    }

    // A series without what it holds before a position, whatever it says of each point with it.
    private static ChartSeries LetGo(ChartSeries s, double? start)
    {
        // A row of an Observation without its first value has no position to be before (ADR-0290).
        if (start is not { } from || !s.Points.Any(p => p.X < from))
            return s;
        var own = s.Points.Select(p => !(p.X < from)).ToArray();
        T[] Kept<T>(IReadOnlyList<T> values) => values.Where((_, i) => own[i]).ToArray();
        SeriesInterval? Bounds(SeriesInterval? interval) => interval is null ? null
            : interval with { Bounds = s.Kind == SeriesKind.Observation ? Kept(interval.Bounds) : interval.Bounds.Where(b => !(b.X < from)).ToArray() };
        if (s.Kind == SeriesKind.PriceRange)
            return s with { Bars = s.Bars.Where(b => !(b.X < from)).ToArray() };
        if (s.Distribution is { } distribution)
            return s with { Distribution = distribution with { Boxes = distribution.Boxes.Where(b => !(b.X < from)).ToArray() } };
        if (s.Spans is { } spans)
            return s with { Spans = spans.Where(b => !(b.X < from)).ToArray() };
        var points = Kept(s.Points);
        // What the first amount per period was earned over began at a point let go of, so it only bounds the next (ADR-0253).
        if (s.Kind == SeriesKind.AmountPerPeriod && s.Step == StepSide.Preceding && points.Length > 0)
            points[0] = points[0] with { Y = null };
        return s with
        {
            Points = points,
            ColourBy = s.ColourBy is { } colour ? colour with { Values = Kept(colour.Values) } : null,
            SizeBy = s.SizeBy is { } size ? size with { Values = Kept(size.Values) } : null,
            Details = s.Details.Select(d => d with { Values = Kept(d.Values) }).ToArray(),
            Target = s.Target is { } target ? target with { Values = target.Values.Where(v => !(v.X < from)).ToArray() } : null,
            Interval = Bounds(s.Interval),
            XInterval = Bounds(s.XInterval),
        };
    }
}

/// <summary>
/// How a chart came of another by updates (ADR-0938), kept beside it and not in it: one copied with something else said of it is another chart, and none keeps
/// alive what it was made from.
/// </summary>
internal sealed class Descent
{
    // How many updates back a chart is known to come of another: a page that lets more pass before it draws one has it drawn as a new chart.
    private const int Remembered = 256;

    private static readonly ConditionalWeakTable<ChartDefinition, Descent> Held = new();

    // Read once a step, since another circuit may forget the oldest meanwhile.
    private volatile Descent? _from;
    private readonly ChartUpdate? _update;
    private readonly int _count;

    private Descent(Descent? from, ChartUpdate? update, int count) => (_from, _update, _count) = (from, update, count);

    private static Descent Of(ChartDefinition chart) => Held.GetValue(chart, _ => new Descent(null, null, 0));

    /// <summary>That <paramref name="next"/> was made from <paramref name="before"/> by <paramref name="update"/>.</summary>
    public static void Record(ChartDefinition next, ChartDefinition before, ChartUpdate update)
    {
        var from = Of(before);
        var own = new Descent(from, update, from._count + 1 < 2 * Remembered ? from._count + 1 : Remembered);
        // A stream has no end, and what came of it must not grow without one: every so often the oldest are forgotten together.
        if (from._count + 1 >= 2 * Remembered)
        {
            var last = own;
            for (var i = 1; i < Remembered && last._from is { } earlier; i++)
                last = earlier;
            last._from = null;
        }
        Held.Add(next, own);
    }

    /// <summary>The updates that made <paramref name="after"/> from <paramref name="before"/>, in order, or null where none are known to have.</summary>
    public static IReadOnlyList<ChartUpdate>? Between(ChartDefinition before, ChartDefinition after)
    {
        var start = Of(before);
        var updates = new List<ChartUpdate>();
        for (var at = Of(after); at._from is { } from; at = from)
        {
            updates.Add(at._update!);
            if (from == start)
            {
                updates.Reverse();
                return updates;
            }
        }
        return null;
    }
}
