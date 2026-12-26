namespace ExChart.Engine;

/// <summary>
/// A series read on dials (ADR-0959): what such a chart refuses, what each name's arc is as long as, the one scale they all are read on, and what is said of them.
/// </summary>
internal static class Gauges
{
    // The most names whose values are all said, where more are said by the highest and the lowest.
    private const int MostSaid = 8;

    /// <summary>What a chart has beside its series that dials refuse.</summary>
    public readonly record struct Beside(IReadOnlyList<ReferenceLine> ReferenceLines, IReadOnlyList<EventMark> EventMarks, IReadOnlyList<AxisBreak> AxisBreaks, RoundShape? Round, HeatMap? HeatMap);

    /// <summary>Why a chart cannot be read on dials as asked, or null.</summary>
    public static string? Refusal(GaugeDrawing? drawing, ChartAxis axis, IReadOnlyList<ChartSeries> series, Beside beside) =>
        drawing is null || series is [] ? null
        : series is [var one, var other, ..] ? $"A gauge reads one series, and this chart has '{one.Name}' and '{other.Name}': draw each in a chart of its own, or both as bars."
        : SeriesRefusal(series[0]) ?? AxisRefusal(axis) ?? BesideRefusal(beside) ?? EndsRefusal(series[0], drawing);

    private static string? SeriesRefusal(ChartSeries s)
    {
        if (s.Kind is not (SeriesKind.Amount or SeriesKind.Level))
            return $"'{s.Name}' is neither an Amount nor a Level, and a gauge reads one value of either at each name.";
        if (s.Panel.Length > 0 || s.Axis == AxisSide.Right)
            return $"'{s.Name}' is read on a gauge, which has no {(s.Panel.Length == 0 ? "right axis" : "panels")}.";
        var taken = s.Stack is not null ? "stands in no Stack" : s.Interval is not null ? "has no Interval drawn" : s.Forecasts.Count > 0 ? "has no Forecast Part"
            : s.PointLabels is not null ? "has its value written in it wherever it fits, and no Point Labels" : s.ColourBy is not null || s.SizeBy is not null ? "takes its colour from its series and its length from its value"
            : s.Kind == SeriesKind.Amount && s.FromZero == false ? "has its arcs begin at zero"
            : s.Held is not null || s.Interpolated || s.Segments.Count > 0 ? "has nothing between its names to hold or to interpolate" : null;
        return taken is not null ? $"'{s.Name}' is read on a gauge, which {taken}."
            : s.Keys?.Marker is not null ? $"'{s.Name}' is read on a gauge, which draws no marker for a marker key to choose." : null;
    }

    private static string? AxisRefusal(ChartAxis axis) =>
        axis.Values != AxisValues.Labels ? $"A gauge reads a value for each name of a labels axis, and this chart's positions are {axis.Values.ToString().ToLowerInvariant()}."
        : axis.Groups.Count > 0 || axis.Grouped ? "The names of a gauge stand in no groups."
        : axis.Down ? "A gauge has no axis to run down."
        : axis.Opens.Count > 0 ? "The names of a gauge do not open."
        : axis.Navigator ? "A Navigator narrows an axis, and a gauge is read all together."
        : axis.Crosshair ? "A Crosshair is read against an axis up and one across, and a gauge has neither." : null;

    private static string? BesideRefusal(Beside beside) =>
        beside.Round is not null || beside.HeatMap is not null
            ? $"A gauge is one way to draw a series and {(beside.Round is { } shape ? $"a {Round.Name(shape)}" : "a heat map")} is another: ask for one of them."
        : beside.ReferenceLines.FirstOrDefault(l => l.Axis == ReferenceAxis.Positions) is { } line ? $"'{line.Name}' stands at a position, and a gauge has a scale of values alone."
        : beside.EventMarks is [var mark, ..] ? $"'{mark.Name}' happened somewhere along an axis, and a gauge has no place to mark it."
        : beside.AxisBreaks.Count > 0 ? "An axis break leaves out a stretch of an axis, and the arc of a gauge is as long as its value." : null;

    private static string? EndsRefusal(ChartSeries s, GaugeDrawing drawing)
    {
        var (from, to) = (drawing.From, drawing.To);
        if (from is { } a && !double.IsFinite(a) || to is { } b && !double.IsFinite(b))
            return "An end of a gauge's scale is no number.";
        if (s.Kind == SeriesKind.Level)
            return from is null || to is null ? $"'{s.Name}' is a Level, whose scale need not hold zero: say where the gauge's begins and ends, in from and to."
                : from < to ? null : "A gauge's scale ends where it begins, or before it: from is below to.";
        if (from is not null)
            return $"'{s.Name}' is an Amount, whose arc is as long as its value and starts at zero: only a Level's gauge says where its scale begins.";
        return to is null ? null
            : s.Target is { } target && to < 1 ? $"'{s.Name}' is read as its share of {target.Name}, and its scale holds 100%: to is 1 or more, as 1.2 is 120%."
            : to > 0 ? null : $"'{s.Name}' is an Amount, whose scale begins at zero: to is above it.";
    }

    /// <summary>What a gauge reads at a name.</summary>
    /// <param name="Position">The name, as its place on the axis.</param>
    /// <param name="Point">The place of its point among the series'; null where the series has none there.</param>
    /// <param name="Value">Its value; null where it is missing.</param>
    /// <param name="Target">What it is read against; null where it has no target.</param>
    /// <param name="Share">What it is of its target; null where the series has none, and where there is no share.</param>
    /// <param name="At">Where it stands on the scale: its share where the series has a target, or its value; null where it stands nowhere.</param>
    public readonly record struct Reading(int Position, int? Point, ChartValue? Value, ChartValue? Target, double? Share, double? At);

    /// <summary>What a series is at each name of its axis, in the axis' order.</summary>
    public static IReadOnlyList<Reading> Read(ChartAxis axis, ChartSeries s)
    {
        var points = s.Points.Select((p, i) => (p.X, Point: i)).ToDictionary(p => p.X, p => p.Point);
        var targets = s.Target?.Values.ToDictionary(t => t.X, t => t.Value) ?? [];
        return Enumerable.Range(0, axis.Labels.Count).Select(position =>
        {
            int? point = points.TryGetValue(position, out var found) ? found : null;
            var value = point is { } own ? s.Points[own].Y : null;
            var target = targets.TryGetValue(position, out var against) ? against : null;
            double? share = value is { } v && target is { } t && t.ToDouble() > 0 && v.ToDouble() >= 0 ? v.ToDouble() / t.ToDouble() : null;
            return new Reading(position, point, value, target, share, s.Target is not null ? share : value?.ToDouble());
        }).ToArray();
    }

    /// <summary>A place on a gauge's scale that says its value.</summary>
    public readonly record struct Tick(double Value, string Text);

    /// <summary>A Reference Line as a gauge draws it: at one value, or from one to another as far as the scale goes.</summary>
    public readonly record struct Line(ReferenceLine Of, string Says, double From, double To);

    /// <summary>The one scale a gauge's dials are read on.</summary>
    /// <param name="From">Where it begins.</param>
    /// <param name="To">Where it ends.</param>
    /// <param name="Ticks">Its two ends and the round numbers between them, in order.</param>
    /// <param name="Lines">The Reference Lines on it.</param>
    /// <param name="Notes">What the Notes say of it.</param>
    public sealed record Scale(double From, double To, IReadOnlyList<Tick> Ticks, IReadOnlyList<Line> Lines, IReadOnlyList<string> Notes);

    /// <summary>The scale <paramref name="readings"/> are read on: the ends asked for, and a round number past either where something lies beyond it.</summary>
    public static Scale ScaleOf(ChartAxis axis, ChartSeries s, GaugeDrawing drawing, IReadOnlyList<Reading> readings, IReadOnlyList<ReferenceLine> lines)
    {
        var code = s.Target is null ? s.FormatCode : "0%";
        var held = readings.Where(r => r.At is not null).Select(r => (At: r.At!.Value, Name: axis.LabelName(r.Position)))
            .Concat(lines.Where(l => l.Reach).SelectMany(l => ReferenceLines.Values(l).Select(at => (At: at, l.Name)))).ToList();
        var (first, last) = (drawing.From ?? 0, drawing.To ?? (s.Target is null ? 0 : 1));
        var (lowest, highest) = (held.Select(h => h.At).Append(first).Min(), held.Select(h => h.At).Append(last).Max());
        var (min, max) = lowest == highest ? (0, 1) : TickLayout.Nice(lowest, highest) is var round ? (round.Min, round.Max) : default;
        var (from, to) = (lowest < first ? min : first, highest > last || last == first ? max : last);
        var step = TickLayout.Nice(from, to).Step;
        var digits = TickWriting.OfStep(step, from, to);
        var ticks = new List<Tick> { Written(from) };
        for (var i = Math.Ceiling(from / step + 0.499); i * step < to - step * 0.499; i++)
        {
            // Never "-0".
            var value = Math.Round(i * step, 12) + 0;
            ticks.Add(new Tick(value, TickWriting.Write(value, digits, code)));
        }
        ticks.Add(Written(to));
        var placed = lines.Select(line =>
        {
            var (a, b) = ReferenceLines.Ends(line);
            return new Line(line, ReferenceLines.Say(line, v => ReferenceLines.Write(line, v, to - from, code)), a ?? from, b ?? to);
        }).ToList();
        bool IsSeen(Line l) => l.To >= from && l.From <= to;
        return new Scale(from, to, ticks, [.. placed.Where(IsSeen).Select(l => l with { From = Math.Max(l.From, from), To = Math.Min(l.To, to) })],
        [
            .. Beyond(ticks[0], drawing.From, at => at < first, "begins at"), .. Beyond(ticks[^1], drawing.To, at => at > last, "goes on to"),
            .. placed.Where(IsSeen).Select(l => $"{l.Says}."),
            .. ReferenceLines.Notes([.. placed.Where(l => !IsSeen(l)).Select(l => l.Says)], [], lines),
        ]);

        // An end that was asked for need stand on no step, and is written whole all the same.
        Tick Written(double value) => new(value, TickWriting.Write(value,
            Math.Abs(value / step - Math.Round(value / step)) < 1e-9 ? digits : digits with { Places = Math.Max(digits.Places, TickWriting.OfTick(value).Places) }, code));

        IEnumerable<string> Beyond(Tick end, double? asked, Func<double, bool> past, string way)
        {
            var names = held.Where(h => past(h.At)).Select(h => h.Name).Distinct().ToList();
            return asked is not { } was || names.Count == 0 ? [] : [$"The scale {way} {end.Text}, past the {Written(was).Text} asked for, to hold {Distributions.Listed(names)}."];
        }
    }

    /// <summary>What the Notes say of what a gauge reads: what its arcs are of, and the names that have none, with why.</summary>
    public static IEnumerable<string> Notes(ChartAxis axis, ChartSeries s, GaugeDrawing drawing, IReadOnlyList<Reading> readings)
    {
        string Names(Func<Reading, bool> which) => Distributions.Listed(readings.Where(which).Select(r => axis.LabelName(r.Position)).ToList());
        if (s.Target is { } whole && readings.Any(r => r.Share is not null))
            yield return $"{s.Name}: {(drawing.As == GaugeShape.Dials ? "an arc" : "a ring")} is as long as its share of {whole.Name}, and the line across it is 100%.";
        if (Names(r => r.Value is null) is { Length: > 0 } missing)
            yield return $"{s.Name} has no value at {missing}: nothing is drawn there.";
        if (s.Target is not { Name: var what })
            yield break;
        if (Names(r => r is { Value: not null, Target: null }) is { Length: > 0 } without)
            yield return $"{s.Name} has no {what} at {without}: no share is known, and nothing is drawn there.";
        if (Names(r => r is { Value: not null, Target: { } t } && !(t.ToDouble() > 0)) is { Length: > 0 } noWhole)
            yield return $"{what} is zero or below at {noWhole}: nothing is a share of it, and nothing is drawn there.";
        if (Names(r => r is { Value: not null, Target: { } t, Share: null } && t.ToDouble() > 0) is { Length: > 0 } below)
            yield return $"{s.Name} is below zero at {below}, which is no share of {what}: nothing is drawn there.";
    }

    /// <summary>A gauge as the summary says it: its form and its scale, and what stands on each of its dials.</summary>
    public static IEnumerable<string> Said(ChartAxis axis, ChartSeries s, GaugeDrawing drawing, IReadOnlyList<ReferenceLine> lines)
    {
        var readings = Read(axis, s);
        var scale = ScaleOf(axis, s, drawing, readings, lines);
        var count = readings.Count;
        var form = drawing.As == GaugeShape.Rings ? $"A dial of {(count == 1 ? "1 ring" : $"{count} rings")}" : count == 1 ? "A dial" : $"{count} dials";
        yield return $"{form}, on a scale from {scale.Ticks[0].Text} to {scale.Ticks[^1].Text}{(s.Target is { } target ? $" of {target.Name}" : "")}.";
        foreach (var line in scale.Lines)
            yield return $"{line.Says}.";
        if (count == 0)
            yield break;
        string Written(Reading r)
        {
            var name = axis.LabelName(r.Position);
            var against = Targets.Against(s, r.Position, r.Value);
            return $"{(string.IsNullOrWhiteSpace(name) || (count == 1 && name == s.Name) ? "" : $"{name} ")}{(r.Value is { } value ? s.Write(value) : "no value")}{(against is null ? "" : $", {against}")}";
        }
        var known = readings.Where(r => r.At is not null).ToList();
        var said = count <= MostSaid ? string.Join("; ", readings.Select(Written))
            : known.Count == 0 ? "no value to read"
            : $"highest {Written(known.MaxBy(r => r.At!.Value))}; lowest {Written(known.MinBy(r => r.At!.Value))}{(known.Count == count ? "" : $"; nothing to read at {count - known.Count}")}";
        yield return $"{s.Name}: {said}.";
    }

    /// <summary>What stands in the middle of a dial.</summary>
    /// <param name="Large">What stands large.</param>
    /// <param name="Small">What stands small under it, in parts that may each have a line.</param>
    /// <param name="Lack">What is said by itself where that has no room: that there is no value, or no share, so that a value never stands where shares do; null for <paramref name="Large"/>.</param>
    public sealed record Words(string Large, IReadOnlyList<string> Small, string? Lack);

    /// <summary>What a dial without a value says.</summary>
    public const string NoValue = "no value";

    /// <summary>What a dial says whose value has no share of its target that is known.</summary>
    public const string NoShare = "no share";

    /// <summary>What stands large in a dial and small under it: a share and what it is of, or a value, and what it lacks.</summary>
    public static Words WordsOf(ChartSeries s, Reading reading)
    {
        if (reading.Value is not { } value)
            return new Words(NoValue, [], NoValue);
        var own = s.Write(value);
        if (s.Target is not { } target)
            return new Words(own, [], null);
        var of = reading.Target is { } whole ? $"of {s.Write(whole)}" : $"no {target.Name}";
        return reading.Share is { } share ? new Words(Targets.Reached(share), [own, of], null) : new Words(own, [of], NoShare);
    }
}
