namespace ExChart.Engine;

/// <summary>
/// Names around a middle, their values read outward (ADR-0960): what such a chart refuses, how far out each value stands on the one scale of every spoke, and what is said of
/// them.
/// </summary>
internal static class Polars
{
    // The most names whose values are all said, where more are said by the highest and the lowest.
    private const int MostSaid = 8;

    /// <summary>Why a chart cannot stand around a middle as asked, or null.</summary>
    public static string? Refusal(PolarDrawing? drawing, ChartAxis axis, IReadOnlyList<ChartSeries> series, Gauges.Beside beside) =>
        drawing is null || series is not [var first, ..] ? null
        : FirstOf(series, KindRefusal)
            ?? (series.FirstOrDefault(s => s.Kind != first.Kind) is { } other ? $"A polar chart draws Levels as shapes or Amounts as bars, and this chart has both, in '{first.Name}' and '{other.Name}'." : null)
            ?? FirstOf(series, SeriesRefusal) ?? AxisRefusal(axis) ?? BesideRefusal(beside) ?? DrawingRefusal(first, drawing);

    private static string? FirstOf(IReadOnlyList<ChartSeries> series, Func<ChartSeries, string?> why) => series.Select(why).FirstOrDefault(own => own is not null);

    private static string? KindRefusal(ChartSeries s) =>
        s.Kind is SeriesKind.Level or SeriesKind.Amount ? null : $"'{s.Name}' is neither a Level nor an Amount, and a polar chart draws one value of either at each name.";

    private static string? SeriesRefusal(ChartSeries s)
    {
        if (s.Panel.Length > 0 || s.Axis == AxisSide.Right)
            return $"'{s.Name}' is in a polar chart, which has {(s.Panel.Length == 0 ? "one scale and no right axis" : "no panels")}.";
        var taken = s.Stack is not null && s.Kind == SeriesKind.Level ? "stacks Amounts and no Levels" : s.Share ? "stacks values and no shares"
            : s.BackToBack ? "has no two sides for bars to stand back to back on"
            : s.Target is not null ? "has no bar for a target: draw it as a Level beside the others, or as a Reference Line" : s.Interval is not null ? "has no Interval drawn"
            : s.Forecasts.Count > 0 ? "has no Forecast Part" : s.PointLabels is not null ? "has its values read on its rings, and no Point Labels"
            : s.ColourBy is not null || s.SizeBy is not null ? "takes the colour of a value from its series"
            : s.FromZero == false ? "has its scale begin at zero, or where polar says in from"
            : s.Held is not null || s.Interpolated || s.Segments.Count > 0 ? "has nothing between its names to hold or to interpolate" : null;
        return taken is null ? null : $"'{s.Name}' is in a polar chart, which {taken}.";
    }

    private static string? AxisRefusal(ChartAxis axis) =>
        axis.Values != AxisValues.Labels ? $"A polar chart has a spoke for each name of a labels axis, and this chart's positions are {axis.Values.ToString().ToLowerInvariant()}."
        : axis.Groups.Count > 0 || axis.Grouped ? "The names of a polar chart stand in no groups."
        : axis.Down ? "The names of a polar chart go around, and run neither across nor down."
        : axis.Opens.Count > 0 ? "The names of a polar chart do not open."
        : axis.Navigator ? "A Navigator narrows an axis, and a polar chart is read all around."
        : axis.Crosshair ? "A Crosshair is read against an axis up and one across, and a polar chart has neither." : null;

    private static string? BesideRefusal(Gauges.Beside beside) =>
        beside.Round is not null || beside.HeatMap is not null
            ? $"A polar chart is one way to draw its series and {(beside.Round is { } shape ? $"a {Round.Name(shape)}" : "a heat map")} is another: ask for one of them."
        : beside.ReferenceLines.FirstOrDefault(l => l.Axis == ReferenceAxis.Positions) is { } line ? $"'{line.Name}' stands at a position, and a polar chart draws a Reference Line of values alone, as a ring."
        : beside.EventMarks is [var mark, ..] ? $"'{mark.Name}' happened somewhere along an axis, and a polar chart has no place to mark it."
        : beside.AxisBreaks.Count > 0 ? "An axis break leaves out a stretch of an axis, and a value of a polar chart is as far out as it is large." : null;

    private static string? DrawingRefusal(ChartSeries s, PolarDrawing drawing)
    {
        var (from, to) = (drawing.From, drawing.To);
        if (from is { } a && !double.IsFinite(a) || to is { } b && !double.IsFinite(b))
            return "An end of a polar chart's scale is no number.";
        if (s.Kind == SeriesKind.Amount)
            return from is not null ? $"'{s.Name}' is an Amount, whose bar is as long as its value and starts at zero: only a chart of Levels says where its scale begins."
                : drawing.Fill ? $"'{s.Name}' is an Amount, and its bars are filled as they are: fill is for the shapes of Levels."
                : to <= 0 ? $"'{s.Name}' is an Amount, whose scale holds zero: to is above it." : null;
        return to is null || (from ?? 0) < to ? null
            : from is null ? "A polar chart's scale begins at zero, and to is above it: for values below zero say from as well."
            : "A polar chart's scale ends where it begins, or before it: from is below to.";
    }

    /// <summary>What a polar chart draws of a series at a name.</summary>
    /// <param name="Position">The name, as its place on the axis.</param>
    /// <param name="Point">The place of its point among the series'; null where the series has none there.</param>
    /// <param name="Value">Its value; null where it is missing.</param>
    /// <param name="Base">Where on the scale its bar begins, or the values under it in its Stack end; a Level's own value. Null where it is missing.</param>
    /// <param name="End">Where on the scale it stands.</param>
    public readonly record struct Reading(int Position, int? Point, ChartValue? Value, double? Base, double? End);

    /// <summary>What each of <paramref name="visible"/>, the series shown, is at each name of the axis, in the axis' order, by its identity.</summary>
    public static Dictionary<string, Reading[]> Read(ChartAxis axis, IReadOnlyList<ChartSeries> visible, IReadOnlyList<ChartSeries> all)
    {
        var bars = Bars.Of(visible, Bars.StacksOf(visible, all));
        return visible.ToDictionary(s => s.Id, s =>
        {
            var points = s.Points.Select((p, i) => (p.X, Point: i)).ToDictionary(p => p.X, p => p.Point);
            var own = bars.TryGetValue(s.Id, out var drawn) ? drawn.ToDictionary(b => b.X) : [];
            return Enumerable.Range(0, axis.Labels.Count).Select(position =>
            {
                int? point = points.TryGetValue(position, out var found) ? found : null;
                if (point is not { } at || s.Points[at].Y is not { } value)
                    return new Reading(position, point, null, null, null);
                return own.TryGetValue(position, out var bar) ? new Reading(position, at, value, bar.Base, bar.End) : new Reading(position, at, value, value.ToDouble(), value.ToDouble());
            }).ToArray();
        });
    }

    /// <summary>
    /// The one scale every spoke has: it holds zero, unless the end asked for says otherwise, and is read in about <paramref name="steps"/> steps. Its numbers are written as
    /// <paramref name="all"/> the series are, hidden ones included.
    /// </summary>
    public static BareScales.Scale ScaleOf(ChartAxis axis, IReadOnlyList<ChartSeries> visible, IReadOnlyList<ChartSeries> all, Dictionary<string, Reading[]> readings, PolarDrawing drawing,
        IReadOnlyList<ReferenceLine> lines, int steps) =>
        BareScales.Of(new(Enumerable.Range(0, axis.Labels.Count).SelectMany(position => visible.Select(s => readings[s.Id][position]))
            .Where(r => r.End is not null).Select(r => (r.End!.Value, axis.LabelName(r.Position))), drawing.From, drawing.To, 0, TickWriting.SharedCode(all, "", AxisSide.Left), lines), steps);

    /// <summary>What the Notes say of a polar chart: what its middle is where that is not zero, and the names a series has no value at.</summary>
    public static IEnumerable<string> Notes(ChartAxis axis, IReadOnlyList<ChartSeries> visible, PolarShape drawn, Dictionary<string, Reading[]> readings, BareScales.Scale scale)
    {
        if (scale.From != 0)
            yield return drawn == PolarShape.Shapes ? $"The middle is {scale.Ticks[0].Text} and not zero." : $"The bars stand on the ring at zero, and the innermost ring is {scale.Ticks[0].Text}.";
        if (drawn == PolarShape.Shapes && axis.Labels.Count <= 2)
            yield return axis.Labels.Count == 1 ? "One name makes no shape: each value is a point on its spoke." : "Two names make no shape: a line joins the two values of each series.";
        foreach (var s in visible)
        {
            var missing = readings[s.Id].Where(r => r.Value is null).Select(r => axis.LabelName(r.Position)).ToList();
            if (missing.Count > 0)
                yield return $"{s.Name} has no value at {Distributions.Listed(missing)}: {(drawn == PolarShape.Bars ? "no bar stands there" : "its line is open there")}.";
        }
    }

    /// <summary>A polar chart as the summary says it: its form, its names and its scale, and what each of <paramref name="visible"/>, the series shown, is at them.</summary>
    public static IEnumerable<string> Said(ChartAxis axis, IReadOnlyList<ChartSeries> visible, IReadOnlyList<ChartSeries> all, PlacedPolar polar)
    {
        var count = axis.Labels.Count;
        var names = $"{(count == 1 ? "1 name" : $"{count} names")}{(count == 0 ? "" : $", clockwise from {axis.LabelName(0)}")}";
        yield return polar.As == PolarShape.Bars ? $"Bars around a middle at {names}, on a scale from {polar.Scale[0]} to {polar.Scale[1]}."
            : $"A radar chart of {names}, on a scale from {polar.Scale[0]} at the middle to {polar.Scale[1]}.";
        foreach (var line in polar.Lines)
            yield return $"{line.Says}.";
        if (count == 0)
            yield break;
        var readings = Read(axis, visible, all);
        foreach (var s in visible)
            yield return $"{s.Name}: {ValuesSaid(axis, s, readings[s.Id])}.";
    }

    private static string ValuesSaid(ChartAxis axis, ChartSeries s, Reading[] readings)
    {
        string Written(Reading r) => $"{axis.LabelName(r.Position)} {(r.Value is { } value ? s.Write(value) : "no value")}".Trim();
        if (readings.Length <= MostSaid)
            return string.Join("; ", readings.Select(Written));
        var known = readings.Where(r => r.Value is not null).ToList();
        return known.Count == 0 ? "no value to read"
            : $"highest {Written(known.MaxBy(r => r.Value!.Value.ToDouble()))}; lowest {Written(known.MinBy(r => r.Value!.Value.ToDouble()))}{(known.Count == readings.Length ? "" : $"; no value at {readings.Length - known.Count}")}";
    }
}
