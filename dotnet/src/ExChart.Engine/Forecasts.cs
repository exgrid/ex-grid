namespace ExChart.Engine;

/// <summary>
/// The parts of a series whose values the Consumer expects rather than measured (ADR-0812): which join of its line is drawn
/// as forecast, in which pattern, and what the chart says of it. ExChart forecasts nothing.
/// </summary>
internal static class Forecasts
{
    // A pattern as the Notes say it.
    private static readonly string[] PatternWords = ["solid", "dashed", "dotted", "dash-dotted"];

    /// <summary>The part the series' point at <paramref name="x"/> lies in, or null where the value is not a forecast.</summary>
    public static ForecastPart? At(ChartSeries s, double x) => s.Forecasts.FirstOrDefault(f => f.From <= x && x <= f.To);

    /// <summary>Why a series cannot carry its Forecast Parts, or null.</summary>
    public static string? Refusal(ChartSeries s, Func<double, string> write)
    {
        if (s.Forecasts.Count == 0)
            return null;
        if (s.Kind is SeriesKind.Observation or SeriesKind.PriceRange)
            return $"'{s.Name}' has a Forecast Part, which belongs to a series whose points a line or a step runs through: a Level, a rate over an interval or an amount per period.";
        if (s.Kind is SeriesKind.Amount or SeriesKind.Change)
            return $"'{s.Name}' has a Forecast Part, and is drawn as bars, which are not drawn as a forecast yet: a series whose points a line or a step runs through takes one.";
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
            reaches.Add(s.Kind == SeriesKind.Level ? (before, after) : s.Step == StepSide.Preceding ? (before, points[last].X) : (points[first].X, after));
        }
        return reaches;
    }

    /// <summary>
    /// Lines parted where they are drawn as forecast: each join goes by where its middle lies, so a join Thinning made goes one
    /// way or the other.
    /// </summary>
    public static (List<IReadOnlyList<DrawnPoint>> Measured, List<IReadOnlyList<DrawnPoint>> Forecast) Part(
        IReadOnlyList<IReadOnlyList<DrawnPoint>> lines, IReadOnlyList<(double From, double To)> reaches)
    {
        if (reaches.Count == 0)
            return ([.. lines], []);
        var measured = new List<IReadOnlyList<DrawnPoint>>();
        var forecast = new List<IReadOnlyList<DrawnPoint>>();
        foreach (var line in lines)
        {
            if (line.Count == 1)
                measured.Add(line);
            List<DrawnPoint> run = [];
            bool? expected = null;
            void End()
            {
                if (run.Count > 1)
                    (expected == true ? forecast : measured).Add(run);
            }
            for (var i = 1; i < line.Count; i++)
            {
                var middle = (line[i - 1].X + line[i].X) / 2;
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
    /// every series of the chart is one.
    /// </summary>
    public static IEnumerable<string> Notes(IReadOnlyList<ChartSeries> visible, Func<ChartSeries, int> styleOf, Func<double, string> write)
    {
        var said = new List<(string Line, List<string> Names)>();
        foreach (var s in visible.Where(s => s.Forecasts.Count > 0))
        {
            var valued = s.Points.Where(p => p.Y is not null).Select(p => p.X).ToList();
            foreach (var f in s.Forecasts)
            {
                var inside = valued.Where(x => f.From <= x && x <= f.To).ToList();
                if (inside.Count == 0)
                    continue;
                var (from, to) = (inside[0], inside[^1]);
                var reach = to == valued[^1] ? $"from {write(from)}" : from == to ? $"at {write(from)}" : $"from {write(from)} to {write(to)}";
                var line = $"{f.Meaning} {reach}, drawn {PatternWords[styleOf(s)]}";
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
