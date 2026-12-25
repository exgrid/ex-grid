using System.Globalization;
using System.Text.Json;

namespace ExChart.Engine;

/// <summary>
/// A Chart Spec that cannot be drawn (ADR-0320): its message names the path in the spec and the reason,
/// in one sentence a host returns to the AI that wrote it, so the AI can correct the spec.
/// </summary>
public sealed class ChartSpecRefusedException : Exception
{
    /// <summary>A refusal at <paramref name="path"/>, said by <paramref name="message"/>.</summary>
    public ChartSpecRefusedException(string path, string message) : base(message) => Path = path;

    /// <summary>Where in the spec it was refused, such as <c>series[1].kind</c>; empty for the spec as a whole.</summary>
    public string Path { get; }
}

/// <summary>A Chart Spec read: its title, and the Chart Definition or the 3D surface it describes.</summary>
public sealed record ChartSpecReading
{
    private readonly ChartDefinition? _definition;

    /// <summary>A spec of series, read.</summary>
    /// <param name="title">The chart's title, or empty when the spec gives none.</param>
    /// <param name="definition">The chart, its points read from the tables the spec names.</param>
    public ChartSpecReading(string title, ChartDefinition definition)
    {
        ArgumentNullException.ThrowIfNull(definition);
        Title = title;
        _definition = definition;
    }

    /// <summary>A spec of a 3D surface, read (ADR-0274).</summary>
    /// <param name="title">The surface's title, or empty when the spec gives none.</param>
    /// <param name="surface">The surface, its points read from the tables the spec names.</param>
    public ChartSpecReading(string title, SurfaceDefinition surface)
    {
        ArgumentNullException.ThrowIfNull(surface);
        Title = title;
        Surface = surface;
    }

    /// <summary>The chart's title, or empty when the spec gives none.</summary>
    public string Title { get; }

    /// <summary>The chart of series, its points read from the tables the spec names.</summary>
    /// <exception cref="InvalidOperationException">The spec is of a 3D surface, which <see cref="Surface"/> holds: a chart of series read from it would be no chart at all (spine rule 1).</exception>
    public ChartDefinition Definition => _definition
        ?? throw new InvalidOperationException("This Chart Spec is of a 3D surface: draw its Surface with ExSurface; it has no chart of series.");

    /// <summary>The 3D surface a spec of one describes (ADR-0274), drawn by <c>ExSurface</c>; null for a spec of series.</summary>
    public SurfaceDefinition? Surface { get; }

    /// <summary>
    /// What reading the spec against its tables found to say (ADR-0812): a value a <c>forecast</c> names that no row holds.
    /// The chart's Notes say each too, after the spec's own.
    /// </summary>
    public IReadOnlyList<string> Remarks { get; init; } = [];

    /// <summary>
    /// The names of the positions opened to come to this chart, outermost first (ADR-0937), as <see cref="ChartSpec.Read(string, Func{string, IChartData?}, IReadOnlyList{string})"/>
    /// was handed them: what the chart takes as its <c>Opened</c>.
    /// </summary>
    public IReadOnlyList<string> Opened { get; init; } = [];

    /// <summary>The columns its positions still open into, in order (ADR-0937): those of the axis' <c>drill</c> below the one it stands by; none where they open no further.</summary>
    public IReadOnlyList<string> OpensInto { get; init; } = [];

    /// <summary>
    /// Every row under <see cref="Opened"/> (ADR-0937), by the table it is in, those of the bars the axis' <c>order</c> leaves out among them: what a page beside
    /// the chart is narrowed to. None where nothing was opened.
    /// </summary>
    public IReadOnlyList<ChartPointRows> RowsOpened { get; init; } = [];

    /// <summary>
    /// The Chart Period the chart opens at, the axis' <c>shows</c> (ADR-0939); null for the whole. It is what a reader is shown first and not what the data are,
    /// so the definition does not say it: a page hands it on as the range the chart starts with, <c>ChartRange.Last(reading.Shows)</c>.
    /// </summary>
    public ChartPeriod? Shows { get; init; }

    /// <summary>
    /// The period the chart opens at, the buttons over it (ADR-0939) and the Navigator under it (ADR-0934), said to whoever wrote the spec: the days the period
    /// comes to, and which buttons the data are too short for. None where the axis says none of them.
    /// </summary>
    /// <param name="cut">Whether it was read over a part of the data, which cannot say either.</param>
    public IReadOnlyList<string> PeriodsInWords(bool cut = false)
    {
        if (_definition is not { Axis: var axis } definition) return [];
        var said = new List<string>();
        if (Shows is { } shows)
            said.Add(cut ? $"It opens at \"{shows}\"."
                : shows.In(definition) is { } stretch
                    ? $"It opens at \"{shows}\", {Moments.Text(stretch.From, axis.Clock)} to {Moments.Text(stretch.To, axis.Clock)}; what is said here is of the whole."
                    : $"It opens at \"{shows}\", which leaves nothing out.");
        if (axis.Periods.Count > 0)
        {
            said.Add($"It has buttons for {Quoted(axis.Periods)}.");
            if (!cut && axis.Periods.Where(p => p != ChartPeriod.All && p.In(definition) is null).ToList() is { Count: > 0 } idle)
                said.Add($"The data are too short for {Quoted(idle)}, which cannot be pressed.");
        }
        if (axis.Navigator)
            said.Add("A navigator under it draws the whole and frames what is shown.");
        if (axis.Crosshair)
            said.Add("Its axes say the value and the position under the pointer.");
        foreach (var b in definition.AxisBreaks)
        {
            var where = $"{(b.Axis == AxisSide.Right ? "right" : "left")} axis{(b.Panel.Length == 0 ? "" : $" of the panel \"{b.Panel}\"")}";
            said.Add(b is { From: { } from, To: { } to }
                ? $"Its {where} leaves out {from.ToDouble().ToString("R", CultureInfo.InvariantCulture)} to {to.ToDouble().ToString("R", CultureInfo.InvariantCulture)}, unless a value stands there, and the chart says so."
                : $"Its {where} leaves out the widest stretch with nothing in it, where the rest could not be read beside it, and the chart says which.");
        }
        return said;

        static string Quoted(IEnumerable<ChartPeriod> periods) => string.Join(", ", periods.Select(p => $"\"{p}\""));
    }

    // What answers RowsAt: the reader's own, over the tables it read.
    internal Func<string, double, object?, ChartPointRows>? Rows { get; init; }

    /// <summary>
    /// The rows a point of this chart, one the user selected, was read from (ADR-0936), and the table they are in: the row at its position, those its bin counts,
    /// its box is worked out from or its axis' <c>drill</c> adds up, or every row of the walk its last bar adds up. None for a 0 the spec reads where there is no row, and where the
    /// chart has no such point.
    /// </summary>
    /// <param name="seriesId">The series' identity, as the definition gives it.</param>
    /// <param name="position">The point's position, in the axis' own values.</param>
    /// <param name="row">The point's Row Key, where it gives one (ADR-0290), by which it is then known; null otherwise.</param>
    /// <exception cref="ArgumentException">The chart has no series <paramref name="seriesId"/>.</exception>
    /// <exception cref="InvalidOperationException">The spec is of a 3D surface, whose points are not selected, or the reading was made with no tables.</exception>
    public ChartPointRows RowsAt(string seriesId, double position, object? row = null)
    {
        ArgumentNullException.ThrowIfNull(seriesId);
        return Rows is { } rows ? rows(seriesId, position, row) : throw new InvalidOperationException(Surface is null
            ? "This reading was made with no tables, so it cannot say which rows a point was read from."
            : "This Chart Spec is of a 3D surface, whose points are not selected.");
    }

    /// <summary>
    /// This chart, read from a part of the rows <paramref name="whole"/> was read from, with each series looking as it does there
    /// (ADR-0936): a desk narrowed to alone keeps its colour, and does not take the first one's.
    /// </summary>
    /// <exception cref="InvalidOperationException">Either spec is of a 3D surface.</exception>
    public ChartSpecReading WithLooksOf(ChartSpecReading whole)
    {
        ArgumentNullException.ThrowIfNull(whole);
        IReadOnlyList<AppearanceKeys> first = [.. whole.Definition.Series.Select(s => s.EffectiveKeys)];
        return With(Definition with { FirstKeys = first, Whole = Definition.Whole is { } all ? all with { FirstKeys = first } : null });
    }

    // This chart, read from its sources over a range, with `whole`, read from them over everything, as what it is a part of (ADR-0934).
    internal ChartSpecReading AsPartOf(ChartSpecReading whole) => With(Definition with { Whole = whole.Definition });

    private ChartSpecReading With(ChartDefinition definition) =>
        new(Title, definition) { Remarks = Remarks, Opened = Opened, OpensInto = OpensInto, RowsOpened = RowsOpened, Shows = Shows, Rows = Rows };

    // Printed from what it holds: the generated one would read Definition, which throws for a surface.
    private bool PrintMembers(System.Text.StringBuilder builder)
    {
        builder.Append("Title = ").Append(Title).Append(", ");
        if (Surface is { } surface) builder.Append("Surface = ").Append(surface);
        else builder.Append("Definition = ").Append(_definition);
        return true;
    }
}

/// <summary>The rows a point of a Chart Spec's chart was read from (ADR-0936).</summary>
/// <param name="Data">The Data Handle of the table they are in.</param>
/// <param name="Table">The table, as the spec was read from it.</param>
/// <param name="Rows">Their positions in it, in its order: none for a 0 the spec reads where there is no row (ADR-0905).</param>
public sealed record ChartPointRows(string Data, IChartData Table, IReadOnlyList<int> Rows);

/// <summary>The tool an AI calls with a Chart Spec, as a host hands it to a model (ADR-0320).</summary>
/// <param name="Name">The tool's name.</param>
/// <param name="Description">What it does, for the model.</param>
/// <param name="InputSchema">The JSON Schema of the Chart Spec.</param>
public sealed record ChartSpecTool(string Name, string Description, string InputSchema);

/// <summary>What the tool answers the AI.</summary>
/// <param name="Accepted">Whether the chart can be drawn.</param>
/// <param name="Text">The refusal, or the chart said in words.</param>
/// <param name="Reading">The spec read, when it was accepted.</param>
public sealed record ChartSpecAnswer(bool Accepted, string Text, ChartSpecReading? Reading);

/// <summary>
/// The Chart Spec (ADR-0320): a chart said in JSON, as an AI writes it. It names Data Handles and their
/// columns and holds none of their values; a limit, a target or what happened may be written in it, which the chart then says
/// (ADR-0814, ADR-0815); each series says its Series Kind; what cannot be drawn is refused with the path and the reason.
/// </summary>
public static class ChartSpec
{
    /// <summary>The version of the Chart Spec this reader reads.</summary>
    public const int Version = 1;

    internal static readonly string[] RootKeys = ["version", "title", "axis", "series", "referenceLines", "axisBreaks", "eventMarks", "stackLabels", "round", "heatMap", "matrix", "parts", "flows", "stages", "nodes", "directed", "across", "surface", "notes"];
    internal static readonly string[] HeatMapKeys = ["centre", "title"];
    internal static readonly string[] SurfaceKeys =
        ["data", "x", "y", "z", "xTitle", "yTitle", "zTitle", "xScale", "yScale", "zScale", "centre", "flat", "contours", "method", "interpolated", "key", "triangles",
         "xFormat", "yFormat", "zFormat"];
    internal static readonly string[] TriangleKeys = ["data", "a", "b", "c"];
    internal static readonly string[] AxisKeys = ["values", "title", "scale", "packed", "down", "format", "groups", "bins", "order", "drill", "periods", "shows", "navigator", "crosshair", "grouped"];
    internal static readonly string[] BinKeys = ["width", "count"];
    internal static readonly string[] OrderKeys = ["by", "first", "most"];
    internal static readonly string[] SeriesKeys =
        ["id", "name", "kind", "data", "x", "y", "open", "high", "low", "close", "volume", "mergeTo", "label", "panel", "stack", "share", "total", "sum", "axis", "fromZero", "step", "held", "colour", "size", "key", "edges", "tooltip", "interval", "xInterval", "format",
         "split", "line", "marker", "colourAs", "forecast", "pointLabels", "cumulative", "indicators", "form", "depth", "noRow", "whiskers", "outline", "dots", "from", "to", "ends", "target", "columns", "levels", "mirrored", "under", "detail", "text"];

    // What is said of a chart of Profiles, of its axis and of its series, which stand on scales of their own and at no positions (ADR-0949).
    internal static readonly string[] ProfileRootKeys = ["version", "title", "axis", "series", "matrix", "notes"];
    internal static readonly string[] ProfileAxisKeys = ["values", "title"];
    internal static readonly string[] ProfileSeriesKeys = ["id", "name", "kind", "data", "columns", "split", "label", "key", "colour", "line", "marker", "colourAs"];
    internal static readonly string[] ProfileColumnKeys = ["column", "title", "format", "reversed", "names"];

    // What is said of a chart of Parts and of its series, whose places are a tree of names (ADR-0950).
    internal static readonly string[] PartRootKeys = ["version", "title", "axis", "series", "parts", "notes"];
    internal static readonly string[] PartSeriesKeys = ["id", "name", "kind", "data", "levels", "y", "colour", "key", "format"];
    internal static readonly string[] LevelKeys = ["column", "title"];
    internal static readonly string[] PartColourKeys = ["column", "scale", "centre", "title", "adds"];

    // What is said of a chart of Flows and of its series, whose names stand in columns (ADR-0951).
    internal static readonly string[] FlowRootKeys = ["version", "title", "axis", "series", "flows", "notes"];
    internal static readonly string[] FlowSeriesKeys = ["id", "name", "kind", "data", "from", "to", "levels", "y", "split", "key", "format"];

    // What is said of a chart of Stages, of its axis and of its series, whose bars stand on no axis of values (ADR-0952).
    internal static readonly string[] StageRootKeys = ["version", "title", "axis", "series", "stages", "notes"];
    internal static readonly string[] StageAxisKeys = ["values", "title", "down"];
    internal static readonly string[] StageSeriesKeys = ["id", "name", "kind", "data", "x", "y", "split", "colourAs", "key", "format"];

    // What is said of a chart of Nodes that Edges join, and of its series, which stand where the chart puts them (ADR-0954).
    internal static readonly string[] NodeRootKeys = ["version", "title", "axis", "series", "nodes", "directed", "across", "notes"];
    internal static readonly string[] NodeSeriesKeys = ["id", "name", "kind", "data", "x", "detail", "y", "under", "edges", "from", "to", "text", "split", "key", "format"];
    internal static readonly string[] FormKeys = ["kind", "box", "reversal", "read"];
    internal static readonly string[] DepthKeys = ["of", "within", "where"];
    internal static readonly string[] IndicatorKeys = ["kind", "periods", "width", "fast", "slow", "signal", "smoothed", "restarts"];
    internal static readonly string[] TargetKeys = ["name", "column", "data", "x", "values"];
    internal static readonly string[] TargetValueKeys = ["at", "value"];
    internal static readonly string[] EndKeys = ["column", "values"];
    internal static readonly string[] ForecastKeys = ["column", "values", "meaning"];
    internal static readonly string[] PointLabelKeys = ["at", "text"];
    private static readonly Dictionary<string, LabelAt> LabelAts = new()
    {
        ["first"] = LabelAt.First,
        ["last"] = LabelAt.Last,
        ["highest"] = LabelAt.Highest,
        ["lowest"] = LabelAt.Lowest,
        ["all"] = LabelAt.All,
    };
    private static readonly Dictionary<string, LabelText> LabelTexts = new() { ["series"] = LabelText.Series, ["name"] = LabelText.Name, ["value"] = LabelText.Value };
    internal static readonly string[] AxisBreakKeys = ["axis", "panel", "from", "to"];
    internal static readonly string[] ReferenceLineKeys = ["name", "at", "from", "to", "axis", "panel", "tone", "reach"];
    internal static readonly string[] LineEnds = ["at", "from", "to"];
    internal static readonly string[] EventRowKeys = ["data", "x", "label", "text", "where", "series", "tone"];
    internal static readonly string[] EventKeys = ["at", "name", "text", "series", "tone"];
    internal static readonly string[] CellKeys = ["data", "column", "where"];
    internal static readonly string[] WhereKeys = ["column", "equals"];
    internal static readonly string[] EdgeKeys = ["data", "from", "to"];
    internal static readonly string[] NodeEdgeKeys = [.. EdgeKeys, "text"];
    internal static readonly string[] ColourKeys = ["column", "scale", "centre", "title"];
    internal static readonly string[] SizeKeys = ["column", "title"];
    internal static readonly string[] IntervalKeys = ["lower", "upper", "meaning", "style"];
    private static readonly Dictionary<string, CandlePeriod> CandlePeriods =
        PriceRanges.Periods.Where(p => p != CandlePeriod.Row).ToDictionary(p => JsonNamingPolicy.CamelCase.ConvertName(p.ToString()));
    private static readonly string[] PriceColumns = ["open", "high", "low", "close", "volume"];

    private static readonly Dictionary<string, SeriesKind> Kinds = new(StringComparer.Ordinal)
    {
        ["level"] = SeriesKind.Level,
        ["rateOverInterval"] = SeriesKind.RateOverInterval,
        ["amountPerPeriod"] = SeriesKind.AmountPerPeriod,
        ["amount"] = SeriesKind.Amount,
        ["change"] = SeriesKind.Change,
        ["observation"] = SeriesKind.Observation,
        ["priceRange"] = SeriesKind.PriceRange,
        ["distribution"] = SeriesKind.Distribution,
        ["span"] = SeriesKind.Span,
        ["profile"] = SeriesKind.Profile,
        ["part"] = SeriesKind.Part,
        ["flow"] = SeriesKind.Flow,
        ["stage"] = SeriesKind.Stage,
        ["node"] = SeriesKind.Node,
    };

    internal static IEnumerable<string> KindNames => Kinds.Keys;

    /// <summary>The tool an AI calls to draw a chart: its name, what it does, and the JSON Schema of its input.</summary>
    public static ChartSpecTool Tool { get; } = new("draw_chart",
        "Draws a chart of data a capability already made. Name each table by the Data Handle the capability returned, and its columns; "
        + "never copy its values into the spec. Every series says its kind: level (a quantity at an instant), rateOverInterval "
        + "(a rate constant over an interval), amountPerPeriod (a total over its interval), amount (a quantity that "
        + "belongs whole to one position, such as a desk's P&L: a bar from zero, one row a position, or the sum of the rows under it with the axis' drill; on an axis with bins, how many rows each bin holds, a histogram; the largest few with the axis' order, and a Pareto chart with its cumulative as well; two quantities back to back with one of them mirrored), change (what a position "
        + "adds to the ones before it, such as what a risk factor added to a book's value: a bar from where they had come to, "
        + "a waterfall, its totals marked in a column or added up by the chart), observation (one thing "
        + "measured on two quantities, never joined), profile (one thing measured on several, whose columns take the place of x and y: a line across a scale for each), "
        + "part (a quantity that adds up, with the names of what it is in, which levels take the place of x: a treemap or a sunburst, for which of many parts make up a whole), "
        + "flow (a quantity that goes from one name to another and adds up, which from and to, or levels, take the place of x: a Sankey diagram, for where a total comes from and where it goes, or a chord diagram, for flows both ways), "
        + "stage (how much of something got as far as each step it goes through, such as requests quoted, traded and settled, a row a step: a funnel or a pyramid, for how many get through and where they are lost), "
        + "node (a name that others are joined to, which the chart places: under says who is above each, or from and to the two a row joins: an org chart or a network, for who is under whom and what hangs together) "
        + "or priceRange (open, high, low and close); a level or an observation may carry an interval "
        + "read from lower and upper columns, with its meaning. A limit, a target or an average is one of the referenceLines, "
        + "never a series, and what happened on a date is one of the eventMarks. A 3D surface is a spec with a surface in place of axis and series: "
        + "its x, y and z columns on a grid, or a mesh of the nodes' keys and a table of triangles. A spec that cannot be drawn is refused "
        + "with the path and the reason; an accepted one is answered with the chart said in words, to check against what was meant.",
        Schema);

    /// <summary>
    /// Reads <paramref name="json"/> and answers as the tool answers the AI: the refusal, or the chart said
    /// in words (ADR-0275) with how many pixels were thinned and how many points are missing.
    /// </summary>
    /// <param name="json">The Chart Spec.</param>
    /// <param name="tables">The host's lookup from a Data Handle to its table, null for a handle it does not know.</param>
    /// <param name="metrics">The size the chart is said at; by default 800 by 400 CSS pixels.</param>
    public static ChartSpecAnswer Answer(string json, Func<string, IChartData?> tables, ChartMetrics? metrics = null)
    {
        ChartSpecReading reading;
        try
        {
            reading = Read(json, tables);
        }
        catch (ChartSpecRefusedException e)
        {
            return new ChartSpecAnswer(false, e.Message, null);
        }
        // A surface is said as a screen reader hears it (ADR-0275), with why a scale it asked for is not drawn.
        if (reading.Surface is { } surface)
            return new ChartSpecAnswer(true, string.Join(" ",
                new[] { SurfaceMesh.Summary(surface, reading.Title, null) }.Concat(surface.AllNotes.Except(surface.Notes).Where(n => !n.StartsWith("Interpolated by", StringComparison.Ordinal)))
                    .Concat(surface.Flat ? ContourMap.Notes(surface) : [])), reading);
        var size = metrics ?? new ChartMetrics(800, 400);
        ChartScene scene;
        try
        {
            scene = ChartScene.Build(reading.Definition, size);
        }
        catch (ChartRefusedException e)
        {
            return new ChartSpecAnswer(false, e.Message, null);
        }
        var parts = new List<string> { ChartSummary.Of(reading.Definition, scene, ChartView.All, reading.Title) };
        var laidOut = $"Laid out at {size.Width.ToString("R", CultureInfo.InvariantCulture)} by {size.Height.ToString("R", CultureInfo.InvariantCulture)} pixels, where ";
        parts.AddRange(scene.Profiles is not null ? RowsSaid(reading.Definition, scene, laidOut) : scene.Parts is { } tree ? NamesSaid(tree, laidOut) : scene.Flows is { } flows ? NodesSaid(reading.Definition, flows, laidOut) : scene.Stages is { } stages ? ValuesSaid(stages, laidOut) : scene.Nodes is { } nodes ? JoinedSaid(reading.Definition, nodes, laidOut) : PointsSaid(reading.Definition, scene, laidOut));
        // Where a click leads is no part of what is drawn, and is said to be checked all the same (ADR-0937).
        if (reading.OpensInto.Count > 0)
            parts.Add($"A click on a bar opens it into {string.Join(", then ", reading.OpensInto)}.");
        parts.AddRange(reading.PeriodsInWords());
        // The spec's own notes are the AI's words; what the reading found to say is not (ADR-0812).
        parts.AddRange(scene.Notes.Except(reading.Definition.Notes.Except(reading.Remarks)));
        return new ChartSpecAnswer(true, string.Join(" ", parts), reading);
    }

    // How much of the chart one pixel says of several points, and how many points are missing.
    private static IEnumerable<string> PointsSaid(ChartDefinition definition, ChartScene scene, string laidOut)
    {
        var thinned = scene.Panels.SelectMany(p => p.Series).Sum(s => s.Thinned.Count);
        // What is thinned, merged or left out is that size's, and a page may draw the chart at another.
        yield return laidOut
            + (thinned == 0 ? "no pixel holds more than one point."
                : $"{thinned} {(thinned == 1 ? "pixel holds more than one point, and says its range" : "pixels each hold more than one point, and say their range")}.");
        // A pair that has one of its two values is drawn, and the summary counts it; a range needs both (ADR-0908).
        var missing = definition.Series.Sum(s => s.Kind == SeriesKind.Span ? s.Points.Count - Spans.Of(s).Count : s.Points.Count(p => p.Y is null));
        yield return missing == 0 ? "No point is missing." : $"{missing} {(missing == 1 ? "point is" : "points are")} missing, drawn as {(missing == 1 ? "a gap" : "gaps")}.";
    }

    // How many of a chart's Parts have their name written in them (ADR-0950). Its notes say which cannot be drawn, and why.
    private static IEnumerable<string> NamesSaid(PlacedParts parts, string laidOut)
    {
        if (parts.Whole.Undrawn is not null) yield break;
        var drawn = parts.Nodes.Where(n => n.Point is not null).ToList();
        var named = drawn.Count(n => n.Texts.Count > 0);
        yield return $"{laidOut}{(named == drawn.Count ? "every part drawn has its name written in it" : $"{named} of {drawn.Count} parts drawn have their names written in them")}.";
        if (parts.Whole.Lacking == 0) yield return "No value is missing.";
    }

    // How many of the Stages' values are written at their bars (ADR-0952). Its notes say which stages have none, and why.
    private static IEnumerable<string> ValuesSaid(PlacedStages stages, string laidOut)
    {
        var drawn = stages.Stages.Where(s => s.Bar is not null).ToList();
        var written = drawn.Count(s => s.Texts.Any(t => t.Says == StageSays.Value));
        return drawn.Count == 0 ? [] : [$"{laidOut}{(written == drawn.Count ? "every value is written at its bar" : $"{written} of {drawn.Count} values are written at their bars")}."];
    }

    // How many of the Nodes that Edges join have their names written (ADR-0954). Its notes say what else has no room, and which have no value.
    private static IEnumerable<string> JoinedSaid(ChartDefinition definition, PlacedNodes placed, string laidOut)
    {
        var named = placed.Nodes.Count(n => n.Texts.Count > 0);
        var (one, several) = placed.Nodes.Any(n => n.Box is not null) ? ("in its box", "in their boxes") : ("beside its dot", "beside their dots");
        if (placed.Nodes.Count > 0)
            yield return $"{laidOut}{(named == placed.Nodes.Count ? $"every name is written {one}" : $"{named} of {placed.Nodes.Count} names are written {several}")}.";
        if (Nodes.HasValues(definition.Series) && definition.Series.All(s => Nodes.Of(s).All(n => n.Value is not null))) yield return "No value is missing.";
    }

    // How many of the names Flows run between are written beside them (ADR-0951). Its notes say which flows cannot be drawn, and why.
    private static IEnumerable<string> NodesSaid(ChartDefinition definition, PlacedFlows flows, string laidOut)
    {
        var drawn = flows.As == FlowShape.Chord ? "arc" : "bar";
        var named = flows.Nodes.Count(n => n.Texts.Count > 0);
        if (flows.Nodes.Count > 0)
            yield return $"{laidOut}{(named == flows.Nodes.Count ? $"every name is written beside its {drawn}" : $"{named} of {flows.Nodes.Count} names are written beside their {drawn}s")}.";
        if (definition.Series.All(s => Flows.Of(s).All(f => f.Value is not null))) yield return "No value is missing.";
    }

    // How many of a chart of Profiles' lines or dots stand for several rows (ADR-0949). Its notes say which columns lack a value, and how often.
    private static IEnumerable<string> RowsSaid(ChartDefinition definition, ChartScene scene, string laidOut)
    {
        var merged = scene.Marks.Count(m => m.Count > 1);
        var drawn = definition.Profiles?.As == ProfileShape.Matrix ? "dot" : "line";
        yield return laidOut + (merged == 0 ? $"no two rows are one {drawn}." : merged == 1 ? $"one {drawn} stands for several rows." : $"{merged} {drawn}s each stand for several rows.");
        if (definition.Series.All(s => s.Profiles is null || s.Profiles.All(row => row.Values.All(v => v is not null))))
            yield return "No value is missing.";
    }

    /// <summary>
    /// Reads <paramref name="json"/> into a Chart Definition, taking each Data Handle's table from
    /// <paramref name="tables"/>, which returns null for a handle it does not know.
    /// </summary>
    /// <exception cref="ChartSpecRefusedException">The spec cannot be drawn; the message says where and why.</exception>
    public static ChartSpecReading Read(string json, Func<string, IChartData?> tables) => Read(json, tables, []);

    /// <summary>
    /// Reads <paramref name="json"/> as <see cref="Read(string, Func{string, IChartData?})"/> does, into the chart that stands under what the user has opened (ADR-0937).
    /// </summary>
    /// <param name="json">The Chart Spec.</param>
    /// <param name="tables">Each Data Handle's table; null for one it does not know.</param>
    /// <param name="opened">
    /// What the user has opened, outermost first, as the chart's <c>OnOpenedChanged</c> hands it: names of positions, one for each column of the axis' <c>drill</c>
    /// gone into. One no row is under is a chart of nothing.
    /// </param>
    /// <exception cref="ChartSpecRefusedException">The spec cannot be drawn; the message says where and why.</exception>
    /// <exception cref="ArgumentException">More was opened than the spec has columns for.</exception>
    public static ChartSpecReading Read(string json, Func<string, IChartData?> tables, IReadOnlyList<string> opened)
    {
        ArgumentNullException.ThrowIfNull(json);
        ArgumentNullException.ThrowIfNull(tables);
        ArgumentNullException.ThrowIfNull(opened);
        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(json, new JsonDocumentOptions { AllowDuplicateProperties = false });
        }
        catch (JsonException e)
        {
            throw new ChartSpecRefusedException("", $"The Chart Spec is not JSON: {e.Message}");
        }
        using (document)
            return new Reader(tables, opened: [.. opened]).Read(document.RootElement);
    }

    /// <summary>
    /// Reads <paramref name="json"/> through Chart Sources (ADR-0344): each series asks the source of its
    /// Data Handle for its own column, from <paramref name="from"/> to <paramref name="to"/> at
    /// <paramref name="pixels"/> columns, all at once, and is read from the points the source kept.
    /// </summary>
    /// <exception cref="ChartSpecRefusedException">The spec cannot be drawn from Chart Sources, or the
    /// answers for one Data Handle name different versions of its data; the message says where and why.</exception>
    /// <remarks>A chart whose axis has a Navigator (ADR-0934) is read over everything beside its range, as its definition's <see cref="ChartDefinition.Whole"/>.</remarks>
    public static Task<ChartSourceReading> ReadAsync(string json, Func<string, IChartSource?> sources, int pixels,
        double? from = null, double? to = null, CancellationToken cancellationToken = default)
    {
        if (from is { } f && !double.IsFinite(f))
            throw new ArgumentOutOfRangeException(nameof(from), from, "A chart is read through its sources over a range of finite positions.");
        if (to is { } t && !double.IsFinite(t))
            throw new ArgumentOutOfRangeException(nameof(to), to, "A chart is read through its sources over a range of finite positions.");
        return ReadThroughAsync(json, sources, pixels, from, to, null, cancellationToken);
    }

    /// <summary>
    /// Reads <paramref name="json"/> through Chart Sources over the last <paramref name="period"/> of the data (ADR-0939): the whole is asked for first, which
    /// says where the data end, and then again from where the period begins, unless it leaves nothing out. On an axis of numbers it says nothing.
    /// </summary>
    /// <exception cref="ChartSpecRefusedException">The spec cannot be drawn from Chart Sources, or the
    /// answers for one Data Handle name different versions of its data; the message says where and why.</exception>
    /// <exception cref="ArgumentException"><paramref name="period"/> is <see cref="ChartPeriod.All"/>, which is no range.</exception>
    public static Task<ChartSourceReading> ReadAsync(string json, Func<string, IChartSource?> sources, int pixels, ChartPeriod period, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(period);
        if (period == ChartPeriod.All) throw new ArgumentException("Everything there is is read with no range at all.", nameof(period));
        return ReadThroughAsync(json, sources, pixels, null, null, period, cancellationToken);
    }

    private static async Task<ChartSourceReading> ReadThroughAsync(string json, Func<string, IChartSource?> sources, int pixels, double? from, double? to, ChartPeriod? period,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(json);
        ArgumentNullException.ThrowIfNull(sources);
        ArgumentOutOfRangeException.ThrowIfLessThan(pixels, 1);
        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(json, new JsonDocumentOptions { AllowDuplicateProperties = false });
        }
        catch (JsonException e)
        {
            throw new ChartSpecRefusedException("", $"The Chart Spec is not JSON: {e.Message}");
        }
        using (document)
        {
            var (values, asked) = ChartSource.Asked(document.RootElement);
            // Every source is found before any is asked, so a Data Handle no source answers for leaves no question in flight.
            var found = new IChartSource[asked.Count];
            for (var i = 0; i < asked.Count; i++)
                found[i] = sources(asked[i].Data) ?? throw new ChartSpecRefusedException($"series[{i}].data", $"series[{i}].data \"{asked[i].Data}\" is not known: name a Data Handle a capability returned.");
            // A chart whose axis has a Navigator draws everything beside its range (ADR-0934); one that says it wrongly is refused by the reader.
            var navigates = document.RootElement.TryGetProperty("axis", out var axis) && axis.ValueKind == JsonValueKind.Object
                && axis.TryGetProperty("navigator", out var navigator) && navigator.ValueKind == JsonValueKind.True;
            if (from is not null || to is not null)
            {
                if (!navigates) return await Between(from, to).ConfigureAwait(false);
                var both = await Task.WhenAll(Between(from, to), Between(null, null)).ConfigureAwait(false);
                return PartOf(both[0], both[1]);
            }
            var whole = await Between(null, null).ConfigureAwait(false);
            if (period is null || whole.Reading.Surface is not null || period.In(whole.Reading.Definition) is not { } stretch) return whole;
            var last = await Between(stretch.From, null).ConfigureAwait(false);
            return navigates ? PartOf(last, whole) : last;

            // The versions are those of what the plots show: no value is read on the Navigator, which may be a version apart until the next question.
            static ChartSourceReading PartOf(ChartSourceReading part, ChartSourceReading whole) => new(part.Reading.AsPartOf(whole.Reading), part.Versions);

            // The spec read from what its sources answer to one question a series.
            async Task<ChartSourceReading> Between(double? first, double? last)
            {
                var asks = new Task<ChartSourceAnswer>[asked.Count];
                for (var i = 0; i < asked.Count; i++)
                {
                    var (data, x, y) = asked[i];
                    asks[i] = found[i].ThinAsync(new ChartSourceQuery(data, x, y, values, first, last, pixels), cancellationToken).AsTask();
                }
                var answers = await Task.WhenAll(asks).ConfigureAwait(false);
                var versions = new Dictionary<string, long>(StringComparer.Ordinal);
                for (var i = 0; i < asked.Count; i++)
                {
                    if (versions.TryGetValue(asked[i].Data, out var seen) && seen != answers[i].Version)
                        throw new ChartSpecRefusedException($"series[{i}].data", $"series[{i}].data \"{asked[i].Data}\" answered version {answers[i].Version}, and an earlier series of it version {seen}: one chart is never drawn from two moments of its data.");
                    versions[asked[i].Data] = answers[i].Version;
                }
                return new ChartSourceReading(new Reader(_ => null, asked.Count == 0 ? null : answers).Read(document.RootElement), versions);
            }
        }
    }

    private const string Schema = """
        {
          "$schema": "https://json-schema.org/draft/2020-12/schema",
          "title": "Chart Spec",
          "type": "object",
          "additionalProperties": false,
          "required": ["version"],
          "oneOf": [ { "required": ["axis", "series"] }, { "required": ["surface"] } ],
          "properties": {
            "version": { "const": 1, "description": "The version of the Chart Spec." },
            "title": { "type": "string", "description": "The chart's title." },
            "axis": { "$ref": "#/$defs/axis" },
            "series": { "type": "array", "minItems": 1, "items": { "$ref": "#/$defs/series" } },
            "referenceLines": { "type": "array", "items": { "$ref": "#/$defs/referenceLine" }, "description": "What the values are read against: a limit, a target, an average, a quarter. Never a series of equal points." },
            "axisBreaks": { "type": "array", "description": "Leaves out of a vertical axis a stretch no value stands in: [{\"axis\": \"left\"}] where one value is many times the others and they could not be read beside it. The chart finds the stretch, cuts across it and says what is left out. Heights across it do not compare, so not where the point is how much larger the one is.", "items": { "type": "object", "additionalProperties": false, "properties": { "axis": { "enum": ["left", "right"], "description": "By default left. No series may read on the other axis of its panel." }, "panel": { "type": "string", "description": "The panel of the series it is for, if they name one." }, "from": { "type": "number", "description": "Where it starts, with to where it ends: only where the user says so." }, "to": { "type": "number" } } } },
            "eventMarks": { "type": "array", "items": { "$ref": "#/$defs/eventMark" }, "description": "What happened along the axis, named above the chart: a rate cut, a limit raised, two trades booked twice." },
            "stackLabels": { "$ref": "#/$defs/pointLabels", "description": "What each stack comes to, written past its end; its series is the stack's name." },
            "round": { "enum": ["pie", "donut"], "description": "Draws a stack of shares as circles, for the few parts of a whole: every series gives stack and share, split names the column whose values are the slices, and x the column whose values are a circle each, left out for one circle. Bars compare parts better." },
            "heatMap": { "type": "object", "additionalProperties": false, "description": "Reads the chart by colour: each series a row, first at the top, and each value a cell at its x, as P&L by desk and month or a correlation matrix. One series of kind amount or level whose split names the column of the rows. {} runs from low to high in one hue; give centre where the values part at one, as 0 for a P&L or a correlation. pointLabels at all writes the values in the cells.", "properties": { "centre": { "type": "number" }, "title": { "type": "string", "description": "What the colours are; the split series' name where left out." } } },
            "matrix": { "type": "boolean", "description": "true draws profile series as a scatter plot of every two of their columns, and not as lines: for up to some six columns." },
            "parts": { "enum": ["treemap", "sunburst"], "description": "How a part series is drawn: a treemap by default, which has room for hundreds of parts, or a sunburst, whose rings show the levels, for some tens." },
            "flows": { "enum": ["sankey", "chord"], "description": "How a flow series is drawn: a Sankey diagram by default, whose names stand in columns from where the flows begin to where they end, so that none may come back; or a chord diagram, whose names stand around a ring, for flows both ways between some three to twenty names, given by from and to, with the column in from as the split too for a colour each." },
            "stages": { "enum": ["funnel", "pyramid"], "description": "How stage series are drawn: a funnel by default, the first stage at the top, or a pyramid, the first at its foot." },
            "nodes": { "enum": ["tree", "network"], "description": "How a node series is drawn: with under a tree by default, boxes under the one above them, else a network, dots placed so that what is joined stands together. Give tree beside from and to where each name has one above it at the most, such as owners and what they own." },
            "directed": { "type": "boolean", "description": "true where a network's edges run one way, such as from who lends to who borrows: each ends in an arrow." },
            "across": { "type": "boolean", "description": "true runs a tree across the page, from left to right, and false down it; left out, it takes the one with room for its words." },
            "surface": { "$ref": "#/$defs/surface" },
            "notes": { "type": "array", "items": { "type": "string" }, "description": "Lines said under the chart, such as the data's source." }
          },
          "$defs": {
            "surface": {
              "type": "object",
              "additionalProperties": false,
              "required": ["data", "x", "y", "z"],
              "description": "A 3D surface, in place of axis and series: a value at each x and y, on a grid the rows lie on, or on the Consumer's triangles. Nothing is interpolated.",
              "properties": {
                "data": { "type": "string", "description": "The Data Handle of the table of its points, or its nodes." },
                "x": { "type": "string", "description": "The column of each point's x." },
                "y": { "type": "string", "description": "The column of each point's y." },
                "z": { "type": "string", "description": "The column of each point's value; null is a hole." },
                "xTitle": { "type": "string", "description": "What x is; by default its column's name." },
                "yTitle": { "type": "string", "description": "What y is; by default its column's name." },
                "zTitle": { "type": "string", "description": "What the values are; by default their column's name." },
                "xScale": { "enum": ["categories", "proportional", "logarithmic"], "description": "How x values are placed: a grid's evenly by default, a mesh's proportionally." },
                "yScale": { "enum": ["categories", "proportional", "logarithmic"], "description": "How y values are placed." },
                "zScale": { "enum": ["proportional", "logarithmic"], "description": "How the values are placed up." },
                "centre": { "type": "number", "description": "The value the colours diverge from, such as 0 for a P&L; without it they run from the lowest value to the highest." },
                "flat": { "type": "boolean", "description": "True shows it as a contour map first: a line at each round value over bands of colour, x across and y up, where a value is read more exactly than off a turned surface." },
                "contours": { "type": "array", "items": { "type": "number" }, "minItems": 1, "description": "The values the contour lines are drawn at, rising, such as a limit; without it round ones." },
                "method": { "type": "string", "description": "The method the capability interpolated values with, which the chart says; never one the chart applies." },
                "interpolated": { "type": "string", "description": "A grid's column of true where a value was interpolated by the method; without it every value is." },
                "key": { "type": "string", "description": "A mesh's column of node keys, which its triangles name." },
                "triangles": { "$ref": "#/$defs/triangles" },
                "xFormat": { "type": "string", "description": "An Excel format code the x values are written by, such as 0% or mmm yyyy." },
                "yFormat": { "type": "string", "description": "An Excel format code the y values are written by." },
                "zFormat": { "type": "string", "description": "An Excel number format code the values are written by, such as 0.0%." }
              }
            },
            "triangles": {
              "type": "object",
              "additionalProperties": false,
              "required": ["data", "a", "b", "c"],
              "description": "A mesh's triangles, from a table of their own, each naming three nodes by key; each is drawn flat through its corners.",
              "properties": {
                "data": { "type": "string", "description": "The Data Handle of the triangles' table." },
                "a": { "type": "string", "description": "Its column of each triangle's first node." },
                "b": { "type": "string", "description": "Its column of the second." },
                "c": { "type": "string", "description": "Its column of the third." }
              }
            },
            "axis": {
              "type": "object",
              "additionalProperties": false,
              "required": ["values"],
              "properties": {
                "values": { "enum": ["dates", "numbers", "labels"], "description": "What the positions across are; a date may have its time of day." },
                "title": { "type": "string" },
                "scale": { "enum": ["proportional", "categories", "logarithmic"], "description": "How positions are placed; by default labels are categories and the rest proportional." },
                "packed": { "type": "boolean", "description": "A dates axis with a priceRange: one slot a session, the days nobody traded skipped. A form of bricks or columns packs it by itself." },
                "down": { "type": "boolean", "description": "Runs the positions down the left side, each name whole beside its row, so that amounts and changes lie as horizontal bars: for long names, or for more than about ten. Takes amount, change, level, distribution and span series. Stages run down unless this is false." },
                "format": { "type": "string", "description": "An Excel format code the positions are written by: a date code across dates, such as mmm yyyy or hh:mm, or a number code across numbers." },
                "groups": { "type": "array", "minItems": 1, "items": { "type": "string" }, "description": "Columns that say which groups the labels stand in, outermost first, such as [\"Region\"] with x \"Country\": each group's positions stand together, its name said once under them; a change's rows keep their own order. Not x itself. Every series' table holds them, and a position is then named whole as \"Europe / Italy\"." },
                "bins": { "type": "object", "additionalProperties": false, "maxProperties": 1, "description": "Divides an axis of numbers into bins of one width, for how values spread, a histogram: an amount then names x and no y, and is how many of its rows each bin holds. {} takes the width the values ask for, which the answer says.", "properties": { "width": { "type": "number", "exclusiveMinimum": 0 }, "count": { "type": "integer", "minimum": 1, "maximum": 1000, "description": "About how many bins; their width is round." } } },
                "order": { "type": "object", "additionalProperties": false, "description": "Stands the names of a labels axis in the order of a value, for the largest or the smallest few, and beside an amount's cumulative a Pareto chart: {} puts the largest first. Name it instead of sorting or cutting the rows yourself.", "properties": { "by": { "type": "string", "description": "The id of the series whose value it is; needed where there are several." }, "first": { "enum": ["largest", "smallest"] }, "most": { "type": "integer", "minimum": 1, "description": "How many names are kept, from the first; the answer says how many are left out and what they come to." } } },
                "drill": { "type": "array", "minItems": 1, "items": { "type": "string" }, "description": "Columns a click on a bar goes into, in turn, such as [\"desk\", \"trader\"] with x \"region\": the chart opens on x, a click on a region's bar shows its desks, and names above the plot lead back. Each bar is the sum of the rows under it, so hand in the rows and add nothing up yourself. For amounts alone: a rate or a VaR does not add up. Not beside groups, a target, referenceLines or eventMarks." },
                "periods": { "type": "array", "minItems": 1, "items": { "type": "string" }, "description": "Buttons over a chart of dates that show its last stretch, counted back from the end of the data: a number and minute, hour, day, week, month, quarter or year, or \"year to date\", or \"all\", such as [\"1 month\", \"3 months\", \"year to date\", \"all\"]. Hand in all the rows, and cut none yourself." },
                "shows": { "type": "string", "description": "The period the chart opens at, written as in periods, such as \"3 months\"; the whole without it." },
                "navigator": { "type": "boolean", "description": "Draws the whole small under the chart, with a frame round the part shown that the reader drags: for a long series. Hand in all the rows." },
                "crosshair": { "type": "boolean", "description": "Writes on the axes the value and the position under the pointer, with a line across at its height: where levels are compared, as of prices, rates and spreads." },
                "grouped": { "type": "boolean", "description": "On an axis of dates: each tick says its month or its day alone, and the year or the month it is in stands once under them. For a stretch of months or days whose dates in full would crowd or thin out." }
              }
            },
            "series": {
              "type": "object",
              "additionalProperties": false,
              "required": ["id", "name", "kind", "data"],
              "properties": {
                "id": { "type": "string", "description": "Its identity, unique in the chart." },
                "name": { "type": "string", "description": "Its name in the legend and the tooltip." },
                "kind": { "enum": ["level", "rateOverInterval", "amountPerPeriod", "amount", "change", "observation", "priceRange", "distribution", "span", "profile", "part", "flow", "stage", "node"] },
                "data": { "type": "string", "description": "The Data Handle of the table its values are read from." },
                "x": { "type": "string", "description": "The column of its positions across, or of a node's names; left out only beside round, for one circle, and for a node with from and to." },
                "y": { "type": "string", "description": "The column of its values; every kind but priceRange, profile and a span with from and to, and left out for an amount on an axis with bins and for a node without a quantity. A part's is its size and a flow's how wide it is: name a magnitude, and for a part colour by a value of either sign." },
                "columns": {
                  "type": "array",
                  "minItems": 2,
                  "items": {
                    "anyOf": [
                      { "type": "string" },
                      { "type": "object", "additionalProperties": false, "required": ["column"], "properties": { "column": { "type": "string" }, "title": { "type": "string" }, "format": { "type": "string" }, "reversed": { "type": "boolean", "description": "true where less is better: its least value stands at the top." }, "names": { "type": "array", "items": { "type": "string" }, "description": "The order of the names it holds, such as ratings, the first at the foot of its scale." } } }
                    ]
                  },
                  "description": "A profile's columns, in the order their scales stand: each of numbers, or of a few names such as a rating. The axis is then {\"values\": \"labels\"} and says nothing else."
                },
                "levels": {
                  "type": "array",
                  "minItems": 1,
                  "items": {
                    "anyOf": [
                      { "type": "string" },
                      { "type": "object", "additionalProperties": false, "required": ["column"], "properties": { "column": { "type": "string" }, "title": { "type": "string" } } }
                    ]
                  },
                  "description": "The columns that hold what a part is in, outermost first and its own name last, such as [\"asset_class\", \"desk\", \"issuer\"]. Rows that have every name in common are added up into one part. A flow's are two or more, the columns each row runs through, first to last, in place of from and to, such as [\"region\", \"product\", \"desk\"]. A chart of parts or of flows has one series, and its axis is {\"values\": \"labels\"} and says nothing else."
                },
                "open": { "type": "string", "description": "A priceRange's open column, optional." },
                "high": { "type": "string", "description": "A priceRange's high column." },
                "low": { "type": "string", "description": "A priceRange's low column." },
                "close": { "type": "string", "description": "A priceRange's close column." },
                "volume": { "type": "string", "description": "A priceRange's volume column, optional." },
                "mergeTo": { "enum": ["minute", "fiveMinutes", "fifteenMinutes", "halfHour", "hour", "fourHours", "day", "week", "month", "quarter", "year"], "description": "A priceRange's candle period; else the finest that fits the width." },
                "label": { "type": "string", "description": "A column naming each point, for its tooltip." },
                "panel": { "type": "string", "description": "The panel it is drawn in; series naming the same panel share it." },
                "stack": { "type": "string", "description": "The stack of an amount or a level, for quantities that add up: a panel's series naming the same one stand on top of one another, amounts as bars and levels as areas, and their total is said under this name." },
                "share": { "type": "boolean", "description": "Whether a series of a stack is drawn as its share of the stack's total, on an axis from 0% to 100%: give it to every series of the stack. Leave it out where the total matters as well." },
                "mirrored": { "anyOf": [{ "type": "boolean" }, { "type": "array", "items": { "type": "string" }, "minItems": 1 }], "description": "On an amount, whether its bars run the other way from zero, so that a panel's two quantities stand back to back and each keeps its shape, as calls and puts by strike, bids and offers by price, or women and men by age, a population pyramid: true, or beside split a list of its values whose bars do, such as [\"Put\"]. Hand its values in as they are, never below zero for the picture's sake: every value is written as it is. Both sides share one axis of lengths, nothing is totalled between them, and that panel holds amounts alone, with no target and no reference line on its values." },
                "total": { "type": "string", "description": "A change's column of true and false, true where the row is a total the running value stands at, such as an opening or a closing value: y holds that total, and its bar is drawn from zero." },
                "sum": { "type": "string", "description": "On a labels axis, the name of a bar the chart adds after a change's last row for what its rows come to: name one instead of adding the rows up yourself." },
                "cumulative": { "type": "string", "description": "On an amount, the name of a line the chart adds on the other vertical axis, the share of the whole reached at each position, such as \"Cumulative share\": with the axis' order a Pareto chart, and as well over bins or months." },
                "indicators": {
                  "type": "array",
                  "minItems": 1,
                  "description": "On a level, an amount or a priceRange, what the chart computes along it, names and explains in its notes: ask for one here, never work its values out. The averages, bollingerBands and volumeWeightedPrice are drawn over the series, every other in a panel of its own named as it is, such as \"RSI 14\". None has a value before it has rows enough, so hand in the rows before those to be shown, and open the chart on the last of them with axis.shows.",
                  "items": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["kind"],
                    "properties": {
                      "kind": { "enum": ["simpleAverage", "exponentialAverage", "weightedAverage", "triangularAverage", "bollingerBands", "rsi", "macd", "momentum", "rateOfChange", "stochastic", "averageTrueRange", "volumeWeightedPrice", "onBalanceVolume", "accumulationDistribution"], "description": "What is computed. The last five read a priceRange's highs, lows and closes, and the last three its volume." },
                      "periods": { "type": "integer", "minimum": 1, "description": "Over how many rows: an average says it; else 20 for bollingerBands, 14 for rsi, stochastic and averageTrueRange, 10 for momentum and rateOfChange." },
                      "width": { "type": "number", "exclusiveMinimum": 0, "description": "The standard deviations bollingerBands reach on either side, 2 where left out." },
                      "fast": { "type": "integer", "minimum": 2, "description": "macd's faster average, 12 where left out." },
                      "slow": { "type": "integer", "minimum": 2, "description": "macd's slower average, 26 where left out." },
                      "signal": { "type": "integer", "minimum": 1, "description": "The average drawn beside a macd, 9 where left out, or a stochastic, 3." },
                      "smoothed": { "type": "integer", "minimum": 1, "description": "Over how many rows a stochastic is averaged, 3 where left out; 1 for a fast one." },
                      "restarts": { "enum": ["daily", "never"], "description": "When a volumeWeightedPrice begins again: each day where left out, for rows within the day; never for rows of whole days." }
                    }
                  }
                },
                "form": {
                  "type": "object",
                  "additionalProperties": false,
                  "required": ["kind"],
                  "description": "On a priceRange or a level of prices over dates, another form the chart draws it in, made of its rows and explained in its notes: ask for one here, never make it yourself. Bricks and columns stand on a packed axis, one such series a chart, without indicators.",
                  "properties": {
                    "kind": { "enum": ["heikinAshi", "renko", "pointAndFigure"], "description": "heikinAshi: candles averaged with those before, to show a trend, of a priceRange with opens. renko: a brick for each whole box the closes move. pointAndFigure: columns of X for rises and O for falls." },
                    "box": { "type": "number", "exclusiveMinimum": 0, "description": "How much of the price a brick, an X or an O is; left out, a round number chosen from the data, which the answer says." },
                    "reversal": { "type": "integer", "minimum": 2, "maximum": 20, "description": "How many boxes turn a pointAndFigure into a new column, 3 where left out." },
                    "read": { "enum": ["highLow", "close"], "description": "What a pointAndFigure reads; a priceRange's highs and lows where left out." }
                  }
                },
                "depth": {
                  "type": "object",
                  "additionalProperties": false,
                  "required": ["of"],
                  "description": "On a level, the side of an order book its rows are, for a chart of market depth: x is the column of prices, on an axis of numbers, and y of the quantities, in any order, several at one price or none. The chart adds them up from the best price outwards, writes the best prices and the spread in its notes and draws the middle. Give one series for the bids and one for the asks.",
                  "properties": {
                    "of": { "enum": ["bids", "asks"] },
                    "within": { "type": "number", "exclusiveMinimum": 0, "exclusiveMaximum": 1, "description": "How far from the best price a price may lie and be drawn, as a share of it: 0.02 for two percent, the same on both sides. The answer counts the prices left out." },
                    "where": { "$ref": "#/$defs/where", "description": "The rows of this side, where one table holds both." }
                  }
                },
                "noRow": { "enum": ["zero"], "description": "\"zero\" where a part of a stack or of a split that has no row at a position had nothing there, as trades or positions held do: otherwise it is missing, and its stack has no total. Never where a value may be unknown." },
                "whiskers": {
                  "anyOf": [{ "enum": ["extremes"] }, { "type": "array", "items": { "type": "number" }, "minItems": 2, "maxItems": 2 }],
                  "description": "What the whiskers of a distribution's boxes reach: \"extremes\" for the lowest and the highest value, or two percentiles, such as [5, 95]. Left out, the last value within 1.5 times the box's length, and each value past it is a circle."
                },
                "outline": {
                  "anyOf": [{ "type": "boolean" }, {
                    "type": "object",
                    "properties": {
                      "bandwidth": { "type": "number", "exclusiveMinimum": 0, "description": "How far a value counts to either side of itself, in the values' units; left out, each box has its own, by Silverman's rule." },
                      "widths": { "enum": ["each", "shared"], "description": "each, the default: every outline as wide as there is room. shared: one width is one density in all of them." }
                    },
                    "additionalProperties": false
                  }],
                  "description": "true draws a distribution as violins: about each box of ten values or more the outline of how densely its values lie, which shows two peaks where a box shows none."
                },
                "dots": { "type": "boolean", "description": "true draws every value of a distribution as a dot beside those as high: for up to some hundreds of rows a position. With outline too, the outline stands on one side of the box and the dots on the other." },
                "from": { "type": "string", "description": "A span's column of where it begins: the lower value, or the first of two that ends names. A flow's, of the name it comes from. A node's, where a row is an edge, of the one name it joins, or the one above; the axis is then {\"values\": \"labels\"} and says nothing else, as for every node." },
                "to": { "type": "string", "description": "A span's column of where it ends. A flow's, of the name it goes to: where that is another flow's from, the one goes on into the other. A node's, of the other name." },
                "under": { "type": "string", "description": "A node's column of the one above it: its name, or its key where key is given; blank for one at the top." },
                "detail": { "type": "string", "description": "A node's column of a second line under its name, such as a job title." },
                "text": { "type": "string", "description": "The column of what is written beside each edge of a node, such as the share owned, where the rows say the edges in under or in from and to." },
                "ends": {
                  "anyOf": [
                    { "type": "array", "items": { "type": "string" }, "minItems": 2, "maxItems": 2 },
                    { "type": "object", "additionalProperties": false, "required": ["column", "values"], "properties": { "column": { "type": "string" }, "values": { "type": "array", "items": { "type": ["string", "boolean"] }, "minItems": 2, "maxItems": 2 } } }
                  ],
                  "description": "What a span's two values are, for one quantity at two moments, or planned and actual: [\"2025\", \"2026\"] names from and to, which may then go either way. Where one column, y, holds both, a row each: {\"column\": \"year\", \"values\": [\"2025\", \"2026\"]} instead of from and to. Left out, a span is a range from the lower value to the higher."
                },
                "target": {
                  "type": "object",
                  "additionalProperties": false,
                  "required": ["name"],
                  "description": "What each bar of an amount is read against at its own position, such as each desk's limit or budget: a line across the bar, and the answer says where it is passed. Read from column, or written in values where the user said the numbers and no table holds them. One value for every bar is a line of referenceLines instead.",
                  "properties": {
                    "name": { "type": "string", "description": "What it is, such as Limit or Budget." },
                    "column": { "type": "string", "description": "The column it is read from, of the series' own rows or of the table in data." },
                    "data": { "type": "string", "description": "The Data Handle of another table that holds it, a row a position, such as a table of limits by desk." },
                    "x": { "type": "string", "description": "That table's column of the positions; left out, it is named as the series' x." },
                    "values": {
                      "type": "array",
                      "items": { "type": "object", "additionalProperties": false, "required": ["at", "value"], "properties": { "at": { "type": ["string", "number"], "description": "The position: a name on the axis, a date or a number." }, "value": { "type": "number" } } },
                      "description": "Its value at each position the user gave one for, which the chart says was written and not read."
                    }
                  }
                },
                "axis": { "enum": ["left", "right"], "description": "The vertical axis it reads on." },
                "fromZero": { "type": "boolean", "description": "Whether its axis reaches zero; false for a rate or a volatility." },
                "step": { "enum": ["preceding", "following"], "description": "Which interval a step's point stands for." },
                "held": { "enum": ["following", "preceding"], "description": "On a level that changes at once and stays as it is in between, such as a policy rate, a limit or an inventory: following where each row's value holds until the next, preceding where it holds since the one before. It is drawn as stairs. Leave it out for one that was only looked at now and then, such as a price." },
                "colour": { "$ref": "#/$defs/colour" },
                "size": { "$ref": "#/$defs/size" },
                "key": { "type": "string", "description": "An observation's or a node's column of keys, which its edges name; a node without one is known by its name, which no other may share." },
                "edges": { "$ref": "#/$defs/edges" },
                "tooltip": { "type": "array", "items": { "type": "string" }, "description": "An observation's columns its tooltip says beside its values, such as a node's probability; no other column is said." },
                "interval": { "$ref": "#/$defs/interval", "description": "A level's or an observation's vertical interval: a lower and an upper bound a row, read from columns, never computed." },
                "xInterval": { "$ref": "#/$defs/interval", "description": "An observation's horizontal interval, its bounds in the units across." },
                "format": { "type": "string", "description": "An Excel number format code its values and its vertical axis are written by, such as 0.0% for shares held as 0.85; without one they are plain numbers." },
                "split": { "type": "string", "description": "A column whose values each become a series, such as desk in a table of date, desk and pnl: a line or a bar a desk, named and coloured by it, at most 50. Needed wherever rows share an x; not beside edges, colour or size. A flow's gives its bands their colours, such as by the kind of each row; without it they take those of the first of its levels. A node's colours its names, such as by office." },
                "line": { "enum": ["solid", "dashed", "dotted", "dashDotted"], "description": "The line's pattern, such as dashed for a plan; by default solid." },
                "marker": { "enum": ["circle", "square", "diamond", "triangle"], "description": "The markers' shape; by default a circle." },
                "colourAs": { "type": "string", "description": "The id of another series, whose colour this one takes, such as a plan dashed in its actual's colour. Never a colour's name." },
                "forecast": { "$ref": "#/$defs/forecast" },
                "pointLabels": { "$ref": "#/$defs/pointLabels" }
              }
            },
            "interval": {
              "type": "object",
              "additionalProperties": false,
              "required": ["lower", "upper", "meaning"],
              "properties": {
                "lower": { "type": "string", "description": "The column of each row's lower bound." },
                "upper": { "type": "string", "description": "The column of each row's upper bound." },
                "meaning": { "type": "string", "description": "What the bounds are, such as 95% CI, ±1σ or Bid–Ask; said in the legend and the tooltip." },
                "style": { "enum": ["whiskers", "band"], "description": "Whiskers at each point, or a level's band joining neighbours; by default whiskers." }
              }
            },
            "forecast": {
              "type": "object",
              "additionalProperties": false,
              "required": ["column", "values"],
              "description": "The rows of a level, a rateOverInterval, an amountPerPeriod, an amount or a change that are expected and not measured: its line changes its pattern there, its bars are paler, and the chart says so. One series holds both, never two.",
              "properties": {
                "column": { "type": "string", "description": "The column that says which rows they are, such as scenario." },
                "values": {
                  "type": "array",
                  "minItems": 1,
                  "items": { "type": ["string", "boolean"] },
                  "description": "Its values that mark such a row, such as [\"Forecast\"] or [true]."
                },
                "meaning": { "type": "string", "description": "What those rows are, such as Estimate; by default the column's own text, else Forecast." }
              }
            },
            "pointLabels": {
              "type": "object",
              "additionalProperties": false,
              "required": ["at"],
              "description": "Values written on the chart at a series' points or bars, to be read without a pointer: the last and the highest of a line, or all of a dozen points or bars. One that would lie over another is left out, and the chart says so.",
              "properties": {
                "at": {
                  "type": "array",
                  "minItems": 1,
                  "items": { "enum": ["first", "last", "highest", "lowest", "all"] },
                  "description": "The points that carry one, such as [\"last\", \"highest\"]; all where they are few. An observation has no first or last, a priceRange no all."
                },
                "text": {
                  "type": "array",
                  "minItems": 1,
                  "items": { "enum": ["series", "name", "value"] },
                  "description": "What each says, by default its value; name is the point's label column, or its position."
                }
              }
            },
            "referenceLine": {
              "type": "object",
              "additionalProperties": false,
              "required": ["name"],
              "description": "A line at one value, or a band between two or open on one side. The axis reaches it, and the chart writes the value after its name.",
              "properties": {
                "name": { "type": "string", "description": "What it is, without its value: Limit, Target, Quarter 3." },
                "at": {
                  "anyOf": [
                    { "$ref": "#/$defs/lineValue" },
                    {
                      "type": "object",
                      "additionalProperties": false,
                      "minProperties": 1,
                      "maxProperties": 1,
                      "description": "The mean or the median of the level, the amount or the observation of this id.",
                      "properties": { "mean": { "type": "string" }, "median": { "type": "string" } }
                    }
                  ]
                },
                "from": { "$ref": "#/$defs/lineValue", "description": "A band's lower end; left out, it is open there." },
                "to": { "$ref": "#/$defs/lineValue" },
                "axis": { "enum": ["left", "right", "positions"], "description": "By default left; positions for a date, a category or an x." },
                "panel": { "type": "string", "description": "The panel it is drawn in; on positions, every one by default." },
                "tone": { "enum": ["negative", "positive"], "description": "negative for a limit not to pass, positive for a target." },
                "reach": { "type": "boolean", "description": "false to leave the axis where the series put it; a line past its end is said, not drawn." }
              }
            },
            "lineValue": {
              "description": "Read from its column where a table holds it; a number only where none does, such as a limit the user said, which the chart then says was written. On positions a date as \"2026-07-01\" or \"2026-07-01 09:30\", or a category's name.",
              "anyOf": [
                { "type": ["number", "string"] },
                {
                  "type": "object",
                  "additionalProperties": false,
                  "required": ["data", "column"],
                  "properties": {
                    "data": { "type": "string", "description": "The Data Handle of its table." },
                    "column": { "type": "string" },
                    "where": { "$ref": "#/$defs/where", "description": "The rows meant, which hold one value, such as one desk's." }
                  }
                }
              ]
            },
            "eventMark": {
              "description": "The events of a table, one a row, or one the spec writes, which the chart then says was written.",
              "anyOf": [
                {
                  "type": "object",
                  "additionalProperties": false,
                  "required": ["data", "x", "label"],
                  "properties": {
                    "data": { "type": "string", "description": "The Data Handle of the table of events." },
                    "x": { "type": "string", "description": "The column of their dates, categories or positions." },
                    "label": { "type": "string", "description": "The column that says what happened, in a few words." },
                    "text": { "type": "string", "description": "A column with the sentence behind it, read under the pointer." },
                    "where": { "$ref": "#/$defs/where" },
                    "series": { "type": "string", "description": "The id of the series whose points or bars they are about; left out, they are about no figure." },
                    "tone": { "enum": ["negative", "positive"] }
                  }
                },
                {
                  "type": "object",
                  "additionalProperties": false,
                  "required": ["at", "name"],
                  "description": "Only for what no table holds, such as what the user said.",
                  "properties": {
                    "at": { "type": ["number", "string"], "description": "A date as \"2026-07-01\" or \"2026-07-01 09:30\", a category's name, or a number." },
                    "name": { "type": "string", "description": "What happened, in a few words: Rate cut, Limit raised." },
                    "text": { "type": "string", "description": "The sentence behind it, read under the pointer." },
                    "series": { "type": "string", "description": "The id of the series whose point or bar it is about." },
                    "tone": { "enum": ["negative", "positive"] }
                  }
                }
              ]
            },
            "where": {
              "type": "object",
              "additionalProperties": false,
              "required": ["column", "equals"],
              "description": "The rows meant, by what a column holds; every row by default.",
              "properties": {
                "column": { "type": "string" },
                "equals": { "type": ["string", "boolean"], "description": "A number or a date as its text." }
              }
            },
            "edges": {
              "type": "object",
              "additionalProperties": false,
              "required": ["data", "from", "to"],
              "description": "An observation's edges, from a table of its own: each a line between two nodes, which stand where their points do. Or a node's, which the chart places.",
              "properties": {
                "data": { "type": "string", "description": "The Data Handle of the edges' table." },
                "from": { "type": "string", "description": "Its column of the keys edges start at." },
                "to": { "type": "string", "description": "Its column of the keys edges end at." },
                "text": { "type": "string", "description": "Its column of what is written beside each, for a node's edges alone." }
              }
            },
            "colour": {
              "type": "object",
              "additionalProperties": false,
              "required": ["column", "scale"],
              "description": "An observation's, a profile's or a part's colour read from a column, in bands; its colour bar is always drawn. Never a colour value.",
              "properties": {
                "column": { "type": "string", "description": "The column of one value a point." },
                "scale": { "enum": ["sequential", "diverging"], "description": "sequential from the lowest to the highest; diverging from a centre." },
                "centre": { "type": "number", "description": "A diverging scale's value that means nothing, such as 0 for a P&L or 1 for a ratio." },
                "title": { "type": "string", "description": "What the values are; by default the column's name." },
                "adds": { "type": "boolean", "description": "A part's alone: true where the column's values add up as its size does, such as a P&L, and several rows are one part." }
              }
            },
            "size": {
              "type": "object",
              "additionalProperties": false,
              "required": ["column"],
              "description": "An observation's size read from a column, its area in proportion to the value; its key is always drawn.",
              "properties": {
                "column": { "type": "string", "description": "The column of one value a point, never negative." },
                "title": { "type": "string", "description": "What the values are; by default the column's name." }
              }
            }
          }
        }
        """;

    // The most series one split makes (ADR-0811).
    private const int MostSplit = 50;

    // The most values of a column a remark lists (ADR-0812).
    private const int MostHeld = 5;

    // What a split is not said beside, and why (ADR-0811).
    private static readonly (string Key, string Why)[] SplitRefuses =
    [
        ("edges", "an edge joins nodes of one series"),
        ("colour", "each value of the split has a colour of its own"),
        ("size", "each value would be drawn on a size scale of its own"),
    ];

    // The rows of one value of a split: the value as its series is named by it, and the rows in the table's order.
    private sealed record SplitValue(string Value, List<int> Rows);

    // A series as the spec says it, before its split is drawn as a series a value and its look is chosen (ADR-0811). Expected
    // is what each row's value is where it is a forecast (ADR-0812), null where the spec marks none, and Counted what each row holds where the
    // series is a count of its rows in bins (ADR-0903), which has no points until every series is read. Spread is what they hold where they are the
    // values of its boxes. Cumulative is what the line that says how much
    // of the whole is reached is called, where an amount asks for one (ADR-0904), and NoRowIsZero whether the series says that having no row in Handle's table means zero
    // (ADR-0905). Against is what it is read against where that is not in its own rows (ADR-0909), found a place once every series' rows are read. Origin is where its
    // rows are, and what says which point each was read into (ADR-0936).
    private sealed record SeriesRead(ChartSeries Series, List<SplitValue>? Split, string? Line, string? Marker, string? ColourAs, string? Sum,
        double[] Positions, string?[]? Expected, ChartValue?[]? Counted, Spread? Spread, string? Cumulative, bool NoRowIsZero, TargetElsewhere? Against, string Handle, SeriesOrigin Origin)
    {
        // What it asks to have computed along it (ADR-0940).
        public IReadOnlyList<IndicatorAsked> Indicators { get; init; } = [];

        // The values of its split whose bars run the other way from zero (ADR-0955).
        public IReadOnlyList<string> Mirrored { get; init; } = [];

        // The form its price is drawn in where it is not its own rows' (ADR-0943).
        public FormAsked? Form { get; init; }

        // The side of an order book its rows are, which are added up into its points, and those rows (ADR-0944).
        public DepthAsked? Depth { get; init; }

        public IReadOnlyList<DepthRow> Orders { get; init; } = [];
    }

    // A side of an order book as a series asks for it, and which rows are of it: every one where `where` is not said.
    private sealed record DepthAsked(string Path, bool IsBid, double? Within, bool[] Meant);

    // Another form a series asks for of its price, and where the spec does.
    private sealed record FormAsked(string Path, PriceForm.Rule Rule);

    // An indicator a series asks for, where the spec does, and the numbers it says.
    private sealed record IndicatorAsked(string Path, string Kind, IReadOnlyDictionary<string, double> Numbers, bool NeverRestarts);

    // The table a series was read from, and the columns that say which of its points a row was read into: X is null where its rows are the slices of one circle, named
    // by Stack (ADR-0902), and OfRows which end of a Span each row is, null for a row that is neither and so none of the series' (ADR-0908). Where its bars add rows up
    // (ADR-0937), Summed is the table those are in, and which of them each row of Table is.
    private sealed record SeriesOrigin(IChartData Table, string? X, string? Split, string? Key, string? Stack, bool?[]? OfRows, (IChartData Table, List<List<int>> Rows)? Summed);

    // A series' rows added up, a row a bar (ADR-0937): the name in the column the axis stands by, the sum, and a value of its split.
    private sealed class BarsAddedUp(IReadOnlyList<string> columns, string level, string y, string? split, List<(string Name, object? Part, object? Sum)> bars) : IChartData
    {
        public IReadOnlyList<string> Columns => columns;

        public int RowCount => bars.Count;

        public object? Value(string column, int row) => column == level ? bars[row].Name : column == y ? bars[row].Sum : column == split ? bars[row].Part
            : throw new InvalidOperationException($"Internal: a bar that adds rows up was asked for \"{column}\", which it does not hold.");
    }

    // A series' rows added up into Parts or Flows, a row each (ADR-0950, ADR-0951): what says the series each is drawn as.
    private sealed class PiecesAddedUp(IReadOnlyList<string> columns, string? split, List<string> names) : IChartData
    {
        public IReadOnlyList<string> Columns => columns;

        public int RowCount => names.Count;

        public object? Value(string column, int row) => column == split ? names[row]
            : throw new InvalidOperationException($"Internal: a part or a flow that adds rows up was asked for \"{column}\", which it does not hold.");
    }

    // The rows of a series that one of its points was read from: all of them, and those at each position and of each Row Key.
    private sealed record RowsOfPoints(List<int> All, Dictionary<double, List<int>> At, Dictionary<object, List<int>> Keyed);

    // The values of a target that a series' own rows do not hold (ADR-0909), each with the place it was read at, a category's name or a position; and whether the
    // spec writes them.
    private sealed record TargetElsewhere(string Name, List<(object Place, string Said, ChartValue Value)> Values, bool Written);

    // What each row holds, and what the whiskers reach, where the rows at a position are the values of one box (ADR-0907).
    private sealed record Spread(ChartValue?[] Values, Func<IEnumerable<DistributionGroup>, Distribution> Boxes);

    // The order an axis of labels asks for (ADR-0904): by which series, whether the smallest value stands first, and how many names are kept.
    private sealed record AxisOrder(string? By, bool SmallestFirst, int? Most);

    // A column a series of Profiles is read on (ADR-0949): where the spec names it, where a value that cannot be read is refused, and what it says of its scale.
    private sealed record ProfileColumnAsked(string At, string Path, string Column, string Title, string? Format, bool? Reversed, IReadOnlyList<string>? Names);

    // A series of Profiles as the spec says it.
    private sealed record ProfileAsked(string Path, string Id, string Name, string Handle, IChartData Table, List<ProfileColumnAsked> Columns, string? Label, string? Key, string? Split, string? Line, string? Marker,
        PointColour? ColourBy, string? ColourAs);

    // A series of the chart, the path of the spec's series it was read from, and the bar a walk asks to have added up after
    // its last row (ADR-0751); and what the rows hold that it counts in bins (ADR-0903). Own is the series of the spec it is, and Value which value of its split: null
    // for one with no split, and for a line of the whole's shares.
    private sealed record PlacedSeries(ChartSeries Series, string Path, string? Sum, IReadOnlyList<ChartValue?>? Counted, SeriesRead Own, string? Value);

    // A reader through Chart Sources is handed each series' answer, in the series' order (ReadAsync).
    private sealed class Reader(Func<string, IChartData?> tables, IReadOnlyList<ChartSourceAnswer>? answers = null, List<string>? opened = null)
    {
        // The names the user opened, outermost first, and the columns the positions open into, in order (ADR-0937): none where the axis has no drill.
        private readonly List<string> _opened = opened ?? [];
        private List<string> _drill = [];

        // Every row under what was opened, once for each table and column across that a series reads, in the order first read.
        private readonly OrderedDictionary<(string Handle, string X), ChartPointRows> _rowsOpened = [];

        private int _series;

        // A label axis' categories, in the order the data first shows them (ADR-0251), and the columns of the groups they stand in (ADR-0755).
        private LabelPositions _labels = new();
        private List<string> _groupColumns = [];

        // Whether the groups' rows were gathered, so that the axis runs in another order than they do.
        private bool _gathered;

        // What the reading's remarks say, each once (ADR-0812).
        private readonly List<string> _remarks = [];

        public ChartSpecReading Read(JsonElement root)
        {
            if (root.ValueKind != JsonValueKind.Object)
                throw Refuse("", "The Chart Spec is a JSON object.");
            Known(root, "", RootKeys);
            if (!root.TryGetProperty("version", out var version))
                throw Refuse("version", $"version is missing: a Chart Spec says which version it is written in; this reader reads version {Version}.");
            if (version.ValueKind != JsonValueKind.Number || !version.TryGetInt32(out var v) || v != Version)
                throw Refuse("version", $"version {version.GetRawText()} is not known: this reader reads version {Version}, and never reads a spec as the nearest version.");
            var title = String(root, "title", "") ?? "";
            if (root.TryGetProperty("surface", out var surfaceElement))
            {
                foreach (var other in new[] { "axis", "series", "referenceLines", "axisBreaks", "eventMarks", "stackLabels", "round", "heatMap", "matrix", "parts", "flows", "stages", "nodes", "directed", "across" })
                    if (root.TryGetProperty(other, out _))
                        throw Refuse(other, $"{other} belongs to a chart of series; a spec draws a surface or series, and its surface names its own x, y and z.");
                var surface = Surface(surfaceElement, "surface", Notes(root));
                if (_opened.Count > 0) throw NotOpened(0);
                return new ChartSpecReading(title, surface);
            }
            var axisElement = Object(root, "axis", "");
            Known(axisElement, "axis", AxisKeys);
            var values = Choice(axisElement, "values", "axis", new Dictionary<string, AxisValues>
            {
                ["dates"] = AxisValues.Dates,
                ["numbers"] = AxisValues.Numbers,
                ["labels"] = AxisValues.Labels,
            }, "what the positions across are");
            AxisScale? scale = axisElement.TryGetProperty("scale", out _)
                ? Choice(axisElement, "scale", "axis", new Dictionary<string, AxisScale>
                {
                    ["proportional"] = AxisScale.Proportional,
                    ["categories"] = AxisScale.Categories,
                    ["logarithmic"] = AxisScale.Logarithmic,
                }, "how the positions are placed")
                : null;
            if (!root.TryGetProperty("series", out var seriesArray) || seriesArray.ValueKind != JsonValueKind.Array || seriesArray.GetArrayLength() == 0)
                throw Refuse("series", "series is missing: a Chart Spec lists at least one series.");
            if (seriesArray.EnumerateArray().Any(SaysProfile))
                return ProfileChart(root, axisElement, values, seriesArray, title);
            if (seriesArray.EnumerateArray().Any(SaysPart))
                return PartChart(root, axisElement, values, seriesArray, title);
            if (root.TryGetProperty("parts", out _))
                throw Refuse("parts", "parts says how the parts of a whole are drawn, and no series here is of kind \"part\".");
            if (seriesArray.EnumerateArray().Any(SaysFlow))
                return FlowChart(root, axisElement, values, seriesArray, title);
            if (root.TryGetProperty("flows", out _))
                throw Refuse("flows", "flows says how flows between names are drawn, and no series here is of kind \"flow\".");
            if (seriesArray.EnumerateArray().Any(SaysNode))
                return NodeChart(root, axisElement, values, seriesArray, title);
            foreach (var key in new[] { "nodes", "directed", "across" })
                if (root.TryGetProperty(key, out _))
                    throw Refuse(key, $"{key} says how names that edges join are drawn, and no series here is of kind \"node\".");
            var stages = seriesArray.EnumerateArray().Any(SaysStage) ? StagesAsked(root, axisElement, values, seriesArray) : null;
            if (stages is null && root.TryGetProperty("stages", out _))
                throw Refuse("stages", "stages says how the stages something goes through are drawn, and no series here is of kind \"stage\".");
            if (root.TryGetProperty("matrix", out _))
                throw Refuse("matrix", "matrix draws the rows of a profile against every two of its columns, and no series here is one.");
            RoundShape? round = root.TryGetProperty("round", out _)
                ? Choice(root, "round", "", new Dictionary<string, RoundShape> { ["pie"] = RoundShape.Pie, ["donut"] = RoundShape.Donut }, "the shape a stack of shares is drawn in")
                : null;
            if (round is { } shape)
                CheckRound(Round.Name(shape), root, axisElement, values, seriesArray);
            var heatMap = root.TryGetProperty("heatMap", out var heatElement) ? HeatMapOf(heatElement, root, axisElement, scale, seriesArray) : null;
            _groupColumns = GroupColumns(axisElement, values);
            var (periods, shows) = PeriodsOfAxis(axisElement, values);
            var navigator = Bool(axisElement, "navigator", "axis") ?? false;
            var crosshair = Bool(axisElement, "crosshair", "axis") ?? false;
            var grouped = Bool(axisElement, "grouped", "axis") ?? false;
            var rule = BinsOfAxis(axisElement, values, scale, seriesArray);
            var order = OrderOfAxis(axisElement, values, seriesArray);
            _drill = DrillOf(root, axisElement, values, seriesArray);
            Gather(seriesArray);
            var read = new List<SeriesRead>();
            foreach (var s in seriesArray.EnumerateArray())
                read.Add(Series(s, $"series[{read.Count}]", values, round is not null, rule is not null));
            read = Ordered(Targeted(Filled(read)), order);
            var (deep, middles) = AddedUpInDepth(Placed(read));
            var (bins, counted) = Counted(Summed(deep), rule);
            // Every name's value, as a mean and a line of the shares reached are of, and then the names that are kept (ADR-0904).
            var whole = WithReached(counted, read);
            var (placed, ownLines, panelHeights) = Indicated(Kept(whole, order));
            var notes = Notes(root);
            // Stages are read down the page unless the spec says otherwise (ADR-0952).
            var down = Bool(axisElement, "down", "axis") ?? stages is not null;
            if (ChartAxis.NavigatorRefusal(navigator, down, round) is { } noNavigator)
                throw Refuse("axis.navigator", $"axis.navigator: {noNavigator}");
            if (ChartAxis.CrosshairRefusal(crosshair, round, heatMap) is { } noCrosshair)
                throw Refuse("axis.crosshair", $"axis.crosshair: {noCrosshair}");
            if (ChartAxis.GroupedRefusal(grouped, values, down, round) is { } noGroups)
                throw Refuse("axis.grouped", $"axis.grouped: {noGroups}");
            var axis = new ChartAxis
            {
                Values = values,
                // Below the first level the axis is of the column gone into, and its own title names another (ADR-0937).
                Title = String(axisElement, "title", "axis") is var axisTitle && _opened.Count > 0 ? _drill[_opened.Count - 1] : axisTitle ?? "",
                Scale = scale,
                Labels = _labels.Labels,
                Groups = _groupColumns.Count == 0 ? [] : _labels.Groups,
                // Bricks and columns are no stretches of time, and stand on no other axis (ADR-0943).
                Packed = Bool(axisElement, "packed", "axis") ?? read.Exists(s => s.Form is { Rule.Kind: not "heikinAshi" }),
                Down = down,
                BinWidth = bins?.Width,
                Opens = _opened.Count < _drill.Count ? [.. _labels.Labels.Select((_, i) => i)] : [],
                FormatCode = String(axisElement, "format", "axis"),
                Periods = periods,
                Navigator = navigator,
                Crosshair = crosshair,
                Grouped = grouped,
            };
            // A format code is refused at its own path (ADR-0810).
            Defined("axis.format", () => ChartCodes.CheckAxis(axis, Moments.ClockOf(placed.Select(p => p.Series))));
            // One series of a chart of times may hold days alone, which a code of the time says nothing of.
            var uncoded = axis with { FormatCode = null };
            var ranges = placed.Select(p => p.Series).Where(s => s.Kind == SeriesKind.PriceRange).ToList();
            // Each series is checked on its own first, so a refusal names the series it belongs to.
            var first = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var (own, path, _, _, _, _) in placed)
            {
                if (!first.TryAdd(own.Id, path))
                    throw Refuse($"{path}.id", $"{path}.id \"{own.Id}\" is {first[own.Id]}'s too: each series needs an identity of its own.");
                Defined($"{path}.format", () => ChartCodes.CheckSeries(own));
                Defined(path, () => new ChartDefinition(uncoded with { Packed = axis.Packed && (own.Kind == SeriesKind.PriceRange || ranges.Count == 0) }, [own]));
            }
            // The sessions of a packed axis are its Price Ranges', so what stands beside them is checked with them (ADR-0301).
            if (axis.Packed && ranges.Count > 0)
            {
                foreach (var beside in placed.Where(p => p.Series.Kind != SeriesKind.PriceRange))
                    Defined(beside.Path, () => new ChartDefinition(uncoded, [.. ranges, beside.Series]));
            }
            var series = placed.Select(p => p.Series).ToList();
            if (round is not null)
                Defined("round", () => new ChartDefinition(axis, series) { Round = round });
            if (heatMap is not null)
                Defined("heatMap", () => new ChartDefinition(axis, series) { HeatMap = heatMap });
            IReadOnlyList<ReferenceLine> lines = root.TryGetProperty("referenceLines", out var linesElement)
                ? [.. middles, .. ownLines, .. ReferenceLinesOf(linesElement, values, read, series, whole.ConvertAll(p => p.Series))] : [.. middles, .. ownLines];
            IReadOnlyList<AxisBreak> breaks = root.TryGetProperty("axisBreaks", out var breaksElement) ? AxisBreaksOf(breaksElement) : [];
            if (breaks.Count > 0)
            {
                var chart = Defined("", () => new ChartDefinition(axis, series));
                Defined("axisBreaks", () => chart with { AxisBreaks = breaks });
            }
            IReadOnlyList<EventMark> events = root.TryGetProperty("eventMarks", out var eventsElement) ? EventMarksOf(eventsElement, values, read, axis, series) : [];
            notes.AddRange(_remarks);
            var totals = root.TryGetProperty("stackLabels", out var totalsElement) ? Labels(totalsElement, "stackLabels", SeriesKind.Amount, "the total of a stack") : null;
            if (totals is not null)
            {
                var chart = Defined("", () => new ChartDefinition(axis, series));
                Defined("stackLabels", () => chart with { StackLabels = totals });
            }
            return new ChartSpecReading(title, Defined("", () => new ChartDefinition(axis, series, notes) { ReferenceLines = lines, AxisBreaks = breaks, EventMarks = events, PanelHeights = panelHeights, StackLabels = totals, Round = round, HeatMap = heatMap, Stages = stages }))
            {
                Remarks = _remarks,
                Opened = _opened,
                OpensInto = _drill[_opened.Count..],
                RowsOpened = [.. _rowsOpened.Values],
                Shows = shows,
                Rows = RowsUnder(placed, bins, values),
            };
        }

        // Whether a series of a spec says it is one of the parts of a whole (ADR-0950).
        private static bool SaysPart(JsonElement s) =>
            s.ValueKind == JsonValueKind.Object && s.TryGetProperty("kind", out var kind) && kind.ValueKind == JsonValueKind.String && kind.GetString() == "part";

        // A chart of the parts of one whole (ADR-0950): one series, whose first level names the chart's own, and whose levels are the names along its axis.
        private ChartSpecReading PartChart(JsonElement root, JsonElement axisElement, AxisValues values, JsonElement list, string title)
        {
            foreach (var (i, own) in list.EnumerateArray().Index())
                if (!SaysPart(own))
                    throw Refuse($"series[{i}].kind", $"series[{i}].kind is not \"part\": the parts of one whole fill the chart, and nothing else is drawn beside them.");
            if (list.GetArrayLength() > 1)
                throw Refuse("series[1]", "series[1] is a second whole, and a chart of parts draws one: the names of its first level are its series, each in a colour of its own.");
            if (values != AxisValues.Labels)
                throw Refuse("axis.values", "axis.values is \"labels\" where a series is of parts: the names they are under are series[0].levels.");
            foreach (var key in RootKeys.Except(PartRootKeys))
                if (root.TryGetProperty(key, out _))
                    throw Refuse(key, $"{key} is not said of a chart of parts, which are read by their area or their angle and stand along no axis.");
            foreach (var key in AxisKeys)
                if (key != "values" && axisElement.TryGetProperty(key, out _))
                    throw Refuse($"axis.{key}", $"axis.{key} is not said of a chart of parts, which stand along no axis: the names they are under are series[0].levels.");
            if (_opened.Count > 0) throw NotOpened(0);
            var shape = root.TryGetProperty("parts", out _)
                ? Choice(root, "parts", "", new Dictionary<string, PartShape> { ["treemap"] = PartShape.Treemap, ["sunburst"] = PartShape.Sunburst }, "how the parts of a whole are drawn") : PartShape.Treemap;
            var (read, levels) = PartsAsked(list[0], "series[0]");
            var axis = new ChartAxis { Values = values, Labels = levels };
            var placed = Placed([read]);
            var notes = Notes(root);
            notes.AddRange(_remarks);
            return new ChartSpecReading(title,
                Defined("series[0]", () => new ChartDefinition(axis, [.. placed.Select(p => p.Series)], notes) { Parts = new PartDrawing { As = shape, Title = read.Series.Name } }))
            {
                Remarks = _remarks,
                Rows = RowsUnder(placed, null, values),
            };
        }

        // The rows of a series of parts, those of one path added up into one part.
        private (SeriesRead Read, List<string> Levels) PartsAsked(JsonElement s, string path)
        {
            Known(s, path, SeriesKeys);
            foreach (var key in SeriesKeys.Except(PartSeriesKeys))
                if (s.TryGetProperty(key, out _))
                    throw Refuse($"{path}.{key}", key is "x" or "split"
                        ? $"{path}.{key} is not a part's: the names of what it is in are the columns in levels, the first of which has a colour for each."
                        : $"{path}.{key} is not a part's, which is a value and its place among the names: it says levels, y, colour, key and format.");
            var id = String(s, "id", path) ?? throw Missing(path, "id", "a series' identity, unique in the chart");
            var name = String(s, "name", path) ?? throw Missing(path, "name", "what the values are, such as Market value, said in the tooltip and beside the total");
            var handle = String(s, "data", path) ?? throw Missing(path, "data", "the Data Handle of the table its values are read from");
            var table = tables(handle) ?? throw Refuse($"{path}.data", $"{path}.data \"{handle}\" is not known: name a Data Handle a capability returned.");
            var levels = LevelsOf(s, path, handle, table, 1, $"{path}.levels lists the columns that hold what a part is in, outermost first and its own name last, such as [\"desk\", \"product\", \"trade\"].");
            var y = Column(s, "y", path, handle, table, required: true)!;
            var rowKey = Column(s, "key", path, handle, table, required: false);
            var formatCode = String(s, "format", path);
            var colourBy = s.TryGetProperty("colour", out var colour) ? Colour(colour, $"{path}.colour", handle, table, PartColourKeys) : null;
            var adds = colourBy is not null && Bool(colour, "adds", $"{path}.colour") == true;

            var all = new OrderedDictionary<string, (List<string> Names, List<int> Rows)>(StringComparer.Ordinal);
            for (var r = 0; r < table.RowCount; r++)
            {
                var names = levels.ConvertAll(l => OrBlank(RowName(table.Value(l.Column, r), l.Path, handle, r, "the names of a level")));
                var at = Parts.KeyOf(names);
                if (all.TryGetValue(at, out var own)) own.Rows.Add(r);
                else all[at] = (names, [r]);
            }
            var parts = all.Values.ToList();
            var isSeveral = parts.Exists(p => p.Rows.Count > 1);
            if (isSeveral && colourBy is not null && !adds)
            {
                var several = parts.Find(p => p.Rows.Count > 1);
                throw Refuse($"{path}.colour", $"{path}.colour: {Grouped(several.Rows.Count)} rows are added up into \"{Parts.WritePath(several.Names)}\", which has one colour: say \"adds\": true where \"{colourBy.Title}\" adds up too, as a P&L does, or name a level more.");
            }
            if (isSeveral)
                Remark($"{name}: {Grouped(table.RowCount)} rows are added up into {Grouped(parts.Count)} {(parts.Count == 1 ? "part" : "parts")}.");
            var values = Values(table, y, $"{path}.y", handle);
            var lacking = parts.Count(p => p.Rows.Count > 1 && p.Rows.Exists(r => values[r] is null));
            if (lacking > 0)
                Remark($"{name}: {Grouped(lacking)} of {Grouped(parts.Count)} parts {(lacking == 1 ? "has" : "have")} no value, a row under {(lacking == 1 ? "it" : "each")} having none in \"{y}\".");
            var first = levels[0].Column;
            var stood = new PiecesAddedUp(table.Columns, first, parts.ConvertAll(p => p.Names[0]));
            // A part of several rows is none of them.
            var series = ChartSeries.Branch(id, name, parts.Select(p => new ChartPart([.. p.Names.Skip(1)], AddedUp(values, p.Rows),
                rowKey is null || p.Rows.Count > 1 ? null : Key(table.Value(rowKey, p.Rows[0]), $"{path}.key", handle, p.Rows[0])))) with
            {
                ColourBy = colourBy is null ? null : colourBy with { Values = parts.Select(p => AddedUp(colourBy.Values, p.Rows)).ToArray() },
                FormatCode = formatCode,
            };
            return (new SeriesRead(series, SplitValues(stood, first, levels[0].Path, handle, _ => true), null, null, null, null,
                [.. Enumerable.Range(0, parts.Count).Select(p => (double)p)], null, null, null, null, false, null, handle,
                new SeriesOrigin(stood, null, first, null, null, null, (table, parts.ConvertAll(p => p.Rows)))), levels.ConvertAll(l => l.Title));
        }

        private static string Grouped(int count) => count.ToString("N0", CultureInfo.InvariantCulture);

        // What the rows of one part or one flow come to in a column: nothing where one of them has no value, as a bar's do (ADR-0937).
        private static ChartValue? AddedUp(IReadOnlyList<ChartValue?> of, List<int> rows) => rows.Exists(r => of[r] is null) ? null : rows is [var only] ? of[only] : Bars.ExactSum(rows.Select(r => of[r]!.Value));

        // Whether a series of a spec says it is one of flows between names (ADR-0951).
        private static bool SaysFlow(JsonElement s) =>
            s.ValueKind == JsonValueKind.Object && s.TryGetProperty("kind", out var kind) && kind.ValueKind == JsonValueKind.String && kind.GetString() == "flow";

        // Whether a series of a spec says it is one of stages (ADR-0952).
        private static bool SaysStage(JsonElement s) =>
            s.ValueKind == JsonValueKind.Object && s.TryGetProperty("kind", out var kind) && kind.ValueKind == JsonValueKind.String && kind.GetString() == "stage";

        // How a spec's Stages are drawn (ADR-0952), once what they have no place for is refused. Their rows are read as an amount's are.
        private static StageDrawing StagesAsked(JsonElement root, JsonElement axisElement, AxisValues values, JsonElement list)
        {
            foreach (var (i, own) in list.EnumerateArray().Index())
                if (!SaysStage(own))
                    throw Refuse($"series[{i}].kind", $"series[{i}].kind is not \"stage\": a bar of a stage is as wide as its value and stands on no axis of values, and nothing else is drawn beside it.");
            if (values != AxisValues.Labels)
                throw Refuse("axis.values", "axis.values is \"labels\" where a series is of stages: their names, in the order they are gone through.");
            foreach (var key in RootKeys.Except(StageRootKeys))
                if (root.TryGetProperty(key, out _))
                    throw Refuse(key, $"{key} is not said of a chart of stages, which are read by how wide they are and on no axis of values.");
            foreach (var key in AxisKeys.Except(StageAxisKeys))
                if (axisElement.TryGetProperty(key, out _))
                    throw Refuse($"axis.{key}", $"axis.{key} is not said of a chart of stages, which stand one after another in the order the rows first name them, and are read all together.");
            foreach (var (i, s) in list.EnumerateArray().Index())
            {
                var path = $"series[{i}]";
                Known(s, path, SeriesKeys);
                foreach (var key in SeriesKeys.Except(StageSeriesKeys))
                    if (s.TryGetProperty(key, out _))
                        throw Refuse($"{path}.{key}", $"{path}.{key} is not a stage's, which is a value at each name in x: how much of something got as far as it.");
            }
            var drawing = new StageDrawing
            {
                As = root.TryGetProperty("stages", out _)
                    ? Choice(root, "stages", "", new Dictionary<string, StageShape> { ["funnel"] = StageShape.Funnel, ["pyramid"] = StageShape.Pyramid }, "how the stages something goes through are drawn") : StageShape.Funnel,
            };
            return list.GetArrayLength() == 1 && String(list[0], "name", "series[0]") is { } title ? drawing with { Title = title } : drawing;
        }

        // Whether a series of a spec says it is one of names that edges join (ADR-0954).
        private static bool SaysNode(JsonElement s) =>
            s.ValueKind == JsonValueKind.Object && s.TryGetProperty("kind", out var kind) && kind.ValueKind == JsonValueKind.String && kind.GetString() == "node";

        // What a row says joins two names, each as the edge names it, and what the edge says; an empty text says nothing.
        private readonly record struct NodeTie(string From, string To, string Text);

        // A chart of names that edges join (ADR-0954), which the chart places: one series, a row of which is a name, or an edge between two.
        private ChartSpecReading NodeChart(JsonElement root, JsonElement axisElement, AxisValues values, JsonElement list, string title)
        {
            foreach (var (i, own) in list.EnumerateArray().Index())
                if (!SaysNode(own))
                    throw Refuse($"series[{i}].kind", $"series[{i}].kind is not \"node\": the chart places the names that edges join, and nothing else is drawn beside them.");
            if (list.GetArrayLength() > 1)
                throw Refuse("series[1]", "series[1] is a second table of names, and a chart of names that edges join reads one: the column in split tells its series apart, each in a colour of its own.");
            if (values != AxisValues.Labels)
                throw Refuse("axis.values", "axis.values is \"labels\" where a series is of names that edges join: they are read from its rows, and the chart places them.");
            foreach (var key in RootKeys.Except(NodeRootKeys))
                if (root.TryGetProperty(key, out _))
                    throw Refuse(key, $"{key} is not said of a chart of names that edges join, which the chart places and which stand along no axis.");
            foreach (var key in AxisKeys)
                if (key != "values" && axisElement.TryGetProperty(key, out _))
                    throw Refuse($"axis.{key}", $"axis.{key} is not said of a chart of names that edges join, which stand along no axis: whether a tree runs across the page is said in across.");
            if (_opened.Count > 0) throw NotOpened(0);
            var (read, ties, measured) = NodesAsked(list[0], "series[0]");
            var drawnAs = root.TryGetProperty("nodes", out _)
                ? Choice(root, "nodes", "", new Dictionary<string, NodeShape> { ["tree"] = NodeShape.Tree, ["network"] = NodeShape.Network }, "how names that edges join are drawn")
                : list[0].TryGetProperty("under", out _) ? NodeShape.Tree : NodeShape.Network;
            var directed = Bool(root, "directed", "") == true;
            var across = Bool(root, "across", "");
            if (drawnAs == NodeShape.Tree && directed)
                throw Refuse("directed", "directed is said of a network, whose edges may have a direction: those of a tree run from the one above to the one under it.");
            if (drawnAs == NodeShape.Network && across is not null)
                throw Refuse("across", "across is said of a tree, which runs down the page or across it, and a network runs neither way.");
            var edges = EdgesOf(ties, drawnAs == NodeShape.Tree || directed, read.Series.Name);
            var placed = Placed([read]);
            var notes = Notes(root);
            notes.AddRange(_remarks);
            return new ChartSpecReading(title, Defined("series[0]", () => new ChartDefinition(new ChartAxis { Values = values, Labels = [] }, [.. placed.Select(p => p.Series)], notes)
            {
                Nodes = new NodeDrawing { As = drawnAs, Title = measured, Edges = edges, Directed = directed, Across = across },
            }))
            {
                Remarks = _remarks,
                Rows = RowsUnder(placed, null, values),
            };
        }

        // Rows that join the same two names are one edge, which says what each of them does.
        private List<NodeEdge> EdgesOf(List<NodeTie> ties, bool isOneWay, string name)
        {
            var all = new OrderedDictionary<(string, string), (string From, string To, List<string> Texts)>();
            foreach (var (from, to, text) in ties)
            {
                var at = isOneWay || string.CompareOrdinal(from, to) < 0 ? (from, to) : (to, from);
                if (!all.TryGetValue(at, out var own)) all[at] = own = (from, to, []);
                if (text.Length > 0 && !own.Texts.Contains(text)) own.Texts.Add(text);
            }
            if (all.Count < ties.Count)
                Remark($"{name}: {Grouped(ties.Count)} rows are {Grouped(all.Count)} {(all.Count == 1 ? "edge" : "edges")}, one for every two names that rows join.");
            return [.. all.Values.Select(e => new NodeEdge(e.From, e.To, e.Texts.Count == 0 ? null : string.Join(", ", e.Texts)))];
        }

        // The rows of a series of names that edges join, with what joins them and what their values are: a row is a name, or an edge between two.
        private (SeriesRead Read, List<NodeTie> Ties, string Title) NodesAsked(JsonElement s, string path)
        {
            Known(s, path, SeriesKeys);
            foreach (var key in SeriesKeys.Except(NodeSeriesKeys))
                if (s.TryGetProperty(key, out _))
                    throw Refuse($"{path}.{key}", $"{path}.{key} is not a node's, which is a name and what joins it to others: it says x, detail, y, split, key and format, with under or edges, or, where a row is an edge, from, to and text.");
            var id = String(s, "id", path) ?? throw Missing(path, "id", "a series' identity, unique in the chart");
            var name = String(s, "name", path) ?? throw Missing(path, "name", "what its names are, such as Staff, said in the legend and the tooltip");
            var handle = String(s, "data", path) ?? throw Missing(path, "data", "the Data Handle of the table its values are read from");
            var table = tables(handle) ?? throw Refuse($"{path}.data", $"{path}.data \"{handle}\" is not known: name a Data Handle a capability returned.");
            var ways = new[] { "under", "edges", "from", "to" }.Where(key => s.TryGetProperty(key, out _)).ToList();
            if (ways.Contains("from")) ways.Remove("to");
            if (ways.Count == 0)
                throw Refuse($"{path}.under", $"{path}.under is missing: a node says what joins it to others, the column that names the one above it in under, a table of edges in edges, or, where a row is an edge, its two names in from and to.");
            if (ways.Count > 1)
                throw Refuse($"{path}.{ways[1]}", $"{path}.{ways[1]} is not said beside {ways[0]}: the names are joined by the one above each, in under, by a table of edges, in edges, or by the rows themselves, in from and to.");
            SeriesRead Read(IEnumerable<ChartNode> own, int count, SeriesOrigin origin, string? code) =>
                new(ChartSeries.Joined(id, name, own) with { FormatCode = code }, origin.Split is null ? null : SplitValues(table, origin.Split, $"{path}.split", handle, _ => true), null, null, null, null,
                    [.. Enumerable.Range(0, count).Select(n => (double)n)], null, null, null, null, false, null, handle, origin);
            if (ways[0] is "from" or "to")
            {
                var (names, tied) = RowsAsEdges(s, path, name, handle, table);
                var stood = new PiecesAddedUp(table.Columns, null, [.. names.Keys]);
                return (Read(names.Keys.Select(own => new ChartNode(own)), names.Count, new(stood, null, null, null, null, null, (table, [.. names.Values])), null), tied, name);
            }
            var x = Column(s, "x", path, handle, table, required: true)!;
            var detail = Column(s, "detail", path, handle, table, required: false);
            var y = Column(s, "y", path, handle, table, required: false);
            var split = Column(s, "split", path, handle, table, required: false);
            var rowKey = Column(s, "key", path, handle, table, required: false);
            var formatCode = String(s, "format", path);
            if (formatCode is not null && y is null)
                throw Refuse($"{path}.format", $"{path}.format says how the values in y are written, and the series names no y.");
            var values = y is null ? null : Values(table, y, $"{path}.y", handle);
            var places = new OrderedDictionary<string, int>(StringComparer.Ordinal);
            var nodes = new List<ChartNode>();
            for (var r = 0; r < table.RowCount; r++)
            {
                var own = RowName(table.Value(x, r), $"{path}.x", handle, r, "names that edges join");
                if (string.IsNullOrWhiteSpace(own))
                    throw Refuse($"{path}.x", $"{path}.x: row {r + 1} of \"{handle}\" has no name, and nothing else says what it is.");
                var row = rowKey is null ? null : Key(table.Value(rowKey, r), $"{path}.key", handle, r);
                var called = row ?? own;
                if (!places.TryAdd(called, r))
                    throw rowKey is null
                        ? Refuse($"{path}.x", $"{path}.x: rows {places[called] + 1} and {r + 1} of \"{handle}\" are both called \"{own}\", so an edge could not say which it joins: name the column that tells them apart in key.")
                        : Refuse($"{path}.key", $"{path}.key: rows {places[called] + 1} and {r + 1} of \"{handle}\" both have \"{called}\", so an edge could not say which it joins.");
                var second = detail is null ? null : ColumnText(table.Value(detail, r));
                nodes.Add(new(own, string.IsNullOrWhiteSpace(second) ? null : second, values?[r], row));
            }
            var ties = ways[0] == "under" ? TiesAbove(s, path, handle, table, [.. places.Keys], EndAt) : TiesOfTable(s, path, EndAt);
            return (Read(nodes, nodes.Count, new(table, null, split, rowKey, null, null, null), formatCode), ties, y ?? name);

            // What names a node in a cell: its key, or its name where the nodes have none; nothing in a blank one.
            string EndAt(IChartData of, string column, string at, string own, int r)
            {
                var value = of.Value(column, r);
                if (string.IsNullOrWhiteSpace(Text(value))) return "";
                var end = rowKey is null ? RowName(value, at, own, r, "names that edges join") : Key(value, at, own, r);
                return places.ContainsKey(end) ? end : throw Refuse(at, $"{at}: row {r + 1} of \"{own}\" says \"{end}\", and no row of \"{handle}\" has that in \"{rowKey ?? x}\".");
            }
        }

        // Where a row is a name and says who is above it; none where that is blank.
        private static List<NodeTie> TiesAbove(JsonElement s, string path, string handle, IChartData table, List<string> keys, Func<IChartData, string, string, string, int, string> endAt)
        {
            var under = Column(s, "under", path, handle, table, required: true)!;
            var text = Column(s, "text", path, handle, table, required: false);
            var ties = new List<NodeTie>();
            for (var r = 0; r < table.RowCount; r++)
            {
                var from = endAt(table, under, $"{path}.under", handle, r);
                if (from == keys[r])
                    throw Refuse($"{path}.under", $"{path}.under: row {r + 1} of \"{handle}\" is under itself; one at the top has none above it, and its cell is blank.");
                if (from.Length > 0) ties.Add(new(from, keys[r], text is null ? "" : ColumnText(table.Value(text, r))));
            }
            return ties;
        }

        // The edges of a table of their own.
        private List<NodeTie> TiesOfTable(JsonElement s, string path, Func<IChartData, string, string, string, int, string> endAt)
        {
            var at = $"{path}.edges";
            var own = s.GetProperty("edges");
            if (own.ValueKind != JsonValueKind.Object)
                throw Refuse(at, $"{at} is a JSON object, such as {{\"data\": \"deals\", \"from\": \"seller\", \"to\": \"buyer\"}}.");
            if (s.TryGetProperty("text", out _))
                throw Refuse($"{path}.text", $"{path}.text is what the edges of its own rows say; what those in edges say is a column of their table, named in edges.text.");
            Known(own, at, NodeEdgeKeys);
            var handle = String(own, "data", at) ?? throw Missing(at, "data", "the Data Handle of the edges' table");
            var table = tables(handle) ?? throw Refuse($"{at}.data", $"{at}.data \"{handle}\" is not known: name a Data Handle a capability returned.");
            var from = Column(own, "from", at, handle, table, required: true)!;
            var to = Column(own, "to", at, handle, table, required: true)!;
            var text = Column(own, "text", at, handle, table, required: false);
            var ties = new List<NodeTie>();
            for (var r = 0; r < table.RowCount; r++)
            {
                var (a, b) = (endAt(table, from, $"{at}.from", handle, r), endAt(table, to, $"{at}.to", handle, r));
                if (a.Length == 0 || b.Length == 0)
                {
                    var key = a.Length == 0 ? "from" : "to";
                    throw Refuse($"{at}.{key}", $"{at}.{key}: row {r + 1} of \"{handle}\" is blank, and an edge joins two names.");
                }
                if (a == b)
                    throw Refuse($"{at}.to", $"{at}.to: row {r + 1} of \"{handle}\" joins \"{a}\" to itself.");
                ties.Add(new(a, b, text is null ? "" : ColumnText(table.Value(text, r))));
            }
            return ties;
        }

        // Where a row is an edge: the names in the rows, each with those it is in, and what joins them. A row with one name alone says that there is one, and joins nothing.
        private (OrderedDictionary<string, List<int>> Names, List<NodeTie> Ties) RowsAsEdges(JsonElement s, string path, string name, string handle, IChartData table)
        {
            foreach (var key in new[] { "x", "detail", "y", "split", "key", "format" })
                if (s.TryGetProperty(key, out _))
                    throw Refuse($"{path}.{key}", $"{path}.{key} is not said beside from and to: a row is then an edge, and the names in it are the nodes{(key == "y" ? "; a quantity that runs from one name to another is a series of kind \"flow\"" : "")}.");
            var from = Column(s, "from", path, handle, table, required: true)!;
            var to = Column(s, "to", path, handle, table, required: true)!;
            var text = Column(s, "text", path, handle, table, required: false);
            var names = new OrderedDictionary<string, List<int>>(StringComparer.Ordinal);
            var ties = new List<NodeTie>();
            var alone = 0;
            for (var r = 0; r < table.RowCount; r++)
            {
                var (a, b) = (NameAt(from, "from", r), NameAt(to, "to", r));
                if (a.Length == 0 && b.Length == 0)
                    throw Refuse($"{path}.from", $"{path}.from: row {r + 1} of \"{handle}\" names nobody, neither here nor in \"{to}\".");
                if (a == b)
                    throw Refuse($"{path}.to", $"{path}.to: row {r + 1} of \"{handle}\" joins \"{a}\" to itself.");
                foreach (var own in new[] { a, b }.Where(end => end.Length > 0))
                    if (names.TryGetValue(own, out var rows)) rows.Add(r);
                    else names[own] = [r];
                if (a.Length == 0 || b.Length == 0) alone++;
                else ties.Add(new(a, b, text is null ? "" : ColumnText(table.Value(text, r))));
            }
            if (alone > 0)
                Remark($"{name}: {Grouped(alone)} {(alone == 1 ? "row has one name alone and joins" : "rows have one name alone and join")} nothing.");
            return (names, ties);

            string NameAt(string column, string key, int r) => RowName(table.Value(column, r), $"{path}.{key}", handle, r, "names that edges join").Trim();
        }

        // A chart of flows between names (ADR-0951): one series, a row of which is a flow, or runs through a name in each of its levels, which are then the columns.
        private ChartSpecReading FlowChart(JsonElement root, JsonElement axisElement, AxisValues values, JsonElement list, string title)
        {
            foreach (var (i, own) in list.EnumerateArray().Index())
                if (!SaysFlow(own))
                    throw Refuse($"series[{i}].kind", $"series[{i}].kind is not \"flow\": the names flows run between fill the chart, and nothing else is drawn beside them.");
            if (list.GetArrayLength() > 1)
                throw Refuse("series[1]", "series[1] is a second table of flows, and a chart of flows reads one: the column in split tells its series apart, each in a colour of its own.");
            if (values != AxisValues.Labels)
                throw Refuse("axis.values", "axis.values is \"labels\" where a series is of flows: the names they run between are read from its rows.");
            foreach (var key in RootKeys.Except(FlowRootKeys))
                if (root.TryGetProperty(key, out _))
                    throw Refuse(key, $"{key} is not said of a chart of flows, which are read by how wide they are and stand along no axis.");
            foreach (var key in AxisKeys)
                if (key != "values" && axisElement.TryGetProperty(key, out _))
                    throw Refuse($"axis.{key}", $"axis.{key} is not said of a chart of flows, which stand along no axis: the names they run between are read from the rows of series[0].");
            if (_opened.Count > 0) throw NotOpened(0);
            // In columns, or around a ring for flows both ways (ADR-0953).
            var drawnAs = root.TryGetProperty("flows", out _)
                ? Choice(root, "flows", "", new Dictionary<string, FlowShape> { ["sankey"] = FlowShape.Sankey, ["chord"] = FlowShape.Chord }, "how flows between names are drawn") : FlowShape.Sankey;
            var (read, labels, groups) = FlowsAsked(list[0], "series[0]", drawnAs);
            var axis = new ChartAxis { Values = values, Labels = labels, Groups = groups };
            var placed = Placed([read]);
            var notes = Notes(root);
            notes.AddRange(_remarks);
            return new ChartSpecReading(title,
                Defined("series[0]", () => new ChartDefinition(axis, [.. placed.Select(p => p.Series)], notes) { Flows = new FlowDrawing { As = drawnAs, Title = read.Series.Name } }))
            {
                Remarks = _remarks,
                Rows = RowsUnder(placed, null, values),
            };
        }

        // The rows of a series of flows, those of one series between the same two names added up into one flow, with the names they run between.
        private (SeriesRead Read, List<string> Labels, List<IReadOnlyList<string>> Groups) FlowsAsked(JsonElement s, string path, FlowShape drawnAs)
        {
            Known(s, path, SeriesKeys);
            foreach (var key in SeriesKeys.Except(FlowSeriesKeys))
                if (s.TryGetProperty(key, out _))
                    throw Refuse($"{path}.{key}", key == "x"
                        ? $"{path}.x is not a flow's: the names it runs between are the columns in from and to, or in levels."
                        : $"{path}.{key} is not a flow's, which is a value and the names it runs between: it says from and to, or levels, and y, split, key and format.");
            var id = String(s, "id", path) ?? throw Missing(path, "id", "a series' identity, unique in the chart");
            var name = String(s, "name", path) ?? throw Missing(path, "name", "what the values are, such as Amount, said in the tooltip and the summary");
            var handle = String(s, "data", path) ?? throw Missing(path, "data", "the Data Handle of the table its values are read from");
            var table = tables(handle) ?? throw Refuse($"{path}.data", $"{path}.data \"{handle}\" is not known: name a Data Handle a capability returned.");
            var (levels, steps) = FlowSteps(s, path, handle, table);
            if (drawnAs == FlowShape.Chord && levels is not null)
                throw Refuse($"{path}.levels", $"{path}.levels is not said of a chord diagram, whose names stand around one ring: a row is one flow, with a column for each of its ends in from and to.");
            var y = Column(s, "y", path, handle, table, required: true)!;
            var asked = Column(s, "split", path, handle, table, required: false);
            var rowKey = Column(s, "key", path, handle, table, required: false);
            if (rowKey is not null && levels is not null)
                throw Refuse($"{path}.key", $"{path}.key is not said beside levels: a row there runs through all of them, and is of more than one flow.");
            var formatCode = String(s, "format", path);

            // Each step is a column of names where the levels say them, and otherwise all the names are one another's.
            string NameAt((string Path, string Column) end, int row) => OrBlank(RowName(table.Value(end.Column, row), end.Path, handle, row, "the names flows run between"));
            var rows = Enumerable.Range(0, table.RowCount).ToList();
            var columns = (levels ?? []).ConvertAll(l => (l.Title, Names: rows.Select(r => NameAt((l.Path, l.Column), r)).Distinct(StringComparer.Ordinal).ToList()));
            var labels = levels is null ? rows.SelectMany(r => steps.SelectMany(step => new[] { NameAt(step.From, r), NameAt(step.To, r) })).Distinct(StringComparer.Ordinal).ToList()
                : columns.SelectMany(c => c.Names).ToList();
            var isIn = columns.ConvertAll(c => c.Names.ToHashSet(StringComparer.Ordinal));
            // A name in two columns is told apart as the axis writes it.
            string NodeAt(int step, string own) => levels is null || isIn.Count(c => c.Contains(own)) < 2 ? own : $"{columns[step].Title} / {own}";
            string SeriesAt(int row) => asked is not null ? SplitText(table.Value(asked, row), $"{path}.split", handle, row) : levels is null ? "" : NameAt((levels[0].Path, levels[0].Column), row);
            var all = new OrderedDictionary<(string Series, int Step, string From, string To), List<int>>();
            foreach (var (step, (from, to)) in steps.Index())
                foreach (var r in rows)
                {
                    var (one, other) = (NameAt(from, r), NameAt(to, r));
                    if (drawnAs == FlowShape.Sankey && levels is null && one == other)
                        throw Refuse(to.Path, $"{to.Path}: row {r + 1} of \"{handle}\" runs from \"{one}\" to itself, and a flow goes on to another name; \"flows\": \"chord\" draws one that comes back.");
                    var at = (SeriesAt(r), step, NodeAt(step, one), NodeAt(step + 1, other));
                    if (all.TryGetValue(at, out var own)) own.Add(r);
                    else all[at] = [r];
                }
            var flows = all.Select(f => (f.Key.Series, f.Key.From, f.Key.To, Rows: f.Value)).ToList();
            if (flows.Exists(f => f.Rows.Count > 1))
            {
                var through = columns.Count == 0 ? "" : $", each through {string.Join(", ", columns.SkipLast(1).Select(c => c.Title))} and {columns[^1].Title},";
                Remark($"{name}: {Grouped(table.RowCount)} rows{through} are added up into {Grouped(flows.Count)} {(flows.Count == 1 ? "flow" : "flows")}.");
            }
            var values = Values(table, y, $"{path}.y", handle);
            var lacking = flows.Count(f => f.Rows.Count > 1 && f.Rows.Exists(r => values[r] is null));
            if (lacking > 0)
                Remark($"{name}: {Grouped(lacking)} of {Grouped(flows.Count)} flows {(lacking == 1 ? "has" : "have")} no value, a row under {(lacking == 1 ? "it" : "each")} having none in \"{y}\".");
            var split = asked ?? levels?[0].Column;
            var stood = new PiecesAddedUp(table.Columns, split, flows.ConvertAll(f => f.Series));
            // A flow of several rows is none of them.
            var series = ChartSeries.Between(id, name, flows.Select(f => new ChartFlow(f.From, f.To, AddedUp(values, f.Rows),
                rowKey is null || f.Rows.Count > 1 ? null : Key(table.Value(rowKey, f.Rows[0]), $"{path}.key", handle, f.Rows[0])))) with { FormatCode = formatCode };
            return (new SeriesRead(series, split is null ? null : SplitValues(stood, split, asked is null && levels is not null ? levels[0].Path : $"{path}.split", handle, _ => true), null, null, null, null,
                    [.. Enumerable.Range(0, flows.Count).Select(f => (double)f)], null, null, null, null, false, null, handle,
                    new SeriesOrigin(stood, null, split, null, null, null, (table, flows.ConvertAll(f => f.Rows)))),
                labels, columns.SelectMany(c => c.Names.Select(_ => (IReadOnlyList<string>)[c.Title])).ToList());
        }

        // From which column to which the rows of a series of flows run: from its from to its to, or on through each of its levels.
        private static (List<(string Path, string Column, string Title)>? Levels, List<((string Path, string Column) From, (string Path, string Column) To)> Steps) FlowSteps(
            JsonElement s, string path, string handle, IChartData table)
        {
            var between = new[] { "from", "to" }.Where(key => s.TryGetProperty(key, out _)).ToList();
            if (s.TryGetProperty("levels", out _))
            {
                if (between.Count > 0)
                    throw Refuse($"{path}.levels", $"{path}.levels is not said beside {string.Join(" and ", between)}: either a row is one flow, with a column for each of its ends, or it runs through a column for each step.");
                var levels = LevelsOf(s, path, handle, table, 2, $"{path}.levels lists the columns each row runs through, first to last and two or more, such as [\"region\", \"product\", \"desk\"].");
                return (levels, Enumerable.Range(1, levels.Count - 1).Select(i => ((levels[i - 1].Path, levels[i - 1].Column), (levels[i].Path, levels[i].Column))).ToList());
            }
            if (between.Count == 0)
                throw Refuse($"{path}.from", $"{path}.from is missing: a flow names the column it comes from in from and the one it goes to in to, or, where each row runs through several, all of them in levels.");
            (string, string) End(string key) => ($"{path}.{key}", Column(s, key, path, handle, table, required: true)!);
            return (null, [(End("from"), End("to"))]);
        }

        // The levels of a series of parts or of flows, in their order: the columns that hold their names, each named alone or with a title. `asked` says what they are
        // where there are fewer than `least`.
        private static List<(string Path, string Column, string Title)> LevelsOf(JsonElement s, string path, string handle, IChartData table, int least, string asked)
        {
            if (!s.TryGetProperty("levels", out var list) || list.ValueKind != JsonValueKind.Array || list.GetArrayLength() < least)
                throw Refuse($"{path}.levels", asked);
            var levels = list.EnumerateArray().Select((l, i) => LevelOf(l, $"{path}.levels[{i}]")).ToList();
            for (var i = 0; i < levels.Count; i++)
                if (levels.FindIndex(l => l.Title == levels[i].Title) is var before && before < i)
                    throw Refuse($"{path}.levels[{i}]", $"{path}.levels[{i}] is called \"{levels[i].Title}\", as {path}.levels[{before}] is, and nothing else tells the levels apart: give it a title of its own.");
            return levels;

            (string Path, string Column, string Title) LevelOf(JsonElement l, string at)
            {
                if (l.ValueKind == JsonValueKind.String)
                {
                    var name = l.GetString()!;
                    return table.Columns.Contains(name) ? (at, name, name) : throw Refuse(at, $"{at}: \"{handle}\" has no column \"{name}\"; its columns are {string.Join(", ", table.Columns)}.");
                }
                if (l.ValueKind != JsonValueKind.Object)
                    throw Refuse(at, $"{at} is a column's name, or an object with its column and title.");
                Known(l, at, LevelKeys);
                var column = Column(l, "column", at, handle, table, required: true)!;
                var title = String(l, "title", at);
                if (title is not null && string.IsNullOrWhiteSpace(title))
                    throw Refuse($"{at}.title", $"{at}.title is empty: it is what the level is called.");
                return ($"{at}.column", column, title ?? column);
            }
        }

        // Whether a series of a spec says it is one of Profiles (ADR-0949).
        private static bool SaysProfile(JsonElement s) =>
            s.ValueKind == JsonValueKind.Object && s.TryGetProperty("kind", out var kind) && kind.ValueKind == JsonValueKind.String && kind.GetString() == "profile";

        // A chart of rows read on several columns (ADR-0949): what stands along its axis is the columns' names, and nothing else is said of it.
        private ChartSpecReading ProfileChart(JsonElement root, JsonElement axisElement, AxisValues values, JsonElement list, string title)
        {
            foreach (var (i, s) in list.EnumerateArray().Index())
                if (!SaysProfile(s))
                    throw Refuse($"series[{i}].kind", $"series[{i}].kind is not \"profile\": the rows of a profile stand on a scale for each column, and nothing else is drawn beside them.");
            if (values != AxisValues.Labels)
                throw Refuse("axis.values", "axis.values is \"labels\" where a series is a profile: what stands along its axis is the names of its columns.");
            foreach (var key in RootKeys.Except(ProfileRootKeys))
                if (root.TryGetProperty(key, out _))
                    throw Refuse(key, $"{key} is not said of a chart of profiles: each of its columns has a scale of its own, and none has positions along it.");
            foreach (var key in AxisKeys.Except(ProfileAxisKeys))
                if (axisElement.TryGetProperty(key, out _))
                    throw Refuse($"axis.{key}", $"axis.{key} is not said of a chart of profiles, whose axis is the names of its columns: what is said of a column stands in series[0].columns.");
            if (_opened.Count > 0) throw NotOpened(0);
            var asked = list.EnumerateArray().Select((s, i) => ProfileOf(s, $"series[{i}]")).ToList();
            var columns = ProfileColumns(asked);
            var axis = new ChartAxis { Values = values, Title = String(axisElement, "title", "axis") ?? "", Labels = [.. asked[0].Columns.Select(c => c.Title)] };
            var drawing = new ProfileDrawing { As = Bool(root, "matrix", "") == true ? ProfileShape.Matrix : ProfileShape.Lines, Columns = columns };
            var placed = Placed(asked.ConvertAll(own => ProfileRead(own, columns)));
            var first = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var (own, path, _, _, _, _) in placed)
            {
                if (!first.TryAdd(own.Id, path))
                    throw Refuse($"{path}.id", $"{path}.id \"{own.Id}\" is {first[own.Id]}'s too: each series needs an identity of its own.");
                Defined(path, () => new ChartDefinition(axis, [own]) { Profiles = drawing });
            }
            var notes = Notes(root);
            notes.AddRange(_remarks);
            return new ChartSpecReading(title, Defined("", () => new ChartDefinition(axis, [.. placed.Select(p => p.Series)], notes) { Profiles = drawing }))
            {
                Remarks = _remarks,
                Rows = RowsUnder(placed, null, values),
            };
        }

        // A series of Profiles as the spec says it, before its columns are read.
        private ProfileAsked ProfileOf(JsonElement s, string path)
        {
            Known(s, path, SeriesKeys);
            foreach (var other in SeriesKeys.Except(ProfileSeriesKeys))
                if (s.TryGetProperty(other, out _))
                    throw Refuse($"{path}.{other}", other is "x" or "y"
                        ? $"{path}.{other} is not a profile's: its rows are read on the columns named in columns, and stand at no position."
                        : $"{path}.{other} is not a profile's, whose rows say their value on each of its columns: it says {string.Join(", ", ProfileSeriesKeys[4..^1])} and {ProfileSeriesKeys[^1]}.");
            var id = String(s, "id", path) ?? throw Missing(path, "id", "a series' identity, unique in the chart");
            var name = String(s, "name", path) ?? throw Missing(path, "name", "its name in the legend and the tooltip");
            var handle = String(s, "data", path) ?? throw Missing(path, "data", "the Data Handle of the table its values are read from");
            var table = tables(handle) ?? throw Refuse($"{path}.data", $"{path}.data \"{handle}\" is not known: name a Data Handle a capability returned.");
            if (!s.TryGetProperty("columns", out var list) || list.ValueKind != JsonValueKind.Array || list.GetArrayLength() < 2)
                throw Refuse($"{path}.columns", $"{path}.columns lists the columns each row is read on, two or more, such as [\"delta\", {{\"column\": \"vega\", \"format\": \"#,##0\"}}].");
            var columns = list.EnumerateArray().Select((c, i) => ProfileColumnOf(c, $"{path}.columns[{i}]", handle, table)).ToList();
            for (var i = 0; i < columns.Count; i++)
                if (columns.FindIndex(c => c.Title == columns[i].Title) is var before && before < i)
                    throw Refuse(columns[i].At, $"{columns[i].At} is called \"{columns[i].Title}\", as {path}.columns[{before}] is, and nothing else tells their scales apart: give it a title of its own.");
            var label = Column(s, "label", path, handle, table, required: false);
            var key = Column(s, "key", path, handle, table, required: false);
            var split = Column(s, "split", path, handle, table, required: false);
            var isColoured = s.TryGetProperty("colour", out var colour);
            if (split is not null && isColoured)
                throw Refuse($"{path}.colour", $"{path}.colour is not said beside split: each value of the split has a colour of its own.");
            var line = s.TryGetProperty("line", out _) ? Choice(s, "line", path, Appearance.LinePatterns.ToDictionary(p => p), "its line's pattern") : null;
            var marker = s.TryGetProperty("marker", out _) ? Choice(s, "marker", path, Appearance.MarkerShapes.ToDictionary(m => m), "its markers' shape") : null;
            return new ProfileAsked(path, id, name, handle, table, columns, label, key, split, line, marker,
                isColoured ? Colour(colour, $"{path}.colour", handle, table) : null, String(s, "colourAs", path));
        }

        // A column of a series of Profiles, named alone or with what is said of its scale.
        private static ProfileColumnAsked ProfileColumnOf(JsonElement c, string at, string handle, IChartData table)
        {
            if (c.ValueKind == JsonValueKind.String)
            {
                var name = c.GetString()!;
                return table.Columns.Contains(name) ? new(at, at, name, name, null, null, null)
                    : throw Refuse(at, $"{at}: \"{handle}\" has no column \"{name}\"; its columns are {string.Join(", ", table.Columns)}.");
            }
            if (c.ValueKind != JsonValueKind.Object)
                throw Refuse(at, $"{at} is a column's name, or an object with its column, title, format, reversed and names.");
            Known(c, at, ProfileColumnKeys);
            var column = Column(c, "column", at, handle, table, required: true)!;
            var title = String(c, "title", at);
            if (title is not null && string.IsNullOrWhiteSpace(title))
                throw Refuse($"{at}.title", $"{at}.title is empty: it is what stands over the column's scale.");
            return new(at, $"{at}.column", column, title ?? column, String(c, "format", at), Bool(c, "reversed", at), c.TryGetProperty("names", out var names) ? ColumnNames(names, $"{at}.names") : null);
        }

        // The names a column of a series of Profiles holds, in the order its scale runs.
        private static List<string> ColumnNames(JsonElement list, string at)
        {
            if (list.ValueKind != JsonValueKind.Array || list.GetArrayLength() == 0 || list.EnumerateArray().Any(n => n.ValueKind != JsonValueKind.String))
                throw Refuse(at, $"{at} lists the names the column holds in the order its scale runs, such as [\"AAA\", \"AA\", \"A\"].");
            var names = list.EnumerateArray().Select(n => n.GetString()!).ToList();
            return names.Where((n, i) => names.IndexOf(n) < i).FirstOrDefault() is { } twice
                ? throw Refuse(at, $"{at} lists \"{twice}\" twice, and a name has one place on a scale.") : names;
        }

        // The scales every series of a chart of Profiles stands on: a column of text is one of names, those the spec lists and then the others in the order
        // the rows first hold them.
        private List<ProfileColumn> ProfileColumns(List<ProfileAsked> asked)
        {
            var first = asked[0].Columns;
            foreach (var other in asked.Skip(1))
            {
                if (!other.Columns.Select(c => c.Title).SequenceEqual(first.Select(c => c.Title)))
                    throw Refuse($"{other.Path}.columns", $"{other.Path}.columns are called {Titles(other.Columns)}, and series[0].columns {Titles(first)}: the series of a chart stand on the same scales, in the same order.");
                foreach (var (i, column) in other.Columns.Index())
                {
                    var own = first[i];
                    var differs = column.Format is not null && column.Format != own.Format ? "format" : column.Reversed is not null && column.Reversed != own.Reversed ? "reversed"
                        : column.Names is not null && (own.Names is null || !column.Names.SequenceEqual(own.Names)) ? "names" : null;
                    if (differs is not null)
                        throw Refuse($"{column.At}.{differs}", $"{column.At}.{differs} is not what series[0].columns[{i}] says: the series stand on one scale, so it is said once, of the first.");
                }
            }
            return first.Select((column, i) =>
            {
                var held = asked.SelectMany(s => Enumerable.Range(0, s.Table.RowCount).Select(r => (Value: s.Table.Value(s.Columns[i].Column, r), At: s.Columns[i].Path, s.Handle, Row: r))).Where(h => h.Value is not null).ToList();
                if (column.Names is null && held.Select(h => h.Value).FirstOrDefault() is not (string or bool))
                {
                    if (column.Format is not null && Profiles.CodeRefusal(column.Title, column.Format) is { } problem)
                        throw Refuse($"{column.At}.format", $"{column.At}.format: {problem}");
                    return new ProfileColumn { FormatCode = column.Format, Reversed = column.Reversed ?? false };
                }
                if (column.Format is not null)
                    throw Refuse($"{column.At}.format", $"{column.At}.format writes numbers, and \"{column.Column}\" holds names, which are written as they are.");
                var said = held.Select(h => ProfileName(h.Value, h.At, h.Handle, h.Row)).Distinct().ToList();
                if (column.Names is not null)
                {
                    RemarkUnheld(column.Column, column.Names, said);
                    RemarkUnlisted(column.Column, column.Names, said);
                }
                return new ProfileColumn { Names = [.. (column.Names ?? []).Union(said)], Reversed = column.Reversed ?? false };
            }).ToList();

            static string Titles(IEnumerable<ProfileColumnAsked> columns) => string.Join(", ", columns.Select(c => $"\"{c.Title}\""));
        }

        private static string ProfileName(object? value, string path, string handle, int row) => OrBlank(RowName(value, path, handle, row, "the names of a column"));

        // The rows of a series of Profiles, read on the chart's scales.
        private static SeriesRead ProfileRead(ProfileAsked asked, List<ProfileColumn> scales)
        {
            var (path, id, name, handle, table, columns, label, key, split, line, marker, colour, colourAs) = asked;
            var places = scales.ConvertAll(s => s.Names?.Index().ToDictionary(n => n.Item, n => n.Index, StringComparer.Ordinal));
            var rows = Enumerable.Range(0, table.RowCount).Select(r => new ChartProfile(
                columns.Select((c, i) => table.Value(c.Column, r) is not { } value ? null
                    : places[i] is { } among ? ChartValue.Of((decimal)among[ProfileName(value, c.Path, handle, r)]) : ValueOf(value, c.Path, handle, r)).ToArray(),
                label is null ? null : Text(table.Value(label, r)), key is null ? null : Key(table.Value(key, r), $"{path}.key", handle, r))).ToArray();
            return new SeriesRead(ChartSeries.Rows(id, name, rows) with { ColourBy = colour }, split is null ? null : SplitValues(table, split, $"{path}.split", handle, _ => true), line, marker, colourAs, null,
                [.. Enumerable.Range(0, rows.Length).Select(r => (double)r)], null, null, null, null, false, null, handle, new SeriesOrigin(table, null, split, key, null, null, null));
        }

        // The rows each point was read from (ADR-0936), sought for a series the first time one of its points is asked about: a chart nobody selects in seeks none.
        private Func<string, double, object?, ChartPointRows> RowsUnder(List<PlacedSeries> placed, Bins? bins, AxisValues values)
        {
            var sought = new Dictionary<string, RowsOfPoints>(StringComparer.Ordinal);
            return (seriesId, position, rowKey) =>
            {
                var of = placed.Find(p => p.Series.Id == seriesId) ?? throw new ArgumentException($"This chart has no series '{seriesId}'.", nameof(seriesId));
                var (table, key) = (of.Own.Origin.Table, of.Own.Origin.Key);
                if (!sought.TryGetValue(seriesId, out var stood))
                {
                    sought[seriesId] = stood = new([], [], []);
                    for (var r = 0; r < table.RowCount; r++)
                    {
                        // A Profile, a Part, a Flow and a Node stand at their place among their series' own (ADR-0949, ADR-0950, ADR-0951, ADR-0954).
                        if ((of.Series.Kind is not (SeriesKind.Profile or SeriesKind.Part or SeriesKind.Flow or SeriesKind.Node) ? PlaceOf(of, r, bins, values) : IsOfSplit(of, r) ? stood.All.Count : null) is not { } at) continue;
                        stood.All.Add(r);
                        AddTo(stood.At, at, r);
                        if (key is not null) AddTo(stood.Keyed, Key(table.Value(key, r), "", of.Own.Handle, r), r);
                        else if ((of.Series.Parts?[(int)at].Row ?? of.Series.Flows?[(int)at].Row) is { } own) AddTo(stood.Keyed, own, r);
                    }
                }
                // The bar a walk adds after its last row is all of them added up (ADR-0751), and a point that has a Row Key is known by it (ADR-0935).
                var rows = of.Sum is { } sum && _labels.Find([sum]) == position ? stood.All
                    : rowKey is null || key is null && of.Series.Parts is null && of.Series.Flows is null ? stood.At.GetValueOrDefault(position) : stood.Keyed.GetValueOrDefault(rowKey);
                return of.Own.Origin.Summed is { } summed ? new ChartPointRows(of.Own.Handle, summed.Table, [.. (rows ?? []).SelectMany(r => summed.Rows[r]).Order()])
                    : new ChartPointRows(of.Own.Handle, table, rows is null ? [] : [.. rows]);
            };

            static void AddTo<K>(Dictionary<K, List<int>> rows, K key, int row) where K : notnull
            {
                if (rows.TryGetValue(key, out var own)) own.Add(row);
                else rows[key] = [row];
            }
        }

        // Whether a row of a series' table is of the split's value it is drawn as.
        private static bool IsOfSplit(PlacedSeries of, int row) =>
            of.Value is null || of.Own.Origin.Split is not { } split || SplitText(of.Own.Origin.Table.Value(split, row), "", of.Own.Handle, row) == of.Value;

        // Where along the axis a row of the series stands, or null for one none of its points was read from.
        private double? PlaceOf(PlacedSeries of, int row, Bins? bins, AxisValues values)
        {
            var (handle, counted, (table, x, _, _, stack, ends, _)) = (of.Own.Handle, of.Own.Counted, of.Own.Origin);
            if ((ends is not null && ends[row] is null) || of.Own.Depth is { } depth && !depth.Meant[row]) return null;
            if (!IsOfSplit(of, row)) return null;
            if (x is null) return stack is null ? null : _labels.Find([stack]);
            if (counted is not null) return bins?.MiddleOf(counted[row]);
            return values == AxisValues.Labels && table.Value(x, row) is string category
                ? _labels.Find([.. GroupNames(table, row, handle), category])
                : Position(table.Value(x, row), values, "", handle, row);
        }

        // What an amount that is a count does not say beside its x (ADR-0903).
        private static readonly (string Key, string Why)[] CountRefuses =
        [
            ("y", "is left out where axis.bins divides x: the amount is how many of its rows each bin holds"),
            ("label", "names one row, and a bar over a bin stands for every row in it"),
            ("key", "names one row, and a bar over a bin stands for every row in it"),
            ("noRow", "is left out where axis.bins divides x: a bin that holds no row is 0 as it is"),
            ("target", "is one value a position, and a bar over a bin is how many rows it holds"),
            ("forecast", "marks single rows, and a bar over a bin stands for every row in it: name the column in split, and each of its values is counted apart"),
        ];

        // The bins an axis of numbers is divided into, as the spec asks for them (ADR-0903).
        private static (double? Width, int? Count)? BinsOfAxis(JsonElement axis, AxisValues values, AxisScale? scale, JsonElement series)
        {
            if (!axis.TryGetProperty("bins", out _)) return null;
            const string at = "axis.bins";
            var e = Object(axis, "bins", "axis");
            Known(e, at, BinKeys);
            if (values != AxisValues.Numbers)
                throw Refuse(at, $"{at} divides an axis of numbers, and axis.values is \"{(values == AxisValues.Dates ? "dates" : "labels")}\".");
            if (scale is AxisScale.Categories or AxisScale.Logarithmic)
                throw Refuse("axis.scale", $"axis.scale \"{(scale == AxisScale.Categories ? "categories" : "logarithmic")}\" is not said beside bins: each is one width of the axis' own units.");
            var (hasWidth, hasCount) = (e.TryGetProperty("width", out var width), e.TryGetProperty("count", out var count));
            if (hasWidth && hasCount)
                throw Refuse($"{at}.count", $"{at}.count is not said beside width, which says how many bins there are.");
            var wide = 0d;
            if (hasWidth && !(width.ValueKind == JsonValueKind.Number && width.TryGetDouble(out wide) && double.IsFinite(wide) && wide > 0))
                throw Refuse($"{at}.width", $"{at}.width is a number above zero: how wide each bin is, in the units of x.");
            var many = 0;
            if (hasCount && !(count.ValueKind == JsonValueKind.Number && count.TryGetInt32(out many) && many is >= 1 and <= Bins.Most))
                throw Refuse($"{at}.count", $"{at}.count is a whole number from 1 to {Bins.Most.ToString("N0", CultureInfo.InvariantCulture)}: about how many bins there are to be.");
            if (!series.EnumerateArray().Any(s => s.ValueKind == JsonValueKind.Object && s.TryGetProperty("kind", out var kind) && kind.ValueKind == JsonValueKind.String && kind.GetString() == "amount"))
                throw Refuse(at, $"{at} counts the rows of an amount in each bin, and the chart has none: a histogram is a series of kind amount that names data and x, and no y.");
            return (hasWidth ? wide : null, hasCount ? many : null);
        }

        // The series that count their rows, each counted in one set of bins made of what they all hold, whose note says the width and the rule (ADR-0903).
        private (Bins? Bins, List<PlacedSeries> Placed) Counted(List<PlacedSeries> placed, (double? Width, int? Count)? rule)
        {
            if (rule is not { } asked) return (null, placed);
            var bins = Defined("axis.bins", () => Bins.Of(placed.SelectMany(p => p.Counted ?? []), asked.Width, asked.Count));
            _remarks.Add(bins.Note);
            return (bins, placed.ConvertAll(p => p.Counted is null ? p : p with { Series = p.Series with { Points = bins.Count(p.Counted) } }));
        }

        // What a chart drawn round cannot be read with, refused by the path that says it (ADR-0902), before its rows are read.
        private static void CheckRound(string shape, JsonElement root, JsonElement axis, AxisValues values, JsonElement list)
        {
            var a = $"a {shape}";
            if (values != AxisValues.Labels)
                throw Refuse("axis.values", $"axis.values is \"{(values == AxisValues.Dates ? "dates" : "numbers")}\", and {a} is a circle for each name of an axis of labels.");
            if (Bool(axis, "down", "axis") == true)
                throw Refuse("axis.down", $"axis.down runs the names down an axis, and {a} has none.");
            foreach (var key in new[] { "referenceLines", "axisBreaks", "eventMarks" })
                if (root.TryGetProperty(key, out _))
                    throw Refuse(key, $"{key} stand on an axis, and {a} has none.");
            var own = list.EnumerateArray().Select((s, i) => (S: s, Path: $"series[{i}]")).Where(o => o.S.ValueKind == JsonValueKind.Object).ToList();
            foreach (var (s, path) in own)
            {
                if (s.TryGetProperty("kind", out var said) && said.ValueKind == JsonValueKind.String && Kinds.TryGetValue(said.GetString()!, out var kind) && kind is not (SeriesKind.Amount or SeriesKind.Level))
                    throw Refuse($"{path}.kind", $"{path}.kind \"{said.GetString()}\" is no part of a whole: the slices of {a} are of kind amount or level.");
                if (String(s, "stack", path) is null)
                    throw Refuse($"{path}.stack", $"{path}.stack is missing: {a} is drawn of the shares of one stack, so every series names it, such as \"stack\": \"Exposure\".");
                if (Bool(s, "share", path) != true)
                    throw Refuse($"{path}.share", $"{path}.share is missing: {a} is drawn of shares, so every series says \"share\": true.");
                foreach (var key in new[] { "cumulative", "indicators" })
                    if (s.TryGetProperty(key, out _))
                        throw Refuse($"{path}.{key}", $"{path}.{key} {(key == "cumulative" ? "is a line" : "are lines")} along an axis, and {a} has none.");
            }
            if (list.GetArrayLength() == 1 && own is [var first] && String(first.S, "split", first.Path) is null)
                throw Refuse($"{first.Path}.split", $"{first.Path}.split is missing: the slices of {a} are its series, so split names the column whose values are the slices, and x the column of the circles; without x there is one circle.");
            var placed = own.ConvertAll(o => (o.Path, Is: String(o.S, "x", o.Path) is not null));
            var unplaced = placed.Find(o => !o.Is).Path;
            if (unplaced is not null && placed.Any(o => o.Is))
                throw Refuse($"{unplaced}.x", $"{unplaced}.x is missing: other series of the chart name theirs, and every series stands in the same circles.");
            if (unplaced is not null && axis.TryGetProperty("groups", out _))
                throw Refuse("axis.groups", "axis.groups says which groups the names in x stand in, and no series names x.");
        }

        // What a series of a heat map does not say, and why (ADR-0906).
        private static readonly (string Key, string Why)[] HeatRefuses =
        [
            ("stack", "colours do not add up to one"),
            ("cumulative", "its line would need a height"),
            ("indicators", "their lines would need a height"),
            ("form", "a cell draws no candle and no brick"),
            ("held", "a cell is of one position and holds nothing beyond it"),
            ("depth", "a cell is of one position and holds nothing beyond it"),
            ("interval", "a colour shows one value and no bounds around it"),
            ("target", "a colour has no height to read one against"),
            ("forecast", "a colour does not tell an expected value from an actual one"),
            ("fromZero", "its colours run over the values, and part at \"centre\" where that is given"),
            ("line", "a cell has no line"),
            ("marker", "a cell has no marker"),
            ("colourAs", "the colour is the value's"),
        ];

        // How a spec's series are read by colour (ADR-0906), and what they cannot be read with, refused by the path that says it before its rows are read.
        private static HeatMap HeatMapOf(JsonElement heat, JsonElement root, JsonElement axis, AxisScale? scale, JsonElement list)
        {
            if (heat.ValueKind != JsonValueKind.Object)
                throw Refuse("heatMap", "heatMap is a JSON object: {} reads every series as a row of colours, and \"centre\" is the value they part at, such as 0.");
            Known(heat, "heatMap", HeatMapKeys);
            double? centre = null;
            if (heat.TryGetProperty("centre", out var said))
                centre = said.ValueKind == JsonValueKind.Number && said.TryGetDouble(out var mid) && double.IsFinite(mid) ? mid
                    : throw Refuse("heatMap.centre", "heatMap.centre is the number the colours diverge from, such as 0.");
            if (root.TryGetProperty("round", out _))
                throw Refuse("round", "round is not said beside heatMap: they are two ways to draw one chart.");
            if (Bool(axis, "down", "axis") == true)
                throw Refuse("axis.down", "axis.down runs the positions down, where a heat map has its series: leave it out, or let split name the other column.");
            if (scale == AxisScale.Logarithmic)
                throw Refuse("axis.scale", "axis.scale \"logarithmic\" makes every column narrower than the last, and the columns of a heat map are each a step of the axis' own units.");
            foreach (var key in new[] { "referenceLines", "axisBreaks", "eventMarks", "stackLabels" })
                if (root.TryGetProperty(key, out _))
                    throw Refuse(key, $"{key} is not said beside heatMap, which has no heights: its values are colours.");
            var own = list.EnumerateArray().Select((s, i) => (S: s, Path: $"series[{i}]")).Where(o => o.S.ValueKind == JsonValueKind.Object).ToList();
            foreach (var (s, path) in own)
            {
                if (s.TryGetProperty("kind", out var named) && named.ValueKind == JsonValueKind.String && Kinds.TryGetValue(named.GetString()!, out var kind) && kind is not (SeriesKind.Amount or SeriesKind.Level))
                    throw Refuse($"{path}.kind", $"{path}.kind \"{named.GetString()}\" is no value a cell: the rows of a heat map are of kind amount or level.");
                foreach (var (key, why) in HeatRefuses)
                    if (s.TryGetProperty(key, out _))
                        throw Refuse($"{path}.{key}", $"{path}.{key} is not said beside heatMap: {why}.");
            }
            // The rows of one split series are named by the column's values, so its own name says what they are.
            var title = String(heat, "title", "heatMap")
                ?? (list.GetArrayLength() == 1 && own is [var only] && only.S.TryGetProperty("split", out _) ? String(only.S, "name", only.Path) : null);
            return new HeatMap { Centre = centre, Title = title };
        }

        private void Remark(string remark)
        {
            if (!_remarks.Contains(remark))
                _remarks.Add(remark);
        }

        // The stretches the vertical axes leave out (ADR-0945).
        private static List<AxisBreak> AxisBreaksOf(JsonElement list)
        {
            if (list.ValueKind != JsonValueKind.Array)
                throw Refuse("axisBreaks", "axisBreaks is a list of breaks, each with its axis, such as [{\"axis\": \"left\"}].");
            var breaks = new List<AxisBreak>();
            foreach (var b in list.EnumerateArray())
            {
                var path = $"axisBreaks[{breaks.Count}]";
                if (b.ValueKind != JsonValueKind.Object)
                    throw Refuse(path, $"{path} is a JSON object.");
                Known(b, path, AxisBreakKeys);
                var axis = b.TryGetProperty("axis", out _) ? Choice(b, "axis", path, Sides, "the vertical axis it is on") : AxisSide.Left;
                var panel = String(b, "panel", path) ?? "";
                ChartValue? End(string key) => b.TryGetProperty(key, out var e) ? ChartValue.Of(WrittenPlace(e, $"{path}.{key}", AxisValues.Numbers, "")) : null;
                breaks.Add(new AxisBreak { Axis = axis, Panel = panel, From = End("from"), To = End("to") });
            }
            return breaks;
        }

        // The lines the chart's values are read against (ADR-0814). One whose value the data does not hold is a remark and no
        // refusal: a saved chart is drawn again over rows that may hold it no more.
        private List<ReferenceLine> ReferenceLinesOf(JsonElement list, AxisValues values, List<SeriesRead> read, List<ChartSeries> series, List<ChartSeries> whole)
        {
            if (list.ValueKind != JsonValueKind.Array)
                throw Refuse("referenceLines", "referenceLines is a list of lines, each with its name and where it stands.");
            var lines = new List<ReferenceLine>();
            var i = 0;
            foreach (var l in list.EnumerateArray())
            {
                var path = $"referenceLines[{i++}]";
                if (l.ValueKind != JsonValueKind.Object)
                    throw Refuse(path, $"{path} is a JSON object.");
                Known(l, path, ReferenceLineKeys);
                var name = String(l, "name", path) ?? throw Missing(path, "name", "what the line is, such as Limit or Target");
                var axis = l.TryGetProperty("axis", out _)
                    ? Choice(l, "axis", path, new Dictionary<string, ReferenceAxis>
                    {
                        ["left"] = ReferenceAxis.Left,
                        ["right"] = ReferenceAxis.Right,
                        ["positions"] = ReferenceAxis.Positions,
                    }, "the axis it stands on")
                    : ReferenceAxis.Left;
                var panel = String(l, "panel", path);
                ReferenceTone? tone = l.TryGetProperty("tone", out _)
                    ? Choice(l, "tone", path, Tones, "what the line means")
                    : null;
                var reach = Bool(l, "reach", path) ?? true;
                if (l.TryGetProperty("at", out var at) && at.ValueKind == JsonValueKind.Object
                    && new[] { "mean", "median" }.FirstOrDefault(s => at.TryGetProperty(s, out _)) is { } statistic)
                {
                    if (Statistic(l, at, statistic, name, path, read, whole) is { } computed)
                        lines.Add(computed with { Tone = tone, Reach = reach });
                    continue;
                }
                var written = new List<string>();
                var held = true;
                ChartValue? End(string key)
                {
                    if (!l.TryGetProperty(key, out var e))
                        return null;
                    var value = LineValue(e, $"{path}.{key}", name, axis == ReferenceAxis.Positions ? values : null, written);
                    held &= value is not null;
                    return value;
                }
                var line = new ReferenceLine(name) { At = End("at"), From = End("from"), To = End("to"), Axis = axis, Panel = panel, Tone = tone, Reach = reach };
                // A band whose one end is not there is no band open to that side, so the line is left out. What it says of itself and of
                // its axis is held to the chart all the same: a Board reads its charts over no rows, where no column holds a value.
                var both = l.TryGetProperty("at", out _) && (l.TryGetProperty("from", out _) || l.TryGetProperty("to", out _));
                if (ReferenceLines.Refusal(held ? line : line with { At = 0.0, From = both ? 0.0 : null, To = null }, series) is { } refusal)
                    throw Refuse(path, $"{path}: {refusal}");
                if (!held)
                    continue;
                if (written.Count > 0)
                    Remark($"{name}: {string.Join(" and ", written)} {(written.Count == 1 ? "is" : "are")} written in the Chart Spec, not read from the data.");
                lines.Add(line);
            }
            return lines;
        }

        // What happened along the axis (ADR-0815): the rows of a table, or a mark the spec writes. A row with no name, or at a category no
        // point stands at, is a remark and no refusal, as the events are read again over tomorrow's rows.
        private List<EventMark> EventMarksOf(JsonElement list, AxisValues values, List<SeriesRead> read, ChartAxis chartAxis, List<ChartSeries> placed)
        {
            if (list.ValueKind != JsonValueKind.Array)
                throw Refuse("eventMarks", "eventMarks is a list, each the events of a table or one the spec writes.");
            var written = new List<string>();
            var marks = new List<EventMark>();
            var i = 0;
            foreach (var m in list.EnumerateArray())
            {
                var path = $"eventMarks[{i++}]";
                if (m.ValueKind != JsonValueKind.Object)
                    throw Refuse(path, $"{path} is a JSON object.");
                var ofRows = m.TryGetProperty("data", out _);
                if (!m.TryGetProperty("at", out var atElement) && !ofRows)
                    throw Refuse(path, $"{path} says neither data nor at: it is the events of a table, with data, x and label, or one the spec writes, with at and name.");
                Known(m, path, ofRows ? EventRowKeys : EventKeys);
                var series = EventSeries(m, path, read);
                ReferenceTone? tone = m.TryGetProperty("tone", out _) ? Choice(m, "tone", path, Tones, "what the event means") : null;
                if (ofRows)
                {
                    marks.AddRange(EventRows(m, path, values).Select(row => row with { Series = series, Tone = tone }));
                    continue;
                }
                var name = String(m, "name", path) ?? throw Missing(path, "name", "what happened, such as Rate cut");
                var text = String(m, "text", path);
                var at = WrittenPosition(atElement, $"{path}.at", name, values, atElement.ValueKind == JsonValueKind.Object ? "; the events of a table are read with data, x and label" : "");
                // A name that says nothing is refused wherever the mark stands.
                if (string.IsNullOrWhiteSpace(name) || at is not null)
                {
                    var mark = new EventMark(at ?? 0, name) { Text = text, Series = series, Tone = tone };
                    if (EventMarks.Refusal(mark, chartAxis, placed) is { } refusal)
                        throw Refuse(path, $"{path}: {refusal}");
                    written.Add(name);
                    marks.Add(mark);
                }
            }
            if (written.Count > 0)
                Remark($"Written in the Chart Spec, not read from the data: {string.Join(", ", written)}.");
            return marks;
        }

        // The series whose points an event is about, refused where one position is not one point.
        private static string? EventSeries(JsonElement m, string path, List<SeriesRead> read)
        {
            if (String(m, "series", path) is not { } id)
                return null;
            var at = $"{path}.series";
            var of = SeriesNamed(id, at, read);
            if (of.Split is not null)
                throw Refuse(at, $"{at} \"{id}\" is a split series, which has a point for each of its values at one position: leave series out.");
            if (of.Series.Kind == SeriesKind.Observation)
                throw Refuse(at, $"{at} \"{id}\" is an observation, whose points share positions: leave series out, or name the point by its own label.");
            return id;
        }

        // The events of a table, a row each.
        private List<EventMark> EventRows(JsonElement m, string path, AxisValues values)
        {
            var handle = String(m, "data", path) ?? throw Missing(path, "data", "the Data Handle of the table the events are read from");
            var table = tables(handle) ?? throw Refuse($"{path}.data", $"{path}.data \"{handle}\" is not known: name a Data Handle a capability returned.");
            var x = Column(m, "x", path, handle, table, required: true)!;
            var label = Column(m, "label", path, handle, table, required: true)!;
            var textColumn = Column(m, "text", path, handle, table, required: false);
            var where = Where(m, path, handle, table);
            var marks = new List<EventMark>();
            var nowhere = new List<(string Name, string Label)>();
            var several = new List<(string Name, string Label)>();
            var (meant, nameless) = (0, 0);
            for (var r = 0; r < table.RowCount; r++)
            {
                if (where is { } w && WhereText(table.Value(w.Column, r)) != w.Value)
                    continue;
                meant++;
                string? Said(string column) => WhereText(table.Value(column, r)) is var said && string.IsNullOrWhiteSpace(said) ? null : said;
                if (Said(label) is not { } name)
                {
                    nameless++;
                    continue;
                }
                var value = table.Value(x, r);
                var category = values == AxisValues.Labels ? value as string : null;
                var found = category is null ? [] : _labels.Named(category);
                if (category is not null && found.Count != 1)
                {
                    (found.Count == 0 ? nowhere : several).Add((name, category));
                    continue;
                }
                var at = category is null ? Position(value, values, $"{path}.x", handle, r) : found[0];
                marks.Add(new EventMark(at, name) { Text = textColumn is null ? null : Said(textColumn) });
            }
            if (where is { } narrowed && meant == 0)
                Remark($"No event of \"{handle}\" is shown: no row's \"{narrowed.Column}\" is \"{narrowed.Value}\".");
            if (nameless > 0)
                Remark($"{nameless.ToString("N0", CultureInfo.InvariantCulture)} {(nameless == 1 ? "row" : "rows")} of \"{handle}\" with no \"{label}\" {(nameless == 1 ? "is" : "are")} not shown.");
            foreach (var (events, why) in new[] { (nowhere, "no point stands at their"), (several, "more than one position is named by their") })
                if (events.Count > 3)
                    Remark($"{events.Count.ToString("N0", CultureInfo.InvariantCulture)} events of \"{handle}\" are not shown: {why} \"{x}\".");
                else
                    foreach (var (name, at) in events)
                        Category(at, name);
            return marks;
        }

        // The series of the chart a line or an event names by its id.
        private static SeriesRead SeriesNamed(string id, string path, List<SeriesRead> read) => read.Find(r => r.Series.Id == id)
            ?? throw Refuse(path, $"{path} \"{id}\" is no series of this chart: it names the id of a series, one of {string.Join(", ", read.Select(r => r.Series.Id))}.");

        private static readonly Dictionary<string, AxisSide> Sides = new() { ["left"] = AxisSide.Left, ["right"] = AxisSide.Right };
        private static readonly Dictionary<string, ReferenceTone> Tones = new() { ["negative"] = ReferenceTone.Negative, ["positive"] = ReferenceTone.Positive };

        // The line at a statistic of one of the chart's series, on that series' own axis; null where it has no value.
        private ReferenceLine? Statistic(JsonElement l, JsonElement at, string statistic, string name, string path, List<SeriesRead> read, List<ChartSeries> series)
        {
            Known(at, $"{path}.at", [statistic]);
            var id = String(at, statistic, $"{path}.at") ?? throw Missing($"{path}.at", statistic, "the id of the series it is of");
            var where = $"{path}.at.{statistic}";
            if (SeriesNamed(id, where, read).Split is not null)
                throw Refuse(where, $"{where} \"{id}\" is a split series, each of whose values has a {statistic} of its own.");
            foreach (var key in new[] { "from", "to", "axis", "panel" })
                if (l.TryGetProperty(key, out _))
                    throw Refuse($"{path}.{key}", $"{path}.{key} is not said beside a {statistic}: the line stands at one value, on the axis of its series.");
            var own = series.First(s => s.Id == id);
            if (own.Kind is SeriesKind.Level or SeriesKind.Observation && own.Points.All(p => p.Y is null))
            {
                Remark($"{name} is not shown: \"{own.Name}\" has no value to take the {statistic} of.");
                return null;
            }
            return Defined(where, () => statistic == "mean" ? ReferenceLine.Mean(own, name) : ReferenceLine.Median(own, name));
        }

        // Where a Reference Line stands: a number the spec writes, which `written` keeps; a date or a category across; or a
        // column's one value. `across` is what the positions are, for a line on their axis; null is answered where the data holds
        // no such value.
        private ChartValue? LineValue(JsonElement e, string path, string name, AxisValues? across, List<string> written)
        {
            if (e.ValueKind == JsonValueKind.Object)
                return Cell(e, path, name, across);
            if (WrittenPosition(e, path, name, across ?? AxisValues.Numbers, ", or the column it is read from: {\"data\": …, \"column\": …}") is not { } at)
                return null;
            if (e.ValueKind == JsonValueKind.Number)
                written.Add(at.ToString("R", CultureInfo.InvariantCulture));
            return ChartValue.Of(at);
        }

        // A place the spec writes: a category's name, a day or a moment of one, or a number; null where no point stands at the category. `or` is what
        // else may be said there.
        private double? WrittenPosition(JsonElement e, string path, string name, AxisValues across, string or = "") =>
            across == AxisValues.Labels && e.ValueKind == JsonValueKind.String ? Category(e.GetString()!, name) : WrittenPlace(e, path, across, or);

        // A place the spec writes that is no category's name: a day or a moment of one, or a number.
        private static double WrittenPlace(JsonElement e, string path, AxisValues across, string or = "")
        {
            switch (across)
            {
                case AxisValues.Labels:
                    throw Refuse(path, $"{path} is a category's name{or}.");
                case AxisValues.Dates:
                    var text = e.ValueKind == JsonValueKind.String ? e.GetString()! : null;
                    return Moments.Read(text) ?? throw Refuse(path, text is not null && Moments.NamesAZone(text)
                        ? $"{path} \"{text}\" names a zone, and a chart's positions have none: write the time as the data's own clock says it, such as \"2026-07-01 09:30\"."
                        : $"{path} is a date, such as \"2026-07-01\" or \"2026-07-01 09:30\"{or}.");
                default:
                    return e.ValueKind == JsonValueKind.Number && e.TryGetDouble(out var n) && double.IsFinite(n) ? n : throw Refuse(path, $"{path} is a number{or}.");
            }
        }

        // Where a category named alone or whole, "Europe / Other", stands. One name of several positions says none of them.
        private double? Category(string label, string name)
        {
            var found = _labels.Named(label);
            if (found.Count == 1)
                return found[0];
            Remark(found.Count == 0 ? $"{name} is not shown: no point stands at \"{label}\"."
                : $"{name} is not shown: {found.Count} positions are named \"{label}\"; name one whole, such as \"{_labels.NameOf(found[0])}\".");
            return null;
        }

        // The one value a column holds in the rows meant; null where no row holds one.
        private ChartValue? Cell(JsonElement e, string path, string name, AxisValues? across)
        {
            Known(e, path, CellKeys);
            var handle = String(e, "data", path) ?? throw Missing(path, "data", "the Data Handle of the table the value is read from");
            var table = tables(handle) ?? throw Refuse($"{path}.data", $"{path}.data \"{handle}\" is not known: name a Data Handle a capability returned.");
            var column = Column(e, "column", path, handle, table, required: true)!;
            var where = Where(e, path, handle, table);
            // Each value once, a category as its text.
            var found = new Dictionary<object, ChartValue>();
            for (var r = 0; r < table.RowCount; r++)
            {
                if ((where is { } w && WhereText(table.Value(w.Column, r)) != w.Value) || table.Value(column, r) is not { } value)
                    continue;
                if (across == AxisValues.Labels && value is string label)
                    found[label] = default;
                else if ((across is { } positions ? ChartValue.Of(Position(value, positions, $"{path}.column", handle, r)) : ValueOf(value, $"{path}.column", handle, r)) is { } read)
                    found[read.ToDouble()] = read;
            }
            var rows = where is { } narrowed ? $" where \"{narrowed.Column}\" is \"{narrowed.Value}\"" : "";
            if (found.Count > 1)
                throw Refuse($"{path}.column", $"{path}.column: \"{column}\" of \"{handle}\" holds {found.Count} values{rows}, and a line stands at one: "
                    + $"{(where is null ? "say in where which rows are meant" : "name a column in where that tells the row apart")}.");
            if (found.Count == 0)
            {
                Remark($"{name} is not shown: \"{column}\" of \"{handle}\" holds no value{rows}.");
                return null;
            }
            var (key, only) = found.First();
            return key is not string category ? only : Category(category, name) is { } at ? ChartValue.Of(at) : null;
        }

        // The rows meant, by what one of their columns holds; null where every row is.
        private static (string Column, string Value)? Where(JsonElement e, string path, string handle, IChartData table)
        {
            if (!e.TryGetProperty("where", out var where))
                return null;
            var at = $"{path}.where";
            if (where.ValueKind != JsonValueKind.Object)
                throw Refuse(at, $"{at} is a JSON object: a column, and what it equals in the rows meant.");
            Known(where, at, WhereKeys);
            var own = Column(where, "column", at, handle, table, required: true)!;
            return (own, (where.TryGetProperty("equals", out var equals) ? WrittenName(equals) : null)
                ?? throw Refuse($"{at}.equals", $"{at}.equals is text, or true or false: a number the column holds is written as text, such as \"1\", and a date as \"2026-07-01\"."));
        }

        // A value as WhereText names it, from what a spec writes, and null where that is neither text nor true or false: a moment is one however it is spelled,
        // `2026-07-01T09:30:00` or `2026-07-01 09:30` (ADR-0816).
        private static string? WrittenName(JsonElement value) => value.ValueKind switch
        {
            JsonValueKind.String => Moments.Read(value.GetString()) is { } moment ? Moments.Text(moment, Moments.ClockOf(moment)) : value.GetString()!,
            JsonValueKind.True or JsonValueKind.False => Text(value.GetBoolean()),
            _ => null,
        };

        // A value as a `where` names it: a date as its day, with its time where it has one, and any other as a `forecast` names it.
        private static string WhereText(object? value) => value switch
        {
            DateOnly d => Write(d),
            DateTime t when Moments.PositionOf(t) is var moment => Moments.Text(moment, Moments.ClockOf(moment)),
            _ => ColumnText(value),
        };

        // The chart's series: each the spec names, a split one as a series a value, with its look (ADR-0811).
        private static List<PlacedSeries> Placed(List<SeriesRead> read)
        {
            var placed = new List<PlacedSeries>();
            // The panel's splits of bars are counted apart from its others: a bar and a line of one colour are told apart.
            var splitIn = new Dictionary<(bool Bars, string Panel), int>();
            for (var i = 0; i < read.Count; i++)
            {
                var (series, split, line, marker, colourAs, sum, positions, expected, counted, spread, _, _, _, _, _) = read[i];
                if (split is null or { Count: 0 })
                    series = Boxed(series, spread, positions, Enumerable.Range(0, positions.Length));
                var path = $"series[{i}]";
                if (split is null)
                {
                    var colour = colourAs is null ? series.Id : ColourOf(read, colourAs, path);
                    placed.Add(new(colourAs is null && line is null && marker is null ? series : series with { Keys = new AppearanceKeys(colour, line, marker) }, path, sum, counted, read[i], null));
                    continue;
                }
                if (colourAs is not null)
                    throw Refuse($"{path}.colourAs", $"{path}.colourAs is not said beside split: each value of the split has a colour of its own.");
                var drawnAsBars = series.Kind is SeriesKind.Amount or SeriesKind.Change or SeriesKind.Distribution or SeriesKind.Span or SeriesKind.Stage;
                var nth = splitIn.GetValueOrDefault((drawnAsBars, series.Panel));
                splitIn[(drawnAsBars, series.Panel)] = nth + 1;
                var lineStyle = line ?? (nth > 0 && !drawnAsBars ? Appearance.LinePatterns[nth % Appearance.LinePatterns.Length] : null);
                // No rows, as where a Board checks a spec against what its inputs declare: the series stands, with no points.
                if (split.Count == 0)
                    placed.Add(new(series, path, sum, counted, read[i], null));
                foreach (var (value, rows) in split)
                {
                    var named = $"{series.Name} · {value}";
                    placed.Add(new((counted is null && spread is null ? RowsOf(series, rows) : Boxed(series, spread, positions, rows)) with
                    {
                        Id = $"{series.Id}/{value}",
                        Name = read.Count == 1 ? value : named,
                        // A bar has no pattern to tell a second split's from the first's by, so its values have colours of their own.
                        Keys = new AppearanceKeys(drawnAsBars && nth > 0 ? named : value, lineStyle, marker ?? (series.Kind is SeriesKind.Observation or SeriesKind.Profile ? value : null)),
                        Forecasts = expected is null ? [] : ForecastParts(positions, rows, expected),
                        Mirrored = series.Mirrored || read[i].Mirrored.Contains(value),
                    }, path, sum, counted is null ? null : rows.ConvertAll(r => counted[r]), read[i], value));
                }
            }
            return placed;
        }

        // The series as boxes of some of its rows, each of all their values at one position (ADR-0907).
        private static ChartSeries Boxed(ChartSeries s, Spread? spread, double[] positions, IEnumerable<int> rows) => spread is null ? s
            : s with { Distribution = spread.Boxes(rows.GroupBy(r => positions[r]).OrderBy(g => g.Key).Select(g => new DistributionGroup(g.Key, g.Select(r => spread.Values[r])))) };

        // The colour key of the series a colourAs names, for one that takes its colour (ADR-0811).
        private static string ColourOf(List<SeriesRead> read, string id, string path)
        {
            var at = $"{path}.colourAs";
            var other = read.Find(r => r.Series.Id == id)
                ?? throw Refuse(at, $"{at} \"{id}\" is no series of this chart: it names the id of the series whose colour it takes, one of {string.Join(", ", read.Select(r => r.Series.Id))}.");
            if (other.Split is not null)
                throw Refuse(at, $"{at} \"{id}\" is a split series, whose values each have a colour of their own.");
            if (other.ColourAs is not null)
                throw Refuse(at, $"{at} \"{id}\" takes its own colour from \"{other.ColourAs}\": name the series whose colour it is.");
            return other.Series.Id;
        }

        // A series over some of its rows: everything it holds one of a row goes with the row.
        private static ChartSeries RowsOf(ChartSeries s, IReadOnlyList<int> rows)
        {
            T[] Pick<T>(IReadOnlyList<T> of) => rows.Select(r => of[r]).ToArray();
            SeriesInterval? Bounds(SeriesInterval? iv) => iv is null ? null : iv with { Bounds = Pick(iv.Bounds) };
            // A price range's points are its bars' closes, and a span's where each ends, which setting those makes; no other kind's are set twice.
            var own = s.Kind == SeriesKind.PriceRange ? s with { Bars = Pick(s.Bars) } : s.Spans is { } spans ? s with { Spans = Pick(spans) }
                : s.Profiles is { } profiles ? s with { Profiles = Pick(profiles) }
                : s.Parts is { } parts ? s with { Parts = Pick(parts), ColourBy = s.ColourBy is { } by ? by with { Values = Pick(by.Values) } : null }
                : s.Flows is { } flows ? s with { Flows = Pick(flows) }
                : s.Nodes is { } nodes ? s with { Nodes = Pick(nodes) } : s with { Points = Pick(s.Points) };
            return own with
            {
                Interval = Bounds(s.Interval),
                XInterval = Bounds(s.XInterval),
                Target = s.Target is { } target ? target with { Values = Pick(target.Values) } : null,
                Details = s.Details.Select(d => d with { Values = Pick(d.Values) }).ToArray(),
            };
        }

        // A split column's values in the order the data first shows them, each with its rows (ADR-0811).
        private static List<SplitValue> SplitValues(IChartData table, string column, string path, string handle, Func<int, bool> meant)
        {
            var values = new List<SplitValue>();
            var index = new Dictionary<string, List<int>>(StringComparer.Ordinal);
            foreach (var r in Enumerable.Range(0, table.RowCount).Where(meant))
            {
                var value = SplitText(table.Value(column, r), path, handle, r);
                if (!index.TryGetValue(value, out var rows))
                    values.Add(new SplitValue(value, index[value] = rows = []));
                rows.Add(r);
            }
            return values.Count <= MostSplit ? values
                : throw Refuse(path, $"{path}: \"{column}\" of \"{handle}\" holds {values.Count} values, and a split draws at most {MostSplit} series: name a column of fewer values, or narrow the rows first.");
        }

        // A split's value as its series is named by it: a date as its day, a decimal without the zeros that write the
        // same number another way, and a missing or empty one (blank), as ExPivot names it.
        private static string SplitText(object? value, string path, string handle, int row) => OrBlank(RowName(value, path, handle, row, "a split's values"));

        private static string OrBlank(string name) => name.Length == 0 ? "(blank)" : name;

        // A value as the name of what its row belongs to; what is said where it is a time of day.
        private static string RowName(object? value, string path, string handle, int row, string what) => value switch
        {
            DateOnly d => Write(d),
            DateTime t when t.TimeOfDay == TimeSpan.Zero => Write(DateOnly.FromDateTime(t)),
            DateTime => throw Refuse(path, $"{path}: row {row + 1} of \"{handle}\" holds {Text(value)}, a time of day; {what} are text, numbers, days, or true and false."),
            _ => ColumnText(value),
        };

        // A value as a spec names it: a decimal without the zeros that write the same number another way.
        private static string ColumnText(object? value) =>
            value is decimal m && Text(m) is var written && written.Contains('.') ? written.TrimEnd('0').TrimEnd('.') : Text(value);

        // What each row's value is where it is a forecast (ADR-0812), and null where it was measured. A value no row holds is a
        // remark and no refusal: a saved chart is drawn again over rows that may hold no forecast any more.
        private string?[] Expected(JsonElement f, string path, SeriesKind kind, string kindText, string handle, IChartData table)
        {
            if (kind is SeriesKind.Observation or SeriesKind.PriceRange or SeriesKind.Distribution or SeriesKind.Span)
                throw Refuse(path, $"{path} belongs to a series with one value at a position, a level, a rateOverInterval, an amountPerPeriod, an amount or a change; kind \"{kindText}\" is none of these.");
            if (f.ValueKind != JsonValueKind.Object)
                throw Refuse(path, $"{path} is a JSON object: the column that says which rows are a forecast, and the values it holds there.");
            Known(f, path, ForecastKeys);
            var column = Column(f, "column", path, handle, table, required: true)!;
            if (!f.TryGetProperty("values", out var valuesElement) || valuesElement.ValueKind != JsonValueKind.Array || valuesElement.GetArrayLength() == 0)
                throw Refuse($"{path}.values", $"{path}.values is missing: it lists the values of \"{column}\" that mark a row as a forecast, such as [\"Forecast\"].");
            var wanted = valuesElement.EnumerateArray().Select((v, i) => v.ValueKind switch
            {
                JsonValueKind.String => v.GetString()!,
                JsonValueKind.True or JsonValueKind.False => Text(v.GetBoolean()),
                _ => throw Refuse($"{path}.values[{i}]", $"{path}.values[{i}] is text, or true or false: a number the column holds is written as text, such as \"1\"."),
            }).ToList();
            var meaning = String(f, "meaning", path);
            if (meaning is not null && string.IsNullOrWhiteSpace(meaning))
                throw Refuse($"{path}.meaning", $"{path}.meaning says what the values are, such as \"Forecast\", \"Estimate\" or \"Budget\"; leave it out to say the column's own value.");
            // The column's distinct values, in the order the data first shows them.
            var held = new List<string>();
            var known = new HashSet<string>(StringComparer.Ordinal);
            var expected = new string?[table.RowCount];
            for (var r = 0; r < expected.Length; r++)
            {
                var value = table.Value(column, r);
                var text = ColumnText(value);
                if (known.Add(text))
                    held.Add(text);
                // A column of true and false, or of numbers, marks a row without saying what it is.
                expected[r] = !wanted.Contains(text) ? null : meaning ?? (value is string && text.Length > 0 ? text : "Forecast");
            }
            RemarkUnheld(column, wanted, held);
            return expected;
        }

        // The names a column of Profiles holds and the spec's order leaves out: they stand after it, where nobody said they do.
        private void RemarkUnlisted(string column, IReadOnlyList<string> listed, List<string> held)
        {
            var others = held.Where(h => !listed.Contains(h)).ToList();
            if (others.Count == 0) return;
            var shown = string.Join(", ", others.Take(MostHeld).Select(h => $"\"{h}\""));
            Remark($"\"{column}\" holds {shown}{(others.Count > MostHeld ? $" and {others.Count - MostHeld} more" : "")} too, which its names leave out: {(others.Count == 1 ? "it stands" : "they stand")} after them.");
        }

        // The values of a column a spec names that no row holds, where there are rows; `held` is what they hold, each once, in the order they first do.
        private void RemarkUnheld(string column, IEnumerable<string> wanted, List<string> held)
        {
            if (held.Count == 0) return;
            var shown = string.Join(", ", held.Take(MostHeld).Select(h => $"\"{h}\""));
            foreach (var value in wanted.Where(w => !held.Contains(w)))
                Remark($"No row's \"{column}\" is \"{value}\": it holds {shown}{(held.Count > MostHeld ? $" and {held.Count - MostHeld} more" : "")}.");
        }

        // Whether an amount's bars run the other way from zero (ADR-0955), and which values of its split have bars that do.
        private (bool Whole, IReadOnlyList<string> Values) Mirrored(JsonElement s, string path, SeriesKind kind, string kindText, string? column, List<SplitValue>? split)
        {
            var at = $"{path}.mirrored";
            if (!s.TryGetProperty("mirrored", out var said) || said.ValueKind == JsonValueKind.Null) return (false, []);
            if (kind != SeriesKind.Amount)
                throw Refuse(at, $"{at} belongs to an amount, whose bars it runs the other way from zero: kind \"{kindText}\" has none that start there.");
            if (said.ValueKind is JsonValueKind.True or JsonValueKind.False) return (said.GetBoolean(), []);
            if (said.ValueKind != JsonValueKind.Array || said.GetArrayLength() == 0)
                throw Refuse(at, $"{at} is true or false, or beside split a list of its values whose bars run the other way, such as [\"Put\"].");
            if (column is null || split is null)
                throw Refuse(at, $"{at} lists values of split, and {path} names no column in split: say true for a series that runs the other way whole.");
            var wanted = said.EnumerateArray().Select((v, i) => v.ValueKind == JsonValueKind.String ? v.GetString()!
                : throw Refuse($"{at}[{i}]", $"{at}[{i}] is text: a value of split, as the series is named by it.")).ToList();
            RemarkUnheld(column, wanted, split.ConvertAll(v => v.Value));
            return (false, wanted);
        }

        // What the ends of a series' Spans are called, the column that says which end a row is, and which each is where one column holds both values: true for the
        // second, null for a row that is neither (ADR-0908). OfRows is null where the two values are two columns of a row.
        private sealed record EndsRead(SpanEnds? Ends, string Column, bool?[]? OfRows);

        private EndsRead EndsOf(JsonElement s, string path, string name, string handle, IChartData table)
        {
            var at = $"{path}.ends";
            var says = s.TryGetProperty("ends", out var said);
            if (!says || said.ValueKind == JsonValueKind.Array)
            {
                if (s.TryGetProperty("y", out _))
                    throw Refuse($"{path}.y", $"{path}.y is not read where a span's two values are columns, named in from and to; where one column holds both, a row each, ends says which row is which: {{\"column\": …, \"values\": [the first, the second]}}.");
                if (!says) return new EndsRead(null, "", null);
                if (said.GetArrayLength() != 2 || said.EnumerateArray().Any(v => v.ValueKind != JsonValueKind.String))
                    throw Refuse(at, $"{at} is what the two ends are called, the first and then the second, such as [\"2025\", \"2026\"].");
                return new EndsRead(new SpanEnds(said[0].GetString()!, said[1].GetString()!), "", null);
            }
            if (said.ValueKind != JsonValueKind.Object)
                throw Refuse(at, $"{at} is what the two ends are called, such as [\"2025\", \"2026\"], or the column that says which end a row is: {{\"column\": …, \"values\": [the first, the second]}}.");
            Known(said, at, EndKeys);
            foreach (var key in new[] { "from", "to" })
                if (s.TryGetProperty(key, out _))
                    throw Refuse($"{path}.{key}", $"{path}.{key} is not said beside a column of ends: y names the column that holds both values, a row each.");
            var column = Column(said, "column", at, handle, table, required: true)!;
            var wanted = said.TryGetProperty("values", out var list) && list.ValueKind == JsonValueKind.Array ? list.EnumerateArray().Select(WrittenName).ToList() : [];
            if (wanted is not [{ } from, { } to])
                throw Refuse($"{at}.values", $"{at}.values is the two values of \"{column}\" that say which end a row is, the first and then the second, such as [\"2025\", \"2026\"]; a number the column holds is written as text.");
            if (from == to)
                throw Refuse($"{at}.values", $"{at}.values names \"{from}\" twice, and nobody could tell the ends apart.");
            var texts = Enumerable.Range(0, table.RowCount).Select(r => WhereText(table.Value(column, r))).ToList();
            RemarkUnheld(column, [from, to], texts.Distinct(StringComparer.Ordinal).ToList());
            var others = texts.Count(t => t != from && t != to);
            if (others > 0)
                Remark($"{name}: {others.ToString("N0", CultureInfo.InvariantCulture)} of {texts.Count.ToString("N0", CultureInfo.InvariantCulture)} rows of \"{handle}\" {(others == 1 ? "has" : "have")} another \"{column}\" than {from} and {to}, and {(others == 1 ? "is" : "are")} not drawn.");
            return new EndsRead(new SpanEnds(from, to), column, texts.Select(t => t == from ? false : t == to ? true : (bool?)null).ToArray());
        }

        // The Spans of rows that hold both their values.
        private static ChartSpan[] WideSpans(JsonElement s, string path, string handle, IChartData table, double[] positions)
        {
            string Named(string key) => Column(s, key, path, handle, table, required: false)
                ?? throw Missing(path, key, "a span lies between the values of two columns, from and to, or of one, y, whose rows ends tells apart: {\"column\": …, \"values\": [the first, the second]}");
            var (from, to) = (Named("from"), Named("to"));
            return positions.Select((x, r) => new ChartSpan(x, ValueOf(table.Value(from, r), $"{path}.from", handle, r), ValueOf(table.Value(to, r), $"{path}.to", handle, r))).ToArray();
        }

        // The Spans of rows that each hold one end (ADR-0908), one for each position and value of the split, and the split's values with the Spans that are theirs.
        private (ChartSpan[] Spans, List<SplitValue>? Split) PairsOf(JsonElement s, string path, string handle, IChartData table, double[] positions, EndsRead ends, List<SplitValue>? split,
            string? splitColumn, AxisValues values)
        {
            var y = Column(s, "y", path, handle, table, required: true)!;
            var spans = new List<ChartSpan>();
            var parts = (split ?? [new SplitValue("", Enumerable.Range(0, positions.Length).ToList())]).ConvertAll(own =>
            {
                var held = new Dictionary<double, (int? From, int? To)>();
                var order = new List<double>();
                foreach (var r in own.Rows)
                {
                    if (ends.OfRows![r] is not { } second) continue;
                    var x = positions[r];
                    if (!held.TryGetValue(x, out var pair)) order.Add(x);
                    if ((second ? pair.To : pair.From) is { } before)
                        throw Refuse($"{path}.x", $"{path}.x: rows {before + 1} and {r + 1} of \"{handle}\" both stand at {PlaceOf(x, values)}{(split is null ? "" : $" with {splitColumn} \"{own.Value}\"")} and hold {ends.Column} \"{(second ? ends.Ends!.To : ends.Ends!.From)}\", and a span has one value at each end: {(split is null ? $"name the column that tells such rows apart {Apart(values)}" : "split by a column that tells them apart")}, or aggregate them first.");
                    held[x] = second ? pair with { To = r } : pair with { From = r };
                }
                ChartValue? Read(int? row) => row is { } r ? ValueOf(table.Value(y, r), $"{path}.y", handle, r) : null;
                var first = spans.Count;
                spans.AddRange(order.Select(x => new ChartSpan(x, Read(held[x].From), Read(held[x].To))));
                return new SplitValue(own.Value, Enumerable.Range(first, order.Count).ToList());
            });
            return (spans.ToArray(), split is null ? null : parts);
        }

        // Where the column that tells two rows of one position apart is named: two rows of one label may be two series' or two positions', the Other of two regions (ADR-0755).
        private string Apart(AxisValues values) => values == AxisValues.Labels && _groupColumns.Count == 0 ? "in split, or in axis.groups where they are two positions" : "in split";

        // A position as a refusal names it.
        private string PlaceOf(double x, AxisValues values) => values switch
        {
            AxisValues.Dates => Moments.Text(x, Moments.ClockOf(x)),
            AxisValues.Labels => _labels.NameOf((int)x),
            _ => Write(x),
        };

        // The Forecast Parts of a series drawn from these rows (ADR-0812): those after one another along the axis whose values are one
        // thing. Bars take their rows in any order.
        private static List<ForecastPart> ForecastParts(double[] positions, IEnumerable<int> rows, string?[] expected)
        {
            var parts = new List<ForecastPart>();
            string? before = null;
            foreach (var r in rows.OrderBy(r => positions[r]))
            {
                if (expected[r] is { } meaning)
                {
                    if (before == meaning)
                        parts[^1] = parts[^1] with { To = positions[r] };
                    else
                        parts.Add(new ForecastPart(positions[r], meaning) { To = positions[r] });
                }
                before = expected[r];
            }
            return parts;
        }

        // A line holds one value a position (ADR-0811): two rows at one are refused in the data's words, naming split,
        // since a long table read without it is the usual cause.
        private void OnePosition(double[] positions, List<SplitValue>? split, string? column, AxisValues values, string kind, string path, string handle, bool splittable, bool placed)
        {
            var holds = kind == "span" ? "a series has one span a position" : $"{("aeiou".Contains(kind[0]) ? "an" : "a")} {kind} holds one value a position";
            // Stages stand in no groups (ADR-0952).
            var apart = kind == "stage" ? "in split" : Apart(values);
            IEnumerable<(string? Value, IEnumerable<int> Rows)> lines =
                split is null ? [(null, Enumerable.Range(0, positions.Length))] : split.Select(v => ((string?)v.Value, (IEnumerable<int>)v.Rows));
            foreach (var (value, rows) in lines)
            {
                var seen = new Dictionary<double, int>();
                foreach (var r in rows)
                {
                    if (seen.TryAdd(positions[r], r))
                        continue;
                    if (!placed)
                        throw Refuse($"{path}.x", $"{path}.x is left out, so its rows are the slices of one circle, and rows {seen[positions[r]] + 1} and {r + 1} of \"{handle}\" are both {(value is null ? "one slice's" : $"the slice of {column} \"{value}\"")}: name the column whose values are circles of their own in x, or aggregate them first.");
                    var both = $"{path}.x: rows {seen[positions[r]] + 1} and {r + 1} of \"{handle}\" both stand at {PlaceOf(positions[r], values)}";
                    throw Refuse($"{path}.x", value is null
                        ? $"{both}, and {holds}: {(splittable ? $"name the column that tells such rows apart {apart}, or " : "")}aggregate them first."
                        : $"{both} with {column} \"{value}\", and {holds}: split by a column that tells them apart, or aggregate them first.");
                }
            }
        }

        private static List<string> Notes(JsonElement root)
        {
            var notes = new List<string>();
            if (root.TryGetProperty("notes", out var notesElement))
            {
                if (notesElement.ValueKind != JsonValueKind.Array)
                    throw Refuse("notes", "notes is a list of lines.");
                var n = 0;
                foreach (var line in notesElement.EnumerateArray())
                {
                    if (line.ValueKind != JsonValueKind.String)
                        throw Refuse($"notes[{n}]", $"notes[{n}] is a line of text.");
                    notes.Add(line.GetString()!);
                    n++;
                }
            }
            return notes;
        }

        // A 3D surface (ADR-0274): a grid its rows lie on, or the Consumer's triangles over keyed nodes
        // (ADR-0311); its colours' centre (ADR-0310) and its scales (ADR-0312). Nothing is interpolated:
        // rows that form no grid are refused, as SurfaceDefinition.FromPoints refuses them.
        private SurfaceDefinition Surface(JsonElement s, string path, IReadOnlyList<string> notes)
        {
            if (s.ValueKind != JsonValueKind.Object) throw Refuse(path, $"{path} is a JSON object.");
            Known(s, path, SurfaceKeys);
            var handle = String(s, "data", path) ?? throw Missing(path, "data", "the Data Handle of the table of its points");
            var table = tables(handle) ?? throw Refuse($"{path}.data", $"{path}.data \"{handle}\" is not known: name a Data Handle a capability returned.");
            var (x, y, z) = (Column(s, "x", path, handle, table, required: true)!, Column(s, "y", path, handle, table, required: true)!, Column(s, "z", path, handle, table, required: true)!);
            var (xTitle, yTitle, zTitle) = (String(s, "xTitle", path) ?? x, String(s, "yTitle", path) ?? y, String(s, "zTitle", path) ?? z);
            var scales = new Dictionary<string, AxisScale> { ["categories"] = AxisScale.Categories, ["proportional"] = AxisScale.Proportional, ["logarithmic"] = AxisScale.Logarithmic };
            AxisScale? ScaleOf(string key) => s.TryGetProperty(key, out _) ? Choice(s, key, path, scales, "how its values are placed") : null;
            var (xScale, yScale) = (ScaleOf("xScale"), ScaleOf("yScale"));
            var zScale = s.TryGetProperty("zScale", out _)
                ? Choice(s, "zScale", path, new Dictionary<string, AxisScale> { ["proportional"] = AxisScale.Proportional, ["logarithmic"] = AxisScale.Logarithmic }, "how the values are placed up")
                : AxisScale.Proportional;
            double? centre = null;
            if (s.TryGetProperty("centre", out var centreElement))
            {
                if (centreElement.ValueKind != JsonValueKind.Number || !centreElement.TryGetDouble(out var mid) || !double.IsFinite(mid))
                    throw Refuse($"{path}.centre", $"{path}.centre is a finite number.");
                centre = mid;
            }
            var flat = Bool(s, "flat", path) == true;
            double[]? contours = null;
            if (s.TryGetProperty("contours", out var contoursElement))
            {
                contours = contoursElement.ValueKind == JsonValueKind.Array && contoursElement.GetArrayLength() > 0
                    && contoursElement.EnumerateArray().All(l => l.ValueKind == JsonValueKind.Number && l.TryGetDouble(out var at) && double.IsFinite(at))
                    ? [.. contoursElement.EnumerateArray().Select(l => l.GetDouble())] : [];
                if (contours.Length == 0 || contours.Skip(1).Zip(contours, (l, before) => l <= before).Any(falls => falls))
                    throw Refuse($"{path}.contours", $"{path}.contours is a list of the numbers contour lines are drawn at, one at least, each above the one before it.");
            }
            var method = String(s, "method", path);
            var (xFormat, yFormat, zFormat) = (String(s, "xFormat", path), String(s, "yFormat", path), String(s, "zFormat", path));
            if (ChartCodes.Read(zFormat) is ({ } zCode, var zRead, var zRefusal))
                Defined($"{path}.zFormat", () => ChartCodes.CheckZ(zTitle, null, zCode, zRead, zRefusal));
            var rows = table.RowCount;
            var zs = new ChartValue?[rows];
            for (var r = 0; r < rows; r++)
                zs[r] = ValueOf(table.Value(z, r), $"{path}.z", handle, r);

            SurfaceDefinition surface;
            if (s.TryGetProperty("triangles", out var trianglesElement))
            {
                var at = $"{path}.triangles";
                foreach (var gridOnly in new[] { "interpolated", "method" })
                    if (s.TryGetProperty(gridOnly, out _))
                        throw Refuse($"{path}.{gridOnly}", $"{path}.{gridOnly} belongs to a grid; a mesh's nodes are its values, and between them it is read linearly on its triangles, which it says.");
                var key = Column(s, "key", path, handle, table, required: false)
                    ?? throw Missing(path, "key", "a triangle names its nodes by key, so the nodes say which column holds theirs");
                var nodes = new SurfaceNode[rows];
                var index = new Dictionary<string, int>(StringComparer.Ordinal);
                for (var r = 0; r < rows; r++)
                {
                    var name = Key(table.Value(key, r), $"{path}.key", handle, r);
                    if (!index.TryAdd(name, r))
                        throw Refuse($"{path}.key", $"{path}.key: rows {index[name] + 1} and {r + 1} of \"{handle}\" are both keyed {name}; a triangle could not say which it names.");
                    nodes[r] = new SurfaceNode(MeshPosition(table.Value(x, r), $"{path}.x", handle, r), MeshPosition(table.Value(y, r), $"{path}.y", handle, r), zs[r]);
                }
                if (trianglesElement.ValueKind != JsonValueKind.Object) throw Refuse(at, $"{at} is a JSON object.");
                Known(trianglesElement, at, TriangleKeys);
                var triangleHandle = String(trianglesElement, "data", at) ?? throw Missing(at, "data", "the Data Handle of the triangles' table");
                var triangleTable = tables(triangleHandle) ?? throw Refuse($"{at}.data", $"{at}.data \"{triangleHandle}\" is not known: name a Data Handle a capability returned.");
                var corners = new[] { "a", "b", "c" }.Select(c => (Key: c, Column: Column(trianglesElement, c, at, triangleHandle, triangleTable, required: true)!)).ToArray();
                var triangles = new SurfaceTriangle[triangleTable.RowCount];
                for (var r = 0; r < triangles.Length; r++)
                {
                    var n = corners.Select(c =>
                    {
                        var name = Key(triangleTable.Value(c.Column, r), $"{at}.{c.Key}", triangleHandle, r);
                        return index.TryGetValue(name, out var i) ? i
                            : throw Refuse($"{at}.{c.Key}", $"{at}.{c.Key}: row {r + 1} of \"{triangleHandle}\" names node {name}, but no node is keyed {name}.");
                    }).ToArray();
                    triangles[r] = new SurfaceTriangle(n[0], n[1], n[2]);
                }
                foreach (var (key0, scale) in new[] { ("xScale", xScale), ("yScale", yScale) })
                    if (scale == AxisScale.Categories)
                        throw Refuse($"{path}.{key0}", $"{path}.{key0} \"categories\": a mesh's nodes are placed by their position, proportionally or logarithmically.");
                // The axes as the mesh holds them: a code that writes two of their positions alike is refused (ADR-0420).
                Defined($"{path}.xFormat", () => SurfaceAxis.Of(xTitle, nodes.Select(n => n.X).Distinct().Order()) with { FormatCode = xFormat });
                Defined($"{path}.yFormat", () => SurfaceAxis.Of(yTitle, nodes.Select(n => n.Y).Distinct().Order()) with { FormatCode = yFormat });
                surface = Defined(path, () => SurfaceDefinition.FromTriangles(nodes, triangles, xTitle, yTitle, zTitle,
                    xScale: xScale ?? AxisScale.Proportional, yScale: yScale ?? AxisScale.Proportional, notes: notes,
                    xFormatCode: xFormat, yFormatCode: yFormat, zFormatCode: zFormat));
            }
            else
            {
                if (s.TryGetProperty("key", out _))
                    throw Refuse($"{path}.key", $"{path}.key belongs to a mesh, whose triangles name its nodes; a grid's points stand at their x and y.");
                var xs = GridValues(table, x, $"{path}.x", $"{path}.xScale", handle, xScale);
                var ys = GridValues(table, y, $"{path}.y", $"{path}.yScale", handle, yScale);
                var xIndex = xs.Values.Select((v, i) => (v, i)).ToDictionary(t => t.v, t => t.i);
                var yIndex = ys.Values.Select((v, i) => (v, i)).ToDictionary(t => t.v, t => t.i);
                var grid = ys.Values.Select(_ => new ChartValue?[xs.Values.Count]).ToArray();
                var marked = ys.Values.Select(_ => new bool[xs.Values.Count]).ToArray();
                var taken = ys.Values.Select(_ => new bool[xs.Values.Count]).ToArray();
                var interpolated = Column(s, "interpolated", path, handle, table, required: false);
                if (interpolated is not null && method is null)
                    throw Missing(path, "method", "a surface that marks values interpolated names the method they were made with, which the chart says (ADR-0257)");
                for (var r = 0; r < rows; r++)
                {
                    var (i, j) = (xIndex[xs.Of[r]], yIndex[ys.Of[r]]);
                    if (taken[j][i])
                        throw Refuse($"{path}.x", $"{path}: two rows of \"{handle}\" lie at {xTitle} {Write(xs.Of[r])} and {yTitle} {Write(ys.Of[r])}, the second row {r + 1}; a grid point holds one value.");
                    taken[j][i] = true;
                    grid[j][i] = zs[r];
                    if (interpolated is not null)
                        marked[j][i] = Flag(table.Value(interpolated, r), $"{path}.interpolated", handle, r);
                }
                // A row that alone holds its x, or its y, joins a surface only by interpolation, which is not the chart's.
                // Counted once over the rows, each value looked up by its index on the axis.
                foreach (var (axisValues, of, index, title, other, key0) in new[] { (xs.Values, xs.Of, xIndex, xTitle, yTitle, "x"), (ys.Values, ys.Of, yIndex, yTitle, xTitle, "y") })
                {
                    var held = new int[axisValues.Count];
                    foreach (var o in of)
                        held[index[o]]++;
                    foreach (var v in axisValues)
                        if (held[index[v]] < 2)
                            throw Refuse($"{path}.{key0}", $"{path}.{key0}: {title} {Write(v)} has a value at only one {other}. Rows that form no grid join a surface only by interpolation, which the chart does not choose: have the capability interpolate them onto a grid and name its method, or hand its own triangles.");
                }
                var xAxis = Defined($"{path}.xFormat", () => GridAxis(xTitle, xs.Values, xScale, xFormat));
                var yAxis = Defined($"{path}.yFormat", () => GridAxis(yTitle, ys.Values, yScale, yFormat));
                surface = Defined(path, () => new SurfaceDefinition(xAxis, yAxis, grid, zTitle, null, method,
                    interpolated is null ? null : marked.Select(m => (IReadOnlyList<bool>)m).ToArray(), notes) { ZFormatCode = zFormat });
            }
            return Defined(path, () => surface with { ZScale = zScale, Centre = centre, Flat = flat, Contours = contours });
        }

        // A grid axis' values, each row's value among them: numbers and dates in order, labels as the data
        // first shows them; one kind a column.
        private static (IReadOnlyList<object> Values, object[] Of) GridValues(IChartData table, string column, string path, string scalePath, string handle, AxisScale? scale)
        {
            var of = new object[table.RowCount];
            Type? kind = null;
            for (var r = 0; r < of.Length; r++)
            {
                var value = table.Value(column, r);
                object placed = value switch
                {
                    null => throw Refuse(path, $"{path}: row {r + 1} of \"{handle}\" has no position; a point needs one."),
                    DateOnly d => d,
                    DateTime t when t.TimeOfDay == TimeSpan.Zero => DateOnly.FromDateTime(t),
                    DateTime => throw Refuse(path, $"{path}: row {r + 1} of \"{handle}\" holds {Text(value)}, a time of day; a surface places days."),
                    string label => label,
                    _ => ValueOf(value, path, handle, r)!.Value.ToDouble(),
                };
                kind ??= placed.GetType();
                if (placed.GetType() != kind)
                    throw Refuse(path, $"{path}: row {r + 1} of \"{handle}\" holds \"{Text(value)}\", but the rows before it hold {(kind == typeof(double) ? "numbers" : kind == typeof(DateOnly) ? "dates" : "labels")}; an axis places one kind of value.");
                of[r] = placed;
            }
            if (scale is AxisScale.Proportional or AxisScale.Logarithmic && kind is not null && kind != typeof(double))
                throw Refuse(scalePath, $"{scalePath}: only numbers are placed by value; {path}'s {(kind == typeof(DateOnly) ? "dates" : "labels")} are placed evenly, as categories.");
            var distinct = of.Distinct().ToList();
            if (kind != typeof(string))
                distinct.Sort(Comparer<object>.Default);
            return (distinct, of);
        }

        private static SurfaceAxis GridAxis(string title, IReadOnlyList<object> values, AxisScale? scale, string? formatCode) =>
            new(title, values, formatCode is null ? Format(values) : null) { Scale = scale ?? AxisScale.Categories, FormatCode = formatCode };

        private static Func<object, string>? Format(IReadOnlyList<object> values) =>
            values.Count > 0 && values[0] is DateOnly ? o => ((DateOnly)o).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : null;

        private static string Write(object value) => value is DateOnly d ? d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : Text(value);

        private static double MeshPosition(object? value, string path, string handle, int row) =>
            ValueOf(value, path, handle, row) is { } v ? v.ToDouble()
            : throw Refuse(path, $"{path}: row {row + 1} of \"{handle}\" has no position; a node needs one in the plane.");

        // Each walk with the bar it asks for after its last row, which holds no value: the chart adds it up (ADR-0751).
        private List<PlacedSeries> Summed(List<PlacedSeries> placed)
        {
            var taken = placed.Where(own => own.Sum is { } sum && _labels.Has([sum])).Select(own => own.Sum).ToHashSet(StringComparer.Ordinal);
            return placed.ConvertAll(own =>
            {
                if (own.Sum is not { } sum) return own;
                if (taken.Contains(sum))
                    throw Refuse($"{own.Path}.sum", $"{own.Path}.sum \"{sum}\" is a row's label already: the bar added after the last row needs a name of its own.");
                return own with { Series = own.Series with { Points = [.. own.Series.Points, new ChartPoint(_labels.At([sum]), null) { Part = WalkPart.Sum }] } };
            });
        }

        // Meets the positions a group at a time, so that a group is one run of them wherever its rows stand (ADR-0755). A walk's rows keep
        // their order, which is what they add up in. What a series says wrongly is refused where the series is read.
        private void Gather(JsonElement list)
        {
            var series = list.EnumerateArray().Where(s => s.ValueKind == JsonValueKind.Object).ToList();
            if (_groupColumns.Count == 0 || series.Exists(s => Said(s, "kind") == "change")) return;
            var paths = new List<string[]>();
            foreach (var s in series)
            {
                if (Said(s, "data") is not { } handle || Said(s, "x") is not { } x || tables(handle) is not { } table) continue;
                if (!_groupColumns.Append(x).All(table.Columns.Contains)) continue;
                for (var r = 0; r < table.RowCount; r++)
                    if (table.Value(x, r) is string label)
                        paths.Add([.. GroupNames(table, r, handle), label]);
            }
            foreach (var path in LabelPositions.Gathered(paths))
                _labels.At(path);
            _gathered = true;

            static string? Said(JsonElement s, string key) =>
                s.TryGetProperty(key, out var said) && said.ValueKind == JsonValueKind.String ? said.GetString() : null;
        }

        // A series and its split with their rows along the axis, where the groups gathered it: a line joins its neighbours there (ADR-0755).
        private (ChartSeries Series, List<SplitValue>? Split) Along(ChartSeries series, List<SplitValue>? split, double[] positions)
        {
            return !_gathered || series.Kind is SeriesKind.Observation or SeriesKind.Amount ? (series, split) : Sorted(series, split, positions);
        }

        // A series and its split with their rows along the axis.
        private static (ChartSeries Series, List<SplitValue>? Split) Sorted(ChartSeries series, List<SplitValue>? split, double[] positions)
        {
            List<int> InOrder(IEnumerable<int> rows) => rows.OrderBy(r => positions[r]).ToList();
            return split is null ? (RowsOf(series, InOrder(Enumerable.Range(0, positions.Length))), split)
                : (series, split.ConvertAll(own => own with { Rows = InOrder(own.Rows) }));
        }

        // The order an axis of labels asks its names to stand in, checked against what the series are before their rows are read (ADR-0904).
        private static readonly Dictionary<string, string> IndicatorKinds = Indicator.Recipes.ToDictionary(r => r.Kind, r => r.Kind);

        // The indicators a series asks for, each kind with the numbers it reads (ADR-0940).
        private static List<IndicatorAsked> IndicatorsAsked(JsonElement s, string path)
        {
            if (!s.TryGetProperty("indicators", out var list)) return [];
            var at = $"{path}.indicators";
            if (list.ValueKind != JsonValueKind.Array || list.GetArrayLength() == 0)
                throw Refuse(at, $"{at} is a list of what is computed along the series, each with its kind, such as {{\"kind\": \"simpleAverage\", \"periods\": 20}}.");
            var asked = new List<IndicatorAsked>();
            foreach (var e in list.EnumerateArray())
            {
                var own = $"{at}[{asked.Count}]";
                if (e.ValueKind != JsonValueKind.Object)
                    throw Refuse(own, $"{own} is a JSON object: what is computed, its kind, and over how many rows.");
                Known(e, own, IndicatorKeys);
                var kind = Choice(e, "kind", own, IndicatorKinds, "what is computed along the series");
                var recipe = Indicator.Recipes.First(r => r.Kind == kind);
                List<string> reads = [.. recipe.Numbers.Select(n => n.Name), .. kind == "volumeWeightedPrice" ? ["restarts"] : Array.Empty<string>()];
                var numbers = new Dictionary<string, double>();
                var never = false;
                foreach (var key in e.EnumerateObject().Select(p => p.Name).Where(n => n != "kind"))
                {
                    if (!reads.Contains(key))
                        throw Refuse($"{own}.{key}", $"{own}.{key} is not read by kind \"{kind}\", which takes {(reads.Count == 0 ? "its kind alone" : string.Join(", ", reads))}.");
                    if (key == "restarts")
                    {
                        never = Choice(e, key, own, new Dictionary<string, bool> { ["daily"] = false, ["never"] = true }, "when what is added up begins again");
                        continue;
                    }
                    var value = e.GetProperty(key);
                    numbers[key] = value.ValueKind == JsonValueKind.Number && value.TryGetDouble(out var number) ? number
                        : throw Refuse($"{own}.{key}", $"{own}.{key} is a number, such as {Text(recipe.Numbers.First(n => n.Name == key).Default ?? 20)}.");
                }
                asked.Add(new(own, kind, numbers, never));
            }
            return asked;
        }

        // The form a series asks for its price in, with the numbers its kind reads (ADR-0943).
        private static FormAsked? AskedForm(JsonElement s, string path, SeriesKind kind, string kindText, AxisValues values)
        {
            if (!s.TryGetProperty("form", out var e)) return null;
            var at = $"{path}.form";
            if (e.ValueKind != JsonValueKind.Object)
                throw Refuse(at, $"{at} is a JSON object: the form the price is drawn in, such as {{\"kind\": \"renko\", \"box\": 500}}.");
            Known(e, at, FormKeys);
            var form = Choice(e, "kind", at, PriceForm.Kinds.ToDictionary(k => k), "the form the price is drawn in");
            if (kind is not (SeriesKind.PriceRange or SeriesKind.Level))
                throw Refuse(at, $"{at} is another form of a price, which a priceRange or a level holds, and kind \"{kindText}\" is none.");
            if (values != AxisValues.Dates)
                throw Refuse(at, $"{at} is of a price over time, and axis.values is \"{(values == AxisValues.Labels ? "labels" : "numbers")}\": it stands on dates.");
            string[] reads = form == "heikinAshi" ? [] : form == "renko" ? ["box"] : ["box", "reversal", "read"];
            var rule = new PriceForm.Rule(form);
            foreach (var key in e.EnumerateObject().Select(p => p.Name).Where(n => n != "kind"))
            {
                if (!reads.Contains(key))
                    throw Refuse($"{at}.{key}", $"{at}.{key} is not read by kind \"{form}\", which takes {(reads.Length == 0 ? "its kind alone" : string.Join(", ", reads))}.");
                if (key == "read")
                {
                    rule = rule with { Read = Choice(e, key, at, new Dictionary<string, FigureReading> { ["highLow"] = FigureReading.HighLow, ["close"] = FigureReading.Close }, "what the columns are read from") };
                    continue;
                }
                var value = e.GetProperty(key);
                if (value.ValueKind != JsonValueKind.Number || !value.TryGetDouble(out var number) || !double.IsFinite(number))
                    throw Refuse($"{at}.{key}", $"{at}.{key} is a number, such as {(key == "box" ? "500" : "3")}.");
                rule = key == "box" ? rule with { Box = number } : rule with { Reversal = number };
            }
            if (form != "heikinAshi" && s.TryGetProperty("indicators", out _))
                throw Refuse($"{path}.indicators", $"{path}.indicators have a value for each row, and {(form == "renko" ? "bricks" : "columns of X and O")} have no place for each: draw them beside the price's own rows, in a chart without form.");
            return new(at, rule);
        }

        // The form a series asks for, made of its rows; a line of the shares it reaches has none.
        private static PriceForm? FormOf(PlacedSeries p) =>
            p.Own.Form is not { } asked || p.Path.EndsWith(".cumulative", StringComparison.Ordinal) ? null
                : PriceForm.TryOf(p.Series, asked.Rule, out var refusal) ?? throw Refuse(asked.Path, $"{asked.Path}: {refusal}");

        // Every series, and after each the indicators it asks for (ADR-0940), with the lines their panels are read against. How each was computed is said once.
        private (List<PlacedSeries> Placed, List<ReferenceLine> Lines, Dictionary<string, double> PanelHeights) Indicated(List<PlacedSeries> placed)
        {
            var made = placed.ConvertAll(p =>
            {
                var own = new List<(string Path, Indicator Made)>();
                foreach (var a in p.Path.EndsWith(".cumulative", StringComparison.Ordinal) ? [] : p.Own.Indicators)
                {
                    if (Indicator.Refusal(p.Series, a.Kind, a.Numbers, a.NeverRestarts) is { } refusal)
                        throw Refuse(a.Path, $"{a.Path}: {refusal}");
                    var indicator = Indicator.Of(p.Series, a.Kind, a.Numbers, a.NeverRestarts);
                    if (own.Find(o => o.Made.Name == indicator.Name).Path is { } before)
                        throw Refuse(a.Path, $"{a.Path} is {before} again, {indicator.Name}: each is asked for once.");
                    own.Add((a.Path, indicator));
                }
                return (Of: p, Form: FormOf(p), Indicators: own);
            });
            // Where two series ask for one of the same name, each says whose it is.
            var all = made.SelectMany(m => m.Indicators.Select(i => (Of: m.Of.Series, i.Made))).ToList();
            foreach (var (of, form, own) in made)
            {
                if (form is null) continue;
                Remark(form.Note);
                if (own.Count > 0) Remark($"What is computed along {of.Series.Name} is of its own prices, not of the averaged candles.");
            }
            bool Shared(string name) => all.Count(i => i.Made.Name == name) > 1;
            foreach (var (of, own) in all)
                Remark(all.Exists(i => i.Made.Name == own.Name && i.Made.Note != own.Note) ? $"{of.Name} · {own.Note}" : own.Note);
            return ([.. made.SelectMany(m => m.Indicators.SelectMany(i => i.Made.Series.Select(s => m.Of with
                {
                    Path = i.Path, Sum = null, Counted = null, Series = Shared(i.Made.Name) ? s with { Name = $"{m.Of.Series.Name} · {s.Name}" } : s,
                })).Prepend(m.Form is { } form ? m.Of with { Series = form.Series with { Id = m.Of.Series.Id } } : m.Of))],
                [.. all.SelectMany(i => i.Made.ReferenceLines).DistinctBy(l => (l.Panel, l.Name))],
                all.SelectMany(i => i.Made.PanelHeights).DistinctBy(p => p.Key).ToDictionary());
        }

        private static AxisOrder? OrderOfAxis(JsonElement axis, AxisValues values, JsonElement list)
        {
            if (!axis.TryGetProperty("order", out _)) return null;
            const string at = "axis.order";
            var e = Object(axis, "order", "axis");
            Known(e, at, OrderKeys);
            if (values != AxisValues.Labels)
                throw Refuse(at, $"{at} arranges the names of an axis of labels, and axis.values is \"{(values == AxisValues.Dates ? "dates" : "numbers")}\", which have an order of their own.");
            if (axis.TryGetProperty("groups", out _))
                throw Refuse(at, $"{at} is not said beside groups: a name stands in its group, wherever its value would put it.");
            var by = String(e, "by", at);
            var smallest = e.TryGetProperty("first", out _) && Choice(e, "first", at, new Dictionary<string, bool> { ["largest"] = false, ["smallest"] = true }, "which value stands first");
            var kept = 0;
            var cut = e.TryGetProperty("most", out var most);
            if (cut && !(most.ValueKind == JsonValueKind.Number && most.TryGetInt32(out kept) && kept >= 1))
                throw Refuse($"{at}.most", $"{at}.most is a whole number from 1 up: how many names are kept, from the first.");
            foreach (var (s, i) in list.EnumerateArray().Select((s, i) => (s, i)))
            {
                if (s.ValueKind == JsonValueKind.Object && s.TryGetProperty("indicators", out _))
                    throw Refuse(at, $"{at} is not said beside indicators: series[{i}] has them computed along the axis, whose order would then be its values'.");
                if (s.ValueKind == JsonValueKind.Object && s.TryGetProperty("kind", out var said) && said.ValueKind == JsonValueKind.String
                    && Kinds.TryGetValue(said.GetString()!, out var kind) && kind is not (SeriesKind.Amount or SeriesKind.Level or SeriesKind.Span))
                    throw Refuse(at, kind == SeriesKind.Change ? $"{at} is not said beside a change: series[{i}] is a walk, whose steps stand in the order they add up in."
                        : $"{at} arranges the names of amounts, levels and spans, which have one value at each to go by, and series[{i}] is of kind \"{said.GetString()}\".");
            }
            return new AxisOrder(by, smallest, cut ? kept : null);
        }

        // Every series, and one that says having no row means zero with a 0 at each position its stack or its split stands at and it does not (ADR-0905).
        private List<SeriesRead> Filled(List<SeriesRead> read) => read.ConvertAll(own =>
        {
            if (!own.NoRowIsZero) return own;
            var (series, split) = (own.Series, own.Split);
            var beside = series.Stack is null ? [own] : read.Where(r => r.Series.Stack == series.Stack && r.Series.Panel == series.Panel);
            var all = beside.SelectMany(r => r.Positions).Distinct().ToList();
            var positions = own.Positions.ToList();
            var expected = own.Expected?.ToList();
            // A 0 among rows of a forecast is one of it: it is marked as the first row at its position is.
            var markAt = new Dictionary<double, string?>();
            if (expected is not null)
                foreach (var (x, mark) in own.Positions.Zip(expected))
                    markAt.TryAdd(x, mark);
            List<int> WithZeros(IEnumerable<int> rows)
            {
                var kept = rows.ToList();
                var stood = kept.Select(r => positions[r]).ToHashSet();
                foreach (var x in all.Where(x => !stood.Contains(x)))
                {
                    expected?.Add(markAt.GetValueOrDefault(x));
                    kept.Add(positions.Count);
                    positions.Add(x);
                }
                return kept;
            }
            var parts = split?.ConvertAll(part => part with { Rows = WithZeros(part.Rows) });
            if (parts is null)
                WithZeros(Enumerable.Range(0, own.Positions.Length));
            var added = positions.Skip(own.Positions.Length).ToList();
            if (added.Count == 0) return own;
            Remark($"{series.Name}: {added.Count.ToString("N0", CultureInfo.InvariantCulture)} of {positions.Count.ToString("N0", CultureInfo.InvariantCulture)} values {(added.Count == 1 ? "has no row" : "have no row")} in \"{own.Handle}\" and {(added.Count == 1 ? "is" : "are")} read as 0, as the Chart Spec says.");
            var along = positions.ToArray();
            var marks = expected?.ToArray();
            var filled = series with
            {
                Points = [.. series.Points, .. added.Select(x => new ChartPoint(x, 0))],
                Target = series.Target is { } target ? target with { Values = [.. target.Values, .. added.Select(x => new TargetValue(x, null))] } : null,
                Forecasts = marks is null ? [] : ForecastParts(along, Enumerable.Range(0, along.Length), marks),
            };
            var (sorted, rowsOfParts) = Sorted(filled, parts, along);
            return own with { Series = sorted, Split = rowsOfParts, Positions = along, Expected = marks };
        });

        // Every series with what it is read against at each of its points, where another table or the spec says it (ADR-0909). A value for a position the series
        // has no point at is a remark and no refusal: a limit may stand where there is no exposure.
        private List<SeriesRead> Targeted(List<SeriesRead> read) => read.ConvertAll(own =>
        {
            if (own.Against is not { } against) return own;
            var xs = own.Series.Points.Select(p => p.X).ToHashSet();
            var byPosition = new Dictionary<double, ChartValue>();
            var (written, nowhere, several) = (new List<string>(), new List<string>(), new List<string>());
            foreach (var (place, said, value) in against.Values)
            {
                var found = place is string label ? _labels.Named(label).Select(at => (double)at).ToList() : [(double)place];
                if (found.Count > 1)
                    several.Add(said);
                else if (found.Count == 0 || !xs.Contains(found[0]))
                    nowhere.Add(said);
                else
                {
                    byPosition[found[0]] = value;
                    written.Add($"{Ranking.Figure(value)} at {said}");
                }
            }
            foreach (var (those, why) in new[] { (nowhere, $"{own.Series.Name} has no bar there"), (several, "more than one position has that name") })
                if (those.Count > 0)
                    Remark($"{against.Name} is not shown at {Distributions.Listed(those)}: {why}.");
            if (against.Written && written.Count > 0)
                Remark($"{against.Name}: {string.Join(", ", written)} {(written.Count == 1 ? "is" : "are")} written in the Chart Spec, not read from the data.");
            // One a point, in the points' order, so that it goes with its row wherever that goes.
            return own with
            {
                Series = own.Series with
                {
                    Target = new SeriesTarget(against.Name, own.Series.Points.Select(p => new TargetValue(p.X, byPosition.TryGetValue(p.X, out var value) ? value : null)).ToArray()),
                },
            };
        });

        // Every series with its names in the order of the value the axis asks for, and the labels in it (ADR-0904). A name `most` leaves out stands
        // after those it keeps.
        private List<SeriesRead> Ordered(List<SeriesRead> read, AxisOrder? order)
        {
            if (order is null) return read;
            var by = OrderedBy(read, order.By);
            var values = ValuesAlong(by, _labels.Labels.Length);
            var ranked = Ranking.OrderOf(values, order.SmallestFirst);
            var most = Math.Min(order.Most ?? ranked.Count, ranked.Count);
            if (most < ranked.Count)
                Remark(Ranking.NoteOf(values, ranked, order.SmallestFirst, most, by.Series.Name, by.Series.Kind == SeriesKind.Amount, by.Split is not null));
            var places = new double[ranked.Count];
            for (var place = 0; place < ranked.Count; place++)
                places[ranked[place]] = place;
            _labels = _labels.Arranged(ranked);
            return read.ConvertAll(own =>
            {
                var positions = own.Positions.Select(x => places[(int)x]).ToArray();
                var series = own.Series.Spans is { } spans ? own.Series with { Spans = spans.Select(b => b with { X = places[(int)b.X] }).ToArray() }
                    : own.Series with { Points = own.Series.Points.Select(p => p with { X = places[(int)p.X] }).ToArray() };
                if (series.Target is { } target)
                    series = series with { Target = target with { Values = target.Values.Select(t => t with { X = places[(int)t.X] }).ToArray() } };
                if (own.Expected is { } expected)
                    series = series with { Forecasts = ForecastParts(positions, Enumerable.Range(0, positions.Length), expected) };
                var (sorted, split) = Sorted(series, own.Split, positions);
                return own with { Series = sorted, Split = split, Positions = positions };
            });
        }

        // The series whose values an axis' order is by, which has one at each name (ADR-0904).
        private static SeriesRead OrderedBy(List<SeriesRead> read, string? id)
        {
            const string at = "axis.order.by";
            var ids = string.Join(", ", read.Select(r => r.Series.Id));
            if (id is null && read.Count > 1)
                throw Refuse(at, $"{at} is missing: it names the id of the series whose value the names stand in the order of, one of {ids}.");
            var by = id is null ? read[0] : read.Find(r => r.Series.Id == id)
                ?? throw Refuse(at, $"{at} \"{id}\" is no series of this chart: it names the id of one of {ids}.");
            if (by.Split is not null && by.Series.Stack is null)
                throw Refuse(at, $"{at}: \"{by.Series.Id}\" is split side by side and has no one value at a name: name a stack its values add up in, or order by another series.");
            return by;
        }

        // What `by` comes to at each of `count` names, null where it has no value there, or lacks a part of its stack, which then has no total (ADR-0750). A Span
        // goes by its second value (ADR-0908).
        private static List<ChartValue?> ValuesAlong(SeriesRead by, int count)
        {
            var parts = Enumerable.Range(0, count).Select(_ => new List<ChartValue?>()).ToList();
            for (var r = 0; r < by.Series.Points.Count; r++)
                parts[(int)by.Positions[r]].Add(by.Series.Spans is { } spans ? spans[r].To : by.Series.Points[r].Y);
            var all = by.Split?.Count ?? 1;
            return parts.ConvertAll(ys => ys.Count < all || ys.Contains(null) ? (ChartValue?)null : Bars.ExactSum(ys.Select(y => y!.Value)));
        }

        // Every series, and after an amount that asks for one the line that says how much of its whole is reached (ADR-0904).
        private List<PlacedSeries> WithReached(List<PlacedSeries> placed, List<SeriesRead> read)
        {
            var lines = new Dictionary<PlacedSeries, PlacedSeries>(ReferenceEqualityComparer.Instance);
            for (var i = 0; i < read.Count; i++)
            {
                var at = $"series[{i}]";
                var own = placed.FindAll(p => p.Path == at);
                if (read[i].Cumulative is { } name && own.Count > 0)
                    lines[own[^1]] = LineOf(read[i], name, own, placed, $"{at}.cumulative");
            }
            return placed.SelectMany(p => lines.TryGetValue(p, out var line) ? new[] { p, line } : [p]).ToList();
        }

        // The line that says how much of what `own`, one series of the spec, comes to is reached at each position, on the axis the bars leave free.
        private PlacedSeries LineOf(SeriesRead read, string name, List<PlacedSeries> own, List<PlacedSeries> placed, string path)
        {
            var series = read.Series;
            var others = placed.FindAll(p => !own.Contains(p, ReferenceEqualityComparer.Instance) && p.Series.Panel == series.Panel);
            if (read.Split is not null && series.Stack is null)
                throw Refuse(path, $"{path} is the share of one whole, and the values of split stand side by side: name a stack they add up in.");
            if (series.Stack is not null && others.Find(p => p.Series.Stack == series.Stack) is { } beside)
                throw Refuse(path, $"{path} is the share of what \"{series.Id}\" comes to, and \"{beside.Series.Id}\" stands in its stack: read the whole stack from one series, with split.");
            var axis = series.Axis == AxisSide.Right ? AxisSide.Left : AxisSide.Right;
            if (others.Find(p => p.Series.Axis == axis) is { } taken)
                throw Refuse(path, $"{path} is a line of shares on the {(axis == AxisSide.Right ? "right" : "left")} axis, which \"{taken.Series.Id}\" reads its values on: move that series to a panel of its own.");
            var reached = Reached.Along(PartsOf(own.ConvertAll(p => p.Series.Points)));
            // Written as the amount is; a code that cannot be read is refused at its own path.
            var code = ChartCodes.Read(series.FormatCode).Read;
            Remark(reached.NoteOf($"\"{name}\"", value => code is null ? Ranking.Figure(value) : series.Write(value)));
            return new(ChartSeries.Of($"{series.Id}/cumulative", name, SeriesKind.Level, reached.Points) with { Panel = series.Panel, Axis = axis, FormatCode = "0.0%" }, path, null, null, read, null);
        }

        // The points of a stack's parts, and at a position that lacks one a point with no value: the stack has no total there (ADR-0750).
        private static IEnumerable<ChartPoint> PartsOf(List<IReadOnlyList<ChartPoint>> parts)
        {
            var all = parts.SelectMany(points => points.Select(p => p.X)).Distinct().ToList();
            return parts.SelectMany(points => points.Concat(all.Except(points.Select(p => p.X)).Select(x => new ChartPoint(x, null))));
        }

        // The names `most` keeps, and what every series has there (ADR-0904).
        private List<PlacedSeries> Kept(List<PlacedSeries> placed, AxisOrder? order)
        {
            if (order?.Most is not { } most || most >= _labels.Labels.Length) return placed;
            _labels = _labels.Arranged(Enumerable.Range(0, most));
            return placed.ConvertAll(p => p with
            {
                Series = RowsOf(p.Series, Enumerable.Range(0, p.Series.Points.Count).Where(i => p.Series.Points[i].X < most).ToList()) with
                {
                    Forecasts = p.Series.Forecasts.Where(f => f.From < most).Select(f => f with { To = Math.Min(f.To, most - 1) }).ToArray(),
                },
            });
        }

        // The table a series reads says which groups its rows stand in (ADR-0755).
        private void CheckGroups(IChartData table, string x, string path, string handle)
        {
            for (var i = 0; i < _groupColumns.Count; i++)
            {
                var (at, column) = ($"axis.groups[{i}]", _groupColumns[i]);
                if (column == x)
                    throw Refuse(at, $"{at} \"{column}\" is {path}.x itself: groups names the columns outside it, the outermost first.");
                if (!table.Columns.Contains(column))
                    throw Refuse(at, $"{at}: \"{handle}\", which {path} reads, has no column \"{column}\"; its columns are {string.Join(", ", table.Columns)}. The rows of every series say which groups they stand in.");
            }
        }

        // The columns that say which groups a labels axis' positions stand in, outermost first (ADR-0755).
        private static List<string> GroupColumns(JsonElement axis, AxisValues values)
        {
            if (!axis.TryGetProperty("groups", out var list)) return [];
            if (values != AxisValues.Labels)
                throw Refuse("axis.groups", $"axis.groups: the axis places {(values == AxisValues.Dates ? "dates" : "numbers")}, which stand in no groups; only labels do.");
            if (list.ValueKind != JsonValueKind.Array || list.GetArrayLength() == 0)
                throw Refuse("axis.groups", "axis.groups is a list of columns, the outermost first, such as [\"Region\"].");
            var columns = new List<string>();
            foreach (var element in list.EnumerateArray())
            {
                var at = $"axis.groups[{columns.Count}]";
                if (element.ValueKind != JsonValueKind.String) throw Refuse(at, $"{at} is a column's name.");
                var column = element.GetString()!;
                if (columns.Contains(column)) throw Refuse(at, $"{at} \"{column}\" is named twice: each level of groups has a column of its own.");
                columns.Add(column);
            }
            return columns;
        }

        // The buttons over a chart of dates, and the period it opens at (ADR-0939): null where it opens at the whole, which `all` says too.
        private static (List<ChartPeriod> Periods, ChartPeriod? Shows) PeriodsOfAxis(JsonElement axis, AxisValues values)
        {
            foreach (var key in new[] { "periods", "shows" })
                if (axis.TryGetProperty(key, out _) && values != AxisValues.Dates)
                    throw Refuse($"axis.{key}", $"axis.{key}: the axis places {(values == AxisValues.Labels ? "labels" : "numbers")}, and a period is counted back over dates: only a dates axis takes one.");
            var periods = new List<ChartPeriod>();
            if (axis.TryGetProperty("periods", out var list))
            {
                if (list.ValueKind != JsonValueKind.Array || list.GetArrayLength() == 0)
                    throw Refuse("axis.periods", "axis.periods is a list of the periods the chart has buttons for, such as [\"1 month\", \"3 months\", \"year to date\", \"all\"].");
                foreach (var element in list.EnumerateArray())
                {
                    var at = $"axis.periods[{periods.Count}]";
                    var period = PeriodOf(element, at);
                    if (periods.Contains(period)) throw Refuse(at, $"{at} \"{period}\" is listed twice: each button shows a period of its own.");
                    periods.Add(period);
                }
            }
            var shows = axis.TryGetProperty("shows", out var opening) ? PeriodOf(opening, "axis.shows") : ChartPeriod.All;
            return (periods, shows == ChartPeriod.All ? null : shows);
        }

        private static ChartPeriod PeriodOf(JsonElement said, string at) =>
            said.ValueKind == JsonValueKind.String && ChartPeriod.TryParse(said.GetString(), out var period) ? period
                : throw Refuse(at, $"{at} {(said.ValueKind == JsonValueKind.String ? $"\"{said.GetString()}\"" : said.GetRawText())} is no period. One is written {ChartPeriod.Written}; \"all\" is everything.");

        // What is said of single rows, or of the first level's positions, and not beside bars that add rows up and open (ADR-0937).
        private static readonly (string Key, string Why)[] DrillRefuses =
        [
            ("label", "names one row, and a bar stands for every row under it"),
            ("key", "names one row, and a bar stands for every row under it"),
            ("colour", "is one value a row, and a bar stands for every row under it"),
            ("size", "is one value a row, and a bar stands for every row under it"),
            ("forecast", "marks single rows, and a bar stands for every row under it: name the column in split, and each of its values is a series"),
            ("target", "is what one position is read against, and a click opens others"),
            ("indicators", "is computed along the bars, and a click opens others"),
        ];

        private static readonly (string Key, string Why)[] DrillRefusesOfChart =
        [
            ("referenceLines", "a line is read against the bars it was said for, and a click opens others"),
            ("eventMarks", "a mark stands at a position of its own, and a click opens others"),
            ("round", "a slice is a series, and only a position opens"),
            ("heatMap", "a cell stands in a row and a column, and nothing says which of them a click goes into"),
        ];

        private ArgumentException NotOpened(int columns) => new(
            $"\"{string.Join("\" and \"", _opened)}\" {(_opened.Count == 1 ? "was" : "were")} opened, and this Chart Spec's axis.drill has {(columns == 0 ? "no columns" : columns == 1 ? "one column" : $"{columns} columns")}.", nameof(opened));

        // The columns the axis' positions open into (ADR-0937).
        private List<string> DrillOf(JsonElement root, JsonElement axis, AxisValues values, JsonElement series)
        {
            const string at = "axis.drill";
            if (!axis.TryGetProperty("drill", out var list))
                return _opened.Count == 0 ? [] : throw NotOpened(0);
            if (values != AxisValues.Labels)
                throw Refuse(at, $"{at}: the axis places {(values == AxisValues.Dates ? "dates" : "numbers")}, and only a labels axis' names open into others: a period is gone into by narrowing the range.");
            if (list.ValueKind != JsonValueKind.Array || list.GetArrayLength() == 0)
                throw Refuse(at, $"{at} is a list of columns, in the order they are gone into, such as [\"desk\", \"trader\"] under an x of regions.");
            var columns = new List<string>();
            foreach (var element in list.EnumerateArray())
            {
                var own = $"{at}[{columns.Count}]";
                if (element.ValueKind != JsonValueKind.String) throw Refuse(own, $"{own} is a column's name.");
                var column = element.GetString()!;
                if (columns.Contains(column)) throw Refuse(own, $"{own} \"{column}\" is named twice: a name is gone into once.");
                columns.Add(column);
            }
            if (axis.TryGetProperty("groups", out _))
                throw Refuse("axis.groups", "axis.groups is not said beside drill: a group is what its names would be opened from.");
            foreach (var (key, why) in DrillRefusesOfChart)
                if (root.TryGetProperty(key, out _))
                    throw Refuse(key, $"{key} is not said beside axis.drill: {why}.");
            if (root.TryGetProperty("axisBreaks", out var breaks) && breaks.ValueKind == JsonValueKind.Array)
                foreach (var (b, n) in breaks.EnumerateArray().Select((b, n) => (b, n)))
                    foreach (var key in new[] { "from", "to" })
                        if (b.ValueKind == JsonValueKind.Object && b.TryGetProperty(key, out _))
                            throw Refuse($"axisBreaks[{n}].{key}", $"axisBreaks[{n}].{key} is where the bars it was said for leave a stretch out, and a click opens others: with neither from nor to the chart finds the stretch among each.");
            var i = 0;
            foreach (var s in series.EnumerateArray())
            {
                var path = $"series[{i++}]";
                if (s.ValueKind != JsonValueKind.Object) continue;
                if (s.TryGetProperty("kind", out var said) && said.ValueKind == JsonValueKind.String && Kinds.TryGetValue(said.GetString()!, out var kind) && kind != SeriesKind.Amount)
                    throw Refuse($"{path}.kind", $"{path}.kind \"{said.GetString()}\" does not add up, and beside axis.drill a bar is the sum of what is under it: only an amount is.");
                foreach (var (key, why) in DrillRefuses)
                    if (s.TryGetProperty(key, out _))
                        throw Refuse($"{path}.{key}", $"{path}.{key} is not said beside axis.drill: it {why}.");
            }
            return _opened.Count <= columns.Count ? columns : throw NotOpened(columns.Count);
        }

        // The rows of a series under what was opened, added up at each name of the column the axis stands by, and of its split (ADR-0937): a table of one row a
        // bar, and which of the series' rows each is. A bar one of whose rows has no value has none, as a Stack a part of which is missing has no total.
        private (IChartData Table, string X, (IChartData Table, List<List<int>> Rows) Summed) AddedUp(JsonElement s, string path, string name, string handle, IChartData table, string x)
        {
            var y = Column(s, "y", path, handle, table, required: true)!;
            for (var i = 0; i < _drill.Count; i++)
            {
                var at = $"axis.drill[{i}]";
                if (_drill[i] == x || _drill[i] == y)
                    throw Refuse(at, $"{at} \"{_drill[i]}\" is {path}.{(_drill[i] == x ? "x" : "y")} itself: drill names the columns under x, the first one a click on a bar opens into first.");
                if (!table.Columns.Contains(_drill[i]))
                    throw Refuse(at, $"{at}: \"{handle}\", which {path} reads, has no column \"{_drill[i]}\"; its columns are {string.Join(", ", table.Columns)}. The rows of every series say what they are under.");
            }
            var split = Column(s, "split", path, handle, table, required: false);
            List<string> levels = [x, .. _drill];
            string NameAt(int i, int row) => OrBlank(RowName(table.Value(levels[i], row), i == 0 ? $"{path}.x" : $"axis.drill[{i - 1}]", handle, row, "the names of what opens"));
            var places = new Dictionary<(string Name, string Part), int>();
            var bars = new List<(string Name, object? Part, List<int> Rows, ExactTotal Total, bool Missing)>();
            for (var r = 0; r < table.RowCount; r++)
            {
                if (!_opened.Select((of, i) => NameAt(i, r) == of).All(under => under)) continue;
                var bar = NameAt(_opened.Count, r);
                var part = split is null ? null : table.Value(split, r);
                var key = (bar, split is null ? "" : SplitText(part, $"{path}.split", handle, r));
                if (!places.TryGetValue(key, out var at))
                {
                    places[key] = at = bars.Count;
                    bars.Add((bar, part, [], new ExactTotal(), false));
                }
                bars[at].Rows.Add(r);
                if (ValueOf(table.Value(y, r), $"{path}.y", handle, r) is { } value) bars[at].Total.Add(value);
                else bars[at] = bars[at] with { Missing = true };
            }
            if (_opened.Count > 0)
                _rowsOpened[(handle, x)] = new ChartPointRows(handle, table, [.. bars.SelectMany(b => b.Rows).Order()]);
            var (rows, incomplete) = (bars.Sum(b => b.Rows.Count), bars.Count(b => b.Missing));
            if (rows > bars.Count)
                Remark($"{name}: {rows.ToString("N0", CultureInfo.InvariantCulture)} rows are added up into {bars.Count.ToString("N0", CultureInfo.InvariantCulture)} {(bars.Count == 1 ? "bar" : "bars")}.");
            if (incomplete > 0)
                Remark($"{name}: {incomplete.ToString("N0", CultureInfo.InvariantCulture)} of {bars.Count.ToString("N0", CultureInfo.InvariantCulture)} bars {(incomplete == 1 ? "has" : "have")} no value, a row under {(incomplete == 1 ? "it" : "each")} having none in \"{y}\".");
            var level = levels[_opened.Count];
            return (new BarsAddedUp(table.Columns, level, y, split, bars.ConvertAll(b => (b.Name, b.Part, b.Missing ? null : b.Total.Value.Value))), level, (table, bars.ConvertAll(b => b.Rows)));
        }

        // The names of the groups a row stands in, outermost first. A row that names none of the innermost ones stands in fewer; one that
        // leaves out a group round another says so, as a split does.
        private IEnumerable<string> GroupNames(IChartData table, int row, string handle)
        {
            var names = _groupColumns.Select((c, i) => RowName(table.Value(c, row), $"axis.groups[{i}]", handle, row, "the names of groups")).ToList();
            return names.Take(names.FindLastIndex(name => name.Length > 0) + 1).Select(OrBlank);
        }

        // What makes a series a walk (ADR-0751): the column that says which rows are totals, and the name of the bar the
        // chart adds up after them.
        private static (string? Total, string? Sum) WalkOf(JsonElement s, string path, string kindText, AxisValues values, string handle, IChartData table)
        {
            foreach (var key in new[] { "total", "sum" })
                if (kindText != "change" && s.TryGetProperty(key, out _))
                    throw Refuse($"{path}.{key}", $"{path}.{key} belongs to a change, whose rows walk to one; a series of kind \"{kindText}\" has none.");
            var sum = String(s, "sum", path);
            if (sum is not null)
            {
                if (values != AxisValues.Labels)
                    throw Refuse($"{path}.sum", $"{path}.sum adds a bar after the last row, which only a labels axis has a place for: on {(values == AxisValues.Dates ? "dates" : "numbers")}, hand the total in as a row, and name its column in \"total\".");
                if (string.IsNullOrWhiteSpace(sum))
                    throw Refuse($"{path}.sum", $"{path}.sum is empty: it names the bar the chart adds after the last row, such as \"Total\".");
            }
            return (Column(s, "total", path, handle, table, required: false), sum);
        }

        // Whether a row is marked in a column of true and false, an empty cell being false.
        private static bool Flag(object? mark, string path, string handle, int row) => mark switch
        {
            bool b => b,
            null => false,
            var v => throw Refuse(path, $"{path}: row {row + 1} of \"{handle}\" holds \"{Text(v)}\", which is not true or false."),
        };

        private SeriesRead Series(JsonElement s, string path, AxisValues values, bool round, bool binned)
        {
            if (s.ValueKind != JsonValueKind.Object)
                throw Refuse(path, $"{path} is a JSON object.");
            Known(s, path, SeriesKeys);
            var id = String(s, "id", path) ?? throw Missing(path, "id", "a series' identity, unique in the chart");
            var name = String(s, "name", path) ?? throw Missing(path, "name", "its name in the legend and the tooltip");
            var kindText = String(s, "kind", path)
                ?? throw Missing(path, "kind", "every series says what its numbers are: " + string.Join(", ", Kinds.Keys) + "; there is no default");
            if (!Kinds.TryGetValue(kindText, out var kind))
                throw Refuse($"{path}.kind", $"{path}.kind \"{kindText}\" is not a Series Kind: it is one of {string.Join(", ", Kinds.Keys)}.");
            var handle = String(s, "data", path) ?? throw Missing(path, "data", "the Data Handle of the table its values are read from");
            var answer = answers?[_series++];
            var table = answer?.Points ?? tables(handle) ?? throw Refuse($"{path}.data", $"{path}.data \"{handle}\" is not known: name a Data Handle a capability returned.");
            // A round chart may leave x out: its rows are the slices of one circle, named by their stack (ADR-0902).
            var x = Column(s, "x", path, handle, table, required: !round);
            (IChartData Table, List<List<int>> Rows)? summed = null;
            if (_drill.Count > 0 && x is not null)
                (table, x, summed) = AddedUp(s, path, name, handle, table, x);
            if (x is not null)
                CheckGroups(table, x, path, handle);
            var rows = table.RowCount;
            // An amount on an axis of bins is how many of its rows each bin holds, and has a place once every series' rows are read (ADR-0903).
            var counted = binned && kind == SeriesKind.Amount && x is not null ? Enumerable.Range(0, rows).Select(r => ValueOf(table.Value(x, r), $"{path}.x", handle, r)).ToArray() : null;
            foreach (var (other, why) in counted is null ? [] : CountRefuses)
                if (s.TryGetProperty(other, out _))
                    throw Refuse($"{path}.{other}", $"{path}.{other} {why}.");
            foreach (var (other, why) in kind == SeriesKind.Distribution ? BoxRefuses : [])
                if (s.TryGetProperty(other, out _))
                    throw Refuse($"{path}.{other}", $"{path}.{other} {why}.");
            if (kind != SeriesKind.Distribution)
                foreach (var (boxed, whose) in BoxesOwn)
                    if (s.TryGetProperty(boxed, out _))
                        throw Refuse($"{path}.{boxed}", $"{path}.{boxed} belongs to a distribution, {whose}; a series of kind \"{kindText}\" has none.");
            foreach (var (other, why) in kind == SeriesKind.Span ? SpanRefuses : [])
                if (s.TryGetProperty(other, out _))
                    throw Refuse($"{path}.{other}", $"{path}.{other} {why}.");
            if (kind != SeriesKind.Span)
                foreach (var end in new[] { "from", "to", "ends" })
                    if (s.TryGetProperty(end, out _))
                        throw Refuse($"{path}.{end}", $"{path}.{end} belongs to a span, which lies between two values{(end == "ends" ? "" : ", and to a flow, which runs between two names")}; a series of kind \"{kindText}\" does {(end == "ends" ? "not" : "neither")}.");
            foreach (var joined in new[] { "under", "detail", "text" })
                if (s.TryGetProperty(joined, out _))
                    throw Refuse($"{path}.{joined}", $"{path}.{joined} belongs to a node, a name that edges join to others; a series of kind \"{kindText}\" is of none.");
            if (s.TryGetProperty("levels", out _))
                throw Refuse($"{path}.levels", $"{path}.levels belongs to a part, which stands in a tree of names, and to a flow, which runs through columns of them; a series of kind \"{kindText}\" does neither.");
            if (s.TryGetProperty("columns", out _))
                throw Refuse($"{path}.columns", $"{path}.columns belongs to a profile, whose rows are read on several columns; a series of kind \"{kindText}\" is not.");
            var depth = DepthOf(s, path, kind, kindText, values, handle, table);
            var twoEnds = kind == SeriesKind.Span ? EndsOf(s, path, name, handle, table) : null;
            // A row that is neither end of a span is none of the series', and makes no place on the axis; nor does one of the other side of an order book.
            bool Meant(int r) => (twoEnds?.OfRows is not { } of || of[r] is not null) && depth?.Meant[r] != false;
            var positions = new double[counted is null ? rows : 0];
            for (var r = 0; r < positions.Length; r++)
                positions[r] = !Meant(r) ? double.NaN : x is null ? _labels.At([String(s, "stack", path) ?? throw Missing(path, "stack", "the whole its shares are of")])
                    : values == AxisValues.Labels && table.Value(x, r) is string category
                    ? _labels.At([.. GroupNames(table, r, handle), category])
                    : Position(table.Value(x, r), values, $"{path}.x", handle, r);
            string? label = Column(s, "label", path, handle, table, required: false);
            string? key = Column(s, "key", path, handle, table, required: false);
            var splitColumn = Column(s, "split", path, handle, table, required: false);
            if (splitColumn is not null)
                foreach (var (other, why) in SplitRefuses)
                    if (s.TryGetProperty(other, out _))
                        throw Refuse($"{path}.{other}", $"{path}.{other} is not said beside split: {why}.");
            var split = splitColumn is null ? null : SplitValues(table, splitColumn, $"{path}.split", handle, Meant);
            var result = new ChartSeries { Id = id, Name = name, Kind = kind };
            string? sum = null;
            Spread? spread = null;
            var orders = new List<DepthRow>();
            if (kind == SeriesKind.PriceRange)
            {
                if (s.TryGetProperty("y", out _))
                    throw Refuse($"{path}.y", $"{path}.y belongs to a series of one value a row; a priceRange reads open, high, low and close.");
                var columns = PriceColumns.ToDictionary(c => c, c => Column(s, c, path, handle, table, required: c is "high" or "low" or "close"));
                var bars = new PriceBar[rows];
                for (var r = 0; r < rows; r++)
                {
                    ChartValue? At(string c) => columns[c] is { } col ? ValueOf(table.Value(col, r), $"{path}.{c}", handle, r) : null;
                    bars[r] = new PriceBar(positions[r], At("open"), At("high"), At("low"), At("close"), At("volume"));
                }
                result = result with { Bars = bars };
            }
            else if (twoEnds is not null)
            {
                foreach (var c in PriceColumns)
                    if (s.TryGetProperty(c, out _))
                        throw Refuse($"{path}.{c}", $"{path}.{c} belongs to a priceRange; a span reads its two values from the columns named in from and to.");
                WalkOf(s, path, kindText, values, handle, table);
                result = result with { Ends = twoEnds.Ends, Spans = twoEnds.OfRows is null ? WideSpans(s, path, handle, table, positions) : null };
            }
            else
            {
                foreach (var c in PriceColumns)
                    if (s.TryGetProperty(c, out _))
                        throw Refuse($"{path}.{c}", $"{path}.{c} belongs to a priceRange; a {kindText} reads one value a row, from y.");
                var y = counted is null ? Column(s, "y", path, handle, table, required: true)! : "";
                (var total, sum) = WalkOf(s, path, kindText, values, handle, table);
                if (kind == SeriesKind.Distribution)
                    spread = new Spread(Values(table, y, $"{path}.y", handle), BoxesOf(s, path));
                for (var r = 0; depth is not null && r < rows; r++)
                    if (Meant(r) && ValueOf(table.Value(x!, r), $"{path}.x", handle, r) is { } price)
                        orders.Add(new DepthRow(price, ValueOf(table.Value(y, r), $"{path}.y", handle, r)));
                var points = new ChartPoint[spread is null && depth is null ? positions.Length : 0];
                for (var r = 0; r < points.Length; r++)
                    points[r] = new ChartPoint(positions[r], ValueOf(table.Value(y, r), $"{path}.y", handle, r))
                    {
                        Name = label is null ? null : Text(table.Value(label, r)),
                        Row = key is null ? null : Key(table.Value(key, r), $"{path}.key", handle, r),
                        Part = total is not null && Flag(table.Value(total, r), $"{path}.total", handle, r) ? WalkPart.Total : WalkPart.Change,
                    };
                result = result with { Points = points };
            }
            if (s.TryGetProperty("edges", out var edgesElement))
            {
                var at = $"{path}.edges";
                if (kind != SeriesKind.Observation)
                    throw Refuse(at, $"{at} belongs to an observation, whose points are the nodes, or to a series of kind \"node\", which the chart places.");
                if (key is null)
                    throw Refuse($"{path}.key", $"{path}.key is missing: an edge names its nodes by key, so the nodes say which column holds theirs.");
                if (edgesElement.ValueKind != JsonValueKind.Object) throw Refuse(at, $"{at} is a JSON object.");
                Known(edgesElement, at, EdgeKeys);
                var edgeHandle = String(edgesElement, "data", at) ?? throw Missing(at, "data", "the Data Handle of the edges' table");
                var edgeTable = tables(edgeHandle) ?? throw Refuse($"{at}.data", $"{at}.data \"{edgeHandle}\" is not known: name a Data Handle a capability returned.");
                var from = Column(edgesElement, "from", at, edgeHandle, edgeTable, required: true)!;
                var to = Column(edgesElement, "to", at, edgeHandle, edgeTable, required: true)!;
                var edges = new ChartEdge[edgeTable.RowCount];
                for (var r = 0; r < edges.Length; r++)
                    edges[r] = new ChartEdge(Key(edgeTable.Value(from, r), $"{at}.from", edgeHandle, r), Key(edgeTable.Value(to, r), $"{at}.to", edgeHandle, r));
                result = result with { Edges = edges };
            }
            if (s.TryGetProperty("interval", out var intervalElement))
            {
                if (kind is not (SeriesKind.Level or SeriesKind.Observation))
                    throw Refuse($"{path}.interval", $"{path}.interval belongs to a level or an observation, whose points the bounds stand at.");
                result = result with { Interval = ReadInterval(intervalElement, $"{path}.interval", handle, table, positions, (v, at, r) => ValueOf(v, at, handle, r)) };
            }
            if (s.TryGetProperty("xInterval", out var xIntervalElement))
            {
                var at = $"{path}.xInterval";
                if (kind != SeriesKind.Observation)
                    throw Refuse(at, $"{at} belongs to an observation, whose points each stand at a position of their own.");
                if (values == AxisValues.Labels)
                    throw Refuse(at, $"{at}: a labels axis has no units for a bound to stand in.");
                result = result with
                {
                    XInterval = ReadInterval(xIntervalElement, at, handle, table, positions,
                        (v, p, r) => v is null ? null : ChartValue.Of(Position(v, values, p, handle, r))),
                };
            }
            if (s.TryGetProperty("tooltip", out var tooltipElement))
                result = result with { Details = Details(tooltipElement, $"{path}.tooltip", kind, handle, table) };
            if (s.TryGetProperty("colour", out var colourElement))
                result = result with { ColourBy = Colour(colourElement, $"{path}.colour", handle, table) };
            if (s.TryGetProperty("size", out var sizeElement))
            {
                var at = $"{path}.size";
                if (sizeElement.ValueKind != JsonValueKind.Object) throw Refuse(at, $"{at} is a JSON object.");
                Known(sizeElement, at, SizeKeys);
                var column = Column(sizeElement, "column", at, handle, table, required: true)!;
                result = result with { SizeBy = new PointSize(String(sizeElement, "title", at) ?? column, Values(table, column, $"{at}.column", handle)) };
            }
            var panel = String(s, "panel", path) ?? "";
            var stack = String(s, "stack", path);
            if (stack is not null && kind is not (SeriesKind.Amount or SeriesKind.Level))
                throw Refuse($"{path}.stack", kind == SeriesKind.Change ? $"{path}.stack belongs to an amount or a level: a change stands on the ones before it, not on another series."
                    : $"{path}.stack belongs to an amount or a level: a {kindText} added to another is no quantity.");
            var share = Bool(s, "share", path) == true;
            if (share && stack is null)
                throw Refuse($"{path}.share", $"{path}.share draws a series as its share of what its stack comes to, and it names no stack.");
            var (isMirrored, mirrored) = Mirrored(s, path, kind, kindText, splitColumn, split);
            TargetElsewhere? against = null;
            if (s.TryGetProperty("target", out var targetElement))
            {
                (var target, against) = Target(targetElement, $"{path}.target", kind, kindText, stack, values, handle, table, x, positions);
                result = result with { Target = target };
            }
            var cumulative = String(s, "cumulative", path);
            if (cumulative is not null)
                CheckCumulative(cumulative, $"{path}.cumulative", kind, kindText, share);
            var indicators = IndicatorsAsked(s, path);
            var form = AskedForm(s, path, kind, kindText, values);
            var noRow = s.TryGetProperty("noRow", out _) && Choice(s, "noRow", path, new Dictionary<string, bool> { ["zero"] = true }, "what having no row means");
            if (noRow)
                CheckNoRow($"{path}.noRow", kind, kindText, stack is not null || split is not null, result.Interval is not null);
            result = result with
            {
                Panel = panel,
                Stack = stack,
                Share = share,
                Mirrored = isMirrored,
                Axis = s.TryGetProperty("axis", out _)
                    ? Choice(s, "axis", path, Sides, "the vertical axis it reads on")
                    : AxisSide.Left,
                FromZero = Bool(s, "fromZero", path),
                FormatCode = String(s, "format", path),
                Step = s.TryGetProperty("step", out _)
                    ? Choice(s, "step", path, new Dictionary<string, StepSide> { ["preceding"] = StepSide.Preceding, ["following"] = StepSide.Following }, "which interval a step's point stands for")
                    : StepSide.Preceding,
                Held = HeldOf(s, path, kind, kindText, values),
                Thinned = answer?.Thinned ?? [],
            };
            if (s.TryGetProperty("mergeTo", out _))
            {
                var mergeTo = Choice(s, "mergeTo", path, CandlePeriods, "the period its candles stand for");
                if (kind != SeriesKind.PriceRange)
                    throw Refuse($"{path}.mergeTo", $"{path}.mergeTo is the period a priceRange's candles stand for, and kind \"{kindText}\" draws none.");
                result = result with { MergeTo = mergeTo };
            }
            var line = s.TryGetProperty("line", out _) ? Choice(s, "line", path, Appearance.LinePatterns.ToDictionary(p => p), "its line's pattern") : null;
            var drawnAsBars = kind is SeriesKind.Amount or SeriesKind.Change;
            if (line is not null && drawnAsBars)
                throw Refuse($"{path}.line", $"{path}.line is a line's pattern, and kind \"{kindText}\" is drawn as bars.");
            if (line is not null && kind == SeriesKind.Span && twoEnds?.Ends is null)
                throw Refuse($"{path}.line", $"{path}.line is a line's pattern, and a span without ends draws none.");
            if (line is not null && (kind is SeriesKind.PriceRange or SeriesKind.Distribution || (kind == SeriesKind.Observation && !s.TryGetProperty("edges", out _))))
                throw Refuse($"{path}.line", $"{path}.line is a line's pattern, and {(kind == SeriesKind.Observation ? "an observation without edges" : $"a {kindText}")} draws none.");
            foreach (var look in form is null ? [] : new[] { "line", "marker", "step" })
                if (s.TryGetProperty(look, out _))
                    throw Refuse($"{path}.{look}", $"{path}.{look} is how a line is drawn, and a price in another form draws none.");
            var marker = s.TryGetProperty("marker", out _) ? Choice(s, "marker", path, Appearance.MarkerShapes.ToDictionary(m => m), "its markers' shape") : null;
            if (marker is not null && drawnAsBars)
                throw Refuse($"{path}.marker", $"{path}.marker is a point's shape, and kind \"{kindText}\" is drawn as bars.");
            if (marker is not null && kind == SeriesKind.PriceRange)
                throw Refuse($"{path}.marker", $"{path}.marker is a point's shape, and a priceRange draws candles.");
            if (marker is not null && kind == SeriesKind.Distribution)
                throw Refuse($"{path}.marker", $"{path}.marker is a point's shape, and a distribution draws boxes.");
            if (marker is not null && kind == SeriesKind.Span)
                throw Refuse($"{path}.marker", $"{path}.marker is a point's shape, and the ends of a span are told apart by an open and a filled circle.");
            var colourAs = String(s, "colourAs", path);
            var expected = s.TryGetProperty("forecast", out var forecastElement) ? Expected(forecastElement, $"{path}.forecast", kind, kindText, handle, table) : null;
            if (s.TryGetProperty("pointLabels", out var labelsElement))
                result = result with { PointLabels = Labels(labelsElement, $"{path}.pointLabels", kind, kindText) };
            if (twoEnds?.OfRows is not null)
            {
                (var paired, split) = PairsOf(s, path, handle, table, positions, twoEnds, split, splitColumn, values);
                result = result with { Spans = paired };
                positions = paired.Select(b => b.X).ToArray();
            }
            else if (kind != SeriesKind.Observation && counted is null && spread is null && depth is null)
                OnePosition(positions, split, splitColumn, values, kindText, path, handle, splittable: answer is null, placed: x is not null);
            if (expected is not null)
                result = result with { Forecasts = ForecastParts(positions, Enumerable.Range(0, positions.Length), expected) };
            var (own, ofSplit) = Along(result, split, positions);
            return new SeriesRead(own, ofSplit, line, marker, colourAs, sum, positions, expected, counted, spread, cumulative, noRow, against, handle,
                new SeriesOrigin(table, x, splitColumn, key, stack, twoEnds?.OfRows, summed)) { Indicators = indicators, Form = form, Depth = depth, Orders = orders, Mirrored = mirrored };
        }

        // Until when, or since when, a level holds each of its values, where it says it does (ADR-0944).
        private static StepSide? HeldOf(JsonElement s, string path, SeriesKind kind, string kindText, AxisValues values)
        {
            if (!s.TryGetProperty("held", out _)) return null;
            var held = Choice(s, "held", path, new Dictionary<string, StepSide> { ["preceding"] = StepSide.Preceding, ["following"] = StepSide.Following }, "until or since when each value holds");
            if (kind != SeriesKind.Level)
                throw Refuse($"{path}.held", $"{path}.held is a level's, which keeps its value until the next one; a series of kind \"{kindText}\" does not{(kind is SeriesKind.RateOverInterval or SeriesKind.AmountPerPeriod ? ", and says which interval its value is of in step" : "")}.");
            if (values == AxisValues.Labels)
                throw Refuse($"{path}.held", $"{path}.held is over what lies between two positions, and axis.values \"labels\" has nothing between two names.");
            return held;
        }

        // The side of an order book a series asks its rows to be added up as (ADR-0944), and which of them are of it.
        private DepthAsked? DepthOf(JsonElement s, string path, SeriesKind kind, string kindText, AxisValues values, string handle, IChartData table)
        {
            if (!s.TryGetProperty("depth", out var e)) return null;
            var at = $"{path}.depth";
            if (e.ValueKind != JsonValueKind.Object)
                throw Refuse(at, $"{at} is a JSON object: the side of the order book its rows are, such as {{\"of\": \"bids\"}}.");
            Known(e, at, DepthKeys);
            var isBid = Choice(e, "of", at, new Dictionary<string, bool> { ["bids"] = true, ["asks"] = false }, "the side of the order book its rows are");
            if (kind != SeriesKind.Level)
                throw Refuse(at, $"{at} is what is bid or offered up to a price, which is a level, and kind \"{kindText}\" is another number.");
            if (values != AxisValues.Numbers)
                throw Refuse(at, $"{at} stands at prices, and axis.values is \"{(values == AxisValues.Labels ? "labels" : "dates")}\": it is read along numbers.");
            foreach (var (other, why) in DepthRefuses)
                if (s.TryGetProperty(other, out _))
                    throw Refuse($"{path}.{other}", $"{path}.{other} {why}.");
            double? within = null;
            if (e.TryGetProperty("within", out var share))
                within = share.ValueKind == JsonValueKind.Number && share.TryGetDouble(out var number) && number > 0 && number < 1 ? number
                    : throw Refuse($"{at}.within", $"{at}.within is a share of the best price between 0 and 1, such as 0.02 for the prices within two percent of it.");
            var rows = Enumerable.Range(0, table.RowCount);
            if (Where(e, at, handle, table) is not { } where)
                return new(at, isBid, within, [.. rows.Select(_ => true)]);
            var texts = rows.Select(r => WhereText(table.Value(where.Column, r))).ToList();
            RemarkUnheld(where.Column, [where.Value], texts.Distinct(StringComparer.Ordinal).ToList());
            return new(at, isBid, within, [.. texts.Select(t => t == where.Value)]);
        }

        // What a side of an order book does not say beside its price and its quantity (ADR-0944).
        private static readonly (string Key, string Why)[] DepthRefuses =
        [
            ("stack", "is left out beside depth: each side is an area of its own, added up from its best price"),
            ("share", "is left out beside depth: each side is an area of its own, added up from its best price"),
            ("split", "is left out beside depth: write a series for each side, and name its rows in depth.where"),
            ("held", "is left out beside depth, which says it: what is bid or offered up to a price holds until the next one"),
            ("label", "names one row, and a point of the depth stands for every row at its price or a better one"),
            ("key", "names one row, and a point of the depth stands for every row at its price or a better one"),
            ("colour", "is read a row at a time, and a point of the depth stands for every row at its price or a better one"),
            ("size", "is read a row at a time, and a point of the depth stands for every row at its price or a better one"),
            ("tooltip", "is read a row at a time, and a point of the depth stands for every row at its price or a better one"),
            ("interval", "is read a row at a time, and a point of the depth stands for every row at its price or a better one"),
            ("forecast", "marks single rows, and a point of the depth stands for every row at its price or a better one"),
            ("indicators", "are computed along a price over time, and the depth is of one moment"),
            ("form", "is of a price over time, and the depth is of one moment"),
            ("noRow", "is left out beside depth: a price with no row has nothing bid or offered at it"),
        ];

        // Every series, the sides of an order book among them added up from their best prices (ADR-0944), and the line in the middle of two that face each other in
        // one panel. What the heights are is said once for both.
        private (List<PlacedSeries> Placed, List<ReferenceLine> Lines) AddedUpInDepth(List<PlacedSeries> placed)
        {
            var made = placed.ConvertAll(p =>
            {
                if (p.Own.Depth is not { } depth) return (Of: p, Sides: (IReadOnlyList<MarketDepth.Side>)[]);
                var side = MarketDepth.SideOf(depth.IsBid, p.Own.Orders, depth.Within, out var refusal);
                if (refusal is not null) throw Refuse(depth.Path, $"{depth.Path}: \"{p.Series.Name}\" {refusal}");
                return (Of: p with { Series = side?.Drawn(p.Series) ?? MarketDepth.AsSide(p.Series, depth.IsBid) }, Sides: side is null ? [] : [side]);
            });
            void Note(string name, IReadOnlyList<MarketDepth.Side> sides, double? within)
            {
                if (sides.Count > 0) Remark(MarketDepth.NoteOf(name, sides, within));
            }
            var lines = new List<ReferenceLine>();
            foreach (var panel in made.Where(m => m.Of.Own.Depth is not null).GroupBy(m => m.Of.Series.Panel, StringComparer.Ordinal))
            {
                var here = panel.ToList();
                var (bids, asks) = (here.FindAll(m => m.Of.Own.Depth!.IsBid), here.FindAll(m => !m.Of.Own.Depth!.IsBid));
                // Of several books in one panel nothing says which sides face each other, so each is said alone.
                if (bids.Count != 1 || asks.Count != 1)
                {
                    foreach (var (of, own) in here)
                        Note(of.Series.Name, own, of.Own.Depth!.Within);
                    continue;
                }
                var (bid, ask) = (bids[0].Of, asks[0].Of);
                if (bid.Own.Depth!.Within != ask.Own.Depth!.Within)
                    throw Refuse($"{ask.Own.Depth.Path}.within", $"{ask.Own.Depth.Path}.within is not what {bid.Own.Depth.Path}.within is: both sides of a book are drawn to one distance from the best price, or one looks thinner than it is.");
                List<MarketDepth.Side> sides = [.. bids[0].Sides, .. asks[0].Sides];
                Note($"{bid.Series.Name} and {ask.Series.Name}", sides, bid.Own.Depth.Within);
                lines.AddRange(MarketDepth.MiddleOf(sides).Select(line => line with { Panel = panel.Key }));
            }
            return (made.ConvertAll(m => m.Of), lines);
        }

        // What each bar is read against (ADR-0909): a column of the series' own rows, one a row; or another table's or the spec's values, whose places are found later.
        private (SeriesTarget? Own, TargetElsewhere? Elsewhere) Target(JsonElement t, string path, SeriesKind kind, string kindText, string? stack, AxisValues values, string handle, IChartData table,
            string? x, double[] positions)
        {
            if (kind != SeriesKind.Amount)
                throw Refuse(path, $"{path} belongs to an amount, whose bars are read against it; a series of kind \"{kindText}\" is read against a line of referenceLines.");
            if (stack is not null)
                throw Refuse(path, $"{path} is what one bar is read against, and a bar of a stack ends where the others put it: leave stack out.");
            if (t.ValueKind != JsonValueKind.Object)
                throw Refuse(path, $"{path} is a JSON object: its name, such as \"Limit\", and where its values are.");
            foreach (var one in new[] { "at", "value" })
                if (t.TryGetProperty(one, out _))
                    throw Refuse($"{path}.{one}", $"{path}.{one}: one value for every bar is a line of referenceLines; a target has a value at each position.");
            Known(t, path, TargetKeys);
            var name = String(t, "name", path) ?? throw Missing(path, "name", "what its values are, such as Limit or Budget");
            if (t.TryGetProperty("values", out var written))
            {
                foreach (var beside in new[] { "column", "data", "x" })
                    if (t.TryGetProperty(beside, out _))
                        throw Refuse($"{path}.{beside}", $"{path}.{beside} is not said beside values: a target is read from a column, or written.");
                return (null, WrittenTarget(written, $"{path}.values", name, values));
            }
            if (!t.TryGetProperty("data", out _))
            {
                if (t.TryGetProperty("x", out _))
                    throw Refuse($"{path}.x", $"{path}.x is a column of the table in data, and none is named: a column of the series' own rows stands where they do.");
                var ofRows = Values(table, TargetColumn(t, path, handle, table), $"{path}.column", handle);
                return (new SeriesTarget(name, positions.Select((at, r) => new TargetValue(at, ofRows[r])).ToArray()), null);
            }
            var other = String(t, "data", path) ?? throw Missing(path, "data", "the Data Handle of the table its values are read from");
            var limits = tables(other) ?? throw Refuse($"{path}.data", $"{path}.data \"{other}\" is not known: name a Data Handle a capability returned.");
            var column = TargetColumn(t, path, other, limits);
            var place = Column(t, "x", path, other, limits, required: false) ?? x;
            if (place is null || !limits.Columns.Contains(place))
                throw Refuse($"{path}.x", $"{path}.x is missing: \"{other}\" has no column {(place is null ? "the series names" : $"\"{place}\"")}, so it names the one that says where each value stands, one of {string.Join(", ", limits.Columns)}.");
            // Where the table says the groups too, its rows name their positions whole (ADR-0755).
            var grouped = _groupColumns.All(limits.Columns.Contains);
            var held = new Dictionary<object, (object Place, string Said, ChartValue Value)>();
            var read = Values(limits, column, $"{path}.column", other);
            for (var r = 0; r < read.Length; r++)
            {
                var at = limits.Value(place, r);
                object stands = values == AxisValues.Labels && at is string category ? string.Join(" / ", grouped ? GroupNames(limits, r, other).Append(category) : [category])
                    : Position(at, values, $"{path}.x", other, r);
                if (read[r] is not { } value) continue;
                var said = stands as string ?? WhereText(at);
                if (held.TryGetValue(stands, out var before) && before.Value.ToDouble() != value.ToDouble())
                    throw Refuse($"{path}.column", $"{path}.column: \"{column}\" of \"{other}\" holds {Ranking.Figure(before.Value)} and {Ranking.Figure(value)} at {said}, and a bar is read against one value.");
                held[stands] = (stands, said, value);
            }
            return (null, new TargetElsewhere(name, [.. held.Values], Written: false));
        }

        // The column a target is read from (ADR-0909), of the series' own rows or of the table its `data` names.
        private static string TargetColumn(JsonElement t, string path, string handle, IChartData table) => Column(t, "column", path, handle, table, required: false)
            ?? throw Missing(path, "column", "the column its values are read from, of the series' own rows or of the table in data; where the user said them, values holds them");

        // The values of a target the spec writes, each at a position it names (ADR-0909).
        private static TargetElsewhere WrittenTarget(JsonElement list, string path, string name, AxisValues values)
        {
            if (list.ValueKind != JsonValueKind.Array || list.GetArrayLength() == 0)
                throw Refuse(path, $"{path} is a list of values, each with the position it stands at: [{{\"at\": \"Rates\", \"value\": 5}}].");
            var held = new List<(object Place, string Said, ChartValue Value)>();
            var said = new HashSet<object>();
            foreach (var v in list.EnumerateArray())
            {
                var at = $"{path}[{held.Count}]";
                if (v.ValueKind != JsonValueKind.Object)
                    throw Refuse(at, $"{at} is a JSON object: {{\"at\": \"Rates\", \"value\": 5}}.");
                Known(v, at, TargetValueKeys);
                v.TryGetProperty("at", out var e);
                var text = e.ValueKind == JsonValueKind.String ? e.GetString() : null;
                object place = values == AxisValues.Labels && text is not null ? text : WrittenPlace(e, $"{at}.at", values);
                if (!said.Add(place))
                    throw Refuse($"{at}.at", $"{at}.at is a position said before, and a bar is read against one value.");
                if (!v.TryGetProperty("value", out var number) || number.ValueKind != JsonValueKind.Number || !number.TryGetDouble(out var n) || !double.IsFinite(n))
                    throw Refuse($"{at}.value", $"{at}.value is the number the bar is read against.");
                held.Add((place, text ?? ((double)place).ToString("R", CultureInfo.InvariantCulture), ChartValue.Of(n)));
            }
            return new TargetElsewhere(name, held, Written: true);
        }

        // What a series whose rows are the values of its boxes does not say beside its x and y (ADR-0907).
        private static readonly (string Key, string Why)[] BoxRefuses =
        [
            ("label", "names one row, and a box stands for every row at its position"),
            ("key", "names one row, and a box stands for every row at its position"),
            ("colour", "is read a row at a time, and a box stands for every row at its position: name the column in split, and each of its values has boxes of its own"),
            ("size", "is read a row at a time, and a box stands for every row at its position"),
            ("tooltip", "is read a row at a time, and a box stands for every row at its position: its tooltip gives its five figures"),
            ("pointLabels", "writes one value beside a point, and a box has five"),
        ];

        // What a series of Spans does not say beside its x and its two values (ADR-0908).
        private static readonly (string Key, string Why)[] SpanRefuses =
        [
            ("label", "names a point, and a span is named by where it stands"),
            ("key", "says which row a point is, and a span may be of two"),
            ("colour", "is read a value at a time, and a span has two: name the column in split, and each of its values has spans of its own"),
            ("size", "sizes a point, and a span has two ends"),
            ("tooltip", "is read a point at a time, and a span may be of two rows: its tooltip gives both values"),
            ("pointLabels", "writes one value beside a point, and a span has two"),
        ];

        // What only a distribution says, and whose it is.
        private static readonly (string Own, string Whose)[] BoxesOwn =
            [("whiskers", "whose boxes have them"), ("outline", "whose boxes may have one about them"), ("dots", "whose boxes may show their values so")];

        // What is drawn about a distribution's boxes, as the spec asks for it (ADR-0947): the outline of how densely the values lie, and the values.
        private static Func<IEnumerable<DistributionGroup>, Distribution> BoxesOf(JsonElement s, string path)
        {
            var rule = WhiskersOf(s, path) with { Dots = Bool(s, "dots", path) ?? false };
            var at = $"{path}.outline";
            if (s.TryGetProperty("outline", out var said) && said.ValueKind is not (JsonValueKind.Null or JsonValueKind.False))
            {
                if (said.ValueKind is not (JsonValueKind.True or JsonValueKind.Object))
                    throw Refuse(at, $"{at} is true, or a JSON object that says how it is estimated, such as {{\"bandwidth\": 500}}.");
                var outline = new OutlineRule();
                if (said.ValueKind == JsonValueKind.Object)
                {
                    Known(said, at, ["bandwidth", "widths"]);
                    if (said.TryGetProperty("bandwidth", out var asked))
                        outline = outline with
                        {
                            Bandwidth = asked.ValueKind == JsonValueKind.Number && asked.GetDouble() is > 0 and < double.PositiveInfinity and var bandwidth ? bandwidth
                                : throw Refuse($"{at}.bandwidth", $"{at}.bandwidth is a number above zero, in the values' units: how far a value counts to either side of itself. Left out, each box has its own, by Silverman's rule."),
                        };
                    if (said.TryGetProperty("widths", out _))
                        outline = outline with
                        {
                            Widths = Choice(said, "widths", at, new Dictionary<string, OutlineWidths> { ["each"] = OutlineWidths.Each, ["shared"] = OutlineWidths.Shared }, "what the outlines' widths compare"),
                        };
                }
                rule = rule with { Outline = outline };
            }
            return groups => Distribution.Of(groups, rule);
        }

        // What the whiskers of a distribution's boxes reach, as the spec asks for them (ADR-0907).
        private static DistributionRule WhiskersOf(JsonElement s, string path)
        {
            if (!s.TryGetProperty("whiskers", out var said)) return new DistributionRule();
            if (said.ValueKind == JsonValueKind.String && said.GetString() == "extremes") return new DistributionRule { Whiskers = WhiskerRule.Extremes };
            var ends = said.ValueKind == JsonValueKind.Array ? said.EnumerateArray().Select(v => v.ValueKind == JsonValueKind.Number ? v.GetDouble() : double.NaN).ToArray() : [];
            if (ends is [>= 0 and <= 25 and var lower, >= 75 and <= 100 and var upper]) return new DistributionRule { Percentiles = (lower, upper) };
            throw Refuse($"{path}.whiskers", $"{path}.whiskers is \"extremes\", or two percentiles, the one from 0 to 25 and the other from 75 to 100, such as [5, 95]; left out, they reach the last value within 1.5 times the box's length.");
        }

        // What having no row may be said to mean something of (ADR-0905).
        private static void CheckNoRow(string path, SeriesKind kind, string kindText, bool apart, bool interval)
        {
            if (kind is not (SeriesKind.Amount or SeriesKind.Level))
                throw Refuse(path, $"{path} belongs to an amount or a level, of which there may be none: a value of kind \"{kindText}\" with no row is not known, and not 0.");
            if (!apart)
                throw Refuse(path, $"{path} is said of a part, which has no row where another has one: name the column that tells the parts apart in split, or the stack the series is part of.");
            if (interval)
                throw Refuse(path, $"{path} is not said beside interval: no bounds stand around a value that has no row.");
        }

        // What the line of the shares reached is said of (ADR-0904).
        private static void CheckCumulative(string name, string path, SeriesKind kind, string kindText, bool share)
        {
            if (kind != SeriesKind.Amount)
                throw Refuse(path, $"{path} is the share of the whole an amount reaches, position after position, and kind \"{kindText}\" adds up to none.");
            if (string.IsNullOrWhiteSpace(name))
                throw Refuse(path, $"{path} is empty: it names the line that says how much of the whole is reached, such as \"Cumulative share\".");
            if (share)
                throw Refuse(path, $"{path} is not said beside share, which draws every position as a whole of its own.");
        }

        // The labels a series writes beside its points (ADR-0813), refused where its kind has no such point.
        private static PointLabels Labels(JsonElement l, string path, SeriesKind kind, string kindText)
        {
            if (l.ValueKind != JsonValueKind.Object)
                throw Refuse(path, $"{path} is a JSON object: the points that carry a label, and what each says.");
            Known(l, path, PointLabelKeys);
            var labels = new PointLabels(Named(l, "at", path, LabelAts, "the points that carry a label, such as [\"last\", \"highest\"]"));
            for (var n = 0; n < labels.At.Count; n++)
            {
                if (kind == SeriesKind.Observation && labels.At[n] is LabelAt.First or LabelAt.Last)
                    throw Refuse($"{path}.at[{n}]", $"{path}.at[{n}] \"{(labels.At[n] == LabelAt.First ? "first" : "last")}\" is no point of an {kindText}, whose points have no order: it takes highest, lowest or all.");
                if (kind == SeriesKind.PriceRange && labels.At[n] == LabelAt.All)
                    throw Refuse($"{path}.at[{n}]", $"{path}.at[{n}] \"all\" would write one of the four prices each candle holds: a {kindText} takes first, last, highest or lowest.");
            }
            return l.TryGetProperty("text", out _) ? labels with { Text = Named(l, "text", path, LabelTexts, "what each label says, such as [\"series\", \"value\"]") } : labels;
        }

        // A list of one or more of a few words.
        private static List<T> Named<T>(JsonElement o, string key, string path, Dictionary<string, T> words, string what)
        {
            if (!o.TryGetProperty(key, out var list) || list.ValueKind != JsonValueKind.Array || list.GetArrayLength() == 0)
                throw Refuse($"{path}.{key}", $"{path}.{key} is missing: it lists {what}.");
            return list.EnumerateArray().Select((v, n) => v.ValueKind == JsonValueKind.String && words.TryGetValue(v.GetString()!, out var word) ? word
                : throw Refuse($"{path}.{key}[{n}]", $"{path}.{key}[{n}] is not known: it is one of {string.Join(", ", words.Keys)}.")).ToList();
        }

        private static PointColour Colour(JsonElement c, string path, string handle, IChartData table, string[]? keys = null)
        {
            if (c.ValueKind != JsonValueKind.Object) throw Refuse(path, $"{path} is a JSON object.");
            Known(c, path, keys ?? ColourKeys);
            var column = Column(c, "column", path, handle, table, required: true)!;
            var diverging = Choice(c, "scale", path, new Dictionary<string, bool> { ["sequential"] = false, ["diverging"] = true }, "how the colours run");
            double? centre = null;
            if (c.TryGetProperty("centre", out var centreElement))
            {
                if (!diverging)
                    throw Refuse($"{path}.centre", $"{path}.centre belongs to a diverging scale; a sequential one runs from the lowest value to the highest.");
                if (centreElement.ValueKind != JsonValueKind.Number || !centreElement.TryGetDouble(out var mid) || !double.IsFinite(mid))
                    throw Refuse($"{path}.centre", $"{path}.centre is a finite number.");
                centre = mid;
            }
            else if (diverging)
                throw Refuse($"{path}.centre", $"{path}.centre is missing: a diverging scale says the value that means nothing, such as 0 for a P&L or 1 for a ratio.");
            return new PointColour(String(c, "title", path) ?? column, Values(table, column, $"{path}.column", handle)) { Centre = centre };
        }

        // A series' interval: a lower and an upper bound a row, at the row's position (ADR-0303, ADR-0304).
        private static SeriesInterval ReadInterval(JsonElement iv, string path, string handle, IChartData table, double[] positions,
            Func<object?, string, int, ChartValue?> bound)
        {
            if (iv.ValueKind != JsonValueKind.Object) throw Refuse(path, $"{path} is a JSON object.");
            Known(iv, path, IntervalKeys);
            var lower = Column(iv, "lower", path, handle, table, required: true)!;
            var upper = Column(iv, "upper", path, handle, table, required: true)!;
            var meaning = String(iv, "meaning", path);
            if (string.IsNullOrWhiteSpace(meaning))
                throw Missing(path, "meaning", "what the bounds are, such as 95% CI, ±1σ or Bid–Ask; an interval that does not say is not drawn");
            var style = iv.TryGetProperty("style", out _)
                ? Choice(iv, "style", path, new Dictionary<string, IntervalStyle> { ["whiskers"] = IntervalStyle.Whiskers, ["band"] = IntervalStyle.Band }, "how the bounds are drawn")
                : IntervalStyle.Whiskers;
            var bounds = new IntervalBound[table.RowCount];
            for (var r = 0; r < bounds.Length; r++)
                bounds[r] = new IntervalBound(positions[r], bound(table.Value(lower, r), $"{path}.lower", r), bound(table.Value(upper, r), $"{path}.upper", r));
            return new SeriesInterval(meaning, bounds, style);
        }

        // The columns an observation's tooltip says, each one value a row written as the table holds it (ADR-0321).
        private static PointDetail[] Details(JsonElement t, string path, SeriesKind kind, string handle, IChartData table)
        {
            if (kind != SeriesKind.Observation)
                throw Refuse(path, $"{path} belongs to an observation, whose tooltip names one point; a line's tooltip reads every series at a position.");
            if (t.ValueKind != JsonValueKind.Array)
                throw Refuse(path, $"{path} is a list of the columns its tooltip says.");
            var details = new List<PointDetail>();
            var n = 0;
            foreach (var c in t.EnumerateArray())
            {
                var at = $"{path}[{n++}]";
                if (c.ValueKind != JsonValueKind.String)
                    throw Refuse(at, $"{at} names a column, as text.");
                var name = c.GetString()!;
                if (!table.Columns.Contains(name))
                    throw Refuse(at, $"{at}: \"{handle}\" has no column \"{name}\"; its columns are {string.Join(", ", table.Columns)}.");
                if (details.Any(d => d.Title == name))
                    throw Refuse(at, $"{at} names \"{name}\" twice.");
                var values = new string?[table.RowCount];
                for (var r = 0; r < values.Length; r++)
                    values[r] = table.Value(name, r) is { } v ? Text(v) : null;
                details.Add(new PointDetail(name, values));
            }
            return details.ToArray();
        }

        // A key is compared as its text, so a key read as a number in one table meets the same key in another.
        private static string Key(object? value, string path, string handle, int row) =>
            value is null ? throw Refuse(path, $"{path}: row {row + 1} of \"{handle}\" has no key.") : Text(value);

        private static ChartValue?[] Values(IChartData table, string column, string path, string handle)
        {
            var values = new ChartValue?[table.RowCount];
            for (var r = 0; r < values.Length; r++)
                values[r] = ValueOf(table.Value(column, r), path, handle, r);
            return values;
        }

        private double Position(object? value, AxisValues values, string path, string handle, int row)
        {
            switch (values)
            {
                case AxisValues.Dates:
                    if (value is DateOnly d) return d.DayNumber;
                    if (value is DateTime t)
                    {
                        if (Moments.IsFiner(t))
                            Remark($"Times of \"{handle}\" finer than a millisecond stand at their millisecond.");
                        return Moments.PositionOf(t);
                    }
                    break;
                case AxisValues.Numbers:
                    if (ValueOf(value, path, handle, row) is { } n) return n.ToDouble();
                    break;
            }
            if (value is null)
                throw Refuse(path, $"{path}: row {row + 1} of \"{handle}\" has no position; a point needs one across.");
            var expected = values switch { AxisValues.Dates => "a date", AxisValues.Numbers => "a number", _ => "a label" };
            throw Refuse(path, $"{path}: row {row + 1} of \"{handle}\" holds \"{Text(value)}\", but the axis is {values.ToString().ToLowerInvariant()} and needs {expected}.");
        }

        private static ChartValue? ValueOf(object? value, string path, string handle, int row) => value switch
        {
            null => null,
            decimal m => ChartValue.Of(m),
            double d when !double.IsFinite(d) => throw Refuse(path, $"{path}: row {row + 1} of \"{handle}\" is {Text(d)}, which is no number; a missing value is null, drawn as a gap."),
            double d => ChartValue.Of(d),
            float f when !float.IsFinite(f) => throw Refuse(path, $"{path}: row {row + 1} of \"{handle}\" is {Text(f)}, which is no number; a missing value is null, drawn as a gap."),
            float f => ChartValue.Of((double)f),
            int n => ChartValue.Of((decimal)n),
            long n => ChartValue.Of((decimal)n),
            short n => ChartValue.Of((decimal)n),
            byte n => ChartValue.Of((decimal)n),
            _ => throw Refuse(path, $"{path}: row {row + 1} of \"{handle}\" holds \"{Text(value)}\", which is not a number."),
        };

        private static string? Column(JsonElement s, string key, string path, string handle, IChartData table, bool required)
        {
            var name = String(s, key, path);
            if (name is null)
                return required ? throw Missing(path, key, "the column it is read from") : null;
            if (!table.Columns.Contains(name))
                throw Refuse($"{path}.{key}", $"{path}.{key}: \"{handle}\" has no column \"{name}\"; its columns are {string.Join(", ", table.Columns)}.");
            return name;
        }

        private static T Defined<T>(string path, Func<T> define)
        {
            try
            {
                return define();
            }
            catch (ChartRefusedException e)
            {
                throw Refuse(path, path.Length == 0 ? e.Message : $"{path}: {e.Message}");
            }
        }

        private static void Defined(string path, Action check) =>
            Defined(path, () =>
            {
                check();
                return true;
            });

        private static void Known(JsonElement o, string path, string[] keys)
        {
            foreach (var p in o.EnumerateObject())
                if (!keys.Contains(p.Name))
                {
                    var at = path.Length == 0 ? p.Name : $"{path}.{p.Name}";
                    // A Reference Line's, an axis break's (ADR-0945) and an Event Mark's own places take what the spec writes (ADR-0814, ADR-0815), the bins their width
                    // (ADR-0903), a target its values (ADR-0909), an indicator what it is computed over (ADR-0940), a form its box (ADR-0943), an outline its bandwidth (ADR-0947) and an order how many names it keeps (ADR-0904), so there the
                    // sentence would send an AI the wrong way.
                    var numbers = !path.StartsWith("referenceLines[", StringComparison.Ordinal) && !path.StartsWith("axisBreaks[", StringComparison.Ordinal) && !path.StartsWith("eventMarks[", StringComparison.Ordinal) && path is not ("axis.bins" or "axis.order") && !path.Contains(".target", StringComparison.Ordinal) && !path.Contains(".indicators[", StringComparison.Ordinal) && !path.EndsWith(".form", StringComparison.Ordinal) && !path.EndsWith(".outline", StringComparison.Ordinal) && p.Value.ValueKind is JsonValueKind.Number or JsonValueKind.Array
                        ? " a spec holds no values of the data, only the columns they are read from;" : "";
                    throw Refuse(at, $"{at} is not part of a Chart Spec:{numbers} {(path.Length == 0 ? "a spec" : path)} takes {string.Join(", ", keys)}.");
                }
        }

        private static JsonElement Object(JsonElement o, string key, string path)
        {
            var at = path.Length == 0 ? key : $"{path}.{key}";
            if (!o.TryGetProperty(key, out var e))
                throw Refuse(at, $"{at} is missing.");
            if (e.ValueKind != JsonValueKind.Object)
                throw Refuse(at, $"{at} is a JSON object.");
            return e;
        }

        private static string? String(JsonElement o, string key, string path)
        {
            if (!o.TryGetProperty(key, out var e) || e.ValueKind == JsonValueKind.Null) return null;
            var at = path.Length == 0 ? key : $"{path}.{key}";
            return e.ValueKind == JsonValueKind.String ? e.GetString() : throw Refuse(at, $"{at} is text, not {e.ValueKind.ToString().ToLowerInvariant()}.");
        }

        private static bool? Bool(JsonElement o, string key, string path)
        {
            if (!o.TryGetProperty(key, out var e) || e.ValueKind == JsonValueKind.Null) return null;
            return e.ValueKind switch
            {
                JsonValueKind.True => true,
                JsonValueKind.False => false,
                _ => throw Refuse(path.Length == 0 ? key : $"{path}.{key}", $"{(path.Length == 0 ? key : $"{path}.{key}")} is true or false."),
            };
        }

        private static T Choice<T>(JsonElement o, string key, string path, Dictionary<string, T> choices, string what)
        {
            var at = path.Length == 0 ? key : $"{path}.{key}";
            var text = String(o, key, path) ?? throw Refuse(at, $"{at} is missing: it says {what}, one of {string.Join(", ", choices.Keys)}.");
            return choices.TryGetValue(text, out var c) ? c : throw Refuse(at, $"{at} \"{text}\" is not known: it is one of {string.Join(", ", choices.Keys)}.");
        }

        private static ChartSpecRefusedException Missing(string path, string key, string what) =>
            Refuse($"{path}.{key}", $"{path}.{key} is missing: {what}.");

        private static ChartSpecRefusedException Refuse(string path, string message) => new(path, message);

        private static string Text(object? v) => Convert.ToString(v, CultureInfo.InvariantCulture) ?? "";
    }
}
