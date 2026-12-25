namespace ExChart.Engine;

/// <summary>One end of a tread, or the end of a riser: how far along the positions it is, and what holds there.</summary>
internal readonly record struct Stair<T>(int At, T Holds);

/// <summary>
/// A Level that holds its value between its points (ADR-0944): which point stands at a position, which over a stretch between two, and the stairs they
/// make. Held to the Script Core's <c>held.ts</c> by the shared cases under tests/cases/chart/.
/// </summary>
internal static class Held
{
    /// <summary>The index of the point a series has its value from at <paramref name="x"/>: its own there, or the one a held Level holds; -1 where it has none, beyond its first and last too.</summary>
    public static int At(ChartSeries s, double x)
    {
        var points = s.Points;
        if (s.Kind != SeriesKind.Level)
        {
            for (var i = 0; i < points.Count; i++)
                if (points[i].X == x)
                    return i;
            return -1;
        }
        var after = FirstFrom(points, x);
        var here = after < points.Count && points[after].X == x;
        if (here || (s.Held is not null && after > 0 && after < points.Count))
            return here || s.Held == StepSide.Preceding ? after : after - 1;
        return -1;
    }

    /// <summary>The value <paramref name="s"/> has at <paramref name="x"/>, or null where it has none.</summary>
    public static ChartValue? ValueAt(ChartSeries s, double x) => At(s, x) is >= 0 and var i ? s.Points[i].Y : null;

    /// <summary>The points of <paramref name="s"/> from <paramref name="from"/> to <paramref name="to"/>, and with them what a held Level holds at either end of that stretch, where it has no point of its own.</summary>
    public static IEnumerable<ChartPoint> Within(ChartSeries s, double from, double to)
    {
        var own = s.Points.Where(p => p.X >= from && p.X <= to);
        if (s.Held is null)
            return own;
        IEnumerable<ChartPoint> End(double x) => At(s, x) is >= 0 and var i && s.Points[i].X != x ? [new(x, s.Points[i].Y)] : [];
        return [.. End(from), .. own, .. from == to ? [] : End(to)];
    }

    // The index of the first point at or after `x`: a Level's are in the axis' order.
    private static int FirstFrom(IReadOnlyList<ChartPoint> points, double x)
    {
        var (lo, hi) = (0, points.Count);
        while (lo < hi)
        {
            var mid = (lo + hi) / 2;
            if (points[mid].X < x) lo = mid + 1;
            else hi = mid;
        }
        return lo;
    }

    /// <summary>The index of the point whose value a held Level holds all the way from <paramref name="a"/> to <paramref name="b"/>, between which it has none; -1 where it has no value there.</summary>
    public static int Over(ChartSeries s, double a, double b)
    {
        var over = At(s, s.Held == StepSide.Preceding ? b : a);
        // The value of the last point holds until nobody knows when, and of the first since then.
        return over == (s.Held == StepSide.Preceding ? 0 : s.Points.Count - 1) ? -1 : over;
    }

    /// <summary>
    /// The stairs over <paramref name="count"/> positions, each run unbroken: <paramref name="over"/> holds from a position to the next, and <paramref name="at"/>
    /// is what stands at one itself, to which a run that ends or begins there still rises. Either answers false where nothing does.
    /// </summary>
    public static List<IReadOnlyList<Stair<T>>> Stairs<T>(int count, Func<int, (bool Holds, T Value)> over, Func<int, (bool Holds, T Value)> at)
    {
        var runs = new List<IReadOnlyList<Stair<T>>>();
        var run = new List<Stair<T>>();
        void Add(int k, (bool Holds, T Value) held)
        {
            if (held.Holds && !(run.Count > 0 && run[^1].At == k && EqualityComparer<T>.Default.Equals(run[^1].Holds, held.Value)))
                run.Add(new Stair<T>(k, held.Value));
        }
        for (var k = 0; k < count - 1; k++)
        {
            var tread = over(k);
            if (tread.Holds)
            {
                if (run.Count == 0)
                    Add(k, at(k));
                Add(k, tread);
                Add(k + 1, tread);
            }
            if (run.Count > 0 && (!tread.Holds || k == count - 2))
            {
                var end = tread.Holds ? k + 1 : k;
                Add(end, at(end));
                runs.Add(run);
                run = [];
            }
        }
        return runs;
    }

    /// <summary>The positions of <paramref name="xs"/>, in order, that lie from <paramref name="from"/> to <paramref name="to"/>, and with them an end that cuts a stretch between two.</summary>
    public static double[] CutTo(IReadOnlyList<double> xs, double from, double to)
    {
        if (xs.Count == 0)
            return [];
        var (lo, hi) = (Math.Max(from, xs[0]), Math.Min(to, xs[^1]));
        return lo > hi ? [] : [.. new[] { lo }.Concat(xs.Where(x => x > lo && x < hi)).Append(hi).Distinct()];
    }

    /// <summary>What a held Level draws from <paramref name="from"/> to <paramref name="to"/>: its stairs, cut where the range is, and a marker at each of its own points.</summary>
    public static SeriesDrawing Drawing(ChartSeries s, double from, double to)
    {
        var xs = CutTo(s.Points.Select(p => p.X).ToList(), from, to);
        (bool, double) Said(int i) => i >= 0 && s.Points[i].Y is { } y ? (true, y.ToDouble()) : (false, 0);
        return new SeriesDrawing(
            [.. Stairs(xs.Length, k => Said(Over(s, xs[k], xs[k + 1])), k => Said(At(s, xs[k]))).Select(run => run.Select(c => new DrawnPoint(xs[c.At], c.Holds)).ToList())],
            [.. s.Points.Where(p => p.Y is not null).Select(p => new DrawnMarker(p.X, p.Y!.Value.ToDouble(), true))]);
    }

    /// <summary>Why a series cannot hold its value as it says it does (ADR-0944), or null.</summary>
    public static string? Refusal(ChartSeries s, ChartAxis axis)
    {
        if (s.Held is null)
            return null;
        if (s.Kind != SeriesKind.Level)
            return $"'{s.Name}' holds its value between its points, which only a Level does{(s.Kind is SeriesKind.RateOverInterval or SeriesKind.AmountPerPeriod ? ": the interval of its steps is said by step" : "")}.";
        if (axis.Values == AxisValues.Labels)
            return $"'{s.Name}' holds its value between its points, and between two names there is nothing to hold it over.";
        if (s.Sampler is not null)
            return $"'{s.Name}' holds its value between its points, and is a function, which has a value everywhere.";
        if (s.Interpolated || s.Segments.Count > 0)
            return $"'{s.Name}' holds its value between its points, and is interpolated or has segments, whose curve is another value there.";
        return s.Interval is null ? null : $"'{s.Name}' holds its value between its points, and has an interval, which is known at the points alone.";
    }
}
