namespace ExChart.Engine;

/// <summary>Names on a map (ADR-0961): what such a chart refuses, which outline and which place each name is, and what is said of them.</summary>
internal static class Maps
{
    /// <summary>How <paramref name="drawing"/> is drawn, what it hands in checked and held.</summary>
    public static MapDrawing? Held(MapDrawing? drawing) =>
        drawing is null ? null : drawing with { Outlines = MapOutlines.Held(drawing.Outlines), Places = MapOutlines.HeldPlaces(drawing.Places) };

    /// <summary>Why a chart cannot stand on a map as asked, or null.</summary>
    public static string? Refusal(MapDrawing? drawing, ChartAxis axis, IReadOnlyList<ChartSeries> series, Gauges.Beside beside) =>
        drawing is null || series.Count == 0 ? null
        : series.Select(SeriesRefusal).FirstOrDefault(own => own is not null)
            ?? TwiceRefusal(series, SeriesKind.Level, "colour") ?? TwiceRefusal(series, SeriesKind.Amount, "disc") ?? AxisRefusal(axis) ?? BesideRefusal(beside) ?? DrawingRefusal(drawing);

    private static string? TwiceRefusal(IReadOnlyList<ChartSeries> series, SeriesKind kind, string has) =>
        series.Where(s => s.Kind == kind).Take(2).ToList() is [var first, var second]
            ? $"A name on a map has one {has}, and '{first.Name}' and '{second.Name}' are both {kind}s: draw each on a map of its own." : null;

    private static string? SeriesRefusal(ChartSeries s)
    {
        if (s.Kind is not (SeriesKind.Level or SeriesKind.Amount))
            return $"'{s.Name}' is neither a Level nor an Amount, and a map draws one value of either at each name.";
        if (s.Panel.Length > 0 || s.Axis == AxisSide.Right)
            return $"'{s.Name}' is on a map, which has no {(s.Panel.Length == 0 ? "right axis" : "panels")}.";
        var taken = s.Stack is not null ? "stands in no Stack" : s.Sampler is not null ? "is of values handed in as points, and of no function"
            : s.Target is not null ? "has no bar for a target" : s.Interval is not null ? "has no Interval drawn"
            : s.Forecasts.Count > 0 ? "has no Forecast Part" : s.PointLabels is not null ? "has its values read with the pointer, and no Point Labels"
            : s.ColourBy is not null || s.SizeBy is not null ? "takes the colour of a region from a Level and the size of a disc from an Amount, each a series"
            : s.Held is not null || s.Interpolated || s.Segments.Count > 0 ? "has nothing between its names to hold or to interpolate" : null;
        if (taken is not null)
            return $"'{s.Name}' is on a map, which {taken}.";
        return s.Kind == SeriesKind.Amount && s.Points.FirstOrDefault(p => p.Y is { } y && y.ToDouble() < 0) is { Y: { } value } below
            ? $"'{s.Name}'{(below.Name is null ? "" : $" at {below.Name}")} is {value.ToInvariantString()}, and an Amount on a map is a disc, which has no size below zero: make it a Level, whose colours diverge from a centre."
            : null;
    }

    private static string? AxisRefusal(ChartAxis axis) =>
        axis.Values != AxisValues.Labels ? $"A map has a place for each name of a labels axis, and this chart's positions are {axis.Values.ToString().ToLowerInvariant()}."
        : axis.Groups.Count > 0 || axis.Grouped ? "The names on a map stand in no groups."
        : axis.Down ? "The names on a map stand where they are, and run neither across nor down."
        : axis.Opens.Count > 0 ? "The names on a map do not open."
        : axis.Navigator ? "A Navigator narrows an axis, and a map has none."
        : axis.Crosshair ? "A Crosshair is read against an axis up and one across, and a map has neither." : null;

    private static string? BesideRefusal(Gauges.Beside beside) =>
        beside.Round is not null || beside.HeatMap is not null
            ? $"A map is one way to draw a chart and {(beside.Round is { } shape ? $"a {Round.Name(shape)}" : "a heat map")} is another: ask for one of them."
        : beside.ReferenceLines is [var line, ..] ? $"'{line.Name}' is a value along an axis, and a map has none for it to stand on."
        : beside.EventMarks is [var mark, ..] ? $"'{mark.Name}' happened somewhere along an axis, and a map has no place to mark it."
        : beside.AxisBreaks.Count > 0 ? "An axis break leaves out a stretch of an axis, and a map has none." : null;

    private static string? DrawingRefusal(MapDrawing drawing) =>
        drawing.Centre is { } centre && !double.IsFinite(centre) ? "The value a map's colours diverge from is a finite number."
        : drawing.Extent is { } extent ? ExtentRefusal(extent) : null;

    private static string? ExtentRefusal(MapExtent extent)
    {
        var (west, south, east, north) = extent;
        return !(Math.Abs(west) <= 180 && Math.Abs(east) <= 180 && Math.Abs(south) <= 90 && Math.Abs(north) <= 90) ? "A map's extent is in degrees: west and east from -180 to 180, south and north from -90 to 90."
            : south >= north ? "A map's extent ends where it begins, or before it: south is below north."
            : west == east ? "A map's extent has no width: west and east are the same."
            : west > east && east + 360 - west > 120 ? "A map over the 180th meridian is at most 120 degrees wide, the whole globe being drawn from there on." : null;
    }

    /// <summary>A name of the axis and where it stands.</summary>
    /// <param name="Position">Its place on the axis.</param>
    /// <param name="Outline">The outline that has its name, or null.</param>
    /// <param name="Place">The place that has its name, or null.</param>
    public sealed record Name(int Position, MapOutline? Outline, MapPlace? Place);

    /// <summary>The names of the axis with their outlines and places, in its order.</summary>
    public static List<Name> NamesOf(ChartAxis axis, MapDrawing drawing)
    {
        var outlines = drawing.Outlines.Where(o => o.Name.Length > 0).ToDictionary(o => o.Name);
        var places = drawing.Places.ToDictionary(p => p.Name);
        return axis.Labels.Select((name, position) => new Name(position, outlines.GetValueOrDefault(name), places.GetValueOrDefault(name))).ToList();
    }

    /// <summary>What a series is at a name: the place of its point among the series' and its value, each null where it has none.</summary>
    public readonly record struct Reading(int? Point, ChartValue? Value);

    /// <summary>What a series is at each name of the axis.</summary>
    public static Reading[] ReadingsOf(ChartAxis axis, ChartSeries s)
    {
        var own = s.Points.Select((p, i) => (p.X, At: i)).ToDictionary(p => p.X, p => p.At);
        return axis.Labels.Select((_, position) => own.TryGetValue(position, out var point) ? new Reading(point, s.Points[point].Y) : default).ToArray();
    }

    /// <summary>The scale the regions' colours are read on: of every value of the Level.</summary>
    public static PointColour ColourOf(MapDrawing drawing, ChartSeries level) => new(drawing.Title ?? level.Name, level.Points.Select(p => p.Y).ToList()) { Centre = drawing.Centre };

    /// <summary>What the Notes say of names a map has no outline and no place for, or that lie outside it.</summary>
    public static IEnumerable<string> Notes(ChartAxis axis, List<Name> names, List<int> outside)
    {
        var missing = Unplaced(axis, names);
        if (missing.Count > 0)
            yield return $"{(missing.Count == names.Count ? "None of the names is" : missing.Count == 1 ? "1 name is not" : $"{missing.Count} names are not")} on the map, no outline and no place being called {Distributions.Listed(missing)}.";
        if (outside.Count > 0)
            yield return $"{(outside.Count == 1 ? "1 name lies" : $"{outside.Count} names lie")} outside what the map shows: {Distributions.Listed(outside.ConvertAll(at => axis.LabelName(at)))}.";
    }

    /// <summary>The names that are no outline's and no place's.</summary>
    public static List<string> Unplaced(ChartAxis axis, List<Name> names) => names.Where(n => n.Outline is null && n.Place is null).Select(n => axis.LabelName(n.Position)).ToList();

    // The most names of a map's own that are said where a name of the chart is none of them.
    private const int MostOffered = 8;

    /// <summary>Where a name of the axis is no outline's and no place's, what the map calls others, said to whoever wrote the chart: the name meant is often among them.</summary>
    public static IEnumerable<string> OtherNames(ChartAxis axis, MapDrawing drawing)
    {
        if (Unplaced(axis, NamesOf(axis, drawing)).Count == 0)
            yield break;
        var others = drawing.Outlines.Select(o => o.Name).Concat(drawing.Places.Select(p => p.Name)).Where(name => name.Length > 0).Except(axis.Labels).ToList();
        if (others.Count > 0)
            yield return $"Names the map has and the chart does not: {string.Join(", ", others.Take(MostOffered))}{(others.Count > MostOffered ? $" and {others.Count - MostOffered} more" : "")}.";
    }

    /// <summary>What the Notes say of the names each of <paramref name="visible"/>, the series shown, has no value at.</summary>
    public static IEnumerable<string> MissingNotes(ChartAxis axis, IReadOnlyList<ChartSeries> visible, HashSet<int> drawn)
    {
        foreach (var s in visible)
        {
            var missing = ReadingsOf(axis, s).Index().Where(r => r.Item.Value is null && drawn.Contains(r.Index)).Select(r => axis.LabelName(r.Index)).ToList();
            if (missing.Count > 0)
                yield return $"{s.Name} has no value at {Distributions.Listed(missing)}: {(s.Kind == SeriesKind.Amount ? "no disc stands there" : "hatched, or a hollow dot")}.";
        }
    }

    /// <summary>A chart on a map as the summary says it: how many of its names stand there, and what each of <paramref name="visible"/>, the series shown, is at them.</summary>
    public static IEnumerable<string> Said(ChartAxis axis, IReadOnlyList<ChartSeries> visible, MapDrawing drawing, PlacedMap map)
    {
        var count = axis.Labels.Count;
        var all = count == 1 ? "1 name" : $"{count} names";
        var drawn = map.Names.Select(n => n.Position).ToHashSet();
        var others = Enumerable.Range(0, count).Where(position => !drawn.Contains(position)).Select(position => axis.LabelName(position)).ToList();
        yield return $"A map of {(others.Count == 0 ? all : drawn.Count == 0 ? $"none of its {all}" : $"{drawn.Count} of {all}, all but {Distributions.Listed(others)}")}.";
        if (count == 0)
            yield break;
        foreach (var s in visible)
            yield return $"{s.Name}{(s.Kind == SeriesKind.Amount ? ", by the area of a disc" : $", by colour{ColourSaid(s, drawing)}")}: {NamesSaid.Values(axis, s, ReadingsOf(axis, s).Select(r => r.Value).ToList())}.";
    }

    private static string ColourSaid(ChartSeries s, MapDrawing drawing)
    {
        if (s.Points.All(p => p.Y is null))
            return "";
        var (from, to) = PointScales.Run(ColourOf(drawing, s));
        string Written(double value) => TickWriting.Within(value, to - from, s.FormatCode);
        return $" from {Written(from)} to {Written(to)}{(drawing.Centre is { } centre ? $" about {Written(centre)}" : "")}";
    }
}
