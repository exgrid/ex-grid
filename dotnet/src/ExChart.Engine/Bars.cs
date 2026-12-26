using System.Globalization;
using ExGrid.Data;

namespace ExChart.Engine;

/// <summary>
/// An Amount's bar in the axes' units (ADR-0750), from zero or from the values under it in its Stack, or a step of a
/// Change's walk (ADR-0751).
/// </summary>
/// <param name="X">The position across.</param>
/// <param name="Base">The height it starts at: zero, or where its Stack or its walk has reached.</param>
/// <param name="End">The height it ends at.</param>
/// <param name="Point">The index of the series' point it stands for.</param>
/// <param name="Role">What it stands for.</param>
public readonly record struct DrawnBar(double X, double Base, double End, int Point, BarRole Role);

/// <summary>An Amount's or a Change's bar in pixels (ADR-0750, ADR-0751): a rectangle from its base to its end.</summary>
/// <param name="X">Its centre across.</param>
/// <param name="HalfWidth">Half its width.</param>
/// <param name="BaseY">The height it starts at: zero's, or the end of the bar under it in its Stack.</param>
/// <param name="EndY">The height it ends at.</param>
/// <param name="Point">The index of the series' point it stands for, or -1 where it stands for a pixel's several.</param>
/// <param name="Rows">How many of the series' points it stands for.</param>
/// <param name="From">The first position it stands for.</param>
/// <param name="To">The last.</param>
/// <param name="Role">What it stands for.</param>
/// <param name="Forecast">Whether its value is a forecast (ADR-0812), or one of those it stands for is.</param>
public readonly record struct PlacedBar(double X, double HalfWidth, double BaseY, double EndY, int Point, int Rows, double From, double To, BarRole Role, bool Forecast);

/// <summary>The line across a Stack that holds values of both signs, at the height of their total (ADR-0750).</summary>
/// <param name="Stack">The Stack's name.</param>
/// <param name="Position">The position it stands at.</param>
/// <param name="X">Its centre across, in pixels.</param>
/// <param name="HalfWidth">Half its width.</param>
/// <param name="Y">Its height in pixels.</param>
public readonly record struct PlacedTotal(string Stack, double Position, double X, double HalfWidth, double Y);

/// <summary>The Amounts, or the Levels (ADR-0900), of one panel that name one Stack, in the definition's order (ADR-0750).</summary>
internal sealed record Stack(string Name, IReadOnlyList<ChartSeries> Members)
{
    /// <summary>Whether its series are Levels, as its first is: a Stack of both is refused.</summary>
    public bool OfLevels => Members[0].Kind == SeriesKind.Level;

    /// <summary>What its shares are of, where it is drawn in them (ADR-0901); null where it is drawn in its values.</summary>
    public Shares? Shares { get; init; }

    /// <summary>Whether its Levels hold their values between their points, which all of them do or none (ADR-0944).</summary>
    public bool Holds => Members.Any(s => s.Held is not null);

    /// <summary>Every position any of its series has a point at, in order.</summary>
    public double[] Positions => [.. Members.SelectMany(s => s.Points.Select(p => p.X)).Distinct().Order()];
}

/// <summary>
/// What a Stack holds at one position (ADR-0750): what its series add up to, or null where one of them has no
/// value, or back to back no bar (ADR-0955), for a missing value is not a zero; the names of those; and whether values of both signs stand there,
/// so that no bar ends at the total.
/// </summary>
internal sealed record StackAt(double X, ChartValue? Total, IReadOnlyList<string> Missing, bool Mixed);

/// <summary>
/// An Amount's bars (ADR-0750): where each stands in the vertical axis' units, the place each has beside the others
/// at a position, a Change's among them (ADR-0751), and what a Stack adds up to. No pixel is read here; the scene places what this says. Held to the
/// Script Core's <c>bars.ts</c> by the shared cases under tests/cases/chart/.
/// </summary>
internal static class Bars
{
    /// <summary>Whether a series is drawn as bars: an Amount or a Change.</summary>
    public static bool Drawn(ChartSeries s) => s.Kind is SeriesKind.Amount or SeriesKind.Change;

    /// <summary>Whether a series takes a place beside the others at a position (ADR-0750): as bars, as a Distribution's boxes (ADR-0907), or as Spans (ADR-0908).</summary>
    public static bool Beside(ChartSeries s) => Drawn(s) || s.Kind is SeriesKind.Distribution or SeriesKind.Span;

    /// <summary>
    /// The Stacks among <paramref name="members"/>, the series of one panel, in the order each is first named. <paramref name="all"/> is every series
    /// the definition has, which a share is of.
    /// </summary>
    public static List<Stack> StacksOf(IEnumerable<ChartSeries> members, IReadOnlyList<ChartSeries> all) => StacksIn(members).ConvertAll(stack => stack.Members[0] is { Share: true, Panel: var panel }
        ? stack with { Shares = new Shares(stack with { Members = all.Where(s => s.Panel == panel && s.Stack == stack.Name).ToList() }) } : stack);

    // The Stacks among `members`, in their values.
    private static List<Stack> StacksIn(IEnumerable<ChartSeries> members)
    {
        var order = new List<string>();
        var held = new Dictionary<string, List<ChartSeries>>(StringComparer.Ordinal);
        foreach (var s in members)
        {
            if (s.Kind is not (SeriesKind.Amount or SeriesKind.Level) || s.Stack is not { } name) continue;
            if (!held.TryGetValue(name, out var stack))
            {
                held[name] = stack = [];
                order.Add(name);
            }
            stack.Add(s);
        }
        return order.Select(name => new Stack(name, held[name])).ToList();
    }

    /// <summary>The Stack <paramref name="s"/> stands in among <paramref name="visible"/>, or null where it stands in none.</summary>
    public static Stack? StackOf(IEnumerable<ChartSeries> visible, ChartSeries s, IReadOnlyList<ChartSeries> all) =>
        s.Stack is null ? null : StacksOf(visible.Where(o => o.Panel == s.Panel && o.Stack == s.Stack), all).FirstOrDefault();

    /// <summary>
    /// Each Amount's bars by its identity, in its points' order: positive values up from zero and negative ones down
    /// from it, each on what the earlier series of its Stack, one of <paramref name="stacks"/>, reached there. A missing value is no bar,
    /// and a mirrored Amount's bars run down (ADR-0955).
    /// </summary>
    public static Dictionary<string, IReadOnlyList<DrawnBar>> Of(IEnumerable<ChartSeries> members, IReadOnlyList<Stack> stacks)
    {
        var reachedIn = new Dictionary<string, Dictionary<double, (double Up, double Down)>>(StringComparer.Ordinal);
        var bars = new Dictionary<string, IReadOnlyList<DrawnBar>>(StringComparer.Ordinal);
        foreach (var s in members.Where(s => s.Kind == SeriesKind.Amount))
        {
            Dictionary<double, (double Up, double Down)> reached;
            if (s.Stack is not { } name)
                reached = [];
            else if (!reachedIn.TryGetValue(name, out reached!))
                reachedIn[name] = reached = [];
            var wholes = stacks.FirstOrDefault(stack => stack.Name == s.Stack)?.Shares?.Wholes;
            var own = new List<DrawnBar>(s.Points.Count);
            for (var i = 0; i < s.Points.Count; i++)
            {
                var p = s.Points[i];
                if (p.Y is not { } y || BackToBack.Reach(s, y.ToDouble()) is not { } v) continue;
                // A position no series of the Stack has reached yet is at zero, which is what the pair holds.
                var at = reached.TryGetValue(p.X, out var so) ? so : (Up: 0d, Down: 0d);
                var down = s.Mirrored || v < 0;
                var from = down ? at.Down : at.Up;
                var end = from + v;
                reached[p.X] = down ? (at.Up, end) : (end, at.Down);
                var whole = 1d;
                // A Stack of shares has none where its whole is not known (ADR-0901).
                if (wholes is null || wholes.TryGetValue(p.X, out whole))
                    own.Add(new DrawnBar(p.X, from / whole + 0d, end / whole + 0d, i, BarRole.Amount)); // never "-0"
            }
            bars[s.Id] = own;
        }
        return bars;
    }

    /// <summary>
    /// The place each Amount, Change, Distribution and Span among <paramref name="members"/> has at a position, by its identity, from 0, and how
    /// many places there are: one for each that stands alone, and one a Stack's series share, where the first of them stands.
    /// Back to back, each side has its own, the first of one facing the first of the other (ADR-0955).
    /// </summary>
    public static (Dictionary<string, int> Places, int Count) PlacesOf(IEnumerable<ChartSeries> members)
    {
        var places = new Dictionary<string, int>(StringComparer.Ordinal);
        var stacks = new Dictionary<string, int>(StringComparer.Ordinal);
        var (plain, mirrored) = (0, 0);
        foreach (var s in members.Where(Beside))
        {
            if (s.Stack is { } name && !stacks.TryAdd(name, s.Mirrored ? mirrored : plain))
            {
                places[s.Id] = stacks[name];
                continue;
            }
            places[s.Id] = s.Mirrored ? mirrored++ : plain++;
        }
        return (places, Math.Max(plain, mirrored));
    }

    /// <summary>What <paramref name="stack"/> holds at <paramref name="x"/>, or null where none of its series has a value.</summary>
    public static StackAt? At(Stack stack, double x)
    {
        var held = new Dictionary<string, ChartValue>(StringComparer.Ordinal);
        foreach (var s in stack.Members)
            if (Held.ValueAt(s, x) is { } y && Adds(s, y))
                held[s.Id] = y;
        return held.Count == 0 ? null : Holding(stack, x, held);
    }

    /// <summary>What <paramref name="stack"/> holds at each position where any of its series has a value, left to right.</summary>
    public static List<StackAt> Along(Stack stack)
    {
        if (stack.Holds)
            return stack.Positions.Select(x => At(stack, x)).OfType<StackAt>().ToList();
        var at = new SortedDictionary<double, Dictionary<string, ChartValue>>();
        foreach (var s in stack.Members)
            foreach (var p in s.Points)
            {
                if (p.Y is not { } y || !Adds(s, y)) continue;
                if (!at.TryGetValue(p.X, out var held)) at[p.X] = held = new(StringComparer.Ordinal);
                held[s.Id] = y;
            }
        return at.Select(a => Holding(stack, a.Key, a.Value)).ToList();
    }

    /// <summary>What a series of <paramref name="stack"/> lacks where the Stack has no total: a value, or back to back a bar, which a value below zero has none of either (ADR-0955).</summary>
    public static string LackOf(Stack stack) => stack.Members.Any(s => s.BackToBack) ? "bar" : "value";

    // Whether a value is a part of its Stack: one below zero is none where bars stand back to back, and leaves the Stack without a total (ADR-0955).
    private static bool Adds(ChartSeries s, ChartValue value) => BackToBack.Reach(s, value.ToDouble()) is not null;

    private static StackAt Holding(Stack stack, double x, Dictionary<string, ChartValue> held)
    {
        var missing = stack.Members.Where(s => !held.ContainsKey(s.Id)).Select(s => s.Name).ToList();
        var values = stack.Members.Where(s => held.ContainsKey(s.Id)).Select(s => held[s.Id]).ToList();
        return new StackAt(x, missing.Count > 0 ? null : ExactSum(values), missing,
            values.Any(v => v.ToDouble() > 0) && values.Any(v => v.ToDouble() < 0));
    }

    /// <summary>The exact sum of <paramref name="values"/> (<see cref="ExactTotal"/>).</summary>
    public static ChartValue ExactSum(IEnumerable<ChartValue> values)
    {
        var total = new ExactTotal();
        foreach (var v in values) total.Add(v);
        return total.Value;
    }

    /// <summary>The narrowest gap between two neighbours of <paramref name="xs"/>, or null for fewer than two different ones.</summary>
    public static double? NarrowestGap(IEnumerable<double> xs)
    {
        var sorted = xs.Distinct().Order().ToList();
        double? gap = null;
        for (var i = 1; i < sorted.Count; i++)
        {
            var next = sorted[i] - sorted[i - 1];
            gap = gap is { } so ? Math.Min(so, next) : next;
        }
        return gap;
    }

    /// <summary>Why an Amount cannot be drawn as bars, or null when it can (ADR-0750).</summary>
    public static string? Refusal(ChartSeries s, ChartAxis axis)
    {
        if (s.Stack is { } named && string.IsNullOrWhiteSpace(named))
            return $"'{s.Name}' is in a stack with no name; the stack's name is what its total is called.";
        if (s is { Share: true, Stack: null })
            return $"'{s.Name}' is drawn as a share, but names no stack: a share is of what its stack comes to.";
        if (s.Kind != SeriesKind.Amount)
            return s.Stack is null || s.Kind == SeriesKind.Level ? null
                : $"'{s.Name}' is in the stack '{s.Stack}', but is not an Amount or a Level: a {s.Kind switch { SeriesKind.Distribution => "box", SeriesKind.Span => "span", _ => "rate or a price" }} added to another is no quantity.";
        if (s.FromZero == false)
            return $"'{s.Name}' is an Amount, which is always drawn from zero.";
        if (s.Segments.Count > 0 || s.Interpolated)
            return $"'{s.Name}' is an Amount, which is drawn as bars: it is not interpolated and has no segments.";
        if (s.Keys?.Marker is not null)
            return $"'{s.Name}' is an Amount, which is drawn as bars: a marker key has no marker to choose.";
        var seen = new HashSet<double>();
        foreach (var p in s.Points)
        {
            if (!double.IsFinite(p.X))
                return $"'{s.Name}' has an amount at {p.X.ToString(CultureInfo.InvariantCulture)}, which is no position.";
            if (!seen.Add(p.X))
                return $"'{s.Name}' has two amounts at {axis.Write(p.X)}: add them up, or give them positions of their own.";
        }
        return null;
    }

    /// <summary>Refuses a Stack whose series cannot be added up (ADR-0750).</summary>
    public static void CheckStacks(IReadOnlyList<ChartSeries> series)
    {
        foreach (var panel in series.GroupBy(s => s.Panel, StringComparer.Ordinal))
        {
            foreach (var stack in StacksIn(panel))
            {
                var first = stack.Members[0];
                foreach (var s in stack.Members)
                {
                    if (s.Kind != first.Kind)
                    {
                        var (amount, level) = s.Kind == SeriesKind.Amount ? (s, first) : (first, s);
                        throw new ChartRefusedException($"The stack '{stack.Name}' has '{amount.Name}', an Amount, and '{level.Name}', a Level: bars and areas do not stand on one another.");
                    }
                    if (s.Axis != first.Axis)
                        throw new ChartRefusedException($"The stack '{stack.Name}' has '{first.Name}' on the {Side(first)} axis and '{s.Name}' on the {Side(s)}: one stack is read on one axis.");
                    if (s.Mirrored != first.Mirrored)
                    {
                        var (mirrored, plain) = s.Mirrored ? (s, first) : (first, s);
                        throw new ChartRefusedException($"The stack '{stack.Name}' has '{mirrored.Name}', which is mirrored, and '{plain.Name}', which is not: a stack runs one way.");
                    }
                    if (s.Share != first.Share)
                    {
                        var (share, value) = s.Share ? (s, first) : (first, s);
                        throw new ChartRefusedException($"The stack '{stack.Name}' draws '{share.Name}' as a share and '{value.Name}' as its value: one stack is read in one of the two.");
                    }
                    if (s.Held != first.Held)
                    {
                        var (held, other) = s.Held is null ? (first, s) : (s, first);
                        throw new ChartRefusedException($"The stack '{stack.Name}' has '{held.Name}', which holds its value {(held.Held == StepSide.Following ? "until its next point" : "since the point before")}, and '{other.Name}', which {(other.Held is null ? "does not" : "holds it the other way")}: between two points they do not add up.");
                    }
                    if (s.FormatCode != first.FormatCode)
                        throw new ChartRefusedException($"The stack '{stack.Name}' writes '{first.Name}' with {CodeName(first)} and '{s.Name}' with {CodeName(s)}: series in different units do not add up.");
                }
                var ends = stack.OfLevels ? StackedAreas.Of(stack).Series.Values.SelectMany(s => s.Points.Select(p => p.End))
                    : Of(stack.Members, [stack]).Values.SelectMany(bars => bars.Select(b => b.End));
                if (ends.Any(end => !double.IsFinite(end)))
                    throw new ChartRefusedException($"The stack '{stack.Name}' adds up to more than a number holds.");
            }
            foreach (var side in new[] { AxisSide.Left, AxisSide.Right })
                if (panel.FirstOrDefault(s => s.Axis == side && s.Share) is { } share && panel.FirstOrDefault(s => s.Axis == side && !s.Share) is { } other)
                    throw new ChartRefusedException($"'{other.Name}' is on the {Side(share)} axis, which '{share.Name}' reads in shares of '{share.Stack}': put it on the other axis, or in a panel of its own.");
        }
    }

    private static string Side(ChartSeries s) => s.Axis == AxisSide.Right ? "right" : "left";

    private static string CodeName(ChartSeries s) => s.FormatCode is { } code ? $"the format code \"{code}\"" : "no format code";
}

/// <summary>
/// A sum added to one value at a time, as a Selection Summary adds up the cells that hold them (ADR-0130): exactly, 0.1
/// and 0.2 being 0.3, and in Excel's <c>double</c> only where no decimal holds them.
/// </summary>
internal sealed class ExactTotal
{
    private readonly AggregateAccumulator _sum = new();
    private bool _any;

    /// <summary>Adds a value.</summary>
    public void Add(ChartValue value)
    {
        _any = true;
        if (Exact(value) is { } exact) _sum.AddExact(exact);
        else _sum.AddDouble(value.ToDouble());
    }

    /// <summary>What the values added come to; zero where there are none.</summary>
    public ChartValue Value
    {
        get
        {
            if (!_any) return ChartValue.Of(0m);
            var answer = _sum.Read(Aggregation.Sum);
            if (!answer.IsNumber)
                throw new InvalidOperationException("Internal: the values of a chart have no sum, which the definition refuses.");
            return answer.Exact is { } total ? ChartValue.Of(total) : ChartValue.Of(answer.Number);
        }
    }

    // A double as the decimal of its fifteen digits, or null where no decimal holds it: past a decimal's range, or
    // so small that it would read as zero.
    private static decimal? Exact(ChartValue value)
    {
        if (value.Value is decimal exact) return exact;
        var v = value.ToDouble();
        if (Math.Abs(v) >= (double)decimal.MaxValue) return null;
        var read = DecimalReading.Of(v);
        return read == 0m && v != 0 ? null : read;
    }
}
