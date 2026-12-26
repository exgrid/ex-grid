using System.Globalization;

namespace ExChart.Engine;

/// <summary>
/// The chart said in words, for a screen reader (ADR-0275): generated from the definition, so a chart
/// nobody described still says what it is.
/// </summary>
public static class ChartSummary
{
    /// <summary>
    /// The chart's name, the horizontal axis with its range, each panel's vertical axes with theirs,
    /// and each visible series with its maximum, written through its format, then the Consumer's
    /// description.
    /// </summary>
    public static string Of(ChartDefinition definition, ChartScene scene, ChartView view, string? title = null, string? description = null)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentNullException.ThrowIfNull(scene);
        ArgumentNullException.ThrowIfNull(view);
        var axis = definition.Axis;
        var parts = new List<string>();
        if (!string.IsNullOrWhiteSpace(title)) parts.Add(title.Trim().TrimEnd('.') + ".");
        if (scene.Profiles is not null || scene.Parts is not null || scene.Flows is not null || scene.Stages is not null || scene.Nodes is not null || scene.Gauge is not null || scene.Polar is not null || scene.Map is not null)
        {
            parts.AddRange(scene.Profiles is { } placed ? Rows(definition, scene, placed) : scene.Parts is not null ? Tree(definition, scene) : scene.Flows is not null ? FlowsOf(definition, scene) : scene.Stages is not null ? Funnel(definition, scene) : scene.Gauge is not null ? Dials(definition, scene) : scene.Polar is { } polar ? Around(definition, scene, polar) : scene.Map is { } map ? OnMap(definition, scene, map) : NodesOf(definition, scene));
            if (!string.IsNullOrWhiteSpace(description)) parts.Add(description.Trim());
            return string.Join(" ", parts);
        }
        if (scene.Tasks is not null)
        {
            if (ShownIn(definition, scene).Any(s => Tasks.Of(s).Count > 0)) parts.Add($"{ChartCsv.Title(axis)}, {Across(axis, scene)}.");
            if (EventMarks.Summary(definition, scene.EventStrip) is { } happened) parts.Add(happened);
            parts.AddRange(TasksOf(definition, scene));
            if (!string.IsNullOrWhiteSpace(description)) parts.Add(description.Trim());
            return string.Join(" ", parts);
        }
        parts.Add(scene.Round is { } shape && definition.Series.Count > 0 ? Circles(axis, scene, Round.Name(shape)) : $"{ChartCsv.Title(axis)}, {(scene.LogarithmicX ? "logarithmic, " : "")}{Across(axis, scene)}.");
        // What stands on the axis of the positions, once however many panels it runs through (ADR-0814).
        parts.AddRange(scene.Panels.SelectMany(p => p.ReferenceLines).Where(l => l.Axis == ReferenceAxis.Positions).Select(l => $"{l.Says}.").Distinct());
        if (EventMarks.Summary(definition, scene.EventStrip) is { } events) parts.Add(events);
        if (scene.HeatMap is { } heat)
        {
            parts.AddRange(Heat(definition, scene, heat));
            if (!string.IsNullOrWhiteSpace(description)) parts.Add(description.Trim());
            return string.Join(" ", parts);
        }
        var byId = definition.Series.ToDictionary(s => s.Id);
        foreach (var panel in scene.Panels)
        {
            var named = scene.Panels.Count > 1 && panel.Name.Length > 0 ? panel.Name + ": " : "";
            foreach (var v in new[] { panel.Left, panel.Right }.OfType<VerticalAxis>())
            {
                // An axis of shares is of a whole, whatever room it has past it (ADR-0901).
                var ofShares = panel.VolumeOf is null && definition.Series.Any(s => s.Panel == panel.Name && s.Axis == v.Side && s.Share);
                var (from, to) = ofShares ? (Math.Max(v.Min, v.BackToBack ? -1 : 0), Math.Min(v.Max, 1)) : (v.Min, v.Max);
                var without = string.Join(" and ", v.LeftOut.Select(b => TickWriting.Range(b.From, b.To, v.FormatCode)));
                parts.Add($"{named}{(v.Side == AxisSide.Left ? "Left" : "Right")} axis, {(v.Logarithmic ? "logarithmic, " : "")}{(v.BackToBack ? Lengths(from, to, v.FormatCode) : TickWriting.Range(from, to, v.FormatCode))}{(without.Length == 0 ? "" : $", leaving out {without}")}.");
            }
            foreach (var line in panel.ReferenceLines.Where(l => l.Axis != ReferenceAxis.Positions))
                parts.Add($"{named}{line.Says}.");
            foreach (var piece in panel.Series)
                parts.Add(panel.VolumeOf is null ? Series(byId[piece.Id], axis, scene, definition) : Volume(byId[piece.Id], axis, scene));
            if (panel.VolumeOf is null)
                parts.AddRange(Totals(definition.Series.Where(s => s.Panel == panel.Name), panel.Series.Select(p => p.Id).ToHashSet(), axis, scene));
        }
        if (!string.IsNullOrWhiteSpace(description)) parts.Add(description.Trim());
        return string.Join(" ", parts);
    }

    // A chart of Parts (ADR-0950): its form, and what its branches and its largest part come to.
    private static IEnumerable<string> Tree(ChartDefinition definition, ChartScene scene) =>
        Parts.Said(definition.Axis, definition.Parts!, definition.Series, scene.Panels.SelectMany(p => p.Series).Select(p => p.Id).ToHashSet())
            .Prepend(definition.Parts!.As == PartShape.Sunburst ? "Sunburst." : "Treemap.");

    // A chart of Flows (ADR-0951, ADR-0953): its form, how much runs between how many names, and where it begins and ends or what each name sends and receives.
    private static IEnumerable<string> FlowsOf(ChartDefinition definition, ChartScene scene) =>
        Flows.Said(definition.Axis, definition.Flows!, definition.Series, scene.Panels.SelectMany(p => p.Series).Select(p => p.Id).ToHashSet())
            .Prepend(definition.Flows!.As == FlowShape.Chord ? "Chord diagram." : "Sankey diagram.");

    // A series read on dials (ADR-0959): its form and its scale, and what stands on each.
    private static IEnumerable<string> Dials(ChartDefinition definition, ChartScene scene) =>
        scene.Panels.All(p => p.Series.Count == 0) ? ["A gauge of nothing shown."] : Gauges.Said(definition.Axis, definition.Series[0], definition.Gauge!, definition.ReferenceLines);

    // Names around a middle (ADR-0960): the form, the names and the scale, and what each series shown is at them.
    private static IEnumerable<string> Around(ChartDefinition definition, ChartScene scene, PlacedPolar polar)
    {
        var shown = scene.Panels.SelectMany(p => p.Series).Select(p => p.Id).ToHashSet();
        var visible = definition.Series.Where(s => shown.Contains(s.Id)).ToList();
        return visible.Count == 0 ? ["A polar chart of nothing shown."] : Polars.Said(definition.Axis, visible, definition.Series, polar);
    }

    // Names on a map (ADR-0961): how many stand there, and what each series shown is at them.
    private static IEnumerable<string> OnMap(ChartDefinition definition, ChartScene scene, PlacedMap map)
    {
        var shown = scene.Panels.SelectMany(p => p.Series).Select(p => p.Id).ToHashSet();
        var visible = definition.Series.Where(s => shown.Contains(s.Id)).ToList();
        return visible.Count == 0 ? ["A map of nothing shown."] : Maps.Said(definition.Axis, visible, definition.Map!, map);
    }

    // A chart of Stages (ADR-0952): its form, how many there are, and how each series drawn goes through them.
    private static IEnumerable<string> Funnel(ChartDefinition definition, ChartScene scene)
    {
        var shown = scene.Panels.SelectMany(p => p.Series).Select(p => p.Id).ToHashSet();
        return Stages.Said(definition.Axis, definition.Stages!, [.. definition.Series.Where(s => shown.Contains(s.Id))]).Prepend(definition.Stages!.As == StageShape.Pyramid ? "Pyramid." : "Funnel.");
    }

    // A chart of Nodes (ADR-0954): its form, how many there are, and how they are joined.
    private static List<string> NodesOf(ChartDefinition definition, ChartScene scene)
    {
        var shown = scene.Panels.SelectMany(p => p.Series).Select(p => p.Id).ToHashSet();
        return Nodes.Said(definition.Nodes!, definition.Series, [.. definition.Series.Where(s => shown.Contains(s.Id))]);
    }

    // A chart of tasks (ADR-0962): how many in how many rows, from when to when, and what does not hold.
    private static IEnumerable<string> TasksOf(ChartDefinition definition, ChartScene scene) =>
        Tasks.Said(definition.Axis, Tasks.PlanOf(definition), ShownIn(definition, scene), scene.XFrom, scene.XTo);

    // The series that are not hidden.
    private static List<ChartSeries> ShownIn(ChartDefinition definition, ChartScene scene)
    {
        var shown = scene.Panels.SelectMany(p => p.Series).Select(p => p.Id).ToHashSet();
        return [.. definition.Series.Where(s => shown.Contains(s.Id))];
    }

    // What a chart of Profiles shows (ADR-0949): its form, what each column holds of the rows drawn, and how many rows each series has.
    private static IEnumerable<string> Rows(ChartDefinition definition, ChartScene scene, PlacedProfiles placed)
    {
        var ids = scene.Panels.SelectMany(p => p.Series).Select(p => p.Id).ToHashSet();
        var shown = definition.Series.Where(s => ids.Contains(s.Id)).ToList();
        return
        [
            placed.As == ProfileShape.Lines ? $"Each row is a line across {placed.Scales.Count} scales." : $"Each row is a dot in a plot of every two of {placed.Scales.Count} columns.",
            .. shown.Count == 0 ? ["No row is shown."] : Profiles.Said(placed, definition.Profiles!, shown),
            .. shown.Select(s => $"{s.Name}, {(Profiles.Of(s).Count is var rows && rows == 1 ? "1 row" : $"{rows} rows")}."),
        ];
    }

    // What a heat map shows (ADR-0906): its rows, what its colours run over, and the highest and the lowest of the cells in view, with the count of those that have no value.
    private static IEnumerable<string> Heat(ChartDefinition definition, ChartScene scene, PlacedHeatMap heat)
    {
        var ids = scene.Panels.SelectMany(p => p.Series).Select(piece => piece.Id).ToHashSet();
        var shown = definition.Series.Where(s => ids.Contains(s.Id)).ToList();
        if (shown.Count == 0)
        {
            yield return "A heat map with no row.";
            yield break;
        }
        yield return $"A heat map of {(shown.Count == 1 ? $"1 row, {shown[0].Name}" : $"{shown.Count} rows, {shown[0].Name} to {shown[^1].Name}")}.";
        if (heat.Key is { } key)
        {
            var code = TickWriting.SharedCode(definition.Series, shown[0].Panel, AxisSide.Left);
            yield return $"The colour is {key.Title ?? "the value"}, {TickWriting.Range(key.From, key.To, code)}{(definition.HeatMap?.Centre is { } centre ? $", on either side of {TickWriting.Within(centre, key.To - key.From, code)}" : "")}.";
        }
        var held = shown.SelectMany(s => s.Points.Where(p => p.Y is not null && p.X >= scene.XFrom && p.X <= scene.XTo).Select(p => (Series: s, p.X, Y: p.Y!.Value))).ToList();
        if (held.Count == 0)
        {
            yield return "No value in range.";
            yield break;
        }
        string At((ChartSeries Series, double X, ChartValue Y) h) => $"{h.Series.Write(h.Y)}, {h.Series.Name} at {definition.Axis.Write(h.X)}";
        yield return $"Maximum {At(held.MaxBy(h => h.Y.ToDouble()))}; minimum {At(held.MinBy(h => h.Y.ToDouble()))}.";
        var empty = heat.Cells.Count(c => c.Band is null);
        if (empty > 0)
            yield return $"{(empty == 1 ? "1 cell has" : $"{empty} cells have")} no value.";
    }

    // The range the chart shows, and the bins an axis divided into them has there (ADR-0903).
    private static string Across(ChartAxis axis, ChartScene scene)
    {
        if (axis.BinWidth is not { } width) return $"{axis.Write(scene.XFrom)} to {axis.Write(scene.XTo)}";
        var (from, to) = scene.Positions.Count == 0 ? (scene.XFrom, scene.XTo)
            : (Bins.Edges(scene.Positions.Min(p => p.Position), width).From, Bins.Edges(scene.Positions.Max(p => p.Position), width).To);
        return $"{axis.WritePoint(from)} to {axis.WritePoint(to)} in bins of {axis.WritePoint(width)}";
    }

    // What a round chart shows (ADR-0902): one circle, or how many and of what.
    private static string Circles(ChartAxis axis, ChartScene scene, string shape)
    {
        var (from, to) = (axis.Write(scene.XFrom), axis.Write(scene.XTo));
        return NamesIn(axis, scene) is 1 ? $"A {shape}{(string.IsNullOrWhiteSpace(from) ? "" : $" of {from}")}." : $"{NamesIn(axis, scene)} {shape}s, {(axis.Title.Length == 0 ? "" : $"{axis.Title}, ")}{from} to {to}.";
    }

    private static int NamesIn(ChartAxis axis, ChartScene scene) => axis.Labels.Where((_, i) => i >= scene.XFrom && i <= scene.XTo).Count();

    // One circle alone has no highest or lowest position to name (ADR-0902).
    private static bool IsOne(ChartAxis axis, ChartScene scene) => scene.Round is not null && NamesIn(axis, scene) == 1;

    private static string Series(ChartSeries s, ChartAxis axis, ChartScene scene, ChartDefinition definition)
    {
        if (s.Kind == SeriesKind.Observation)
        {
            var seen = s.Points.Where(p => p.Y is not null && p.X >= scene.XFrom && p.X <= scene.XTo).ToList();
            if (seen.Count == 0) return $"{s.Name}: no point in range.";
            var low = seen.MinBy(p => p.Y!.Value.ToDouble());
            var high = seen.MaxBy(p => p.Y!.Value.ToDouble());
            var said = $"{s.Name}: {seen.Count} points, {axis.Write(seen.Min(p => p.X))} to {axis.Write(seen.Max(p => p.X))} across, {s.Write(low.Y!.Value)} to {s.Write(high.Y!.Value)} up.";
            if (s.Edges.Count > 0)
                said = $"{s.Name}: {s.Points.Count} nodes and {s.Edges.Count} edges, {axis.Write(seen.Min(p => p.X))} to {axis.Write(seen.Max(p => p.X))} across, {s.Write(low.Y!.Value)} to {s.Write(high.Y!.Value)} up.";
            if (s.ColourBy is { } c && PointScales.Range(c.Values) is { } cr)
                said += $" {s.Name}: colour is {c.Title}, {TickWriting.Range(cr.Lo, cr.Hi)}.";
            if (s.SizeBy is { } z && PointScales.Range(z.Values) is { } zr)
                said += $" {s.Name}: size is {z.Title}, {TickWriting.Range(zr.Lo, zr.Hi)}.";
            return said;
        }
        if (s.Kind == SeriesKind.Change) return Walk(s, axis, scene);
        if (s.Kind == SeriesKind.Distribution) return Boxes(s, axis, scene);
        if (s.Kind == SeriesKind.Span) return s.Ends is { } ends ? Pairs(s, ends, axis, scene) : Ranges(s, axis, scene);
        var valued = SeenAlong(s, scene);
        if (valued.Count == 0) return $"{s.Name}: no value in range.";
        if (s.Share) return OfShares(s, valued, axis, definition, IsOne(axis, scene));
        var max = valued.MaxBy(p => p.Y!.Value.ToDouble());
        string At(ChartPoint p) => $"{s.Write(p.Y!.Value)} at {axis.Write(p.X)}{Expected(ForecastAt(s, p.X)?.Meaning)}";
        if (s.Kind == SeriesKind.Amount || StackedAreas.Is(s))
        {
            // An Amount below zero is as much of the picture as the highest (ADR-0750).
            var min = valued.MinBy(p => p.Y!.Value.ToDouble());
            var lowest = min.Y!.Value.ToDouble() < 0 ? $", minimum {At(min)}" : "";
            return $"{s.Name}{StandsIn(s, definition)}: maximum {At(max)}{lowest}.{(s.Target is { } target ? $" {Against(s, target, axis, scene)}" : "")}";
        }
        return $"{s.Name}: maximum {At(max)}.";
    }

    // A Distribution's highest and lowest median, and how far its values reach (ADR-0907).
    private static string Boxes(ChartSeries s, ChartAxis axis, ChartScene scene)
    {
        var seen = Distributions.Of(s).Where(b => b.X >= scene.XFrom && b.X <= scene.XTo).ToList();
        if (seen.Count == 0) return $"{s.Name}: no value in range.";
        string At(DrawnBox b) => $"{s.Write(b.Median)} at {axis.Write(b.X)}";
        var (max, min) = (seen.MaxBy(b => b.Median)!, seen.MinBy(b => b.Median)!);
        return $"{s.Name}: {(seen.Count == 1 ? $"median {At(max)}" : $"{seen.Count} boxes, highest median {At(max)}, lowest {At(min)}")}; the values run from {s.Write(seen.Min(b => b.Reach.Low))} to {s.Write(seen.Max(b => b.Reach.High))}.";
    }

    // The Spans in sight that have both their values.
    private static List<(double X, ChartValue From, ChartValue To, ChartValue By)> HeldSpans(ChartSeries s, ChartScene scene) =>
        s.Spans!.Where(b => b.Difference is not null && b.X >= scene.XFrom && b.X <= scene.XTo).Select(b => (b.X, b.From!.Value, b.To!.Value, b.Difference!.Value)).ToList();

    // How far the values of a series of ranges run, and which is the widest (ADR-0908).
    private static string Ranges(ChartSeries s, ChartAxis axis, ChartScene scene)
    {
        var seen = HeldSpans(s, scene);
        if (seen.Count == 0) return $"{s.Name}: no value in range.";
        string Says((double X, ChartValue From, ChartValue To, ChartValue By) b) => $"{s.Write(b.From)} – {s.Write(b.To)} at {axis.Write(b.X)}";
        if (seen.Count == 1) return $"{s.Name}: {Says(seen[0])}.";
        return $"{s.Name}: {seen.Count} spans; the values run from {s.Write(seen.Min(b => b.From.ToDouble()))} to {s.Write(seen.Max(b => b.To.ToDouble()))}; the widest is {Says(seen.MaxBy(b => b.By.ToDouble()))}.";
    }

    // At how many positions the second value of a series of pairs is above the first, at how many below, and the largest move each way (ADR-0908).
    private static string Pairs(ChartSeries s, SpanEnds ends, ChartAxis axis, ChartScene scene)
    {
        var seen = HeldSpans(s, scene);
        var of = $"{s.Name}, {ends.From} to {ends.To}";
        var alone = Spans.Of(s).Count(b => b.X >= scene.XFrom && b.X <= scene.XTo) - seen.Count;
        string[] lacking = alone == 0 ? [] : [$"only one of the two at {alone}"];
        if (seen.Count == 0) return $"{of}: {string.Join("; ", lacking.Prepend("no position has both"))}.";
        return $"{of} at {PositionsOf(seen.Count)}: {string.Join("; ", [.. Apart(s, axis, [.. seen.Select(m => (m.X, m.By))], "up", "down", "unchanged"), .. lacking])}.";
    }

    private static string PositionsOf(int count) => count == 1 ? "1 position" : $"{count} positions";

    // At how many positions the second of two values is above the first and at how many below, with the furthest each way, and at how many they are the same.
    private static IEnumerable<string> Apart(ChartSeries s, ChartAxis axis, List<(double X, ChartValue By)> moves, string up, string down, string still)
    {
        foreach (var (word, sign) in new[] { (up, 1), (down, -1) })
        {
            var those = moves.Where(m => Math.Sign(m.By.ToDouble()) == sign).ToList();
            if (those.Count == 0) continue;
            var furthest = those.MaxBy(m => Math.Abs(m.By.ToDouble()));
            yield return $"{word} at {those.Count}, {(those.Count == 1 ? "" : "the most ")}{s.Write(furthest.By)} at {axis.Write(furthest.X)}";
        }
        var same = moves.Count(m => m.By.ToDouble() == 0);
        if (same > 0) yield return $"{still} at {same}";
    }

    // At how many positions an Amount is above what it is read against, and at how many below, with the furthest each way (ADR-0909).
    private static string Against(ChartSeries s, SeriesTarget target, ChartAxis axis, ChartScene scene)
    {
        var at = target.Values.ToDictionary(t => t.X, t => t.Value);
        var inRange = s.Points.Where(p => p.X >= scene.XFrom && p.X <= scene.XTo).Select(p => new ChartSpan(p.X, at.GetValueOrDefault(p.X), p.Y)).ToList();
        var seen = inRange.Where(b => b.Difference is not null).Select(b => (b.X, b.Difference!.Value)).ToList();
        var (alone, missing) = (inRange.Count(b => b.From is null && b.To is not null), inRange.Count(b => b.From is not null && b.To is null));
        string[] lacking = [.. alone == 0 ? Array.Empty<string>() : [$"no {target.Name} at {alone}"], .. missing == 0 ? Array.Empty<string>() : [$"a {target.Name} and no value at {missing}"]];
        var of = $"{s.Name} against {target.Name}";
        return seen.Count == 0 ? $"{of}: {string.Join("; ", lacking.Prepend("no position has both"))}."
            : $"{of} at {PositionsOf(seen.Count)}: {string.Join("; ", [.. Apart(s, axis, seen, "above", "below", "equal"), .. lacking])}.";
    }

    // A series drawn as its share of a Stack (ADR-0901): the highest it is, and the lowest where it is not the same throughout.
    private static string OfShares(ChartSeries s, List<ChartPoint> valued, ChartAxis axis, ChartDefinition definition, bool one)
    {
        var of = Bars.StackOf([s], s, definition.Series)!.Shares!;
        double? WholeAt(double x) => s.Held is not null ? of.WholeAt(x) : of.Wholes.TryGetValue(x, out var sum) ? sum : null;
        var held = valued.Select(p => (p.X, Y: p.Y!.Value, Whole: WholeAt(p.X))).Where(p => p.Whole is not null).Select(p => (p.X, Share: p.Y.ToDouble() / p.Whole!.Value + 0d)).ToList();
        if (one)
            return $"{s.Name}: {s.Write(valued[0].Y!.Value)}{(held.Count == 0 ? "" : $", {Shares.Write(held[0].Share)} of {s.Stack}")}{Expected(Forecasts.At(s, valued[0].X)?.Meaning)}.";
        var said = $"{s.Name} (share of {s.Stack}{(s.Mirrored ? ", mirrored" : "")})";
        if (held.Count == 0) return $"{said}: none in range.";
        string At((double X, double Share) p) => $"{Shares.Write(p.Share)} at {axis.Write(p.X)}{Expected(ForecastAt(s, p.X)?.Meaning)}";
        var (max, min) = (held.MaxBy(p => p.Share), held.MinBy(p => p.Share));
        return $"{said}: maximum {At(max)}{(min.Share < max.Share ? $", minimum {At(min)}" : "")}.";
    }

    // The Stack a series stands in with another: of one alone in its Stack, an area from zero, there is nothing to say.
    private static string StandsIn(ChartSeries s, ChartDefinition definition)
    {
        var stacked = s.Stack is { } stack && definition.Series.Any(o => o.Id != s.Id && o.Stack == stack && o.Panel == s.Panel) ? $"stacked in {stack}" : null;
        var said = string.Join(", ", new[] { stacked, s.Mirrored ? "mirrored" : null }.OfType<string>());
        return said.Length == 0 ? "" : $" ({said})";
    }

    // The lengths an axis whose bars stand back to back shows (ADR-0955): those of the one side, and of the other.
    private static string Lengths(double from, double to, string? code) =>
        from >= 0 || to <= 0 ? TickWriting.Range(Math.Min(Math.Abs(from), Math.Abs(to)), Math.Max(Math.Abs(from), Math.Abs(to)), code)
            : $"{TickWriting.Range(0, to, code)} and the other way {TickWriting.Range(0, -from, code)}";

    // The forecast a value at `x` is of, which a held Level has from another of its positions (ADR-0944).
    private static ForecastPart? ForecastAt(ChartSeries s, double x) => Forecasts.At(s, s.Held is not null && Held.At(s, x) is >= 0 and var i ? s.Points[i].X : x);

    // What a value that is a forecast is said to be (ADR-0812).
    private static string Expected(string? meaning) => meaning is null ? "" : $" ({meaning})";

    // A Change's walk (ADR-0751): where it starts and ends in range, its largest rise and its largest fall, and what it
    // must say of itself.
    private static string Walk(ChartSeries s, ChartAxis axis, ChartScene scene)
    {
        var steps = Walks.Of(s).Where(step => step.X >= scene.XFrom && step.X <= scene.XTo).ToList();
        var changes = steps.Where(step => step.Part == WalkPart.Change && step.Value is not null).ToList();
        string Said(string which, ChartValue value, double x, ForecastPart? part) => $"{which} {s.Write(value)} at {axis.Write(x)}{Expected(part?.Meaning)}";
        var ends = new List<string>();
        if (steps is [{ Part: not WalkPart.Change, Stands: { } start } first, ..]) ends.Add(Said("from", start, first.X, Forecasts.StandAt(s, first.X)));
        if (steps.LastOrDefault(step => step.Stands is not null) is { Stands: { } end } last && last != steps[0])
            ends.Add(Said(ends.Count == 0 ? "comes to" : "to", end, last.X, Forecasts.StandAt(s, last.X)));
        var words = new List<string>();
        if (ends.Count > 0) words.Add(string.Join(" ", ends));
        if (changes.Count > 0)
        {
            var rise = changes.MaxBy(step => step.Value!.Value.ToDouble())!;
            var fall = changes.MinBy(step => step.Value!.Value.ToDouble())!;
            if (rise.Value!.Value.ToDouble() > 0) words.Add(Said("largest rise", rise.Value.Value, rise.X, Forecasts.At(s, rise.X)));
            if (fall.Value!.Value.ToDouble() < 0) words.Add(Said("largest fall", fall.Value.Value, fall.X, Forecasts.At(s, fall.X)));
        }
        return string.Join(" ", new[] { $"{s.Name}: {(words.Count == 0 ? "no value in range" : string.Join(", ", words))}." }.Concat(Walks.Notes(s, axis, scene.XFrom, scene.XTo)));
    }

    // What each Stack of two visible series or more adds up to: its highest total, its lowest where that is below zero,
    // and where a missing value leaves it with none (ADR-0750).
    private static IEnumerable<string> Totals(IEnumerable<ChartSeries> members, HashSet<string> visible, ChartAxis axis, ChartScene scene)
    {
        var own = members.ToList();
        foreach (var whole in Bars.StacksOf(own, own))
        {
            var shown = whole.Members.Where(s => visible.Contains(s.Id)).ToList();
            if (shown.Count < 2) continue;
            var stack = whole with { Members = shown };
            var at = Bars.Along(stack).Where(a => a.X >= scene.XFrom && a.X <= scene.XTo).ToList();
            // What held Levels come to at an end of the range, where none of them has a point.
            if (stack.Holds)
                at = [.. at.Concat(new[] { scene.XFrom, scene.XTo }.Distinct().Where(x => at.All(a => a.X != x)).Select(x => Bars.At(stack, x)).OfType<StackAt>().Where(end => end.Total is not null)).OrderBy(a => a.X)];
            var valued = at.Where(a => a.Total is not null).ToList();
            var lacking = at.Where(a => a.Total is null).ToList();
            var one = IsOne(axis, scene);
            string Said(string which, StackAt a) => $"{(one ? shown[0].Write(a.Total!.Value) : $"{which} {shown[0].Write(a.Total!.Value)} at {axis.Write(a.X)}")}{Expected(Forecasts.SumMeaning(shown, a.X))}";
            var parts = new List<string>();
            if (valued.Count > 0)
            {
                parts.Add(Said("maximum", valued.MaxBy(a => a.Total!.Value.ToDouble())!));
                var min = valued.MinBy(a => a.Total!.Value.ToDouble())!;
                if (min.Total!.Value.ToDouble() < 0 && !one) parts.Add(Said("minimum", min));
            }
            if (lacking.Count > 0) parts.Add(one ? "none" : $"none at {(lacking.Count == 1 ? axis.Write(lacking[0].X) : $"{lacking.Count} positions")}");
            if (parts.Count == 0) continue;
            var of = shown.Count < whole.Members.Count ? $" of {shown.Count} of {whole.Members.Count} series" : "";
            yield return $"{whole.Name} total{of}: {string.Join(", ", parts)}.";
        }
    }

    /// <summary>
    /// The key figures of each visible series in words, for an AI that drew the chart (ADR-0761), in the scene's order: of
    /// a series read along the axis, how many values the view shows, unless it is sampled, and the first, the last, the
    /// least and the greatest, each with its position and written as the series writes it, and what it comes to against its
    /// target (ADR-0909); of an Observation, a Change, a Distribution, a Span, a share of a whole, a heat map, Profiles, Parts, Flows, Stages, Nodes, a gauge, tasks and a
    /// volume panel, what <see cref="Of"/> says of it, and after a panel's series what its Stacks add up to, in its words.
    /// </summary>
    /// <param name="definition">The chart.</param>
    /// <param name="scene">The chart laid out as it is shown, its hidden series left out and its range kept to.</param>
    public static IReadOnlyList<string> Figures(ChartDefinition definition, ChartScene scene)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentNullException.ThrowIfNull(scene);
        if (scene.HeatMap is { } heat) return [.. Heat(definition, scene, heat)];
        if (scene.Profiles is { } placed) return [.. Rows(definition, scene, placed)];
        if (scene.Parts is not null) return [.. Tree(definition, scene)];
        if (scene.Flows is not null) return [.. FlowsOf(definition, scene)];
        if (scene.Stages is not null) return [.. Funnel(definition, scene)];
        if (scene.Gauge is not null) return [.. Dials(definition, scene)];
        if (scene.Polar is { } polar) return [.. Around(definition, scene, polar)];
        if (scene.Map is { } map) return [.. OnMap(definition, scene, map)];
        if (scene.Nodes is not null) return NodesOf(definition, scene);
        if (scene.Tasks is not null) return [.. TasksOf(definition, scene)];
        var axis = definition.Axis;
        var byId = definition.Series.ToDictionary(s => s.Id);
        return [.. scene.Panels.SelectMany(panel =>
        {
            var said = panel.Series.Select(piece =>
            {
                var s = byId[piece.Id];
                if (panel.VolumeOf is not null) return Volume(s, axis, scene);
                // The kinds whose reading is no first, last, least and greatest of one value a position: the summary's own words say them.
                return s.Share || s.Kind is SeriesKind.Observation or SeriesKind.Change or SeriesKind.Distribution or SeriesKind.Span ? Series(s, axis, scene, definition) : Along(s, axis, scene);
            });
            return panel.VolumeOf is not null ? said
                : said.Concat(Totals(definition.Series.Where(s => s.Panel == panel.Name), panel.Series.Select(p => p.Id).ToHashSet(), axis, scene));
        })];
    }

    private static string Along(ChartSeries s, ChartAxis axis, ChartScene scene)
    {
        var seen = SeenAlong(s, scene);
        var name = $"{s.Name}{(s.Mirrored ? " (mirrored)" : "")}";
        if (seen.Count == 0) return $"{name}: no value in range.";
        string Said(ChartPoint p) => $"{s.Write(p.Y!.Value)} at {axis.Write(p.X)}{Expected(Forecasts.At(s, p.X)?.Meaning)}";
        var targeted = s.Target is { } target ? $" {Against(s, target, axis, scene)}" : "";
        if (seen.Count == 1) return $"{name}: 1 value, {Said(seen[0])}.{targeted}";
        var min = seen.MinBy(p => p.Y!.Value.ToDouble());
        var max = seen.MaxBy(p => p.Y!.Value.ToDouble());
        // A sampled series is read at the plot's own positions, whose number says nothing of the data.
        var many = s.Sampler is null ? string.Create(CultureInfo.InvariantCulture, $"{seen.Count} values, ") : "";
        return $"{name}: {many}first {Said(seen[0])}, last {Said(seen[^1])}, least {Said(min)}, greatest {Said(max)}.{targeted}";
    }

    // The values a series read along the axis shows in the scene's range.
    private static List<ChartPoint> SeenAlong(ChartSeries s, ChartScene scene)
    {
        IEnumerable<ChartPoint> points = s.Sampler is { } f
            ? scene.Positions.Where(p => p.Position >= f.From && p.Position <= f.To).Select(p => new ChartPoint(p.Position, f.ValueAt(p.Position)))
            : Held.Within(s, scene.XFrom, scene.XTo);
        return [.. points.Where(p => p.Y is not null)];
    }

    // A volume panel says the volume, never its series' prices again (ADR-0300).
    private static string Volume(ChartSeries s, ChartAxis axis, ChartScene scene)
    {
        var seen = s.Bars.Where(b => b.Volume is not null && b.X >= scene.XFrom && b.X <= scene.XTo).ToList();
        if (seen.Count == 0) return $"{s.Name} volume: no value in range.";
        var max = seen.MaxBy(b => b.Volume!.Value.ToDouble());
        return $"{s.Name} volume: maximum {s.Write(max.Volume!.Value)} at {axis.Write(max.X)}.";
    }
}
