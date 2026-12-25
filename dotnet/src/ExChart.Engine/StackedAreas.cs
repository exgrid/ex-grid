namespace ExChart.Engine;

/// <summary>Where a Level of a Stack stands at one position (ADR-0900), in the vertical axis' units.</summary>
/// <param name="X">The position.</param>
/// <param name="Base">What the ones before it come to on its side of zero, which it starts at.</param>
/// <param name="End">What they come to with it.</param>
/// <param name="Point">The index of the series' point.</param>
/// <param name="Value">The series' own value.</param>
/// <param name="Own">Whether the point is at the position, and not before or after it with a value a held Level holds here (ADR-0944).</param>
internal readonly record struct StandingPoint(double X, double Base, double End, int Point, ChartValue Value, bool Own);

/// <summary>Where an area's two edges are, at a position or between two.</summary>
/// <param name="At">The index of the position it is at, or of the one before it and how far on it is towards the next.</param>
/// <param name="Base">The edge at the area under it, or at zero.</param>
/// <param name="End">The outer edge.</param>
internal readonly record struct AreaKnot(double At, double Base, double End);

/// <summary>One Level of a Stack.</summary>
/// <param name="Points">Where it stands, at each position at which the Stack does.</param>
/// <param name="Areas">Its areas, each on one side of zero and unbroken, straight from knot to knot.</param>
internal sealed record StandingLevel(IReadOnlyList<StandingPoint> Points, IReadOnlyList<IReadOnlyList<AreaKnot>> Areas);

/// <summary>A Stack of Levels as it stands.</summary>
/// <param name="Positions">Every position any of its series has a point at, in order, and of a Stack that holds its values the ends that cut one.</param>
/// <param name="Series">Its series, by identity.</param>
internal sealed record StandingStack(double[] Positions, IReadOnlyDictionary<string, StandingLevel> Series)
{
    /// <summary>Where a position of the Stack is among its positions.</summary>
    public int IndexOf(double x) => StackedAreas.LowerBound(Positions, x);
}

/// <summary>
/// The Levels of a Stack (ADR-0900): where each stands on the others, only where every one of them has a value, and the areas between
/// them, parted where a value passes zero. No pixel is read here; the scene places what this says. Held to the Script Core's
/// <c>stacked-areas.ts</c> by the shared cases under tests/cases/chart/.
/// </summary>
internal static class StackedAreas
{
    private readonly record struct Valued(int Point, ChartValue Value, double Height);

    // A place where the edges of a run's areas may bend: at the position `K`, or past it on the way to the next.
    private readonly record struct Knot(int K, double At);

    /// <summary>Whether a series is a Level drawn as an area of its Stack.</summary>
    public static bool Is(ChartSeries s) => s is { Kind: SeriesKind.Level, Stack: not null };

    /// <summary>How <paramref name="stack"/>, whose series are Levels, stands: a position at which one of them has no value is a gap in all of them, and so
    /// is one with no shares in a Stack drawn in them (ADR-0901). One that holds its values between its points (ADR-0944) is cut to what lies from
    /// <paramref name="from"/> to <paramref name="to"/>.</summary>
    public static StandingStack Of(Stack stack, double from = double.NegativeInfinity, double to = double.PositiveInfinity)
    {
        if (stack.Holds)
            return OfHeld(stack, from, to);
        var members = stack.Members;
        var shares = stack.Shares;
        var positions = (shares?.Of.Members ?? members).SelectMany(s => s.Points.Select(p => p.X)).Distinct().Order().ToArray();
        var held = members.Select(s =>
        {
            var own = new Valued?[positions.Length];
            for (var i = 0; i < s.Points.Count; i++)
                if (s.Points[i].Y is { } y)
                    own[LowerBound(positions, s.Points[i].X)] = new Valued(i, y, y.ToDouble());
            return own;
        }).ToList();
        // Null where there are no shares.
        var wholes = positions.Select(x => shares is null ? 1d : shares.Wholes.TryGetValue(x, out var whole) ? whole : (double?)null).ToArray();
        // What shares are of stands on one side of zero at a position, whichever that is, and they stand up from zero.
        double ValueAt(int member, int k) => held[member][k] is { } v ? shares is null ? v.Height : Math.Abs(v.Height) : throw new InvalidOperationException($"The stack '{stack.Name}' stands where '{members[member].Id}' has no value.");

        var points = members.Select(_ => new List<StandingPoint>()).ToList();
        var areas = members.Select(_ => new List<IReadOnlyList<AreaKnot>>()).ToList();
        int? start = null;
        for (var k = 0; k <= positions.Length; k++)
        {
            if (k == positions.Length || wholes[k] is not { } of || held.Any(own => own[k] is null))
            {
                if (start is { } first && k - 1 > first)
                    AddAreas(first, k - 1, areas, ValueAt, at => shares is null ? 1 : Math.Abs(wholes[(int)at]!.Value));
                start = null;
                continue;
            }
            start ??= k;
            var (up, down) = (0d, 0d);
            for (var member = 0; member < members.Count; member++)
            {
                var (point, value, height) = held[member][k]!.Value;
                var under = height < 0 ? down : up;
                var end = under + height;
                (up, down) = height < 0 ? (up, end) : (end, down);
                points[member].Add(new StandingPoint(positions[k], under / of + 0d, end / of + 0d, point, value, true));
            }
        }
        return new StandingStack(positions, members.Select((s, member) => (s.Id, Stands: new StandingLevel(points[member], areas[member]))).ToDictionary(s => s.Id, s => s.Stands));
    }

    // How a Stack of Levels that hold their values stands: over a stretch between two positions wherever each of its series holds one over it, in stairs.
    private static StandingStack OfHeld(Stack stack, double from, double to)
    {
        var (members, shares) = (stack.Members, stack.Shares);
        // A share changes where any series of the whole does, a hidden one too.
        var positions = Held.CutTo((shares?.Of ?? stack).Positions, from, to);
        // Where each series stands on the ones before it with the values of the points `found` gives, which are those at `x`; it holds nothing where one of them
        // has none or there is no whole.
        (bool Holds, StandingPoint[] Value) Standing(double x, Func<ChartSeries, int> found)
        {
            if ((shares is null ? 1 : shares.Of.Members.Any(s => found(s) < 0) ? null : shares.WholeAt(x)) is not { } whole)
                return (false, []);
            var (up, down) = (0d, 0d);
            var points = new StandingPoint[members.Count];
            for (var member = 0; member < points.Length; member++)
            {
                var i = found(members[member]);
                if (i < 0 || members[member].Points[i].Y is not { } y)
                    return (false, []);
                var height = y.ToDouble();
                var under = height < 0 ? down : up;
                var end = under + height;
                (up, down) = height < 0 ? (up, end) : (end, down);
                points[member] = new StandingPoint(x, under / whole + 0d, end / whole + 0d, i, y, members[member].Points[i].X == x);
            }
            return (true, points);
        }
        var at = positions.Select(x => Standing(x, s => Held.At(s, x))).ToArray();
        var over = positions.Zip(positions.Skip(1), (x, next) => Standing(members[0].Held == StepSide.Preceding ? next : x, s => Held.Over(s, x, next))).ToArray();
        var runs = Held.Stairs(positions.Length, k => over[k], k => at[k]);
        return new StandingStack(positions, members.Select((s, member) => (s.Id, Stands: new StandingLevel(
            [.. at.Where(points => points.Holds).Select(points => points.Value[member])], [.. runs.SelectMany(run => SidesOf(run, member))]))).ToDictionary(s => s.Id, s => s.Stands));
    }

    // One series' areas along a run of stairs, each on one side of zero: where a value changes sign at once, one ends on what it stands on and the next starts there.
    private static List<IReadOnlyList<AreaKnot>> SidesOf(IReadOnlyList<Stair<StandingPoint[]>> run, int member)
    {
        var areas = new List<IReadOnlyList<AreaKnot>>();
        var area = new List<AreaKnot>();
        bool? below = null;
        void Add(AreaKnot knot)
        {
            if (area.Count == 0 || area[^1] != knot)
                area.Add(knot);
        }
        foreach (var (at, holds) in run)
        {
            var (_, under, end, _, value, _) = holds[member];
            var isDown = value.ToDouble() < 0;
            if (area.Count > 0 && below != isDown)
            {
                Add(new AreaKnot(at, area[^1].Base, area[^1].Base));
                areas.Add(area);
                area = [];
                Add(new AreaKnot(at, under, under));
            }
            below = isDown;
            Add(new AreaKnot(at, under, end));
        }
        if (area.Count > 0)
            areas.Add(area);
        return areas;
    }

    // The areas of the positions from `first` to `last`, at each of which every series has a value, in parts of what `wholeAt` answers at a knot. The
    // edges of a Stack of shares bend at its positions only, no value of it passing zero.
    private static void AddAreas(int first, int last, List<List<IReadOnlyList<AreaKnot>>> areas, Func<int, int, double> valueAt, Func<double, double> wholeAt)
    {
        var knots = KnotsOf(first, last, areas.Count, valueAt);
        var up = new double[knots.Count];
        var down = new double[knots.Count];
        for (var member = 0; member < areas.Count; member++)
        {
            var heights = knots.Select(n => HeightAt(valueAt(member, n.K), n.At == n.K ? 0 : valueAt(member, n.K + 1), n.At - n.K)).ToArray();
            var sides = knots.Take(knots.Count - 1).Select(n => IsBelow(valueAt(member, n.K), valueAt(member, n.K + 1), n.At - n.K)).ToArray();
            for (var from = 0; from < sides.Length;)
            {
                var negative = sides[from];
                var next = Array.IndexOf(sides, !negative, from);
                var to = next < 0 ? sides.Length : next;
                var area = new List<AreaKnot>();
                for (var n = from; n <= to; n++)
                {
                    var under = (negative ? down : up)[n];
                    var whole = wholeAt(knots[n].At);
                    area.Add(new AreaKnot(knots[n].At, under / whole, (under + (negative ? Math.Min(heights[n], 0) : Math.Max(heights[n], 0))) / whole));
                }
                areas[member].Add(area);
                from = to;
            }
            for (var n = 0; n < knots.Count; n++)
            {
                up[n] += Math.Max(heights[n], 0);
                down[n] += Math.Min(heights[n], 0);
            }
        }
    }

    // Where the edges of a run's areas may bend: at its positions, and where the value of any of its series passes zero between two, since what
    // stands on that series bends there too.
    private static List<Knot> KnotsOf(int first, int last, int members, Func<int, int, double> valueAt)
    {
        var knots = new List<Knot>();
        for (var k = first; k < last; k++)
        {
            var between = new SortedSet<double>();
            for (var member = 0; member < members; member++)
            {
                var at = k + PassesZero(valueAt(member, k), valueAt(member, k + 1));
                if (at > k && at < k + 1)
                    between.Add(at);
            }
            knots.Add(new Knot(k, k));
            knots.AddRange(between.Select(at => new Knot(k, at)));
        }
        knots.Add(new Knot(last, last));
        return knots;
    }

    // How far from `a` towards `b` a value that changes sign passes zero; 0 where it does not.
    private static double PassesZero(double a, double b) => (a < 0 && b > 0) || (a > 0 && b < 0) ? a / (a - b) : 0;

    private static double HeightAt(double a, double b, double along) => along == 0 ? a : a + (b - a) * along;

    // Whether a value on its way from `a` to `b` is below zero just after `along`.
    private static bool IsBelow(double a, double b, double along)
    {
        var zero = PassesZero(a, b);
        return zero == 0 ? a < 0 || b < 0 : (along < zero ? a : b) < 0;
    }

    /// <summary>The first of <paramref name="positions"/>, which are in order, that is not before <paramref name="x"/>.</summary>
    public static int LowerBound(double[] positions, double x)
    {
        var found = Array.BinarySearch(positions, x);
        return found < 0 ? ~found : found;
    }

    /// <summary>The height a Level of a Stack stands at at <paramref name="x"/>, or null where the Stack is not drawn there.</summary>
    public static double? EndAt(Stack stack, ChartSeries level, double x)
    {
        var (up, down) = (0d, 0d);
        double? own = null;
        if ((stack.Shares is { } shares ? shares.WholeAt(x) : 1) is not { } whole)
            return null;
        foreach (var s in stack.Members)
        {
            if (Held.ValueAt(s, x) is not { } y)
                return null;
            var v = y.ToDouble();
            var end = (v < 0 ? down : up) + v;
            (up, down) = v < 0 ? (up, end) : (end, down);
            if (s.Id == level.Id)
                own = end / whole + 0d;
        }
        return own;
    }

    /// <summary>Why a Level cannot stand in its Stack as declared (ADR-0900), or null.</summary>
    public static string? Refusal(ChartSeries s)
    {
        if (!Is(s))
            return null;
        var of = $"'{s.Name}' is in the stack '{s.Stack}'";
        if (s.FromZero == false)
            return $"{of}, which is always drawn from zero.";
        if (s.Sampler is not null)
            return $"{of}, but is a function: a stack adds up values, which are handed in as points.";
        if (s.Interpolated || s.Segments.Count > 0)
            return $"{of}, but is interpolated or has segments: a curve between quotes is no part of a sum.";
        if (s.Thinned.Count > 0)
            return $"{of}, but its Chart Source kept other rows of it than of the others: a sum needs the same ones.";
        return s.Interval is null ? null : $"{of}, and has an interval, which would lie over the areas beside it: draw it in a panel of its own.";
    }
}
