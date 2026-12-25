using System.Globalization;
using ScriptFunction = global::ExGrid.Data.ScriptFunction;

namespace ExChart.Engine;

/// <summary>
/// A Consumer's curve as a function, asked by the engine at about one position per device pixel as it
/// draws (ADR-0257). The function is the Consumer's interpolation; the engine only chooses where to ask.
/// </summary>
/// <param name="From">The first position the function is asked at.</param>
/// <param name="To">The last.</param>
/// <param name="ValueAt">The Consumer's curve: the value at a position, or null where it has none.</param>
public sealed record SeriesSampler(double From, double To, Func<double, ChartValue?> ValueAt)
{
    /// <summary>The Consumer's curve. A sampler given another is no longer its <see cref="Script"/>'s.</summary>
    public Func<double, ChartValue?> ValueAt
    {
        get;
        init
        {
            field = value;
            Script = null;
        }
    } = ValueAt;

    /// <summary>
    /// The function of the Consumer's own script it samples (ADR-0420 section 3), which a chart drawn in the browser
    /// asks in place of <see cref="ValueAt"/>; null for a sampler of a .NET function.
    /// </summary>
    public ScriptFunction? Script { get; internal init; }
}

/// <summary>
/// One series of a chart, in the data's own terms (ADR-0251): its points, or a function to sample, and
/// what they are — its <see cref="SeriesKind"/> — with where it is drawn and the keys its look is
/// chosen by.
/// </summary>
public sealed record ChartSeries
{
    /// <summary>The series' identity in the chart: unique, and stable through a sort or a recalculation.</summary>
    public required string Id { get; init; }

    /// <summary>Its name in the legend and the tooltip.</summary>
    public required string Name { get; init; }

    /// <summary>What its numbers are; a series that declares none is refused (ADR-0253).</summary>
    public required SeriesKind Kind { get; init; }

    /// <summary>Which interval a step's point stands for; read only for a step.</summary>
    public StepSide Step { get; init; } = StepSide.Preceding;

    /// <summary>
    /// Where a Level stays as it is between its points and changes at once (ADR-0944), a policy rate or an inventory: <see cref="StepSide.Following"/> holds each
    /// value until the next point, <see cref="StepSide.Preceding"/> since the one before. It is drawn as stairs, and has its value at every position between. Null
    /// for one known at its points alone.
    /// </summary>
    public StepSide? Held { get; init; }

    /// <summary>The vertical axis it reads on.</summary>
    public AxisSide Axis { get; init; } = AxisSide.Left;

    /// <summary>The panel it is drawn in; series naming the same panel share it.</summary>
    public string Panel { get; init; } = "";

    /// <summary>
    /// The Stack an Amount (ADR-0750) or a Level (ADR-0900) stands in: the Amounts of a panel that name one Stack stand on
    /// top of each other as bars, its Levels as areas, and the name is what their total is called. Null stands a bar beside the
    /// others, and draws a Level as a line. The series of one Stack are of one kind, read one axis and write their values one way,
    /// or the definition is refused. To name one says that the values add up to a quantity.
    /// </summary>
    public string? Stack { get; init; }

    /// <summary>
    /// Whether it is drawn as its share of what the whole Stack comes to, the hidden series included (ADR-0901), on an axis from
    /// 0% to 100%: on every series of the Stack, or on none.
    /// </summary>
    public bool Share { get; init; }

    /// <summary>
    /// Whether an Amount's bars run the other way from zero, to the left or down (ADR-0955): its panel then stands back to back, its other Amounts on the
    /// one side and this on the other, on one scale of lengths. Its values are handed in, and written everywhere, as they are.
    /// </summary>
    public bool Mirrored { get; init; }

    /// <summary>Whether its panel has a mirrored Amount, so that a value below zero has no bar and its axis writes lengths (ADR-0955). The definition says it.</summary>
    public bool BackToBack { get; internal init; }

    /// <summary>The keys its look is chosen by (ADR-0256); by default its colour key is its <see cref="Id"/>.</summary>
    public AppearanceKeys? Keys { get; init; }

    /// <summary>
    /// Whether its axis reaches zero. Null takes the default, which is yes (ADR-0253); a series read
    /// away from zero — a rate, a volatility — says false. An Amount and an Amount per period always reach zero; an
    /// Observation reaches it only when it says true (ADR-0290).
    /// </summary>
    public bool? FromZero { get; init; }

    /// <summary>Whether it is values the Consumer computed between quotes rather than quotes (ADR-0257).</summary>
    public bool Interpolated { get; init; }

    /// <summary>The ranges of an Interpolated series and each one's method (ADR-0257).</summary>
    public IReadOnlyList<Segment> Segments { get; init; } = [];

    /// <summary>The parts of a Level, a rate, an amount per period, an Amount or a Change whose values are expected and not measured (ADR-0812).</summary>
    public IReadOnlyList<ForecastPart> Forecasts { get; init; } = [];

    /// <summary>The labels written on the chart beside its points (ADR-0813), or null for none.</summary>
    public PointLabels? PointLabels { get; init; }

    /// <summary>Its points, in increasing position, though an Amount's and an Observation's need no order; empty when it is sampled.</summary>
    public IReadOnlyList<ChartPoint> Points { get; init; } = [];

    /// <summary>An Observation's colour read from a column, one value a point, with its key always drawn (ADR-0320).</summary>
    public PointColour? ColourBy { get; init; }

    /// <summary>An Observation's size read from a column, one value a point, with its key always drawn (ADR-0320).</summary>
    public PointSize? SizeBy { get; init; }

    /// <summary>An Observation's columns its tooltip says beside its values, in order (ADR-0321).</summary>
    public IReadOnlyList<PointDetail> Details { get; init; } = [];

    /// <summary>
    /// An Observation's edges, each joining two of its points by their <see cref="ChartPoint.Row"/>, its
    /// nodes (ADR-0321). ExChart lays out nothing: a node stands where its point does.
    /// </summary>
    public IReadOnlyList<ChartEdge> Edges { get; init; } = [];

    /// <summary>
    /// A Price Range's rows (ADR-0300). Setting them also sets <see cref="Points"/> to each row's close,
    /// or a gap where the row is not whole, so the series' domain, positions, CSV and grid bridge read
    /// it as they read a Level's.
    /// </summary>
    public IReadOnlyList<PriceBar> Bars
    {
        get => _bars;
        init
        {
            _bars = value;
            var hasOpen = PriceRanges.HasOpen(value);
            Points = value.Select(b => new ChartPoint(b.X, PriceRanges.Whole(b, hasOpen) ? b.Close : null)).ToArray();
        }
    }

    private readonly IReadOnlyList<PriceBar> _bars = [];

    /// <summary>
    /// A Price Range's period fixed by the Consumer (ADR-0302); null merges into the first of the
    /// market's periods that fits the plot.
    /// </summary>
    public CandlePeriod? MergeTo { get; init; }

    /// <summary>
    /// The boxes a Price Range is drawn in, each of its rows a run of them from its open to its close (ADR-0943); it stands on a packed axis. Null draws candles.
    /// </summary>
    public PriceBoxes? InBoxes { get; init; }

    /// <summary>
    /// A Distribution's boxes and what they say (ADR-0907). Setting it also sets <see cref="Points"/> to each box's median, or a gap where the box lacks a
    /// figure, as <see cref="Bars"/> sets a Price Range's closes.
    /// </summary>
    public Distribution? Distribution
    {
        get => _distribution;
        init
        {
            _distribution = value;
            if (value is not null) Points = value.Boxes.Select(b => new ChartPoint(b.X, b.Whole ? b.Median : null)).ToArray();
        }
    }

    private readonly Distribution? _distribution;

    /// <summary>
    /// A Span series' two values at each position (ADR-0908), one a position, in any order. Setting them also sets <see cref="Points"/> to where each ends, or a
    /// gap where it is not drawn, as <see cref="Bars"/> sets a Price Range's closes.
    /// </summary>
    public IReadOnlyList<ChartSpan>? Spans
    {
        get => _spans;
        init
        {
            _spans = value;
            if (value is not null) Points = EndsOf(value, _ends);
        }
    }

    private readonly IReadOnlyList<ChartSpan>? _spans;

    /// <summary>What the two ends of its Spans are; null where a Span runs from its lower value to its higher (ADR-0908).</summary>
    public SpanEnds? Ends
    {
        get => _ends;
        init
        {
            _ends = value;
            if (_spans is not null) Points = EndsOf(_spans, value);
        }
    }

    private readonly SpanEnds? _ends;

    private static ChartPoint[] EndsOf(IReadOnlyList<ChartSpan> spans, SpanEnds? ends) =>
        spans.Select(b => new ChartPoint(b.X, ends is null && b.From is null ? null : b.To)).ToArray();

    /// <summary>
    /// A Profile series' rows (ADR-0949), each with a value for every name of the axis. Setting them also sets <see cref="Points"/> to one a row, at its place
    /// among them, from 0, and at no height.
    /// </summary>
    public IReadOnlyList<ChartProfile>? Profiles
    {
        get => _profiles;
        init
        {
            _profiles = value;
            if (value is not null) Points = value.Select((p, i) => new ChartPoint(i, null) { Name = p.Name, Row = p.Row }).ToArray();
        }
    }

    private readonly IReadOnlyList<ChartProfile>? _profiles;

    /// <summary>
    /// The Parts of a branch of the first level, which the series is (ADR-0950). Setting them also sets <see cref="Points"/> to one a part, at its place among
    /// them, from 0, with its value.
    /// </summary>
    public IReadOnlyList<ChartPart>? Parts
    {
        get => _parts;
        init
        {
            _parts = value;
            if (value is not null) Points = value.Select((p, i) => new ChartPoint(i, p.Value) { Row = p.Row }).ToArray();
        }
    }

    private readonly IReadOnlyList<ChartPart>? _parts;

    /// <summary>
    /// A Flow series' flows (ADR-0951). Setting them also sets <see cref="Points"/> to one a flow, at its place among them, from 0, with its value and the names it
    /// runs between.
    /// </summary>
    public IReadOnlyList<ChartFlow>? Flows
    {
        get => _flows;
        init
        {
            _flows = value;
            if (value is not null) Points = value.Select((f, i) => new ChartPoint(i, f.Value) { Name = $"{f.From} → {f.To}", Row = f.Row }).ToArray();
        }
    }

    private readonly IReadOnlyList<ChartFlow>? _flows;

    /// <summary>
    /// The Nodes of a series of them (ADR-0954), which the chart's <see cref="ChartDefinition.Nodes"/> joins. Setting them also sets <see cref="Points"/> to one a
    /// Node, at its place among them, from 0, with its value and its name.
    /// </summary>
    public IReadOnlyList<ChartNode>? Nodes
    {
        get => _nodes;
        init
        {
            _nodes = value;
            if (value is not null) Points = value.Select((n, i) => new ChartPoint(i, n.Value) { Name = n.Name, Row = n.Row }).ToArray();
        }
    }

    private readonly IReadOnlyList<ChartNode>? _nodes;

    /// <summary>
    /// The tasks of a series of them (ADR-0962), each in the row of its name. Setting them also sets <see cref="Points"/> to one a task, at its place among them, from 0,
    /// with the share of it that is done and its name.
    /// </summary>
    public IReadOnlyList<ChartTask>? Tasks
    {
        get => _tasks;
        init
        {
            _tasks = value;
            if (value is not null) Points = value.Select((t, i) => new ChartPoint(i, t.Done is { } done ? done : null) { Name = t.Name, Row = t.Row }).ToArray();
        }
    }

    private readonly IReadOnlyList<ChartTask>? _tasks;

    /// <summary>What each bar of an Amount is read against (ADR-0909), or null.</summary>
    public SeriesTarget? Target { get; init; }

    /// <summary>
    /// The series' vertical Interval, its bounds and their meaning (ADR-0303): a Level's, by position,
    /// or an Observation's, one bound a row in the points' order (ADR-0304).
    /// </summary>
    public SeriesInterval? Interval { get; init; }

    /// <summary>An Observation's horizontal Interval, one bound a row in the points' order, its bounds in the axis' units across (ADR-0304).</summary>
    public SeriesInterval? XInterval { get; init; }

    /// <summary>
    /// What each pixel its Chart Source thinned held (ADR-0344): its points are the ones kept, and the
    /// tooltip says the range and the count of every row under a pixel. Empty for a series handed in whole.
    /// </summary>
    public IReadOnlyList<PixelSummary> Thinned { get; init; } = [];

    /// <summary>The function it is sampled from, or null when it is handed in as points.</summary>
    public SeriesSampler? Sampler { get; init; }

    /// <summary>
    /// Writes one of its values as it was handed in (a boxed <see cref="decimal"/> or
    /// <see cref="double"/>): the column's own format, so the tooltip shows the cell's digits
    /// (ADR-0250, ADR-0251). Null writes the value invariantly.
    /// </summary>
    public Func<object, string>? Format { get; init; }

    /// <summary>
    /// An Excel number format code in the invariant spelling that writes every value (ADR-0420): the ones
    /// handed in and the ones the chart computes, a candle's change and a merged candle's volume, written
    /// invariantly. It stands where a <see cref="Format"/> would, and is what a chart drawn in the browser
    /// takes, where no .NET function can be called. A code the reader does not read, a date code, and one
    /// beside a <see cref="Format"/> are refused as the definition is checked.
    /// </summary>
    public string? FormatCode
    {
        get => _formatCode;
        init => (_formatCode, _code, CodeRefusal) = ChartCodes.Read(value);
    }

    private readonly string? _formatCode;
    private readonly ExGrid.Data.FormatCode? _code;

    /// <summary>
    /// A function of the Consumer's own script that writes every value (ADR-0420 section 3), for what a
    /// <see cref="FormatCode"/> cannot say: the ones handed in and the ones the chart computes or samples. Only a chart
    /// drawn in the browser calls it; one beside a <see cref="Format"/> or a <see cref="FormatCode"/> is refused as the
    /// definition is checked.
    /// </summary>
    public ScriptFunction? FormatScript { get; init; }

    // Why FormatCode cannot be read, a phrase completing "the format code …"; null when it can or there is none.
    internal string? CodeRefusal { get; private init; }

    // The code, refused by name where it cannot be read, so that no value is written another way (spine rule 1).
    private ExGrid.Data.FormatCode? ReadCode =>
        (CodeRefusal, _formatCode) is ({ } refusal, { } code) ? throw new ChartRefusedException(ChartCodes.SeriesRefusal(Name, code, refusal)) : _code;

    // Whether FormatCode writes dates, which a series' values are not.
    internal bool CodeWritesDates => ReadCode is { IsDate: true };

    /// <summary>Writes <paramref name="value"/> through <see cref="Format"/> or <see cref="FormatCode"/>.</summary>
    public string Write(ChartValue value) => Format is { } f ? f(value.Value)
        : ReadCode is { } code ? code.Format(value.Value, CultureInfo.InvariantCulture) : value.ToInvariantString();

    /// <summary>The keys its look is chosen by, its <see cref="Id"/> standing for a colour key it does not set.</summary>
    public AppearanceKeys EffectiveKeys => Keys ?? new AppearanceKeys(Id);

    /// <summary>Whether its axis reaches zero, defaults applied.</summary>
    public bool ReachesZero => Kind is SeriesKind.AmountPerPeriod or SeriesKind.Amount || (Kind is SeriesKind.Observation or SeriesKind.PriceRange or SeriesKind.Distribution or SeriesKind.Span or SeriesKind.Profile or SeriesKind.Part or SeriesKind.Flow or SeriesKind.Node or SeriesKind.Task ? FromZero == true : FromZero != false);

    /// <summary>A series of points.</summary>
    public static ChartSeries Of(string id, string name, SeriesKind kind, IEnumerable<ChartPoint> points) =>
        new() { Id = id, Name = name, Kind = kind, Points = points.ToArray() };

    /// <summary>A Price Range of these rows (ADR-0300).</summary>
    public static ChartSeries Candles(string id, string name, IEnumerable<PriceBar> bars) =>
        new() { Id = id, Name = name, Kind = SeriesKind.PriceRange, Bars = bars.ToArray() };

    /// <summary>A Distribution of these boxes (ADR-0907).</summary>
    public static ChartSeries Boxes(string id, string name, Distribution distribution) =>
        new() { Id = id, Name = name, Kind = SeriesKind.Distribution, Distribution = distribution };

    /// <summary>The Spans between two values at each position (ADR-0908): ranges from the lower to the higher, or pairs either way round where <paramref name="ends"/> names their ends.</summary>
    public static ChartSeries Between(string id, string name, IEnumerable<ChartSpan> spans, SpanEnds? ends = null) =>
        new() { Id = id, Name = name, Kind = SeriesKind.Span, Ends = ends, Spans = spans.ToArray() };

    /// <summary>The Profiles of these rows (ADR-0949): lines across a scale for each name of the axis, or dots in the plot of every two of them.</summary>
    public static ChartSeries Rows(string id, string name, IEnumerable<ChartProfile> rows) =>
        new() { Id = id, Name = name, Kind = SeriesKind.Profile, Profiles = rows.ToArray() };

    /// <summary>The Parts of one branch of the first level (ADR-0950): rectangles within its own, or arcs beyond it, each as large as its value.</summary>
    public static ChartSeries Branch(string id, string name, IEnumerable<ChartPart> parts) =>
        new() { Id = id, Name = name, Kind = SeriesKind.Part, Parts = parts.ToArray() };

    /// <summary>Flows from one name of the axis to another (ADR-0951): a band for each, as wide as its value.</summary>
    public static ChartSeries Between(string id, string name, IEnumerable<ChartFlow> flows) =>
        new() { Id = id, Name = name, Kind = SeriesKind.Flow, Flows = flows.ToArray() };

    /// <summary>How much of something got as far as each stage it goes through (ADR-0952): a point at each name of the axis, whose bar is as wide as its value.</summary>
    public static ChartSeries Through(string id, string name, IEnumerable<ChartPoint> points) => Of(id, name, SeriesKind.Stage, points);

    /// <summary>Things by their names, which the chart's <see cref="ChartDefinition.Nodes"/> joins (ADR-0954): boxes in a tree, or dots in a network, placed by the chart.</summary>
    public static ChartSeries Joined(string id, string name, IEnumerable<ChartNode> nodes) =>
        new() { Id = id, Name = name, Kind = SeriesKind.Node, Nodes = nodes.ToArray() };

    /// <summary>Tasks that run from one moment to another (ADR-0962), each in the row of its name, which the chart's <see cref="ChartDefinition.Tasks"/> links.</summary>
    public static ChartSeries Planned(string id, string name, IEnumerable<ChartTask> tasks) =>
        new() { Id = id, Name = name, Kind = SeriesKind.Task, Tasks = tasks.ToArray() };

    /// <summary>A series sampled from the Consumer's function over a range.</summary>
    public static ChartSeries Sampled(string id, string name, SeriesKind kind, double from, double to, Func<double, ChartValue?> valueAt) =>
        new() { Id = id, Name = name, Kind = kind, Sampler = new SeriesSampler(from, to, valueAt) };

    /// <summary>
    /// A series sampled from a function of the Consumer's own script over a range (ADR-0420 section 3), asked by a
    /// chart drawn in the browser at about one position per device pixel. Its sampler's <see cref="SeriesSampler.ValueAt"/>
    /// cannot be called in .NET, and says so.
    /// </summary>
    public static ChartSeries Sampled(string id, string name, SeriesKind kind, double from, double to, ScriptFunction valueAt)
    {
        ArgumentNullException.ThrowIfNull(valueAt);
        return new() { Id = id, Name = name, Kind = kind, Sampler = new SeriesSampler(from, to, ScriptOnly) { Script = valueAt } };
    }

    // One delegate for every script sampler, so two series sampled by the same script function are equal.
    private static readonly Func<double, ChartValue?> ScriptOnly = _ => throw new NotSupportedException(
        "The series is sampled by a script function, which only a chart drawn in the browser calls (ADR-0420).");
}
