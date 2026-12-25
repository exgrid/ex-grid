using System.Globalization;

namespace ExChart.Engine;

/// <summary>
/// Names in the order of their values (ADR-0904), for a ranked chart and, with <see cref="Cumulative"/>, a Pareto chart. The chart never sorts: a
/// Consumer asks for the order, explicitly, gives the axis the <see cref="Names"/>, hands the <see cref="Points"/> in as an Amount's, and puts the
/// <see cref="Note"/> among the chart's Notes.
/// </summary>
// The arithmetic is the Script Core's, step for step, so both answer the same order (tests/cases/chart/ranking.json).
public sealed class Ranking
{
    private Ranking(IReadOnlyList<string> names, IReadOnlyList<int> order, IReadOnlyList<ChartPoint> points, Cumulative cumulative, string note) =>
        (Names, Order, Points, Cumulative, Note) = (names, order, points, cumulative, note);

    /// <summary>The names, in order: the labels of the axis.</summary>
    public IReadOnlyList<string> Names { get; }

    /// <summary>Which of the names handed in stands at each position, counted from zero.</summary>
    public IReadOnlyList<int> Order { get; }

    /// <summary>An Amount's points: each name's value at its position.</summary>
    public IReadOnlyList<ChartPoint> Points { get; }

    /// <summary>How much of the whole is reached at each name; the whole is of every name, those left out included.</summary>
    public Cumulative Cumulative { get; }

    /// <summary>How many names there are and which stand first, and what those left out come to, in one line.</summary>
    public string Note { get; }

    /// <summary>
    /// The <paramref name="names"/> in the order of their <paramref name="values"/>, a missing one being null and last: the largest first, or the smallest
    /// where <paramref name="smallestFirst"/> says so, and every one kept, or as many as <paramref name="most"/> says. Equal values keep the order they
    /// came in.
    /// </summary>
    public static Ranking Of(IEnumerable<string> names, IEnumerable<ChartValue?> values, int? most = null, bool smallestFirst = false)
    {
        ArgumentNullException.ThrowIfNull(names);
        ArgumentNullException.ThrowIfNull(values);
        var (all, held) = (names.ToList(), values.ToList());
        if (all.Count != held.Count)
            throw new ArgumentException($"{Grouped(all.Count)} names have {Grouped(held.Count)} values: each has one, and a missing one is null.");
        if (most is < 1)
            throw new ArgumentException($"{most.Value.ToString(CultureInfo.InvariantCulture)} is no number of names to keep; it is a whole one from 1 up.");
        var order = OrderOf(held, smallestFirst);
        var kept = Math.Min(most ?? order.Count, order.Count);
        var points = order.Select((at, x) => new ChartPoint(x, held[at])).ToList();
        var cumulative = Cumulative.Of(points);
        return new Ranking([.. order.Take(kept).Select(at => all[at])], [.. order.Take(kept)], [.. points.Take(kept)],
            new Cumulative([.. cumulative.Points.Take(kept)], cumulative.Note), NoteOf(held, order, smallestFirst, kept, "", shares: true, stacked: false));
    }

    /// <summary>The places <paramref name="values"/> stand at once they are ranked: one with no value last, and equal ones in the order they came in.</summary>
    internal static List<int> OrderOf(IReadOnlyList<ChartValue?> values, bool smallestFirst)
    {
        var held = values.Select(v => v?.ToDouble()).ToList();
        return Enumerable.Range(0, held.Count).OrderBy(i => held[i] is null).ThenBy(i => smallestFirst ? held[i] ?? 0 : -(held[i] ?? 0)).ToList();
    }

    /// <summary>
    /// What a ranking of <paramref name="values"/> keeps and leaves out, in one line; <paramref name="by"/> is what they are the values of, or empty, and
    /// <paramref name="shares"/> whether they add up, and <paramref name="stacked"/> whether each is a Stack's total, which one that lacks a part has none of.
    /// </summary>
    internal static string NoteOf(IReadOnlyList<ChartValue?> values, IReadOnlyList<int> order, bool smallestFirst, int kept, string by, bool shares, bool stacked)
    {
        var count = values.Count;
        if (count == 0) return "There are no names to rank.";
        var first = smallestFirst ? "smallest" : "largest";
        var missing = values.Count(v => v is null);
        var left = count - kept;
        var names = $"{Grouped(count)} {(count == 1 ? "name" : "names")}";
        var none = missing == 0 ? "" : $"; {Grouped(missing)} {(stacked ? $"{(missing == 1 ? "lacks a part and has" : "lack a part and have")} no total" : $"{(missing == 1 ? "has" : "have")} no value")}";
        if (left == 0)
            return $"{names}, the {first}{(by.Length == 0 ? "" : $" {by}")} first{none}.";
        var come = none;
        if (shares && Reached.Along(values.Select((y, x) => new ChartPoint(x, y))).Whole is { } whole)
        {
            var others = new ExactTotal();
            foreach (var i in order.Skip(kept))
                others.Add(values[i]!.Value);
            come = $"; the other {(left == 1 ? "one comes" : $"{Grouped(left)} come")} to {Shares.Write(others.Value.ToDouble() / whole.ToDouble())} of the whole";
        }
        return $"The {(kept == 1 ? "" : $"{Grouped(kept)} ")}{first} of {names}{(by.Length == 0 ? "" : $" by {by}")}{come}.";
    }

    /// <summary>A figure in a sentence: a whole number in groups of three.</summary>
    internal static string Figure(ChartValue value)
    {
        var n = value.ToDouble();
        return n == Math.Floor(n) && Math.Abs(n) <= 9_007_199_254_740_991 ? n.ToString("N0", CultureInfo.InvariantCulture) : value.ToInvariantString();
    }

    private static string Grouped(int n) => n.ToString("N0", CultureInfo.InvariantCulture);
}

/// <summary>
/// How much of the whole is reached at each position (ADR-0904): a Level's points, at each the share that it and the ones before it come to, 1 at the
/// last. The chart never adds up along its axis: a Consumer asks for the shares, explicitly, and puts the <see cref="Note"/> among the chart's Notes.
/// </summary>
public sealed class Cumulative
{
    internal Cumulative(IReadOnlyList<ChartPoint> points, string note) => (Points, Note) = (points, note);

    /// <summary>The shares, a point a position; with no value where there is no whole.</summary>
    public IReadOnlyList<ChartPoint> Points { get; }

    /// <summary>What the shares are of, or why there are none, in one line.</summary>
    public string Note { get; }

    /// <summary>
    /// The shares reached along <paramref name="points"/>, an Amount's; points at one position are the parts of a Stack there. There are none, and the note
    /// says why, where a value is missing, values lie on both sides of zero, or they come to zero.
    /// </summary>
    public static Cumulative Of(IEnumerable<ChartPoint> points)
    {
        ArgumentNullException.ThrowIfNull(points);
        var reached = Reached.Along(points);
        return new Cumulative(reached.Points, reached.NoteOf("The cumulative share", Ranking.Figure));
    }
}

/// <summary>The shares reached at each position, what they are of, or why there are none, before either is said (ADR-0904).</summary>
internal sealed record Reached(IReadOnlyList<ChartPoint> Points, ChartValue? Whole, string Why)
{
    /// <summary>The share of the whole that each position and the ones before it come to.</summary>
    public static Reached Along(IEnumerable<ChartPoint> points)
    {
        var along = points.OrderBy(p => p.X).ToList();
        var held = along.Where(p => p.Y is not null).Select(p => p.Y!.Value.ToDouble()).ToList();
        var missing = along.Count - held.Count;
        var total = new ExactTotal();
        var sums = along.ConvertAll(p =>
        {
            if (p.Y is { } y) total.Add(y);
            return total.Value;
        });
        var whole = total.Value;
        var why = along.Count == 0 ? "there are no values"
            : missing > 0 ? $"{missing.ToString("N0", CultureInfo.InvariantCulture)} {(missing == 1 ? "value is" : "values are")} missing"
            : held.Exists(v => v > 0) && held.Exists(v => v < 0) ? "values lie on both sides of zero"
            : whole.ToDouble() == 0 ? "the values come to zero" : "";
        // The last of the points at a position says what is reached there.
        var reached = Enumerable.Range(0, along.Count).Where(i => i + 1 == along.Count || along[i + 1].X != along[i].X)
            .Select(i => new ChartPoint(along[i].X, why.Length == 0 ? ChartValue.Of(sums[i].ToDouble() / whole.ToDouble()) : null));
        return new Reached([.. reached], why.Length == 0 ? whole : null, why);
    }

    /// <summary>What <paramref name="subject"/>, a line of the shares reached, is of, or why it has no value.</summary>
    public string NoteOf(string subject, Func<ChartValue, string> write) => Whole is { } whole ? $"{subject} is of {write(whole)} in all." : $"{subject} has no value: {Why}.";
}
