namespace ExChart.Engine;

/// <summary>The stretch of values between two contour lines, on the vertical scale, and its colour (ADR-0948).</summary>
internal sealed record ContourBand(double From, double To, int Band);

/// <summary>
/// What a surface is drawn by when it is read flat (ADR-0948): the values lines are drawn at, the bands between them and their colours, and what the colour bar
/// labels. The Script Core's <c>contourLevels</c> chooses the same, held to it by tests/cases/chart/contours.json; where the lines lie is the browser's.
/// </summary>
/// <param name="Lines">The values lines are drawn at, between the lowest and the highest value: on the vertical scale, and as written.</param>
/// <param name="Bands">The bands between them, from the lowest.</param>
/// <param name="Ticks">Every level the colour bar holds.</param>
/// <param name="Centre">The value the colours part at, on the vertical scale, where it is one of the lines.</param>
/// <param name="Shared">Whether two bands beside one another have one colour.</param>
internal sealed record ContourMap(IReadOnlyList<SurfaceTick> Lines, IReadOnlyList<ContourBand> Bands, IReadOnlyList<SurfaceTick> Ticks, double? Centre, bool Shared)
{
    private const double Eps = 1e-9;

    private const int MostAside = SurfaceMesh.BandCount / 2;

    private static readonly double[] RoundSteps = [1, 2, 2.5, 5, 10, 20];

    /// <summary>The levels of <paramref name="definition"/>: the Consumer's, or round ones, nine bands at most.</summary>
    public static ContourMap Of(SurfaceDefinition definition) => Of(definition.Present(), definition.EffectiveZScale == AxisScale.Logarithmic,
        definition.Contours, definition.Centre, definition.WriteZTick);

    /// <summary>The bands the faces of <paramref name="definition"/> are coloured by (ADR-0967): its contour lines' own, or, coloured by another value, round ones of that value's.</summary>
    public static ContourMap OfColours(SurfaceDefinition definition) => definition.Colour is not { } colour ? Of(definition)
        : Of(definition.Coloured(), false, null, colour.Centre, colour.WriteTick);

    private static ContourMap Of(IEnumerable<ChartValue> values, bool logarithmic, IReadOnlyList<double>? contours, double? centre, Func<double, string> write)
    {
        var present = values.Select(v => v.ToDouble()).ToArray();
        var (lo, hi) = (present.Min(), present.Max());
        double Scale(double v) => logarithmic ? Math.Log10(v) : v;
        // Values all alike have no line between them, and one band.
        double[] all = contours is { } asked ? [.. asked.Where(v => !logarithmic || v > 0)] : lo == hi && centre is null ? [] : RoundLevels(lo, hi, centre, logarithmic);

        // About a centre round levels reach as far to either side, whatever side the values lie on; the bar then says so (ADR-0310).
        var whole = contours is null && centre is not null;
        double? below = whole ? all[0] : all.Where(v => v <= lo).Select(v => (double?)v).LastOrDefault();
        double? above = whole ? all[^1] : all.Where(v => v >= hi).Select(v => (double?)v).FirstOrDefault();
        double Away(double v) => logarithmic ? v / 2 : v == 0 ? 1 : Math.Abs(v) / 10;
        var (from, to) = (below ?? lo, above ?? hi);
        // Values all at one level, or alike with none asked for, are a band about them.
        if (!(to > from)) (from, to) = (from - Away(from), to + Away(to));
        var inside = all.Where(v => v > from && v < to).ToArray();

        var bands = Colours([Scale(from), .. inside.Select(Scale), Scale(to)], centre is { } c ? Scale(c) : null);
        SurfaceTick Tick(double v) => new(Scale(v), write(v));
        var lines = inside.Where(v => v > lo && v < hi).ToArray();
        List<double> labelled = [];
        if (below is { } first) labelled.Add(first);
        labelled.AddRange(inside);
        if (above is { } last && above != below) labelled.Add(last);
        if (labelled.Count == 0) labelled.Add(lo);
        return new ContourMap([.. lines.Select(Tick)], bands, [.. labelled.Select(Tick)], centre is { } mid && lines.Contains(mid) ? Scale(mid) : null,
            bands.Skip(1).Zip(bands, (b, before) => b.Band == before.Band).Any(same => same));
    }

    /// <summary>What a flat surface says under it besides its definition's Notes: how it is read between its points, and what its colours or its levels leave unsaid.</summary>
    public static IReadOnlyList<string> Notes(SurfaceDefinition definition)
    {
        var map = Of(definition);
        List<string> notes = [definition.IsMesh
            ? "Between the nodes the lines and the colours are linear on the Consumer's triangles (P1)."
            : "Between the points the lines and the colours are linear in each cell."];
        if (map.Lines.Count == 0 && definition.Contours is not null) notes.Add("No line is drawn: the values lie between two of the contours asked for.");
        if (map.Shared) notes.Add("Some bands beside one another have one colour; the line between them parts them.");
        return notes;
    }

    // The most levels a sentence names one by one.
    private const int MostNamed = 10;

    /// <summary>The lines in words, for the summary.</summary>
    public static string Said(SurfaceDefinition definition)
    {
        var levels = Of(definition).Lines.Select(l => l.Label).ToArray();
        return levels.Length switch
        {
            0 => "No line parts its values.",
            1 => $"Its line is at {levels[0]}.",
            > MostNamed => $"Its {levels.Length} lines run from {levels[0]} to {levels[^1]}.",
            _ => $"Its lines are at {string.Join(", ", levels[..^1])} and {levels[^1]}.",
        };
    }

    // The levels between and about two values as they are, not on their scale.
    private static double[] RoundLevels(double lo, double hi, double? centre, bool logarithmic)
    {
        if (logarithmic && centre is { } about)
        {
            var reach = Math.Max(Math.Abs(Math.Log10(hi / about)), Math.Abs(Math.Log10(lo / about)));
            int Aside(double r) => (int)Math.Ceiling(reach / Math.Log10(r) - Eps);
            double ratio = new[] { 1.25, 2, 5, 10 }.FirstOrDefault(r => Aside(r) <= MostAside, 100);
            while (Aside(ratio) > MostAside) ratio *= 10;
            var aside = Math.Max(1, Aside(ratio));
            return Run(-aside, aside, k =>
            {
                var at = k < 0 ? about / Math.Pow(ratio, -k) : about * Math.Pow(ratio, k);
                return k == 0 ? about : Tidy(at, at);
            });
        }
        if (logarithmic && hi / lo > 10)
        {
            var (first, last) = ((int)Math.Floor(Math.Log10(lo) + Eps), (int)Math.Ceiling(Math.Log10(hi) - Eps));
            var fine = Enumerable.Range(first, last - first + 1).SelectMany(k => new[] { Tens(1, k), Tens(2, k), Tens(5, k) }).ToArray();
            var (from, to) = (Array.FindLastIndex(fine, v => v <= lo * (1 + Eps)), Array.FindIndex(fine, v => v >= hi * (1 - Eps)));
            if (to - from <= SurfaceMesh.BandCount) return fine[from..(to + 1)];
            var by = (last - first + SurfaceMesh.BandCount - 1) / SurfaceMesh.BandCount;
            return Run(0, (last - first + by - 1) / by, k => Tens(1, first + (int)k * by));
        }
        if (centre is { } mid)
        {
            var reach = Math.Max(Math.Abs(hi - mid), Math.Abs(lo - mid));
            var span = reach > 0 ? reach : mid == 0 ? 1 : Math.Abs(mid) / 10;
            int Aside(double s) => (int)Math.Ceiling(span / s - Eps);
            var step = RoundStep(span, MostAside, s => Aside(s));
            return Run(-Aside(step(1)), Aside(step(1)), k => k == 0 ? mid : Tidy(mid + step(k), step(1)));
        }
        else
        {
            long First(double s) => (long)Math.Floor(lo / s + Eps);
            long Last(double s) => (long)Math.Ceiling(hi / s - Eps);
            var step = RoundStep(hi - lo, SurfaceMesh.BandCount, s => Last(s) - First(s));
            return Run(First(step(1)), Last(step(1)), step);
        }
    }

    // `k` of 10 to the power of `e`: divided where the power is below one, so that a decimal is the number nearest to it and no sum's.
    private static double Tens(double k, int e) => e < 0 ? k / Math.Pow(10, -e) : k * Math.Pow(10, e);

    // The k-th of the least round steps at which `count` says there are no more than `most` bands.
    private static Func<long, double> RoundStep(double span, int most, Func<double, long> count)
    {
        var e = (int)Math.Floor(Math.Log10(span / most) - Eps);
        var f = RoundSteps.First(s => count(Tens(s, e)) <= most);
        return k => Tens(k * f, e);
    }

    // Without what a sum or a power adds far below `size`.
    private static double Tidy(double value, double size)
    {
        var digits = Math.Max(0, 10 - (int)Math.Floor(Math.Log10(size)));
        return digits > 15 ? value : Math.Round(value, digits);
    }

    private static double[] Run(long from, long to, Func<long, double> at)
    {
        var run = new double[to - from + 1];
        for (var i = 0; i < run.Length; i++) run[i] = at(from + i) + 0.0;
        return run;
    }

    // From the lowest band to the highest through all the colours there are, or by how far a band reaches from the centre, alike on both sides of it.
    private static ContourBand[] Colours(double[] edges, double? centre)
    {
        const int most = SurfaceMesh.BandCount - 1;
        var count = edges.Length - 1;
        var bands = new ContourBand[count];
        for (var i = 0; i < count; i++)
        {
            var (from, to) = (edges[i], edges[i + 1]);
            int band;
            if (centre is not { } c)
                band = count == 1 ? most / 2 : count > SurfaceMesh.BandCount ? i * SurfaceMesh.BandCount / count : (int)Math.Floor((double)i * most / (count - 1) + 0.5);
            else if (from < c && to > c)
                band = MostAside;
            else
            {
                var reach = Math.Max(Math.Abs(edges[0] - c), Math.Abs(edges[count] - c));
                var depth = Math.Max(1, (int)Math.Floor(MostAside * Math.Max(Math.Abs(from - c), Math.Abs(to - c)) / reach + 0.5 + Eps));
                band = from >= c ? MostAside + depth : MostAside - depth;
            }
            bands[i] = new ContourBand(from, to, band);
        }
        return bands;
    }
}
