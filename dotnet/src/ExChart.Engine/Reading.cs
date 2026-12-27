using System.Globalization;

namespace ExChart.Engine;

/// <summary>One series' line in the tooltip (ADR-0270).</summary>
/// <param name="Id">The series' identity.</param>
/// <param name="Name">Its name.</param>
/// <param name="Look">Its look, for the swatch.</param>
/// <param name="Value">Its value at the position, written through the series' format; null when it has none there.</param>
/// <param name="Note">What the value is: a step's interval, a thinned pixel's count, interpolated or extrapolated, or why there is no value.</param>
/// <param name="Y">The value's height in pixels, which the nearest lines are chosen by; null when it has none there.</param>
public sealed record ReadingLine(string Id, string Name, SeriesLook Look, string? Value, string? Note, double? Y)
{
    /// <summary>Its Series Kind, which says whether the swatch is a line or a bar's box (ADR-0750).</summary>
    public SeriesKind Kind { get; init; }

    /// <summary>Whether it is a Level that stands in a Stack, whose swatch is an area's (ADR-0900).</summary>
    public bool Stacked { get; init; }

    /// <summary>Whether it is of Spans whose ends have names, whose swatch is an open and a filled circle (ADR-0908).</summary>
    public bool Paired { get; init; }

    /// <summary>Whether it is a Level whose line has no marker on its points, whose swatch is the line alone (ADR-0256).</summary>
    public bool Unmarked { get; init; }

    /// <summary>The colour of its cell, which its swatch is filled with, where the chart is read by colour (ADR-0906); null on any other.</summary>
    public ReadingCell? Cell { get; init; }
}

/// <summary>The colour of a heat map's cell (ADR-0906), or of a row coloured by a column (ADR-0949), in the tooltip.</summary>
/// <param name="Band">The band of the scale, low to high, or null where the cell has no value.</param>
/// <param name="Diverging">Whether the scale diverges from a centre.</param>
public sealed record ReadingCell(int? Band, bool Diverging);

/// <summary>What a Stack adds up to at the position, under the tooltip's lines (ADR-0750).</summary>
/// <param name="Name">What it is: the Stack's name, and that it is the total.</param>
/// <param name="Value">The total, written as the Stack's first series writes its values, or the Change as its own; null where a value is missing.</param>
/// <param name="Note">How many of the Stack's series it adds up where some are hidden, or which of them, or which change, has no value.</param>
public sealed record ReadingTotal(string Name, string? Value, string? Note);

/// <summary>One Event Mark in the tooltip (ADR-0815).</summary>
/// <param name="Name">What happened.</param>
/// <param name="Position">Its position as the axis writes it, or null where that is the reading's own.</param>
/// <param name="Text">What its text says, or null where it has none, or it had no room.</param>
/// <param name="Tone">Its tone, or null.</param>
public sealed record ReadingEvent(string Name, string? Position, string? Text, ReferenceTone? Tone);

/// <summary>What a row of a Profile series holds on one column, in the tooltip (ADR-0949).</summary>
/// <param name="Name">The column's name.</param>
/// <param name="Value">The row's value there, as the column writes it; null where it has none.</param>
/// <param name="Read">Whether the plot of a matrix the row was read in is of this column.</param>
public sealed record ReadingColumn(string Name, string? Value, bool Read);

/// <summary>What the tooltip says at one position in one panel, over a mark, over an edge or over a dot of the strip (ADR-0270, ADR-0815).</summary>
/// <param name="Position">The position, written as the axis writes it.</param>
/// <param name="Lines">The lines shown, top to bottom: the nearest to the pointer's height, as many as fit the plot.</param>
/// <param name="More">How many series are not listed, which the tooltip says as "and M more series"; never a silent cut.</param>
public sealed record ChartReading(string Position, EquatableList<ReadingLine> Lines, int More)
{
    /// <summary>What a row of a Profile series holds on each column, in their order (ADR-0949); its one line then names its series and has an empty value. None over anything else.</summary>
    public EquatableList<ReadingColumn> Columns { get; init; } = EquatableList<ReadingColumn>.Empty;

    /// <summary>The totals of the panel's Stacks at the position (ADR-0750), and where its walks stand after a change there (ADR-0751).</summary>
    public EquatableList<ReadingTotal> Totals { get; init; } = EquatableList<ReadingTotal>.Empty;

    /// <summary>What happened there (ADR-0815): the Event Marks nearest to the position, or a dot's.</summary>
    public EquatableList<ReadingEvent> Events { get; init; } = EquatableList<ReadingEvent>.Empty;

    /// <summary>How many of those are not listed.</summary>
    public int MoreEvents { get; init; }
}

/// <summary>
/// Reads the chart at the position under the pointer (ADR-0270): every visible series of the
/// pointer's panel, each by its own Series Kind. A value is only ever one the Consumer handed in or
/// its sampler answered; nothing is read between two points.
/// </summary>
public static class ChartReadings
{
    /// <summary>
    /// What the tooltip says at <paramref name="position"/> in panel <paramref name="panel"/> of
    /// <paramref name="scene"/>, built from <paramref name="definition"/> at <paramref name="metrics"/>
    /// and <paramref name="view"/>. Past what fits the plot's height, the series nearest
    /// <paramref name="pointerY"/> are listed and the rest counted.
    /// </summary>
    public static ChartReading At(ChartDefinition definition, ChartScene scene, ChartMetrics metrics, ChartView view, double position, int panel, double pointerY)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentNullException.ThrowIfNull(scene);
        ArgumentNullException.ThrowIfNull(metrics);
        ArgumentNullException.ThrowIfNull(view);
        var p = scene.Panels[panel];
        var axis = definition.Axis;
        var (lines, totals) = HeldAt(definition, scene, position, p);

        // A header line, the lines, the "more" line and the totals, all inside the plot's height; what happened there takes what the lines leave, or half.
        var height = Math.Max(1, (int)Math.Floor(p.Plot.Height / metrics.LineHeight) - 2 - totals.Count);
        var written = axis.Write(position);
        var (events, moreEvents, taken) = Beside(EventsNear(scene, position).Select(e => Event(definition, e, written)).ToList(), metrics, Math.Max(height / 2.0, height - lines.Sum(LinesTaken)));
        var room = Math.Max(1, (height - taken) / lines.Select(LinesTaken).Prepend(1).Max());
        var shown = lines.Count <= room ? lines
            : lines.OrderBy(l => l.Y is { } y ? Math.Abs(y - pointerY) : double.PositiveInfinity).Take(room).ToList();
        // Top to bottom as they stand; where the bars lie, that is the definition's order (ADR-0753).
        var ordered = shown.OrderBy(l => scene.Down ? 0 : l.Y ?? double.PositiveInfinity).ThenBy(l => lines.IndexOf(l)).ToEquatableList();
        return new ChartReading(written, ordered, lines.Count - shown.Count) { Totals = totals, Events = events.ToEquatableList(), MoreEvents = moreEvents };
    }

    // How many lines of text a series takes in the tooltip: a box says what one line has no room for (ADR-0907).
    private static int LinesTaken(ReadingLine line) => line is { Kind: SeriesKind.Distribution, Value: not null } ? 3 : 1;

    // Every line and every total of a panel at a position, whatever has room.
    private static (List<ReadingLine> Lines, EquatableList<ReadingTotal> Totals) HeldAt(ChartDefinition definition, ChartScene scene, double position, PanelScene p)
    {
        var axis = definition.Axis;
        var byId = definition.Series.ToDictionary(s => s.Id);
        var visible = p.Series.Select(piece => byId[piece.Id]).ToList();
        var lines = p.Series.Select(piece => byId[piece.Id].Kind == SeriesKind.PriceRange
            ? Candle(byId[piece.Id], piece, p, scene, axis, position)
            : Line(byId[piece.Id], piece, p, axis, position, visible, definition.Series) with { Unmarked = ChartScene.IsUnmarked(byId[piece.Id], definition) }).ToList();
        return (lines, p.VolumeOf is null
            ? TotalsAt(definition, p, visible, position).Concat(visible.SelectMany(s => StandsAt(s, axis, position))).ToEquatableList()
            : EquatableList<ReadingTotal>.Empty);
    }

    /// <summary>
    /// What the tooltip says over a slice of a chart drawn round (ADR-0902): its series and the whole's total, or over a ring with no shares every
    /// series and why.
    /// </summary>
    /// <param name="definition">The chart.</param>
    /// <param name="scene">The scene it was laid out as.</param>
    /// <param name="slice">The slice, counted through the circles in their order, a ring with no shares as one.</param>
    public static ChartReading OfSlice(ChartDefinition definition, ChartScene scene, int slice)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentNullException.ThrowIfNull(scene);
        var pointed = Round.Pointed(scene.Circles);
        if (slice < 0 || slice >= pointed.Count)
            throw new ArgumentOutOfRangeException(nameof(slice), $"The scene has no slice {slice}; it has {pointed.Count}.");
        var circle = scene.Circles[pointed[slice].Circle];
        var own = pointed[slice].Slice is { } i ? circle.Slices[i].SeriesId : null;
        var (lines, totals) = HeldAt(definition, scene, circle.Position, scene.Panels[0]);
        // A circle whose position has no name is called by its stack.
        var written = definition.Axis.Write(circle.Position);
        // A slice is filled as a bar is, whichever kind its series is of.
        return new ChartReading(string.IsNullOrWhiteSpace(written) ? definition.Series[0].Stack! : written,
            lines.Where(l => own is null || l.Id == own).Select(l => l with { Kind = SeriesKind.Amount, Stacked = false }).ToEquatableList(), 0) { Totals = totals };
    }

    /// <summary>
    /// What the tooltip says over a cell of a heat map (ADR-0906): its position, its row and its value, or of the values one narrower than a pixel
    /// holds the one it shows.
    /// </summary>
    /// <param name="definition">The chart.</param>
    /// <param name="scene">The scene it was laid out as.</param>
    /// <param name="cell">The cell, as an index into <see cref="PlacedHeatMap.Cells"/>.</param>
    public static ChartReading OfCell(ChartDefinition definition, ChartScene scene, int cell)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentNullException.ThrowIfNull(scene);
        var heat = scene.HeatMap ?? throw new ArgumentException("The scene is no heat map.", nameof(scene));
        if (cell < 0 || cell >= heat.Cells.Count)
            throw new ArgumentOutOfRangeException(nameof(cell), $"The scene has no cell {cell}; it has {heat.Cells.Count}.");
        var held = heat.Cells[cell];
        var (from, to, _, _) = heat.Columns[cell % heat.Columns.Count];
        var s = definition.Series.First(o => o.Id == heat.Rows[cell / heat.Columns.Count].SeriesId);
        var axis = definition.Axis;
        var chosen = definition.HeatMap?.Centre is { } centre ? $"the farthest from {TickWriting.Within(centre, 0, s.FormatCode)}" : "the highest";
        var note = held.Point < 0 ? "missing" : held.Count > 1 ? $"{chosen} of {held.Count} values, at {axis.Write(s.Points[held.Point].X)}" : null;
        var line = new ReadingLine(s.Id, s.Name, scene.Panels[0].Series.First(piece => piece.Id == s.Id).Look, held.Point < 0 ? null : s.Write(s.Points[held.Point].Y!.Value), note, null)
        {
            Kind = s.Kind,
            Stacked = false,
            Cell = new ReadingCell(held.Band, heat.Diverging),
        };
        return new ChartReading(from == to ? axis.Write(from) : axis.WriteSpan(from, to), new[] { line }.ToEquatableList(), 0);
    }

    /// <summary>What the tooltip says over a dot of the strip (ADR-0815): each of its Event Marks with its text, as many as fit the first plot's height.</summary>
    /// <param name="definition">The chart.</param>
    /// <param name="scene">The scene it was laid out as.</param>
    /// <param name="metrics">The size it was laid out at.</param>
    /// <param name="mark">The dot, as an index into the strip's.</param>
    public static ChartReading OfEvents(ChartDefinition definition, ChartScene scene, ChartMetrics metrics, int mark)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentNullException.ThrowIfNull(scene);
        ArgumentNullException.ThrowIfNull(metrics);
        var dots = scene.EventStrip?.Marks ?? EquatableList<PlacedEventMark>.Empty;
        if (mark < 0 || mark >= dots.Count)
            throw new ArgumentOutOfRangeException(nameof(mark), $"The scene has no dot {mark} in its strip; it has {dots.Count}.");
        var own = dots[mark].Events;
        string At(ShownEvent e) => EventMarks.Position(definition.Axis, definition.EventMarks[e.Event].At);
        var (first, last) = (At(own[0]), At(own[^1]));
        var position = first == last ? first : $"{first} – {last}";
        var events = own.Select(e => Event(definition, e.Event, position)).ToList();
        var room = Math.Floor(scene.Panels[0].Plot.Height / metrics.LineHeight) - 2;
        var height = 0;
        var fitting = events.Where((e, i) =>
        {
            height += LinesOf(e, metrics);
            return i == 0 || height <= room;
        }).ToEquatableList();
        return new ChartReading(position, EquatableList<ReadingLine>.Empty, 0) { Events = fitting, MoreEvents = events.Count - fitting.Count };
    }

    // The Event Marks nearest to a position of the pointer, by index: each is read at one position, however few the series have (ADR-0815).
    private static IEnumerable<int> EventsNear(ChartScene scene, double position)
    {
        if (scene.EventStrip is not { } strip)
            return [];
        var i = scene.Positions.ToList().FindIndex(p => p.Position == position);
        if (i < 0)
            return [];
        var own = scene.Positions[i].X;
        var from = i == 0 ? double.NegativeInfinity : (scene.Positions[i - 1].X + own) / 2;
        var to = i == scene.Positions.Count - 1 ? double.PositiveInfinity : (own + scene.Positions[i + 1].X) / 2;
        return strip.Marks.SelectMany(m => m.Events).Where(e => e.X >= from && e.X < to).Select(e => e.Event);
    }

    private static ReadingEvent Event(ChartDefinition definition, int index, string position)
    {
        var mark = definition.EventMarks[index];
        var own = EventMarks.Position(definition.Axis, mark.At);
        return new(mark.Name, own == position ? null : own, mark.Text, mark.Tone);
    }

    // The lines an Event Mark takes in the tooltip: its name's, and those its text is wrapped into, with room for the words that do not fill one.
    private static int LinesOf(ReadingEvent e, ChartMetrics m) =>
        1 + (e.Text is null ? 0 : (int)Math.Ceiling(m.EffectiveTextWidth(e.Text) * 1.1 / EventMarks.TextWidth(m.LineHeight, m.Width)));

    // The most Event Marks said beside the values of a position.
    private const int MostBeside = 3;

    // What is said of `events` beside the values of a position, in at most `room` lines: with their texts where they fit, or by name, each
    // name whose text is left out followed by an ellipsis, so the reader knows there is more at the dot.
    private static (List<ReadingEvent> Events, int More, int Height) Beside(List<ReadingEvent> events, ChartMetrics m, double room)
    {
        if (events.Count == 0)
            return (events, 0, 0);
        int Lines(List<ReadingEvent> list) => (list.Count < events.Count ? 1 : 0) + list.Sum(e => LinesOf(e, m));
        var most = events.Take(MostBeside).ToList();
        if (Lines(most) <= room)
            return (most, events.Count - most.Count, Lines(most));
        // The line that counts the others is one of them.
        var fits = (int)Math.Floor(room);
        var named = most.Take(events.Count <= Math.Min(MostBeside, fits) ? fits : Math.Max(1, fits - 1)).Select(e => e.Text is null ? e : e with { Name = $"{e.Name} …", Text = null }).ToList();
        return (named, events.Count - named.Count, Lines(named));
    }

    // What each Stack of two visible series or more adds up to at `x`. A total of what is shown says how many of the
    // Stack's series that is, and a Stack that lacks a value has none (ADR-0750).
    private static IEnumerable<ReadingTotal> TotalsAt(ChartDefinition definition, PanelScene panel, IEnumerable<ChartSeries> visible, double x)
    {
        foreach (var stack in Bars.StacksOf(visible, definition.Series).Where(stack => stack.Members.Count > 1))
        {
            if (Bars.At(stack, x) is not { } at) continue;
            var all = definition.Series.Count(s => s.Panel == panel.Name && s.Stack == stack.Name);
            var shown = stack.Members.Count < all ? $"{stack.Members.Count} of {all} series" : null;
            var lacks = at.Missing.Count == 0 ? null : $"no {Bars.LackOf(stack)} for {string.Join(", ", at.Missing)}";
            // What the shown ones are of the whole, which is all of it where every one is shown.
            var part = shown is not null && at.Total is { } sum && stack.Shares?.WholeAt(x) is { } whole ? Shares.Write(sum.ToDouble() / whole) : null;
            yield return new ReadingTotal($"{stack.Name} total", at.Total is { } total ? stack.Members[0].Write(total) : null,
                Join(Join(Join(stack.Shares is { } shares ? WithoutWhole(shares, x) : lacks, part), shown), at.Total is null ? null : Forecasts.SumMeaning(stack.Members, x)));
        }
    }

    // Why a Stack of shares has none at `x`, or null where it has (ADR-0901).
    private static string? WithoutWhole(Shares shares, double x) => Bars.At(shares.Of, x) is not { } at ? null : Shares.LackAt(at) switch
    {
        null => null,
        Shares.Lack.Missing => $"no shares: no {Bars.LackOf(shares.Of)} for {string.Join(", ", at.Missing)}",
        Shares.Lack.Mixed => "no shares: values of both signs",
        Shares.Lack.Zero => "no shares: the total is zero",
        var lack => throw new InvalidOperationException($"No reason for {lack}."),
    };

    // Where a Change's walk stands after the change at `x` (ADR-0751); at a total its own line says it.
    private static IEnumerable<ReadingTotal> StandsAt(ChartSeries s, ChartAxis axis, double x)
    {
        if (StepAt(s, x) is { Part: WalkPart.Change } step)
            yield return new ReadingTotal($"{s.Name} so far", step.Stands is { } stands ? s.Write(stands) : null,
                step.Stands is null ? Walks.Lacking(axis, step.Missing) : Forecasts.StandAt(s, x)?.Meaning);
    }

    private static WalkStep? StepAt(ChartSeries s, double x) => s.Kind == SeriesKind.Change ? Walks.Of(s).FirstOrDefault(step => step.X == x) : null;

    // What a step of a walk is, beside its value (ADR-0751): that it is a total, whose sum it is, and where the changes
    // do not come to it.
    private static string? StepNote(ChartSeries s, ChartAxis axis, WalkStep step) => step.Part switch
    {
        WalkPart.Total => step.Value is null ? "total, missing"
            : Join("total", step.Otherwise is { } otherwise ? $"the changes bring it to {s.Write(otherwise)}" : null),
        WalkPart.Sum => Join("added up by the chart", step.Value is null ? Walks.Lacking(axis, step.Missing) : null),
        _ => step.Value is null ? "missing" : null,
    };

    /// <summary>
    /// What the tooltip says over an Observation's mark (ADR-0290): the point's name, or its position
    /// across, then the series with the point's x and y, and how many points the mark stands for when
    /// markers on one device pixel were merged — never one of them as if it were the only one.
    /// </summary>
    public static ChartReading OfMark(ChartDefinition definition, ChartScene scene, int mark)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentNullException.ThrowIfNull(scene);
        var m = scene.Marks[mark];
        var s = definition.Series.First(x => x.Id == m.SeriesId);
        var look = scene.Panels[m.Panel].Series.First(p => p.Id == s.Id).Look;
        var p = s.Points[m.Point];
        var axis = definition.Axis;
        if (scene.Profiles is { } placed)
            return OfRow(definition, placed, s, m, look);
        var value = $"{axis.Write(p.X)}, {(p.Y is { } y ? s.Write(y) : "")}";
        var note = Join(Join(ObservedBounds(s.Interval, m.Point, s.Write, s.XInterval is null ? "" : "y "), ObservedBounds(s.XInterval, m.Point, v => axis.Write(v.ToDouble()), "x ")),
            m.Count > 1 ? $"{m.Count} points here: {p.Name ?? "this one"} and {m.Count - 1} more" : null);
        // A colour or a size read from a column is said with its value (ADR-0320).
        if (s.ColourBy is { } c)
            note = Join(note, $"{c.Title} {(c.Values[m.Point] is { } cv ? cv.ToInvariantString() : "has no value")}");
        if (s.SizeBy is { } z)
            note = Join(note, $"{z.Title} {(z.Values[m.Point] is { } zv ? zv.ToInvariantString() : "has no value")}");
        // The columns the Consumer named for the tooltip, and no other (ADR-0321).
        foreach (var d in s.Details)
            note = Join(note, $"{d.Title} {d.Values[m.Point] ?? "has no value"}");
        // A node with no label is named by its key (ADR-0321).
        return new ChartReading(PointLabelling.PointName(s, axis, p), new[] { new ReadingLine(s.Id, s.Name, look, value, note, m.Y) { Kind = s.Kind } }.ToEquatableList(), 0);
    }

    /// <summary>
    /// What the tooltip says over a Part, or over the strip or the arc of a branch (ADR-0950): its names, what it comes to, its share of the whole, and its share
    /// of each branch it is in.
    /// </summary>
    /// <param name="definition">The chart.</param>
    /// <param name="scene">The scene it was laid out as.</param>
    /// <param name="part">The part or the branch, by its place among those drawn.</param>
    public static ChartReading OfPart(ChartDefinition definition, ChartScene scene, int part)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentNullException.ThrowIfNull(scene);
        var parts = scene.Parts ?? throw new ArgumentOutOfRangeException(nameof(part), part, "The scene has no parts.");
        var node = parts.Nodes[part];
        var s = definition.Series.First(x => x.Id == node.SeriesId);
        var whole = parts.Whole;
        var count = node.Points.Count;
        var note = Join(Parts.ShareOf(node.Size, node.Lacking, whole.Size, whole.Lacking) is { } share ? $"{share} of the whole" : null,
            node.Point is not { } point ? $"{(count == 1 ? "1 part" : $"{count} parts")}{(node.Lacking == 0 ? "" : $", {node.Lacking} without a value")}"
                : s.ColourBy is { } c ? $"{c.Title} {c.Values[point]?.ToInvariantString() ?? "has no value"}" : null);
        var line = new ReadingLine(s.Id, parts.Title, scene.Panels[0].Series.First(p => p.Id == s.Id).Look, node.Total is { } total ? s.Write(total) : null, note, PartLayout.MiddleOf(parts, node).Y)
        {
            Kind = s.Kind,
            Cell = s.ColourBy is { } by ? new ReadingCell(node.Band, by.Centre is not null) : null,
        };
        // The nearest branch first, whose name stands beside the part's.
        return new ChartReading(Parts.WritePath(node.Path), new[] { line }.ToEquatableList(), 0)
        {
            Columns = parts.Nodes.Where(o => o.SeriesId == node.SeriesId && o.Path.Count < node.Path.Count && o.Path.SequenceEqual(node.Path.Take(o.Path.Count))).Reverse()
                .Select(o => new ReadingColumn($"Share of {o.Path[^1]}{(o.Total is { } own ? $" ({s.Write(own)})" : "")}", Parts.ShareOf(node.Size, node.Lacking, o.Size, o.Lacking), false)).ToEquatableList(),
        };
    }

    /// <summary>
    /// What the tooltip says over a Node or a band of a chart of Flows (ADR-0951): of a band where it runs from and to, its value, and its share of what leaves the one
    /// and of what enters the other; of a Node what comes in and what goes out.
    /// </summary>
    /// <param name="definition">The chart.</param>
    /// <param name="scene">The scene it was laid out as.</param>
    /// <param name="flow">The Node by its place among those drawn, or the flow by its own after all of them.</param>
    public static ChartReading OfFlow(ChartDefinition definition, ChartScene scene, int flow)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentNullException.ThrowIfNull(scene);
        var placed = scene.Flows ?? throw new ArgumentOutOfRangeException(nameof(flow), flow, "The scene has no flows.");
        var (axis, series) = (definition.Axis, definition.Series);
        if (flow < placed.Nodes.Count)
        {
            var node = placed.Nodes[flow];
            IEnumerable<ReadingColumn> Side(string name, FlowSide side) => side.Count == 0 ? [] :
                [new($"{name} ({(side.Count == 1 ? "1 flow" : $"{side.Count} flows")}{(side.Lacking == 0 ? "" : $", {side.Lacking} without a value")})", side.Total is { } total ? Parts.WriteWhole(series, total) : null, false)];
            return new ChartReading(Flows.NameOf(axis, node.Node), EquatableList<ReadingLine>.Empty, 0) { Columns = Side("Comes in", node.ComesIn).Concat(Side("Goes out", node.GoesOut)).ToEquatableList() };
        }
        var own = placed.Flows[flow - placed.Nodes.Count];
        var s = series.First(x => x.Id == own.SeriesId);
        var (from, to) = (placed.Nodes[own.From], placed.Nodes[own.To]);
        ReadingColumn Share(string of, int at, FlowSide side) => new($"Share of what {of} {Flows.NameOf(axis, at)}{(side.Total is { } all ? $" ({Parts.WriteWhole(series, all)})" : "")}",
            side.Total is { } total ? Shares.Write(own.Value.ToDouble() / total.ToDouble()) : null, false);
        var line = new ReadingLine(s.Id, s.Name, scene.Panels[0].Series.First(p => p.Id == s.Id).Look, s.Write(own.Value), placed.Title == Flows.Untitled || placed.Title == s.Name ? null : placed.Title,
            FlowLayout.MiddleOf(placed, flow).Y) { Kind = s.Kind };
        return new ChartReading(Flows.WayOf(axis, from.Node, to.Node), new[] { line }.ToEquatableList(), 0)
        {
            Columns = new[] { Share("leaves", from.Node, from.GoesOut), Share("enters", to.Node, to.ComesIn) }.ToEquatableList(),
        };
    }

    /// <summary>What the tooltip says over a Stage (ADR-0952): its value, and its share of the stage before and of the first.</summary>
    /// <param name="definition">The chart.</param>
    /// <param name="scene">The scene it was laid out as.</param>
    /// <param name="stage">The Stage, by its place among those drawn.</param>
    public static ChartReading OfStage(ChartDefinition definition, ChartScene scene, int stage)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentNullException.ThrowIfNull(scene);
        var placed = scene.Stages ?? throw new ArgumentOutOfRangeException(nameof(stage), stage, "The scene has no stages.");
        var own = placed.Stages[stage];
        var axis = definition.Axis;
        var s = definition.Series.First(x => x.Id == own.SeriesId);
        var run = Stages.In(axis, s);
        ReadingColumn Share(int at, double? of) => new($"Share of {axis.LabelName(at)}{(run[at].Value is { } value ? $" ({s.Write(value)})" : "")}", of is { } share ? Shares.Write(share) : null, false);
        var line = new ReadingLine(s.Id, s.Name, scene.Panels[0].Series.First(p => p.Id == s.Id).Look, s.Points[own.Point].Y is { } y ? s.Write(y) : null,
            placed.Title == Stages.Untitled || placed.Title == s.Name ? null : placed.Title, own.Middle.Y) { Kind = s.Kind };
        // The second stage's stage before is the first, and is said once.
        ReadingColumn[] columns = own.Stage switch { 0 => [], 1 => [Share(0, own.OfBefore)], _ => [Share(own.Stage - 1, own.OfBefore), Share(0, own.OfFirst)] };
        return new ChartReading(axis.LabelName(own.Stage), new[] { line }.ToEquatableList(), 0) { Columns = columns.ToEquatableList() };
    }

    /// <summary>What the tooltip says over a dial or a ring (ADR-0959): its value, and what it is read against.</summary>
    /// <param name="definition">The chart.</param>
    /// <param name="scene">The scene it was laid out as.</param>
    /// <param name="dial">What is read there, by its place among the names.</param>
    public static ChartReading OfGauge(ChartDefinition definition, ChartScene scene, int dial)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentNullException.ThrowIfNull(scene);
        var placed = scene.Gauge ?? throw new ArgumentOutOfRangeException(nameof(dial), dial, "The scene has no dials.");
        var own = placed.Readings[dial];
        var s = definition.Series.First(x => x.Id == own.SeriesId);
        var against = Targets.Against(s, own.Position, own.Value);
        // Filled as a bar is, whichever kind it is of.
        var line = new ReadingLine(s.Id, s.Name, scene.Panels[0].Series.First(p => p.Id == s.Id).Look, own.Value is { } value ? s.Write(value) : null,
            own.Value is null ? Join("missing", against) : against, own.Middle.Y) { Kind = SeriesKind.Amount };
        return new ChartReading(definition.Axis.LabelName(own.Position), new[] { line }.ToEquatableList(), 0);
    }

    /// <summary>
    /// What the tooltip says around a middle (ADR-0960): every series at the name, or of more than fit the chart the one that is pointed at and the first of the others, and
    /// the totals of the Stacks.
    /// </summary>
    /// <param name="definition">The chart.</param>
    /// <param name="scene">The scene it was laid out as.</param>
    /// <param name="metrics">The metrics it was laid out with.</param>
    /// <param name="piece">What is pointed at, by its place among what is drawn.</param>
    public static ChartReading OfPolar(ChartDefinition definition, ChartScene scene, ChartMetrics metrics, int piece)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentNullException.ThrowIfNull(scene);
        ArgumentNullException.ThrowIfNull(metrics);
        var placed = scene.Polar ?? throw new ArgumentOutOfRangeException(nameof(piece), piece, "The scene has nothing around a middle.");
        var own = placed.Pieces[piece];
        var panel = scene.Panels[0];
        var (lines, totals) = HeldAt(definition, scene, own.Position, panel);
        var room = Math.Max(1, (int)Math.Floor(panel.Plot.Height / metrics.LineHeight) - 2 - totals.Count);
        var others = lines.Where(l => l.Id != own.SeriesId).Take(room - 1).ToHashSet();
        var shown = lines.Count <= room ? lines : lines.FindAll(l => l.Id == own.SeriesId || others.Contains(l));
        return new ChartReading(definition.Axis.LabelName(own.Position), shown.ToEquatableList(), lines.Count - shown.Count) { Totals = totals };
    }

    /// <summary>What the tooltip says over a name on a map (ADR-0961): every series shown there.</summary>
    /// <param name="definition">The chart.</param>
    /// <param name="scene">The scene it was laid out as.</param>
    /// <param name="index">The name by its place among those drawn.</param>
    public static ChartReading OfMap(ChartDefinition definition, ChartScene scene, int index)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentNullException.ThrowIfNull(scene);
        var placed = scene.Map ?? throw new ArgumentOutOfRangeException(nameof(index), index, "The scene has no map.");
        var own = placed.Names[index];
        var (lines, _) = HeldAt(definition, scene, own.Position, scene.Panels[0]);
        return new ChartReading(definition.Axis.LabelName(own.Position),
            lines.Select(l => l.Kind == SeriesKind.Level ? l with { Cell = new ReadingCell(own.Band, placed.Diverging) } : l).ToEquatableList(), 0);
    }

    // How many names a reading says of those an Edge joins a Node to.
    private const int MostJoined = 3;

    /// <summary>
    /// What the tooltip says over a Node, or over an Edge of a network (ADR-0954): of a Node its name, its second line, its value and what it is joined to, those of a
    /// hidden series among them; of an Edge the two names and what it says.
    /// </summary>
    /// <param name="definition">The chart.</param>
    /// <param name="scene">The scene it was laid out as.</param>
    /// <param name="index">The Node by its place among those drawn, or the Edge of a network by its own after all of them.</param>
    public static ChartReading OfNode(ChartDefinition definition, ChartScene scene, int index)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentNullException.ThrowIfNull(scene);
        var placed = scene.Nodes ?? throw new ArgumentOutOfRangeException(nameof(index), index, "The scene has no Nodes.");
        ArgumentOutOfRangeException.ThrowIfNegative(index);
        ArgumentOutOfRangeException.ThrowIfGreaterThanOrEqual(index, NodeLayout.CountOf(placed));
        var graph = Nodes.GraphOf(definition.Series, definition.Nodes!);
        if (index >= placed.Nodes.Count)
        {
            var edge = placed.Edges[index - placed.Nodes.Count];
            return new ChartReading(Nodes.EdgeName(graph, placed.Nodes[edge.From].Node, placed.Nodes[edge.To].Node, placed.Directed), EquatableList<ReadingLine>.Empty, 0)
            {
                Columns = edge.Text is { } text ? new([new("Edge", text, false)]) : EquatableList<ReadingColumn>.Empty,
            };
        }
        var own = placed.Nodes[index].Node;
        var (s, _, node) = graph.Nodes[own];
        var hasValues = Nodes.HasValues(definition.Series);
        var title = node.Value is null ? (hasValues ? "no value" : null) : placed.Title == Flows.Untitled || placed.Title == s.Name ? null : placed.Title;
        var line = new ReadingLine(s.Id, s.Name, scene.Panels[0].Series.First(p => p.Id == s.Id).Look, node.Value is { } value ? s.Write(value) : hasValues ? null : "", title,
            placed.Nodes[index].Middle.Y) { Kind = s.Kind };
        return new ChartReading(Nodes.Called(node), new[] { line }.ToEquatableList(), 0)
        {
            Columns = (placed.As == NodeShape.Tree ? ColumnsOfTree(graph, own) : ColumnsOfNetwork(graph, own, placed.Directed)).ToEquatableList(),
        };
    }

    private static IEnumerable<ReadingColumn> ColumnsOfTree(Nodes.Graph graph, int node)
    {
        var tree = Nodes.TreeOf(graph);
        var (directly, all) = (tree.Under[node].Count, Nodes.AllUnder(tree)[node]);
        if (tree.Above[node] is { } above)
            yield return new("Under", $"{graph.Nodes[graph.Edges[above].From].Node.Name}{(graph.Edges[above].Text is { } text ? $" ({text})" : "")}", false);
        if (directly > 0)
            yield return new("Directly under it", Grouped(directly), false);
        if (all != directly)
            yield return new("Under it in all", Grouped(all), false);
    }

    private static IEnumerable<ReadingColumn> ColumnsOfNetwork(Nodes.Graph graph, int node, bool directed)
    {
        IEnumerable<ReadingColumn> Named(string what, List<int> others) => others.Count == 0 ? []
            : [new($"{what} ({Grouped(others.Count)})", $"{string.Join(", ", others.Take(MostJoined).Select(i => graph.Nodes[i].Node.Name))}{(others.Count > MostJoined ? $" and {Grouped(others.Count - MostJoined)} more" : "")}", false)];
        return directed ? Named("Goes to", [.. graph.Edges.Where(e => e.From == node).Select(e => e.To)]).Concat(Named("Comes from", [.. graph.Edges.Where(e => e.To == node).Select(e => e.From)]))
            : Named("Joined to", Nodes.JoinedTo(graph)[node]);
    }

    /// <summary>
    /// What the tooltip says over a task, or over a heading's bracket (ADR-0962): of a task when it is and how long, how far it is done, what it waits for and what waits
    /// for it, those of a hidden series among them; of a bracket from when to when, and how many tasks are under it.
    /// </summary>
    /// <param name="definition">The chart.</param>
    /// <param name="scene">The scene it was laid out as.</param>
    /// <param name="index">The task by its place among those drawn, or the bracket by its own after all of them.</param>
    public static ChartReading OfTask(ChartDefinition definition, ChartScene scene, int index)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentNullException.ThrowIfNull(scene);
        var placed = scene.Tasks ?? throw new ArgumentOutOfRangeException(nameof(index), index, "The scene has no tasks.");
        ArgumentOutOfRangeException.ThrowIfNegative(index);
        ArgumentOutOfRangeException.ThrowIfGreaterThanOrEqual(index, TaskLayout.CountOf(placed));
        var plan = Tasks.PlanOf(definition);
        if (index >= placed.Tasks.Count)
            return OfHeading(definition.Axis, plan, placed.Groups[index - placed.Tasks.Count]);
        var (axis, own) = (definition.Axis, placed.Tasks[index]);
        var (s, _, task) = plan.Tasks[own.Task];
        var done = Tasks.DoneSaid(task) ?? (Tasks.Of(s).Any(t => t.Done is not null) ? "how far done is not said" : null);
        var length = task.Milestone ? "milestone" : task.To is null ? "no end yet" : Tasks.LengthSaid(axis, task);
        var note = length is null || done is null ? length ?? done : $"{length}, {done}";
        var line = new ReadingLine(s.Id, s.Name, scene.Panels[0].Series.First(p => p.Id == s.Id).Look, Tasks.StretchSaid(axis, task), note, own.Box.Y + own.Box.Height / 2) { Kind = s.Kind };
        return new ChartReading(Tasks.Called(task), new[] { line }.ToEquatableList(), 0)
        {
            Columns = (string.IsNullOrWhiteSpace(task.Label) ? [] : new[] { new ReadingColumn("Label", task.Label, false) })
                .Concat(JoinedTasks(axis, plan, plan.Links.Where(l => l.To == own.Task).ToList(), waits: true))
                .Concat(JoinedTasks(axis, plan, plan.Links.Where(l => l.From == own.Task).ToList(), waits: false)).ToEquatableList(),
        };
    }

    private static ChartReading OfHeading(ChartAxis axis, Tasks.Plan plan, PlacedTaskGroup heading)
    {
        var under = heading.Tasks.Select(i => plan.Tasks[i].Task).ToList();
        var running = under.Count(Tasks.IsRunning);
        return new ChartReading(heading.Name, EquatableList<ReadingLine>.Empty, 0)
        {
            Columns = new ReadingColumn[]
            {
                new("From", axis.Write(under.Min(t => t.From)), false),
                new("To", running > 0 ? "no end yet" : axis.Write(under.Max(Tasks.LastOf)), false),
                new("Tasks", $"{Grouped(under.Count)}{(running == 0 ? "" : $", {Grouped(running)} without an end yet")}", false),
            }.ToEquatableList(),
        };
    }

    // The tasks at the other end of these links, a line each, as many as are worth reading.
    private static IEnumerable<ReadingColumn> JoinedTasks(ChartAxis axis, Tasks.Plan plan, List<Tasks.LinkAt> links, bool waits)
    {
        var what = waits ? "Waits for" : "Waited for by";
        foreach (var link in links.Take(MostJoined))
        {
            var other = plan.Tasks[waits ? link.From : link.To].Task;
            var stands = !waits ? $"begins {axis.Write(other.From)}" : other.Milestone ? $"on {axis.Write(other.From)}" : other.To is { } to ? $"ends {axis.Write(to)}" : "no end yet";
            yield return new(what, $"{other.Name}, {stands}{(link.State != TaskLinkState.Fails ? "" : waits ? ", after this begins" : ", before this ends")}", false);
        }
        if (links.Count > MostJoined)
            yield return new(what, $"and {Grouped(links.Count - MostJoined)} more", false);
    }

    // What a line or a dot of a chart of Profiles says (ADR-0949): the row, and its value on every column wherever it is read.
    private static ChartReading OfRow(ChartDefinition definition, PlacedProfiles placed, ChartSeries s, ChartMark m, SeriesLook look)
    {
        var name = PointLabelling.RowName(s, s.Points[m.Point]);
        var note = Join(m.Count > 1 ? $"{m.Count} rows here: {name} and {m.Count - 1} more" : null,
            s.ColourBy is { } c ? $"{c.Title} {c.Values[m.Point]?.ToInvariantString() ?? "has no value"}" : null);
        var matrix = placed.As == ProfileShape.Matrix;
        var line = new ReadingLine(s.Id, s.Name, look, "", note, m.Y)
        {
            Kind = matrix ? SeriesKind.Observation : SeriesKind.Profile,
            // The swatch has the row's own colour: the series' would be read as a value of the key.
            Cell = s.ColourBy is { } by ? new ReadingCell(Profiles.BandsOf(placed.Colours, s)(m.Point).Band, by.Centre is not null) : null,
        };
        return new ChartReading(name, new[] { line }.ToEquatableList(), 0)
        {
            Columns = Profiles.Of(s)[m.Point].Values.Select((v, i) => new ReadingColumn(placed.Scales[i].Name, v is { } own ? Profiles.Write(definition.Profiles!.Columns[i], own) : null,
                matrix && placed.Pairs[m.Panel] is var pair && (pair.Across == i || pair.Up == i))).ToEquatableList(),
        };
    }

    /// <summary>
    /// What the tooltip says over an edge (ADR-0321): its two keys. An edge has no value of its own, and
    /// nothing about it is read from its nodes.
    /// </summary>
    public static ChartReading OfEdge(ChartDefinition definition, ChartScene scene, int edge)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentNullException.ThrowIfNull(scene);
        var m = scene.EdgeMarks[edge];
        var s = definition.Series.First(x => x.Id == m.SeriesId);
        var look = scene.Panels[m.Panel].Series.First(p => p.Id == s.Id).Look;
        var e = s.Edges[m.Edge.Index];
        string Key(object k) => Convert.ToString(k, CultureInfo.InvariantCulture) ?? "";
        return new ChartReading($"{Key(e.From)} → {Key(e.To)}",
            new[] { new ReadingLine(s.Id, s.Name, look, $"edge from {Key(e.From)} to {Key(e.To)}", null, (m.Edge.Y1 + m.Edge.Y2) / 2) { Kind = s.Kind } }.ToEquatableList(), 0);
    }

    private static ReadingLine Line(ChartSeries s, SeriesPiece piece, PanelScene panel, ChartAxis axis, double x, IReadOnlyList<ChartSeries> visible, IReadOnlyList<ChartSeries> all)
    {
        var vertical = s.Axis == AxisSide.Right ? panel.Right : panel.Left;
        double? Y(double height) => vertical is { } v ? v.YOf(height, panel.Plot) : null;
        ReadingLine Make(string? value, string? note, double? y) => new(s.Id, s.Name, piece.Look, value, note, y) { Kind = s.Kind, Stacked = piece.Stacked, Paired = s.Ends is not null };
        // A Level of a Stack is read at its own value, and stands at its area's outer edge (ADR-0900).
        var stack = Bars.StackOf(visible, s, all);
        double? Stands(double own) => (stack is { OfLevels: true } ? StackedAreas.EndAt(stack, s, x) : own) is { } end ? Y(end) : null;
        // Its share beside it, in a Stack of shares that has any at `x` (ADR-0901).
        string? ShareOf(ChartValue own) => stack?.Shares?.WholeAt(x) is { } whole ? Shares.Write(own.ToDouble() / whole) : null;

        // A thinned pixel names its range, never one point as if it were the only one (ADR-0254).
        var thinned = piece.Thinned.FirstOrDefault(t => t.From <= x && x <= t.To);
        if (thinned is not null && s.Sampler is null)
        {
            var held = s.Points.Where(q => q.X >= thinned.From && q.X <= thinned.To && q.Y is not null).Select(q => q.Y!.Value).ToList();
            if (held.Count > 1)
            {
                var lo = held.MinBy(v => v.ToDouble());
                var hi = held.MaxBy(v => v.ToDouble());
                var height = s.Kind == SeriesKind.AmountPerPeriod ? null : BackToBack.Reach(s, Mid(lo, hi));
                return Make($"{s.Write(lo)} – {s.Write(hi)}", $"{held.Count} points, {axis.WriteSpan(thinned.From, thinned.To)}", height is { } h ? Stands(h) : null);
            }
        }

        if (s.Sampler is { } f)
        {
            if (x < f.From || x > f.To)
                return Make(null, "outside its range", null);
            var v = f.ValueAt(x);
            return v is { } value ? Make(s.Write(value), Method(s, x), Y(value.ToDouble())) : Make(null, "missing", null);
        }

        var points = s.Points;
        if (s.Kind == SeriesKind.Amount)
        {
            if (!points.Any(q => q.X == x)) return Make(null, "no amount here", null);
            var own = points.First(q => q.X == x).Y;
            var against = s.BackToBack && own?.ToDouble() < 0 ? "below zero, not drawn" : Targets.Against(s, x, own);
            if (own is not { } amount) return Make(null, Join("missing", against), null);
            return Make(s.Write(amount), Join(Join(ShareOf(amount), against), Forecasts.At(s, x)?.Meaning), piece.Bars.Where(b => b.From <= x && x <= b.To).Select(b => (double?)b.EndY).FirstOrDefault());
        }
        if (s.Kind == SeriesKind.Change)
        {
            if (StepAt(s, x) is not { } step) return Make(null, "no change here", null);
            return Make(step.Value is { } value ? s.Write(value) : null, Join(StepNote(s, axis, step), Forecasts.At(s, x)?.Meaning),
                piece.Bars.Where(b => b.From == x).Select(b => (double?)b.EndY).FirstOrDefault());
        }
        if (s.Kind == SeriesKind.Distribution)
        {
            if (s.Distribution!.Boxes.FirstOrDefault(b => b.X == x) is not { } box) return Make(null, "no box here", null);
            return box is { Whole: true, Median: { } median } ? Make(s.Write(median), BoxNote(s, box), Y(median.ToDouble())) : Make(null, "missing", null);
        }
        if (s.Kind == SeriesKind.Span)
        {
            if (s.Spans!.FirstOrDefault(b => b.X == x) is not { } span) return Make(null, "no span here", null);
            if (Spans.Of(s).Find(b => b.X == x) is not { } drawn) return Make(null, "missing", null);
            var (says, beside) = SpanSays(s, span);
            return Make(says, beside, Y(drawn.To ?? drawn.From!.Value));
        }
        if (s.Kind == SeriesKind.Level)
        {
            var i = Held.At(s, x);
            if (i < 0) return Make(null, "no point here", null);
            if (points[i].Y is not { } value) return Make(null, "missing", null);
            // Between two of its points a held Level has another position's value, and says which (ADR-0944).
            var since = points[i].X == x ? null : $"{(s.Held == StepSide.Preceding ? "held until" : "held since")} {axis.Write(points[i].X)}";
            return Make(s.Write(value), Join(Join(Join(Join(ShareOf(value), Method(s, x)), since), Forecasts.At(s, points[i].X)?.Meaning), Bounds(s, x)), Stands(value.ToDouble()));
        }

        // A step names its interval (ADR-0253): the point whose value holds at x, and the interval it holds over.
        var (index, from, to) = Interval(points, x, s.Step);
        if (index < 0) return Make(null, "no interval here", null);
        var held1 = points[index].Y;
        if (held1 is not { } v1) return Make(null, "missing", null);
        var interval = from == to ? $"at {axis.Write(from)}" : $"{axis.Write(from)} – {axis.Write(to)}";
        var note = Join(Join(interval, Method(s, x)), Forecasts.At(s, points[index].X)?.Meaning);
        if (s.Kind != SeriesKind.AmountPerPeriod || from == to) return Make(s.Write(v1), note, Y(v1.ToDouble()));
        // The height is the amount a year, so it is said beside the amount (ADR-0253).
        var yearly = v1.ToDouble() / axis.Years(from, to);
        // A Consumer's format is handed the type its own amounts have.
        var written = s.Format is null && s.FormatCode is null && vertical is { } scale ? TickWriting.Computed(yearly, scale.Max - scale.Min)
            : s.Write(v1.IsDecimal && Math.Abs(yearly) < 1e28 ? ChartValue.Of(DecimalReading.Of(yearly)) : ChartValue.Of(yearly));
        return Make(s.Write(v1), Join($"{written} a year", note), Y(yearly));
    }

    // What a Span says (ADR-0908): a range from where to where it runs, and a pair its second value and beside it the first and how far it is from it.
    private static (string Value, string? Note) SpanSays(ChartSeries s, ChartSpan span)
    {
        string Written(ChartValue? v) => v is { } held ? s.Write(held) : "missing";
        if (s.Ends is not { } ends) return ($"{Written(span.From)} – {Written(span.To)}", null);
        var difference = span.Difference is { } by ? $", difference {s.Write(by)}" : "";
        return (Written(span.To), $"{ends.To}; {ends.From} {Written(span.From)}{difference}");
    }

    // What a box says beside its median (ADR-0907); its mean is in the table.
    private static string BoxNote(ChartSeries s, DistributionBox box)
    {
        string Between(ChartValue from, ChartValue to) => $"{s.Write(from)} – {s.Write(to)}";
        var says = new List<string> { "median", $"box {Between(box.LowerQuartile!.Value, box.UpperQuartile!.Value)}", $"whiskers {Between(box.Low!.Value, box.High!.Value)}" };
        if (box.Beyond.Count > 0)
        {
            var (lowest, highest) = (box.Beyond.MinBy(v => v.ToDouble()), box.Beyond.MaxBy(v => v.ToDouble()));
            says.Add($"{Grouped(box.Beyond.Count)} beyond ({(lowest.ToDouble() == highest.ToDouble() ? s.Write(lowest) : Between(lowest, highest))})");
        }
        if (box.Count is { } count)
            says.Add($"of {(count == 1 ? "1 value" : $"{Grouped(count)} values")}");
        return string.Join(", ", says);
    }

    private static string Grouped(int n) => n.ToString("N0", CultureInfo.InvariantCulture);

    // A candle's four values, its change from the previous candle's close and its volume; a merged
    // candle names its period and how many rows it holds (ADR-0300, ADR-0302). In a volume panel, the
    // volume alone.
    private static ReadingLine Candle(ChartSeries s, SeriesPiece piece, PanelScene panel, ChartScene scene, ChartAxis axis, double x)
    {
        var vertical = panel.Left;
        double? Y(double height) => vertical is { } v ? v.YOf(height, panel.Plot) : null;
        ReadingLine Make(string? value, string? note, double? y) => new(s.Id, piece.Name, piece.Look, value, note, y) { Kind = s.Kind };
        var period = piece.Period;
        // The candles as drawn, over the range shown, so the tooltip reads what the plot draws.
        var candles = PriceRanges.Candles(s, scene.XFrom, scene.XTo, period);
        var i = candles.FindIndex(c => period == CandlePeriod.Row ? c.From == x : PriceRanges.PeriodStart(s, c.From, period) == PriceRanges.PeriodStart(s, x, period));
        if (i < 0)
            return s.Bars.Any(b => b.X == x) ? Make(null, "(no value)", null) : Make(null, "no candle here", null);
        var c = candles[i];
        string W(double v) => s.Write(ChartValue.Of(v));
        string? Volume() => c.Volume is { } vol ? $"Vol {s.Write(ChartValue.Of(vol))}" : null;
        var span = c.Rows > 1 || period != CandlePeriod.Row ? $"{axis.Write(c.From)} – {axis.Write(c.To)}, {c.Rows} rows" : null;
        if (panel.VolumeOf is not null)
            return Make(Volume() ?? "(no value)", span, c.Volume is { } v0 ? Y(v0) : null);
        if (s.InBoxes is { } boxes && c.Open is { } start)
            return Make(RunText(boxes, start, c.Close, W), null, Y(c.Close));
        var values = c.Open is { } o ? $"O {W(o)} H {W(c.High)} L {W(c.Low)} C {W(c.Close)}" : $"H {W(c.High)} L {W(c.Low)} C {W(c.Close)}";
        // The change from the last close before this candle, shown or not.
        var hasOpen = PriceRanges.HasOpen(s);
        var previous = s.Bars.Where(b => b.X < c.From && PriceRanges.Whole(b, hasOpen)).Select(b => (double?)b.Close!.Value.ToDouble()).LastOrDefault();
        var change = previous is not { } p0 ? "Chg —" : $"Chg {(c.Close - p0 >= 0 ? "+" : "")}{W(c.Close - p0)}{PriceRanges.Percent(c.Close - p0, p0)}";
        return Make(values, Join(Join(span, c.Unchanged ? "unchanged" : null), Join(change, Volume())), Y(c.Close));
    }

    // A run of boxes (ADR-0943): how many, which way, and from where to where.
    private static string RunText(PriceBoxes boxes, double open, double close, Func<double, string> w)
    {
        var (count, rising) = (Boxes.In(boxes.Size, open, close), close > open);
        var what = boxes.As == BoxShape.Bricks ? $"{Grouped(count)} {(count == 1 ? "brick" : "bricks")} {(rising ? "up" : "down")}" : $"{Grouped(count + 1)} {(rising ? "X up" : "O down")}";
        return $"{what}, {w(open)} to {w(close)}";
    }

    private static string? Bounds(ChartSeries s, double x)
    {
        if (s.Interval is not { } iv) return null;
        var found = iv.Bounds.Where(b => b.X == x).ToList();
        return found is [var b] && b.Lower is { } lo && b.Upper is { } hi ? $"[{s.Write(lo)}, {s.Write(hi)}] {iv.Meaning}" : "(no interval)";
    }

    // An Observation's bounds at its row, with their meaning (ADR-0304).
    private static string? ObservedBounds(SeriesInterval? iv, int point, Func<ChartValue, string> write, string which) =>
        iv is null ? null
        : iv.Bounds[point] is { Lower: { } lo, Upper: { } hi } ? $"{which}[{write(lo)}, {write(hi)}] {iv.Meaning}" : $"{which}(no interval)";

    private static string? Join(string? a, string? b) => a is null ? b : b is null ? a : $"{a}, {b}";

    private static double Mid(ChartValue lo, ChartValue hi) => (lo.ToDouble() + hi.ToDouble()) / 2;

    // Preceding: a point's value holds over (previous, point]; Following: over [point, next). At an
    // edge with no interval, the point's own value at its own position.
    private static (int Index, double From, double To) Interval(IReadOnlyList<ChartPoint> points, double x, StepSide side)
    {
        for (var i = 0; i < points.Count; i++)
        {
            if (side == StepSide.Preceding && i > 0 && points[i - 1].X < x && x <= points[i].X) return (i, points[i - 1].X, points[i].X);
            if (side == StepSide.Following && i < points.Count - 1 && points[i].X <= x && x < points[i + 1].X) return (i, points[i].X, points[i + 1].X);
        }
        if (points.Count > 0 && side == StepSide.Preceding && points[0].X == x) return (0, x, x);
        if (points.Count > 0 && side == StepSide.Following && points[^1].X == x) return (points.Count - 1, x, x);
        return (-1, 0, 0);
    }

    // An interpolated value says so (ADR-0257), with its Segment's method where one covers it.
    private static string? Method(ChartSeries s, double x)
    {
        var g = s.Segments.FirstOrDefault(g => g.From <= x && x < g.To) ?? s.Segments.LastOrDefault(g => g.To == x);
        if (g is not null) return g.Extrapolated ? $"{g.Method}, extrapolated" : s.Interpolated ? $"interpolated, {g.Method}" : g.Method;
        return s.Interpolated ? "interpolated" : null;
    }
}
