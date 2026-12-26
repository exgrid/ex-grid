using System.Globalization;

namespace ExChart.Engine;

/// <summary>
/// Stages (ADR-0952): what such a chart refuses, what of a series got as far as each name of the axis with its share of the stage before and of the first, and what is
/// said of them.
/// </summary>
internal static class Stages
{
    /// <summary>What a stage's value is called where nothing says.</summary>
    public const string Untitled = "Value";

    /// <summary>What a chart has beside its series, any of which Stages refuse.</summary>
    public readonly record struct Beside(IReadOnlyList<ReferenceLine> ReferenceLines, IReadOnlyList<EventMark> EventMarks, IReadOnlyList<AxisBreak> AxisBreaks, RoundShape? Round, HeatMap? HeatMap,
        ProfileDrawing? Profiles, PartDrawing? Parts, FlowDrawing? Flows);

    /// <summary>Why a chart cannot draw its Stages as asked, or null.</summary>
    public static string? Refusal(StageDrawing? drawing, ChartAxis axis, IReadOnlyList<ChartSeries> series, Beside beside)
    {
        if (series.FirstOrDefault(s => s.Kind == SeriesKind.Stage) is not { } first)
            return drawing is null || series.Count == 0 ? null : $"The chart says how its Stages are drawn, and '{series[0].Name}' is none.";
        if (series.FirstOrDefault(s => s.Kind != SeriesKind.Stage) is { } other)
            return $"'{first.Name}' is a Stage, and '{other.Name}' beside it is none: only what goes through the same stages is drawn together.";
        return AxisRefusal(first.Name, axis) ?? BesideRefusal(first.Name, beside) ?? series.Select(s => PointsRefusal(s, first, axis)).FirstOrDefault(r => r is not null);
    }

    private static string? AxisRefusal(string name, ChartAxis axis)
    {
        if (axis.Values != AxisValues.Labels)
            return $"'{name}' is a Stage, whose stages are the names of a labels axis, and this chart's positions are {axis.Values.ToString().ToLowerInvariant()}.";
        for (var i = 0; i < axis.Labels.Count; i++)
            if (string.IsNullOrWhiteSpace(axis.Labels[i]))
                return $"Stage {i + 1} of the axis has no name, and nothing else says what it is.";
        return axis.Groups.Count > 0 || axis.Grouped ? "Stages come one after another, and stand in no groups."
            : axis.Opens.Count > 0 ? "Stages do not open: what is in one went on into the next."
            : axis.Navigator ? "A Navigator narrows an axis, and Stages are read all together."
            : axis.Crosshair ? "A Crosshair is read against an axis up and one across, and Stages have no axis of values." : null;
    }

    private static string? BesideRefusal(string name, Beside beside)
    {
        var drawnAs = beside.Round is { } shape ? $"as a {Round.Name(shape)}" : beside.HeatMap is not null ? "as a heat map" : beside.Profiles is not null ? "as Profiles are" : beside.Parts is not null ? "as Parts are"
            : beside.Flows is not null ? "as Flows are" : null;
        return drawnAs is not null ? $"'{name}' is a Stage, which is drawn as a funnel or a pyramid and not {drawnAs}."
            : beside.ReferenceLines is [var line, ..] ? $"'{line.Name}' stands at one value of an axis, and Stages have no axis of values."
            : beside.EventMarks is [var mark, ..] ? $"'{mark.Name}' happened somewhere along an axis, and a chart of Stages has no place to mark it."
            : beside.AxisBreaks.Count > 0 ? "An axis break leaves out a stretch of an axis, and a bar of a Stage is as wide as its value." : null;
    }

    private static string? PointsRefusal(ChartSeries s, ChartSeries first, ChartAxis axis)
    {
        if (s.Panel != first.Panel)
            return $"Stages are read side by side in one panel, and '{s.Name}' is in another than '{first.Name}'.";
        if (s.Axis == AxisSide.Right)
            return $"'{s.Name}' is a Stage, which is read by how wide it is and on no right axis.";
        var taken = s.Stack is not null ? "stands in no Stack: what is in one stage was in the one before" : s.Held is not null || s.Interpolated || s.Segments.Count > 0 ? "has nothing between its stages to hold or to interpolate"
            : s.Interval is not null || s.XInterval is not null ? "has no Interval" : s.Sampler is not null ? "has a value at each stage and is no function"
            : s.FromZero == false ? "is always as wide as its value, from nothing" : null;
        if (taken is not null)
            return $"'{s.Name}' is a Stage, which {taken}.";
        if (s.Keys?.Marker is not null)
            return $"'{s.Name}' is a Stage, which is drawn as bars: a marker key has no marker to choose.";
        var seen = new HashSet<double>();
        foreach (var p in s.Points)
        {
            if (p.X != Math.Floor(p.X) || p.X < 0 || p.X >= axis.Labels.Count)
                return $"'{s.Name}' has a value at position {p.X.ToString("R", CultureInfo.InvariantCulture)}, and the axis names {(axis.Labels.Count == 1 ? "1 stage" : $"{axis.Labels.Count} stages")}, from 0.";
            if (!seen.Add(p.X))
                return $"'{s.Name}' has two values at {axis.LabelName((int)p.X)}, and only one can be what got that far: add them up, or make two series of them.";
        }
        return null;
    }

    /// <summary>How a chart's Stages are drawn, its defaults said; null for a chart that has none.</summary>
    public static StageDrawing? Whole(StageDrawing? drawing, IReadOnlyList<ChartSeries> series) =>
        series.All(s => s.Kind != SeriesKind.Stage) ? null : drawing ?? new StageDrawing();

    /// <summary>What of a series got as far as a stage.</summary>
    /// <param name="Stage">The stage, as its place among the axis' names.</param>
    /// <param name="Point">The place of its point among the series'; null where the series has none there.</param>
    /// <param name="Value">Its value; null where it has none that can be drawn: a missing one, or one below zero.</param>
    /// <param name="OfBefore">Its share of the stage before; null where one of the two has no value or that one is zero, and at the first.</param>
    /// <param name="OfFirst">Its share of the first stage, by the same rule.</param>
    public readonly record struct Reached(int Stage, int? Point, ChartValue? Value, double? OfBefore, double? OfFirst);

    /// <summary>What of a series got as far as each stage of the axis, in the axis' order.</summary>
    public static IReadOnlyList<Reached> In(ChartAxis axis, ChartSeries s)
    {
        var points = s.Points.Select((p, i) => (Stage: (int)p.X, Point: i)).ToDictionary(p => p.Stage, p => p.Point);
        ChartValue? ValueAt(int stage) => points.TryGetValue(stage, out var point) && s.Points[point].Y is { } y && y.ToDouble() >= 0 ? y : null;
        static double? Share(ChartValue? of, ChartValue? at) => of is { } part && at is { } whole && whole.ToDouble() != 0 ? part.ToDouble() / whole.ToDouble() : null;
        return Enumerable.Range(0, axis.Labels.Count).Select(stage =>
        {
            var value = ValueAt(stage);
            return new Reached(stage, points.TryGetValue(stage, out var point) ? point : null, value,
                stage == 0 ? null : Share(value, ValueAt(stage - 1)), stage == 0 ? null : Share(value, ValueAt(0)));
        }).ToArray();
    }

    /// <summary>What the Notes say of the stages before any is laid out: those a series lacks, those below zero, and those larger than the one before.</summary>
    public static IEnumerable<string> Notes(ChartAxis axis, IReadOnlyList<ChartSeries> visible)
    {
        string Names(IEnumerable<int> at) => Distributions.Listed(at.Select(axis.LabelName).ToList());
        foreach (var s in visible)
        {
            var run = In(axis, s);
            var below = s.Points.Where(p => p.Y is { } y && y.ToDouble() < 0).Select(p => (int)p.X).Order().ToList();
            var lacking = run.Where(r => r.Value is null && !below.Contains(r.Stage)).Select(r => r.Stage).ToList();
            var above = run.Where(r => r.OfBefore > 1).Select(r => r.Stage).ToList();
            if (lacking.Count > 0)
                yield return $"{s.Name} has no value at {Names(lacking)}: nothing is drawn there, and no share is known that needs it.";
            if (below.Count > 0)
                yield return $"{s.Name} is below zero at {Names(below)}, which is no count of what got that far: nothing is drawn there.";
            if (above.Count > 0)
                yield return $"{s.Name} has more at {Names(above)} than at the stage before.";
        }
    }

    /// <summary>Stages as the summary says them: how many, and for each series where it begins and ends and which stage let the least through.</summary>
    public static IEnumerable<string> Said(ChartAxis axis, StageDrawing drawing, IReadOnlyList<ChartSeries> visible)
    {
        var count = axis.Labels.Count;
        if (count == 0)
            return [$"{drawing.Title}: no stages."];
        return visible.Select(s =>
        {
            var run = In(axis, s);
            var (first, last) = (run[0], run[count - 1]);
            string At(Reached r) => $"{(r.Value is { } value ? s.Write(value) : "no value")} at {axis.LabelName(r.Stage)}";
            var shares = run.Where(r => r.OfBefore is not null).ToList();
            var least = shares.Count < 2 ? "" : shares.MinBy(r => r.OfBefore!.Value) is var at
                ? $" The least got through from {axis.LabelName(at.Stage - 1)} to {axis.LabelName(at.Stage)}, {Shares.Write(at.OfBefore!.Value)}." : "";
            // What the values are is said already where it is the one series' own name.
            var called = visible.Count == 1 && s.Name == drawing.Title ? "" : $"{s.Name}: ";
            return $"{called}{At(first)}{(count == 1 ? "" : $", {At(last)}{(last.OfFirst is { } share ? $", {Shares.Write(share)} of it" : "")}")}.{least}";
        }).Prepend($"{drawing.Title} at {(count == 1 ? $"1 stage, {axis.LabelName(0)}" : $"{count} stages, {axis.LabelName(0)} to {axis.LabelName(count - 1)}")}.");
    }
}
