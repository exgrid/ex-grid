using System.Runtime.CompilerServices;

namespace ExChart.Engine;

/// <summary>
/// The parts of a series whose values the Consumer expects rather than measured (ADR-0812): which join of its line, or which of
/// its bars, is drawn as forecast, in which pattern, and what the chart says of it. ExChart forecasts nothing.
/// </summary>
internal static class Forecasts
{
    // A pattern as the Notes say it.
    private static readonly string[] PatternWords = ["solid", "dashed", "dotted", "dash-dotted"];

    /// <summary>The part the series' point at <paramref name="x"/> lies in, or null where the value is not a forecast.</summary>
    public static ForecastPart? At(ChartSeries s, double x) => Own(s, x) ?? WalkOf(s).Sums.GetValueOrDefault(x);

    /// <summary>The part of the last change that is a forecast in where a Change's walk stands at <paramref name="x"/>, or null where every change in it was measured.</summary>
    public static ForecastPart? StandAt(ChartSeries s, double x) => WalkOf(s).Stands.GetValueOrDefault(x);

    /// <summary>What the sum of <paramref name="members"/> at <paramref name="x"/> is, or null where none of the values in it is a forecast: each meaning once, in the members' order.</summary>
    public static string? SumMeaning(IEnumerable<ChartSeries> members, double x)
    {
        var meanings = members.Select(s => At(s, x)?.Meaning).OfType<string>().Distinct().ToList();
        return meanings.Count == 0 ? null : string.Join(", ", meanings);
    }

    private static ForecastPart? Own(ChartSeries s, double x) => s.Forecasts.FirstOrDefault(f => f.From <= x && x <= f.To);

    private sealed record ExpectedWalk(Dictionary<double, ForecastPart> Stands, Dictionary<double, ForecastPart> Sums);

    private static readonly ExpectedWalk Measured = new([], []);
    private static readonly ConditionalWeakTable<ChartSeries, ExpectedWalk> ExpectedWalks = [];

    private static ExpectedWalk WalkOf(ChartSeries s) => s.Kind == SeriesKind.Change && s.Forecasts.Count > 0 ? ExpectedWalks.GetValue(s, Walk) : Measured;

    // Where a walk stands on a change that is a forecast, by position, each with the last such change's part, and the sums among them: what
    // the chart makes of a value expected is expected too (ADR-0812). A total is handed in, and is what the Consumer says it is.
    private static ExpectedWalk Walk(ChartSeries s)
    {
        var found = new ExpectedWalk([], []);
        ForecastPart? added = null;
        foreach (var step in Walks.Of(s))
        {
            if (step.Part != WalkPart.Sum && step.Value is not null)
            {
                var own = Own(s, step.X);
                added = step.Part == WalkPart.Total ? own : own ?? added;
            }
            if (added is null) continue;
            found.Stands[step.X] = added;
            if (step.Part == WalkPart.Sum) found.Sums[step.X] = added;
        }
        return found;
    }

    /// <summary>The narrowest an Amount's bar is outlined, in pixels: a pattern around a narrower one is a pattern of its own.</summary>
    public const double NarrowestOutlined = 4;

    // How a series' forecast is drawn, as the Notes say it: a Change's bars keep their fill, which says a rise from a fall.
    private static string DrawnAs(SeriesKind kind, bool stacked, int style) => kind switch
    {
        SeriesKind.Level when stacked => $"paler with a {PatternWords[style]} edge",
        SeriesKind.Amount => style == 0 ? "paler" : $"paler with a {PatternWords[style]} outline",
        SeriesKind.Change => $"with a {PatternWords[style]} outline",
        _ => PatternWords[style],
    };

    /// <summary>Why a series cannot carry its Forecast Parts, or null.</summary>
    public static string? Refusal(ChartSeries s, Func<double, string> write)
    {
        if (s.Forecasts.Count == 0)
            return null;
        if (s.Kind is SeriesKind.Observation or SeriesKind.PriceRange or SeriesKind.Distribution or SeriesKind.Span or SeriesKind.Profile or SeriesKind.Part or SeriesKind.Flow or SeriesKind.Stage or SeriesKind.Node or SeriesKind.Task)
            return $"'{s.Name}' has a Forecast Part, which belongs to a series with one value at a position: a Level, a rate over an interval, an amount per period, an Amount or a Change.";
        if (s.Interpolated || s.Sampler is not null)
            return $"'{s.Name}' has a Forecast Part, but its values are a function's or interpolated: a Segment says which of them are extrapolated.";
        foreach (var f in s.Forecasts)
        {
            if (string.IsNullOrWhiteSpace(f.Meaning))
                return $"'{s.Name}' has a Forecast Part that does not say what it is: name it (\"Forecast\", \"Estimate\", \"Budget\").";
            if (!(f.From <= f.To))
                return $"'{s.Name}' has a Forecast Part, '{f.Meaning}', that ends before it starts.";
        }
        var ordered = s.Forecasts.OrderBy(f => f.From).ToList();
        for (var i = 1; i < ordered.Count; i++)
            if (ordered[i].From <= ordered[i - 1].To)
                return $"'{s.Name}' has two Forecast Parts at {write(ordered[i].From)}, '{ordered[i - 1].Meaning}' and '{ordered[i].Meaning}': a value is one or the other.";
        return null;
    }

    /// <summary>
    /// Where a series' line is drawn as forecast, in positions: for a Level the joins that touch a forecast value, from the
    /// point before the part to the one after it; for a step the intervals of the part's own values.
    /// </summary>
    public static List<(double From, double To)> Reaches(ChartSeries s)
    {
        var reaches = new List<(double, double)>();
        var points = s.Points;
        foreach (var f in s.Forecasts)
        {
            int first = 0, last = points.Count - 1;
            while (first < points.Count && points[first].X < f.From) first++;
            while (last >= 0 && points[last].X > f.To) last--;
            if (last < first)
                continue;
            var before = points[Math.Max(first - 1, 0)].X;
            var after = points[Math.Min(last + 1, points.Count - 1)].X;
            reaches.Add((s.Kind == SeriesKind.Level ? s.Held : s.Step) switch { null => (before, after), StepSide.Preceding => (before, points[last].X), _ => (points[first].X, after) });
        }
        return reaches;
    }

    /// <summary>
    /// Lines parted where they are drawn as forecast: each join goes by where its middle lies, so a join Thinning made goes one
    /// way or the other.
    /// </summary>
    public static (List<IReadOnlyList<DrawnPoint>> Measured, List<IReadOnlyList<DrawnPoint>> Forecast) Part(
        IReadOnlyList<IReadOnlyList<DrawnPoint>> lines, IReadOnlyList<(double From, double To)> reaches) => Part(lines, reaches, p => p.X);

    /// <summary>Lines of any points parted as <see cref="Part(IReadOnlyList{IReadOnlyList{DrawnPoint}}, IReadOnlyList{ValueTuple{double, double}})"/> parts them, by where <paramref name="x"/> says each point is.</summary>
    public static (List<IReadOnlyList<T>> Measured, List<IReadOnlyList<T>> Forecast) Part<T>(
        IReadOnlyList<IReadOnlyList<T>> lines, IReadOnlyList<(double From, double To)> reaches, Func<T, double> x)
    {
        if (reaches.Count == 0)
            return ([.. lines], []);
        var measured = new List<IReadOnlyList<T>>();
        var forecast = new List<IReadOnlyList<T>>();
        foreach (var line in lines)
        {
            if (line.Count == 1)
                measured.Add(line);
            List<T> run = [];
            bool? expected = null;
            void End()
            {
                if (run.Count > 1)
                    (expected == true ? forecast : measured).Add(run);
            }
            for (var i = 1; i < line.Count; i++)
            {
                var middle = (x(line[i - 1]) + x(line[i])) / 2;
                var here = reaches.Any(r => r.From <= middle && middle <= r.To);
                if (here != expected)
                {
                    End();
                    run = [line[i - 1]];
                    expected = here;
                }
                run.Add(line[i]);
            }
            End();
        }
        return (measured, forecast);
    }

    /// <summary>
    /// The pattern a series' forecast is drawn in: the first that is not solid, not its own, and not that of another series of
    /// its colour in its panel, hidden ones included, so it does not change as series are shown; dotted where each is taken.
    /// </summary>
    public static int LineStyle(ChartSeries s, IReadOnlyList<ChartSeries> all, IReadOnlyDictionary<string, SeriesLook> looks)
    {
        if (s.Forecasts.Count == 0)
            return 0;
        var own = looks[s.Id];
        var taken = all.Where(o => o.Panel == s.Panel && looks[o.Id].Colour == own.Colour).Select(o => looks[o.Id].LineStyle).ToHashSet();
        for (var slot = 1; slot < Appearance.LineStyles; slot++)
            if (!taken.Contains(slot))
                return slot;
        return own.LineStyle == 2 ? 1 : 2;
    }

    /// <summary>
    /// What the Notes say of the forecasts shown: a line for the series that share a part and its pattern, naming them unless
    /// every series of the chart is one. <paramref name="styleOf"/> answers the pattern a series' forecast is drawn in, or null where
    /// the series is not drawn. In a chart drawn <paramref name="round"/> every series is slices, filled as bars are, whichever kind it is of (ADR-0902).
    /// </summary>
    public static IEnumerable<string> Notes(IReadOnlyList<ChartSeries> visible, Func<ChartSeries, int?> styleOf, Func<double, string> write, bool round)
    {
        var said = new List<(string Line, List<string> Names)>();
        foreach (var s in visible.Where(s => s.Forecasts.Count > 0))
        {
            if (styleOf(s) is not { } style)
                continue;
            // A Change's sums have their value from the walk (ADR-0751), and its points any order.
            var valued = (s.Kind == SeriesKind.Change ? Walks.Of(s).Where(step => step.Value is not null).Select(step => step.X) : s.Points.Where(p => p.Y is not null).Select(p => p.X)).Order().ToList();
            foreach (var f in s.Forecasts)
            {
                var inside = valued.Where(x => At(s, x) == f).ToList();
                if (inside.Count == 0)
                    continue;
                var (from, to) = (inside[0], inside[^1]);
                var reach = to == valued[^1] ? $"from {write(from)}" : from == to ? $"at {write(from)}" : $"from {write(from)} to {write(to)}";
                var line = $"{f.Meaning} {reach}, drawn {DrawnAs(round ? SeriesKind.Amount : s.Kind, s.Stack is not null, style)}";
                var known = said.FindIndex(l => l.Line == line);
                if (known < 0)
                    said.Add((line, [s.Name]));
                else
                    said[known].Names.Add(s.Name);
            }
        }
        return said.Select(l => l.Names.Count == visible.Count ? $"{l.Line}." : $"{l.Line}: {string.Join(", ", l.Names)}.");
    }
}
