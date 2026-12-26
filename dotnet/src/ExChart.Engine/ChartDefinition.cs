using ScriptFunction = global::ExGrid.Data.ScriptFunction;

namespace ExChart.Engine;

/// <summary>A chart that cannot be drawn as it was asked for, said by name (spine rule 1).</summary>
public sealed class ChartRefusedException(string message) : Exception(message);

/// <summary>
/// What a chart is of, in the data's own terms (ADR-0251): its horizontal axis, its series and the
/// Consumer's Notes (ADR-0257). A definition that cannot be drawn honestly is refused when it is made,
/// with the sentence that says why.
/// </summary>
public sealed record ChartDefinition
{
    /// <summary>A chart of the given series on the given axis.</summary>
    /// <exception cref="ChartRefusedException">The definition cannot be drawn as asked.</exception>
    public ChartDefinition(ChartAxis axis, IReadOnlyList<ChartSeries> series, IReadOnlyList<string>? notes = null)
    {
        Axis = axis.Timed(series);
        Series = Engine.BackToBack.Of(series);
        Notes = notes ?? [];
        Validate();
        Profiles = null;
        Parts = null;
        Flows = null;
        Stages = null;
        Nodes = null;
        Gauge = null;
        Polar = null;
        Map = null;
        Tasks = null;
        ValidatePacked();
        if (Boxes.Refusal(Axis, Series) is { } inBoxes) throw new ChartRefusedException(inBoxes);
        if (Engine.BackToBack.Refusal(Series) is { } sides) throw new ChartRefusedException(sides);
        Bars.CheckStacks(Series);
        CheckDrawnAs();
    }

    /// <summary>The horizontal axis.</summary>
    public ChartAxis Axis { get; }

    /// <summary>The series, in the order the legend lists them.</summary>
    public IReadOnlyList<ChartSeries> Series { get; }

    /// <summary>The Consumer's Notes: plain lines shown under the chart and written into its drawing's files (ADR-0257).</summary>
    public IReadOnlyList<string> Notes { get; }

    /// <summary>The lines its values are read against: a limit, a target, a quarter (ADR-0814); none by default.</summary>
    /// <exception cref="ChartRefusedException">One of them cannot be drawn on this chart.</exception>
    public IReadOnlyList<ReferenceLine> ReferenceLines
    {
        get;
        init
        {
            ArgumentNullException.ThrowIfNull(value);
            field = value;
            CheckProfiles(Profiles);
            CheckParts(Parts);
            CheckFlows(_flows);
            CheckStages(Stages);
            CheckNodes(Nodes);
            CheckGauge(Gauge);
            CheckPolar(Polar);
            CheckMap(Map);
            CheckTasks(Tasks);
            foreach (var line in value)
                if (Engine.ReferenceLines.Refusal(line, Series) is { } refusal)
                    throw new ChartRefusedException(refusal);
            CheckDrawnAs();
        }
    } = [];

    /// <summary>The stretches its vertical axes leave out (ADR-0945); none by default.</summary>
    /// <exception cref="ChartRefusedException">One of them cannot be left out of this chart.</exception>
    public IReadOnlyList<AxisBreak> AxisBreaks
    {
        get;
        init
        {
            ArgumentNullException.ThrowIfNull(value);
            field = value;
            CheckDrawnAs();
        }
    } = [];

    /// <summary>What happened along the axis, named in a strip above the plots (ADR-0815); none by default.</summary>
    /// <exception cref="ChartRefusedException">One of them cannot be drawn on this chart.</exception>
    public IReadOnlyList<EventMark> EventMarks
    {
        get;
        init
        {
            ArgumentNullException.ThrowIfNull(value);
            field = value;
            CheckProfiles(Profiles);
            CheckParts(Parts);
            CheckFlows(_flows);
            CheckStages(Stages);
            CheckNodes(Nodes);
            CheckGauge(Gauge);
            CheckPolar(Polar);
            CheckMap(Map);
            CheckTasks(Tasks);
            foreach (var mark in value)
                if (Engine.EventMarks.Refusal(mark, Axis, Series) is { } refusal)
                    throw new ChartRefusedException(refusal);
            CheckDrawnAs();
        }
    } = [];

    /// <summary>What each Stack comes to, written past its end (ADR-0817); its <see cref="LabelText.Series"/> is the Stack's name. None by default.</summary>
    /// <exception cref="ChartRefusedException">No series is in a Stack, or the labels name no position or say nothing.</exception>
    public PointLabels? StackLabels
    {
        get;
        init
        {
            if (value is not null && PointLabelling.StackRefusal(value, Series) is { } refusal)
                throw new ChartRefusedException(refusal);
            field = value;
        }
    }

    /// <summary>
    /// How its vertical axes place their values (ADR-0964): <see cref="AxisScale.Logarithmic"/>, or <see cref="AxisScale.Proportional"/>, which null is too. The scale the
    /// chart is handed beside it wins, so a page can offer both; values such an axis cannot place keep the axes of their panel proportional, and a Note says whose.
    /// </summary>
    /// <exception cref="ChartRefusedException">It is <see cref="AxisScale.Categories"/>, which places no values.</exception>
    public AxisScale? YScale
    {
        get;
        init => field = value is AxisScale.Categories
            ? throw new ChartRefusedException("The vertical axes place values, which are no categories: their scale is proportional or logarithmic.") : value;
    }

    /// <summary>
    /// How the vertical axes of a panel place their values, by its name, where that is not the chart's own way (ADR-0964): <c>["RSI 14"] = AxisScale.Proportional</c>
    /// beneath prices on a logarithmic axis. A panel declared proportional stays so where the reader switches the chart to a logarithmic scale.
    /// </summary>
    /// <exception cref="ChartRefusedException">A scale is <see cref="AxisScale.Categories"/>, no series is drawn in the panel, or it holds a Price Range's volumes and is to be logarithmic.</exception>
    public IReadOnlyDictionary<string, AxisScale> PanelScales
    {
        get;
        init
        {
            ArgumentNullException.ThrowIfNull(value);
            foreach (var (name, scale) in value)
            {
                if (scale == AxisScale.Categories)
                    throw new ChartRefusedException($"The panel '{name}' places values, which are no categories: its scale is proportional or logarithmic.");
                if (Series.Any(s => s.Panel == name))
                    continue;
                if (Series.All(s => s.Kind != SeriesKind.PriceRange || VolumePanelOf(s) != name))
                    throw new ChartRefusedException($"The scale of the panel '{name}' is said, and no series is drawn in it.");
                if (scale == AxisScale.Logarithmic)
                    throw new ChartRefusedException($"The panel '{name}' holds volumes, which are drawn from zero: a logarithmic axis has none.");
            }
            field = value;
        }
    } = new Dictionary<string, AxisScale>();

    /// <summary>
    /// How high a panel stands against the others, by its name (ADR-0941): one that is not said stands at 1, and one at 0.5 half as high; the panel of the
    /// series that name none is the empty string. A Price Range's volumes stand 0.35 as high as its panel, or as <c>&lt;its name&gt; volume</c> says. On an axis whose positions run down, the panels lie side by side and are all as wide.
    /// </summary>
    /// <exception cref="ChartRefusedException">A height is no number above 0, or no series is drawn in the panel.</exception>
    public IReadOnlyDictionary<string, double> PanelHeights
    {
        get;
        init
        {
            ArgumentNullException.ThrowIfNull(value);
            foreach (var (name, height) in value)
            {
                if (!(double.IsFinite(height) && height > 0))
                    throw new ChartRefusedException($"The panel '{name}' cannot stand {height.ToString("R", System.Globalization.CultureInfo.InvariantCulture)} high: a height is a number above 0, and 1 is a panel's own.");
                if (Series.All(s => s.Panel != name && !(s.Kind == SeriesKind.PriceRange && VolumePanelOf(s) == name)))
                    throw new ChartRefusedException($"The height of the panel '{name}' is said, and no series is drawn in it.");
            }
            field = value;
        }
    } = new Dictionary<string, double>();

    // What the panel below a Price Range's holds its volumes under (ADR-0300).
    internal static string VolumePanelOf(ChartSeries series) => $"{series.Name} volume";

    /// <summary>Whether its Stack of shares is drawn round, a circle at each name of its labels axis (ADR-0902); null, the default, draws it as bars or areas.</summary>
    /// <exception cref="ChartRefusedException">The chart is not one Stack of shares on a labels axis, or something of it needs an axis to stand on.</exception>
    public RoundShape? Round
    {
        get;
        init
        {
            field = value;
            CheckDrawnAs();
        }
    }

    /// <summary>That its series are rows and their values cells, read by colour (ADR-0906); null, the default, reads them by height.</summary>
    /// <exception cref="ChartRefusedException">A series has no one value a position to colour, or something of the chart needs a height to stand at.</exception>
    public HeatMap? HeatMap
    {
        get;
        init
        {
            field = value;
            CheckDrawnAs();
        }
    }

    /// <summary>
    /// How its Profiles are drawn, with what is said of each column (ADR-0949): as lines, and nothing said, where null is handed in; null for a chart that
    /// has none.
    /// </summary>
    /// <exception cref="ChartRefusedException">The chart has no Profiles, or its rows are not what is said of their columns.</exception>
    public ProfileDrawing? Profiles
    {
        get;
        init
        {
            CheckProfiles(value);
            field = Engine.Profiles.Whole(value, Axis, Series);
        }
    }

    /// <summary>How its Parts are drawn, and what their values are (ADR-0950): as a treemap where null is handed in; null for a chart that has none.</summary>
    /// <exception cref="ChartRefusedException">The chart has no Parts, or they are not the parts of one whole.</exception>
    public PartDrawing? Parts
    {
        get;
        init
        {
            CheckParts(value);
            field = Engine.Parts.Whole(value, Series);
        }
    }

    /// <summary>How its Flows are drawn, and what their values are (ADR-0951, ADR-0953): as a Sankey diagram where null is handed in; null for a chart that has none.</summary>
    /// <exception cref="ChartRefusedException">
    /// The chart has no Flows, or they cannot be drawn so. Where one comes back to a name it has left and no form is said, this is thrown when the chart is read and not when it is
    /// made: an initializer may still say that a chord diagram draws them.
    /// </exception>
    public FlowDrawing? Flows
    {
        get => _returns is null ? _flows : throw new ChartRefusedException(_returns);
        init
        {
            CheckFlows(value);
            _flows = Engine.Flows.Whole(value, Series);
            _returns = value?.As == FlowShape.Chord ? null : Engine.Flows.ReturnRefusal(Axis, Series);
            // Names in groups stand in columns, whatever is still said.
            if (_returns is not null && (value is not null || Axis.Groups.Count > 0))
                throw new ChartRefusedException(_returns);
        }
    }

    // What `Flows` holds, and why a Sankey diagram cannot draw them where nothing has said a form yet.
    private readonly FlowDrawing? _flows;
    private readonly string? _returns;

    /// <summary>How its Stages are drawn, and what their values are (ADR-0952): as a funnel where null is handed in; null for a chart that has none.</summary>
    /// <exception cref="ChartRefusedException">The chart has no Stages, or they are not read one after another in one panel.</exception>
    public StageDrawing? Stages
    {
        get;
        init
        {
            CheckStages(value);
            field = Engine.Stages.Whole(value, Series);
        }
    }

    /// <summary>How its Nodes are drawn, and the Edges that join them (ADR-0954): as a tree without one where null is handed in; null for a chart that has none.</summary>
    /// <exception cref="ChartRefusedException">The chart has no Nodes, or the Edges do not join them so.</exception>
    public NodeDrawing? Nodes
    {
        get;
        init
        {
            CheckNodes(value);
            field = Engine.Nodes.Whole(value, Series);
        }
    }

    /// <summary>That its one series is read on dials, an arc as long as each value or as its share of its target (ADR-0959); null, the default, for a chart that is not.</summary>
    /// <exception cref="ChartRefusedException">The chart cannot be read on dials so.</exception>
    public GaugeDrawing? Gauge
    {
        get;
        init
        {
            CheckGauge(value);
            field = Series.Count == 0 ? null : value;
        }
    }

    /// <summary>
    /// That its names stand around a middle and its values are read outward: Levels as the shapes of a radar chart, Amounts as bars (ADR-0960); null, the default, for a chart
    /// along an axis, or drawn otherwise.
    /// </summary>
    /// <exception cref="ChartRefusedException">The chart cannot stand around a middle so.</exception>
    public PolarDrawing? Polar
    {
        get;
        init
        {
            CheckPolar(value);
            field = Series.Count == 0 ? null : value;
        }
    }

    /// <summary>
    /// That its names stand on a map: a Level as the colour of its region, an Amount as a disc whose area is its value (ADR-0961); null, the default, for a chart along an
    /// axis, or drawn otherwise.
    /// </summary>
    /// <exception cref="ChartRefusedException">The chart cannot stand on a map so, or an outline or a place cannot be drawn.</exception>
    public MapDrawing? Map
    {
        get;
        init
        {
            CheckMap(value);
            field = Series.Count == 0 ? null : Maps.Held(value);
        }
    }

    /// <summary>What its tasks wait for (ADR-0962): for nothing where null is handed in; null for a chart that has none.</summary>
    /// <exception cref="ChartRefusedException">The chart cannot draw its tasks so, or a link names none of them.</exception>
    public TaskDrawing? Tasks
    {
        get;
        init
        {
            CheckTasks(value);
            field = Engine.Tasks.Whole(value, Series);
        }
    }

    /// <summary>
    /// Appearance Keys that take their looks before those of its own series, in this order (ADR-0936): those of the whole this chart
    /// draws a part of, so that what is left of it looks as it did there. None by default.
    /// </summary>
    public IReadOnlyList<AppearanceKeys> FirstKeys
    {
        get;
        init
        {
            ArgumentNullException.ThrowIfNull(value);
            field = value;
        }
    } = [];

    /// <summary>
    /// The chart of everything there is, where this one holds a part of it, as one read through a Chart Source for a range does (ADR-0344): what its Navigator
    /// draws, and how far its axis reaches (ADR-0934). Null, the default: this chart holds all there is.
    /// </summary>
    /// <exception cref="ChartRefusedException">Its axis places other values than this one's, or it is a part of another itself.</exception>
    public ChartDefinition? Whole
    {
        get;
        init
        {
            if (value is not null && value.Axis.Values != Axis.Values)
                throw new ChartRefusedException($"The axis places {Placed(Axis)}, and that of the whole it is a part of {Placed(value.Axis)}.");
            if (value?.Whole is not null)
                throw new ChartRefusedException("The whole a chart is a part of is a part of another itself: hand in the one that holds everything.");
            field = value;

            static string Placed(ChartAxis axis) => axis.Values.ToString().ToLowerInvariant();
        }
    }

    /// <summary>
    /// This chart with what came since (ADR-0938): the points and rows of <paramref name="update"/> in their places, and none before its
    /// <see cref="ChartUpdate.From"/>. A chart that draws this one and is handed the answer marks what changed, carries on with what the user is doing to it,
    /// and is sent no more than what came.
    /// </summary>
    /// <exception cref="ChartRefusedException">The update names a series the chart does not have, or brings what one cannot take.</exception>
    public ChartDefinition Updated(ChartUpdate update)
    {
        ArgumentNullException.ThrowIfNull(update);
        if (Whole is not null)
            throw new ChartRefusedException("The chart holds a part of a whole, which its Chart Source is asked for again: an update goes to a chart handed everything.");
        var own = update.Own();
        var next = new ChartDefinition(Axis, Updates.Of(Series, Axis, own), own.Notes ?? Notes)
        {
            ReferenceLines = own.ReferenceLines ?? ReferenceLines, AxisBreaks = AxisBreaks, EventMarks = own.EventMarks ?? EventMarks, StackLabels = StackLabels, PanelHeights = PanelHeights, YScale = YScale, PanelScales = PanelScales, Round = Round, HeatMap = HeatMap, Profiles = Profiles, Parts = Parts, Flows = Flows, Stages = Stages, Nodes = Nodes, Gauge = Gauge, Polar = Polar, Map = Map, Tasks = Tasks, FirstKeys = FirstKeys,
        };
        Descent.Record(next, this, own);
        return next;
    }

    /// <summary>
    /// The updates that made this chart from <paramref name="before"/>, in order, for a Framework Adapter that sends a chart what it does not have yet
    /// (ADR-0938); null where it was not made so, or by more of them than are remembered.
    /// </summary>
    public IReadOnlyList<ChartUpdate>? UpdatesSince(ChartDefinition before)
    {
        ArgumentNullException.ThrowIfNull(before);
        return Descent.Between(before, this);
    }

    private void CheckProfiles(ProfileDrawing? drawing)
    {
        if (Engine.Profiles.Refusal(drawing, Axis, Series, new(ReferenceLines, EventMarks, AxisBreaks, Round, HeatMap)) is { } refusal)
            throw new ChartRefusedException(refusal);
    }

    private void CheckParts(PartDrawing? drawing)
    {
        if (Engine.Parts.Refusal(drawing, Axis, Series, new(ReferenceLines, EventMarks, AxisBreaks, Round, HeatMap, Profiles)) is { } refusal)
            throw new ChartRefusedException(refusal);
    }

    private void CheckFlows(FlowDrawing? drawing)
    {
        if (Engine.Flows.Refusal(drawing, Axis, Series, new(ReferenceLines, EventMarks, AxisBreaks, Round, HeatMap, Profiles, Parts)) is { } refusal)
            throw new ChartRefusedException(refusal);
    }

    private void CheckStages(StageDrawing? drawing)
    {
        if (Engine.Stages.Refusal(drawing, Axis, Series, new(ReferenceLines, EventMarks, AxisBreaks, Round, HeatMap, Profiles, Parts, _flows)) is { } refusal)
            throw new ChartRefusedException(refusal);
    }

    private void CheckNodes(NodeDrawing? drawing)
    {
        if (Engine.Nodes.Refusal(drawing, Axis, Series, new(ReferenceLines, EventMarks, AxisBreaks, Round, HeatMap, Profiles, Parts, _flows, Stages)) is { } refusal)
            throw new ChartRefusedException(refusal);
    }

    private void CheckGauge(GaugeDrawing? drawing)
    {
        if (Gauges.Refusal(drawing, Axis, Series, new(ReferenceLines, EventMarks, AxisBreaks, Round, HeatMap)) is { } refusal)
            throw new ChartRefusedException(refusal);
        CheckOneOf(drawing, Polar, Map);
    }

    private void CheckPolar(PolarDrawing? drawing)
    {
        CheckOneOf(Gauge, drawing, Map);
        if (Polars.Refusal(drawing, Axis, Series, new(ReferenceLines, EventMarks, AxisBreaks, Round, HeatMap)) is { } refusal)
            throw new ChartRefusedException(refusal);
    }

    private void CheckMap(MapDrawing? drawing)
    {
        CheckOneOf(Gauge, Polar, drawing);
        if (Maps.Refusal(drawing, Axis, Series, new(ReferenceLines, EventMarks, AxisBreaks, Round, HeatMap)) is { } refusal)
            throw new ChartRefusedException(refusal);
    }

    private void CheckTasks(TaskDrawing? drawing)
    {
        if (Engine.Tasks.Refusal(drawing, Axis, Series, new(ReferenceLines, EventMarks, AxisBreaks, Round, HeatMap)) is { } refusal)
            throw new ChartRefusedException(refusal);
    }

    private static void CheckOneOf(GaugeDrawing? gauge, PolarDrawing? polar, MapDrawing? map)
    {
        if (gauge is not null && polar is not null)
            throw new ChartRefusedException("A gauge is one way to draw a series and a polar chart is another: ask for one of them.");
        if (map is not null && (gauge is not null || polar is not null))
            throw new ChartRefusedException($"A map is one way to draw a chart and a {(gauge is null ? "polar chart" : "gauge")} is another: ask for one of them.");
    }

    // Held whichever of them is said last (ADR-0902, ADR-0906, ADR-0945, ADR-0949, ADR-0950, ADR-0951, ADR-0952, ADR-0954, ADR-0959, ADR-0960, ADR-0961, ADR-0962).
    private void CheckDrawnAs()
    {
        CheckProfiles(Profiles);
        CheckParts(Parts);
        CheckFlows(_flows);
        CheckStages(Stages);
        CheckNodes(Nodes);
        CheckGauge(Gauge);
        CheckPolar(Polar);
        CheckMap(Map);
        CheckTasks(Tasks);
        if (ChartAxis.NavigatorRefusal(Axis.Navigator, Axis.Down, Round) is { } unnarrowed)
            throw new ChartRefusedException(unnarrowed);
        if (ChartAxis.CrosshairRefusal(Axis.Crosshair, Round, HeatMap) is { } unread)
            throw new ChartRefusedException(unread);
        if (ChartAxis.GroupedRefusal(Axis.Grouped, Axis.Values, Axis.Down, Round) is { } ungrouped)
            throw new ChartRefusedException(ungrouped);
        if (Round is { } shape && Engine.Round.Refusal(shape, Axis, Series, ReferenceLines, EventMarks) is { } unround)
            throw new ChartRefusedException(unround);
        if (HeatMap is { } heat && HeatMaps.Refusal(heat, Axis, Series, ReferenceLines, EventMarks, Round) is { } refusal)
            throw new ChartRefusedException(refusal);
        if (Engine.AxisBreaks.Refusal(AxisBreaks, Series, HeatMap) is { } unbroken)
            throw new ChartRefusedException(unbroken);
    }

    /// <summary>
    /// Every function of the Consumer's own script the definition names (ADR-0420 section 3), the axis' first and then
    /// each series' format and sampler, and those of its <see cref="Whole"/>; empty for a definition a chart drawn in .NET can draw.
    /// </summary>
    public IEnumerable<ScriptFunction> ScriptFunctions =>
        new[] { Axis.FormatScript }.Concat(Series.SelectMany(s => new[] { s.FormatScript, s.Sampler?.Script })).OfType<ScriptFunction>().Concat(Whole?.ScriptFunctions ?? []);

    private void ValidatePacked()
    {
        if (!Axis.Packed) return;
        if (Axis.Values != AxisValues.Dates)
            throw new ChartRefusedException("Only a Dates axis packs its sessions.");
        var candles = ChartScene.PackedSessions(this).ToHashSet();
        // Prices that have not moved a box yet draw none, and are no mistake (ADR-0943).
        if (candles.Count == 0 && Series.All(s => s.InBoxes is null))
            throw new ChartRefusedException("A packed axis takes its sessions from a Price Range, and the chart has none.");
        foreach (var s in Series.Where(s => s.Kind != SeriesKind.PriceRange))
        {
            if (s.Sampler is not null)
                throw new ChartRefusedException($"'{s.Name}' is a function, which has no values between the packed sessions.");
            if (s.Points.Where(p => !candles.Contains(p.X)).Select(p => (double?)p.X).FirstOrDefault() is { } x)
                throw new ChartRefusedException($"'{s.Name}' has a point at {Axis.Write(x)}, where no candle stands: a packed axis has nowhere true to put it.");
        }
    }

    private static ChartPoint? EdgeWithoutInterval(ChartSeries s)
    {
        if (s.Points.Count == 0) return null;
        var edge = s.Step == StepSide.Preceding ? s.Points[0] : s.Points[^1];
        return edge.Y is null ? null : edge;
    }

    private void Validate()
    {
        var ids = new HashSet<string>(StringComparer.Ordinal);
        var logarithmic = Axis.EffectiveScale == AxisScale.Logarithmic;
        if (logarithmic && Axis.Values != AxisValues.Numbers)
            throw new ChartRefusedException("Only a number axis can be logarithmic.");
        ChartCodes.CheckAxis(Axis, Moments.ClockOf(Series));
        Axis.CheckGroups();
        Axis.CheckOpens();
        Axis.CheckPeriods();
        if (Bins.Refusal(Axis, Series) is { } binned)
            throw new ChartRefusedException(binned);
        foreach (var s in Series)
        {
            if (!ids.Add(s.Id))
                throw new ChartRefusedException($"Two series are named '{s.Id}'; each series needs an identity of its own.");
            ChartCodes.CheckSeries(s);
            if (s.Kind == SeriesKind.Undeclared)
                throw new ChartRefusedException($"'{s.Name}' declares no Series Kind: say whether it is a Level, a Rate over an interval, an Amount per period, an Amount, a Change, a Distribution or a Span.");
            if (s.Kind == SeriesKind.AmountPerPeriod && s.FromZero == false)
                throw new ChartRefusedException($"'{s.Name}' is an Amount per period, which is always drawn from zero.");
            if (s.Kind == SeriesKind.AmountPerPeriod && Axis.Values == AxisValues.Labels)
                throw new ChartRefusedException($"'{s.Name}' is an Amount per period, but categories have no length to draw it per year over.");
            if (s.Sampler is not null && s.Points.Count > 0)
                throw new ChartRefusedException($"'{s.Name}' is handed in both as points and as a function; give one.");
            if (s.Sampler is not null && Axis.EffectiveScale == AxisScale.Categories)
                throw new ChartRefusedException($"'{s.Name}' is a function, which has no values between categories to sample.");
            if (s.Sampler is not null && s.Kind != SeriesKind.Level)
                throw new ChartRefusedException($"'{s.Name}' is a function, which is drawn as a Level; {s.Kind switch { SeriesKind.Amount => "an Amount", SeriesKind.Change => "a Change", SeriesKind.Distribution => "a Distribution", SeriesKind.Span => "a Span", _ => "a step" }} is handed in as its {s.Kind switch { SeriesKind.Distribution => "boxes", SeriesKind.Span => "two values", _ => "points" }}.");
            if (s.Kind == SeriesKind.AmountPerPeriod && EdgeWithoutInterval(s) is { } edge)
                throw new ChartRefusedException($"'{s.Name}' has an amount at {edge.X} with no interval to draw it per year over: an Amount per period's {(s.Step == StepSide.Preceding ? "first" : "last")} point only bounds the interval next to it, and holds no amount.");
            if (s.Sampler is { } f && !(f.From < f.To))
                throw new ChartRefusedException($"'{s.Name}' is sampled over an empty range.");
            if (s.Kind == SeriesKind.Observation && Axis.EffectiveScale == AxisScale.Categories)
                throw new ChartRefusedException($"'{s.Name}' is an Observation, which needs a value axis across: numbers or dates, not categories.");
            if (s.Kind == SeriesKind.Observation && s.Sampler is not null)
                throw new ChartRefusedException($"'{s.Name}' is an Observation, which is handed in as its points, not as a function.");
            if (logarithmic && Engine.Tasks.Held(s).Any(x => !(x > 0)))
                throw new ChartRefusedException($"'{s.Name}' has a point at {Engine.Tasks.Held(s).First(x => !(x > 0))}, which a logarithmic axis cannot place: every position must be above zero.");
            if (logarithmic && s.Sampler is { } sampled && !(sampled.From > 0))
                throw new ChartRefusedException($"'{s.Name}' is sampled from {sampled.From}, which a logarithmic axis cannot place: every position must be above zero.");
            if (Axis.Down && NotLying(s) is { } across)
                throw new ChartRefusedException($"'{s.Name}' {across}: a down axis takes Amounts, Changes, Distributions, Spans and Levels.");
            if ((Bars.Refusal(s, Axis) ?? Walks.Refusal(s, Axis) ?? Held.Refusal(s, Axis) ?? StackedAreas.Refusal(s) ?? Distributions.Refusal(s, Axis) ?? Spans.Refusal(s, Axis) ?? Targets.Refusal(s, Axis)) is { } unfit)
                throw new ChartRefusedException(unfit);
            // An Observation's points are neither ordered nor unique in x (ADR-0290), and nothing joins an Amount's (ADR-0750);
            // a Change's walk takes them in the axis' order (ADR-0751).
            for (var i = 1; i < s.Points.Count && s.Kind is not (SeriesKind.Observation or SeriesKind.Profile or SeriesKind.Stage) && !Bars.Beside(s); i++)
            {
                if (s.Points[i - 1].X == s.Points[i].X)
                    throw new ChartRefusedException($"'{s.Name}' has two points at position {s.Points[i].X}, and a series holds one value a position.");
                if (!(s.Points[i - 1].X < s.Points[i].X))
                    throw new ChartRefusedException($"'{s.Name}' has its points out of order at position {s.Points[i].X}; a line joins only neighbours, so the order must be the data's.");
            }
            if (s.Kind == SeriesKind.PriceRange)
            {
                if (Axis.Values != AxisValues.Dates)
                    throw new ChartRefusedException($"'{s.Name}' is a Price Range, which stands on a Dates axis: its candles merge into weeks and months.");
                if (s.Sampler is not null || s.Points.Count != s.Bars.Count)
                    throw new ChartRefusedException($"'{s.Name}' is a Price Range, handed in as its rows (open, high, low, close), not as points.");
                foreach (var b in s.Bars)
                    if (PriceRanges.Disagreement(s, Axis, b) is { } refusal)
                        throw new ChartRefusedException(refusal);
            }
            else if (s.Bars.Count > 0)
                throw new ChartRefusedException($"'{s.Name}' has rows of open, high, low and close, but is not a Price Range.");
            if (PointScales.Refusal(s) is { } scaleRefusal)
                throw new ChartRefusedException(scaleRefusal);
            foreach (var detail in s.Details)
            {
                if (s.Kind != SeriesKind.Observation)
                    throw new ChartRefusedException($"'{s.Name}' says {detail.Title} in its tooltip, which belongs to marks drawn one a row: an observation.");
                if (detail.Values.Count != s.Points.Count)
                    throw new ChartRefusedException($"'{s.Name}' has {s.Points.Count} points and {detail.Values.Count} values of {detail.Title}: its tooltip says one a point.");
            }
            if (ExChart.Engine.Edges.Refusal(s) is { } edgeRefusal)
                throw new ChartRefusedException(edgeRefusal);
            if (s.MergeTo is not null && s.Kind != SeriesKind.PriceRange)
                throw new ChartRefusedException($"'{s.Name}' fixes a candle period, but is not a Price Range.");
            if (s.Interval is { } iv)
            {
                if (s.Kind is not (SeriesKind.Level or SeriesKind.Observation) || s.Sampler is not null)
                    throw new ChartRefusedException($"'{s.Name}' has an Interval, which belongs to a Level's or an Observation's points.");
                ValidateInterval(s, iv, "");
            }
            if (s.XInterval is { } xv)
            {
                if (s.Kind != SeriesKind.Observation)
                    throw new ChartRefusedException($"'{s.Name}' has a horizontal Interval, which belongs to an Observation's points.");
                ValidateInterval(s, xv, "horizontal ");
            }
            foreach (var g in s.Segments)
                if (!(g.From < g.To))
                    throw new ChartRefusedException($"'{s.Name}' has an empty segment, '{g.Method}'.");
            if (PointLabelling.Refusal(s) is { } labelRefusal)
                throw new ChartRefusedException(labelRefusal);
            if (Forecasts.Refusal(s, Axis.Write) is { } forecastRefusal)
                throw new ChartRefusedException(forecastRefusal);
        }
    }

    // Why a down axis does not take the series, or null where it does (ADR-0753).
    private static string? NotLying(ChartSeries s) => s switch
    {
        { Sampler: not null } => "is a function, which is sampled across the plot",
        { Kind: SeriesKind.RateOverInterval } => "is a Rate over an interval, whose steps run across",
        { Kind: SeriesKind.AmountPerPeriod } => "is an Amount per period, whose steps run across",
        { Kind: SeriesKind.PriceRange } => "is a Price Range, whose candles run across",
        { Kind: SeriesKind.Observation } => "is an Observation, which is turned by swapping its two columns",
        { Kind: SeriesKind.Profile } => "is a Profile, whose scales stand side by side",
        { Kind: SeriesKind.Part } => "is a Part, which stands along no axis",
        { Kind: SeriesKind.Flow } => "is a Flow, which runs between names and along no axis",
        { Kind: SeriesKind.Node } => "is of Nodes, which stand along no axis",
        { Kind: SeriesKind.Task } => "is of tasks, whose rows are down the page and which run across it",
        _ => null,
    };

    // A Level's bounds are found by position; an Observation's are one a row, in the points' order (ADR-0303, ADR-0304).
    private void ValidateInterval(ChartSeries s, SeriesInterval iv, string which)
    {
        if (string.IsNullOrWhiteSpace(iv.Meaning))
            throw new ChartRefusedException($"'{s.Name}' has a {which}Interval that does not say what it means: name it (\"95% CI\", \"±1σ\", \"Bid–Ask\").");
        string Write(ChartValue v) => which.Length > 0 ? Axis.Write(v.ToDouble()) : s.Write(v);
        if (s.Kind == SeriesKind.Observation)
        {
            if (iv.Style != IntervalStyle.Whiskers)
                throw new ChartRefusedException($"'{s.Name}' draws its {which}Interval as a band, which joins neighbours: an Observation's points have none, so it takes whiskers.");
            if (iv.Bounds.Count != s.Points.Count)
                throw new ChartRefusedException($"'{s.Name}' has {s.Points.Count} points and {iv.Bounds.Count} {which}bounds: an Observation's bounds are one a row, in its points' order.");
            for (var i = 0; i < s.Points.Count; i++)
            {
                var b = iv.Bounds[i];
                var at = s.Points[i].Name ?? $"row {i + 1}";
                if (b.X != s.Points[i].X && !(double.IsNaN(b.X) && double.IsNaN(s.Points[i].X)))
                    throw new ChartRefusedException($"'{s.Name}' at {at}: the {which}bound stands at {Axis.Write(b.X)}, but its point at {Axis.Write(s.Points[i].X)}.");
                if (b.Lower is { } lo && b.Upper is { } hi && lo.ToDouble() > hi.ToDouble())
                    throw new ChartRefusedException($"'{s.Name}' at {at}: the lower bound {Write(lo)} of its {iv.Meaning} is above the upper {Write(hi)}.");
            }
            return;
        }
        var xs = s.Points.Select(p => p.X).ToHashSet();
        var seen = new HashSet<double>();
        foreach (var b in iv.Bounds)
        {
            if (!xs.Contains(b.X))
                throw new ChartRefusedException($"'{s.Name}' has an interval at {Axis.Write(b.X)}, where it has no point.");
            if (!seen.Add(b.X))
                throw new ChartRefusedException($"'{s.Name}' has two intervals at {Axis.Write(b.X)}.");
            if (b.Lower is { } lo && b.Upper is { } hi && lo.ToDouble() > hi.ToDouble())
                throw new ChartRefusedException($"'{s.Name}' at {Axis.Write(b.X)}: the lower bound {s.Write(lo)} of its {iv.Meaning} is above the upper {s.Write(hi)}.");
        }
    }
}
