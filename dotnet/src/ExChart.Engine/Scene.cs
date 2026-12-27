using System.Globalization;

namespace ExChart.Engine;

/// <summary>
/// The geometry a chart is laid out with, in CSS pixels, resolved in C# and never paired with a
/// stylesheet literal (ADR-0027/0028).
/// </summary>
/// <param name="Width">The chart's width.</param>
/// <param name="Height">The chart's height.</param>
/// <param name="DevicePixelRatio">Device pixels per CSS pixel, which Thinning and sampling count in (ADR-0090).</param>
/// <param name="LineHeight">A label's height.</param>
/// <param name="Padding">The space around the plots.</param>
/// <param name="PanelGap">The space between panels.</param>
/// <param name="TextWidth">A label's estimated width; text is never measured (ADR-0021). Null takes 0.6 of the line height a character.</param>
/// <param name="ColourSlots">How many colour slots the stylesheet defines: ten, unless a theme declares more (ADR-0256).</param>
public sealed record ChartMetrics(double Width, double Height, double DevicePixelRatio = 1, double LineHeight = 14, double Padding = 8, double PanelGap = 16, Func<string, double>? TextWidth = null, int ColourSlots = Appearance.DefaultColourSlots)
{
    /// <summary>The width estimate, defaults applied.</summary>
    public Func<string, double> EffectiveTextWidth => TextWidth ?? (s => s.Length * LineHeight * 0.6);
}

/// <summary>What the viewer narrowed a chart to — its Chart Filters — which narrow the drawing and the CSV, never the definition.</summary>
/// <param name="Hidden">The identities of the series hidden.</param>
/// <param name="From">The first position shown, or null for the data's first.</param>
/// <param name="To">The last position shown, or null for the data's last.</param>
/// <param name="Scale">The scale the viewer switched the axis to, or null for the declared one (ADR-0251). A Labels axis stays categorical, and an axis with a sampled series stays proportional.</param>
/// <param name="YFrom">The lowest value the left axis shows, or null for the data's (ADR-0290).</param>
/// <param name="YTo">The highest value the left axis shows, or null for the data's.</param>
/// <param name="YScale">The vertical axes' scale: <see cref="AxisScale.Logarithmic"/>, or null or <see cref="AxisScale.Proportional"/> for proportional (ADR-0290).</param>
public sealed record ChartView(IReadOnlySet<string> Hidden, double? From = null, double? To = null, AxisScale? Scale = null,
    double? YFrom = null, double? YTo = null, AxisScale? YScale = null)
{
    /// <summary>Everything shown.</summary>
    public static ChartView All { get; } = new(new HashSet<string>());
}

/// <summary>A rectangle in CSS pixels.</summary>
/// <param name="X">Its left.</param>
/// <param name="Y">Its top.</param>
/// <param name="Width">Its width.</param>
/// <param name="Height">Its height.</param>
public readonly record struct Box(double X, double Y, double Width, double Height);

/// <summary>A vertical axis, laid out; or, on a chart whose positions run down, an axis of values that lies along the plots' foot or head (ADR-0753).</summary>
/// <param name="Side">Which side it stands on.</param>
/// <param name="Min">The value at the plot's foot.</param>
/// <param name="Max">The value at its top.</param>
/// <param name="Ticks">Each tick's value, height in pixels and label.</param>
/// <param name="Broken">Whether it does not reach zero, which a break mark at its foot says (ADR-0253).</param>
public sealed record VerticalAxis(AxisSide Side, double Min, double Max, EquatableList<(double Value, double Y, string Label)> Ticks, bool Broken)
{
    /// <summary>Whether it is logarithmic, its Min and Max then both above zero (ADR-0290).</summary>
    public bool Logarithmic { get; init; }

    /// <summary>The format code that writes it, which the series on it share (ADR-0810); null where it writes plain numbers.</summary>
    public string? FormatCode { get; init; }

    /// <summary>
    /// Whether it lies, its least value at the plot's left: the left axis along the plot's foot and the right one along its
    /// head (ADR-0753). A tick's height is then how far across it stands, and its label is empty where it was left out so
    /// as not to touch the one before.
    /// </summary>
    public bool Lies { get; init; }

    /// <summary>Whether its bars stand back to back, so that a tick's label says how long a bar is on either side of zero, and its value which side it is on (ADR-0955).</summary>
    public bool BackToBack { get; init; }

    /// <summary>The stretches it leaves out between its Min and its Max, the lowest first (ADR-0945).</summary>
    public EquatableList<LeftOut> LeftOut { get; init; } = EquatableList<LeftOut>.Empty;

    /// <summary>The pixels each of them takes, where the plot has room for them.</summary>
    public double Gap { get; init; }

    /// <summary>The height in pixels at which <paramref name="value"/> stands on <paramref name="plot"/>, or how far across where the axis lies.</summary>
    public double YOf(double value, Box plot)
    {
        var length = Lies ? plot.Width : plot.Height;
        var share = Max == Min ? 0.5 : LeftOut.Count > 0 ? AxisBreaks.AlongOf(this, value, length) / length : Logarithmic ? Math.Log(value / Min) / Math.Log(Max / Min) : (value - Min) / (Max - Min);
        return Lies ? plot.X + share * plot.Width : plot.Y + plot.Height - share * plot.Height;
    }

    /// <summary>The value that stands at height <paramref name="y"/> on <paramref name="plot"/>.</summary>
    public double ValueAt(double y, Box plot)
    {
        var share = Lies ? (plot.Width == 0 ? 0.5 : (y - plot.X) / plot.Width) : plot.Height == 0 ? 0.5 : (plot.Y + plot.Height - y) / plot.Height;
        var length = Lies ? plot.Width : plot.Height;
        return LeftOut.Count > 0 ? AxisBreaks.ValueAlong(this, share * length, length) : Logarithmic ? Min * Math.Pow(Max / Min, share) : Min + share * (Max - Min);
    }
}

/// <summary>A marker of an Observation series as the pointer finds it (ADR-0290): which series and point, where it stands, and how many points it stands for.</summary>
/// <param name="SeriesId">The series' identity.</param>
/// <param name="Panel">The panel it stands in.</param>
/// <param name="X">Its centre across, in pixels.</param>
/// <param name="Y">Its centre down, in pixels.</param>
/// <param name="Point">The index of the series' point it stands for, the first where it stands for more than one.</param>
/// <param name="Count">How many of the series' points it stands for.</param>
public readonly record struct ChartMark(string SeriesId, int Panel, double X, double Y, int Point, int Count);

/// <summary>An edge as the pointer finds it (ADR-0321): which series, the panel it is drawn in, and where.</summary>
/// <param name="SeriesId">The series' identity.</param>
/// <param name="Panel">The panel it is drawn in.</param>
/// <param name="Edge">The edge as drawn, cut to the plot; its <see cref="DrawnEdge.Index"/> names which of the series' edges it is.</param>
public readonly record struct ChartEdgeMark(string SeriesId, int Panel, DrawnEdge Edge);

/// <summary>
/// An area of a Level that stands in a Stack, in pixels (ADR-0900): what lies between its two edges, each straight from point to point.
/// </summary>
/// <param name="Outer">Its outer edge, which its series' line runs along.</param>
/// <param name="Inner">Its edge at the area under it, or at zero, from the same first position to the same last.</param>
/// <param name="Forecast">Whether its values are a forecast (ADR-0812).</param>
public sealed record PlacedArea(EquatableList<DrawnPoint> Outer, EquatableList<DrawnPoint> Inner, bool Forecast);

/// <summary>One series as the scene draws it: everything its component needs, equal when nothing in it changed (ADR-0252).</summary>
/// <param name="Id">The series' identity.</param>
/// <param name="Name">Its name.</param>
/// <param name="Keys">The keys its look is chosen by (ADR-0256).</param>
/// <param name="Look">The look they chose.</param>
/// <param name="Kind">Its Series Kind.</param>
/// <param name="Interpolated">Whether it is the Consumer's interpolation (ADR-0257).</param>
/// <param name="Lines">Its lines in pixels, each unbroken.</param>
/// <param name="Markers">Its markers in pixels.</param>
/// <param name="Extrapolated">Its extrapolated ranges in pixels, drawn distinctly.</param>
/// <param name="Thinned">What each thinned pixel holds (ADR-0254).</param>
public sealed record SeriesPiece(string Id, string Name, AppearanceKeys Keys, SeriesLook Look, SeriesKind Kind, bool Interpolated,
    EquatableList<EquatableList<DrawnPoint>> Lines, EquatableList<DrawnMarker> Markers,
    EquatableList<(double From, double To)> Extrapolated, EquatableList<PixelSummary> Thinned)
{
    /// <summary>Its lines where the values are a forecast (ADR-0812), drawn in a pattern of their own.</summary>
    public EquatableList<EquatableList<DrawnPoint>> ForecastLines { get; init; } = EquatableList<EquatableList<DrawnPoint>>.Empty;

    /// <summary>The line-style slot its forecast is drawn in, a bar's as its outline; 0 where it has none, or its bars are too narrow for one.</summary>
    public int ForecastLineStyle { get; init; }

    /// <summary>A Price Range's candles in pixels (ADR-0300).</summary>
    public EquatableList<PlacedCandle> Candles { get; init; } = EquatableList<PlacedCandle>.Empty;

    /// <summary>What is drawn in place of its candles where it is drawn in boxes, each candle being a run of them (ADR-0943).</summary>
    public EquatableList<PlacedBrick> Bricks { get; init; } = EquatableList<PlacedBrick>.Empty;

    /// <summary>The period its candles stand for: a row each, or the market period they were merged into (ADR-0302).</summary>
    public CandlePeriod Period { get; init; } = CandlePeriod.Row;

    /// <summary>A volume panel's bars in pixels (ADR-0300).</summary>
    public EquatableList<PlacedVolume> Volumes { get; init; } = EquatableList<PlacedVolume>.Empty;

    /// <summary>Its Interval's whiskers in pixels: the position, and the heights of the lower and the upper bound (ADR-0303).</summary>
    public EquatableList<DrawnWhisker> Whiskers { get; init; } = EquatableList<DrawnWhisker>.Empty;

    /// <summary>Its Interval's bands in pixels, each a run of neighbours.</summary>
    public EquatableList<EquatableList<DrawnWhisker>> Bands { get; init; } = EquatableList<EquatableList<DrawnWhisker>>.Empty;

    /// <summary>What its Interval means, or null when it has none.</summary>
    public string? IntervalMeaning { get; init; }

    /// <summary>Whether its markers' colour bands diverge from a centre (ADR-0320, ADR-0310).</summary>
    public bool ColourDiverging { get; init; }

    /// <summary>Its edges in pixels, cut to the plot, drawn under its nodes (ADR-0321).</summary>
    public EquatableList<DrawnEdge> Edges { get; init; } = EquatableList<DrawnEdge>.Empty;

    /// <summary>An Amount's or a Change's bars in pixels, drawn under every line and mark of the panel (ADR-0750, ADR-0751).</summary>
    public EquatableList<PlacedBar> Bars { get; init; } = EquatableList<PlacedBar>.Empty;

    /// <summary>The lines across them at what they are read against (ADR-0909).</summary>
    public EquatableList<PlacedTarget> Targets { get; init; } = EquatableList<PlacedTarget>.Empty;

    /// <summary>A Distribution's boxes in pixels, drawn where bars are (ADR-0907).</summary>
    public EquatableList<PlacedBox> Boxes { get; init; } = EquatableList<PlacedBox>.Empty;

    /// <summary>A Span series' Spans in pixels, drawn where bars are (ADR-0908).</summary>
    public EquatableList<PlacedSpan> Spans { get; init; } = EquatableList<PlacedSpan>.Empty;

    /// <summary>The lines that join a Change's bars, in pixels (ADR-0751).</summary>
    public EquatableList<PlacedJoin> Joins { get; init; } = EquatableList<PlacedJoin>.Empty;

    /// <summary>Whether it is a Level that stands in a Stack (ADR-0900): its lines and its markers are then at its areas' outer edge.</summary>
    public bool Stacked { get; init; }

    /// <summary>Its areas in pixels, drawn under everything else of the panel (ADR-0900).</summary>
    public EquatableList<PlacedArea> Areas { get; init; } = EquatableList<PlacedArea>.Empty;
}

/// <summary>A line from a point to its label, where the label had to stand away from it (ADR-0813), in pixels.</summary>
/// <param name="X1">Its start across, at the point.</param>
/// <param name="Y1">Its start's height.</param>
/// <param name="X2">Its end across, at the label.</param>
/// <param name="Y2">Its end's height.</param>
public sealed record LabelLeader(double X1, double Y1, double X2, double Y2);

/// <summary>A label written beside a point of a series (ADR-0813), or past the end of a Stack (ADR-0817), in pixels.</summary>
/// <param name="SeriesId">The series' identity, or null for a Stack's total.</param>
/// <param name="Point">The index of the series' point, or -1 for a candle's price and a Stack's total.</param>
/// <param name="Text">What it says.</param>
/// <param name="X">Where the text starts, is centred or ends, as <paramref name="Anchor"/> says.</param>
/// <param name="Y">The middle of the text's height.</param>
/// <param name="Anchor">Which part of the text stands at <paramref name="X"/>.</param>
/// <param name="Leader">The line from its point, where it had to stand away from it, or null.</param>
public sealed record PlacedLabel(string? SeriesId, int Point, string Text, double X, double Y, LabelAnchor Anchor, LabelLeader? Leader)
{
    /// <summary>The Stack whose total it says (ADR-0817), or null for a series' value.</summary>
    public string? Stack { get; init; }

    /// <summary>The box of the chart's background it is written on where it stands inside a bar (ADR-0817), or null.</summary>
    public Box? Tag { get; init; }
}

/// <summary>A line from one place to another, in pixels.</summary>
/// <param name="X1">Its start across.</param>
/// <param name="Y1">Its start's height.</param>
/// <param name="X2">Its end across.</param>
/// <param name="Y2">Its end's height.</param>
public readonly record struct ReferenceStroke(double X1, double Y1, double X2, double Y2);

/// <summary>A Reference Line's label as written on the chart (ADR-0814), in pixels.</summary>
/// <param name="Text">What it says.</param>
/// <param name="X">Where the text starts or ends, as <paramref name="Anchor"/> says.</param>
/// <param name="Y">The middle of the text's height.</param>
/// <param name="Anchor">Which part of the text stands at <paramref name="X"/>.</param>
public sealed record ReferenceLabel(string Text, double X, double Y, LabelAnchor Anchor);

/// <summary>A Reference Line as one panel draws it (ADR-0814), in pixels, cut to the plot.</summary>
/// <param name="Axis">The axis it stands on.</param>
/// <param name="Says">Its name, and where it stands, as the summary says it.</param>
/// <param name="Tone">Its tone, or null.</param>
/// <param name="Band">A band's box, or null for a line at one value.</param>
/// <param name="Lines">The line, or a band's ends that the plot shows.</param>
/// <param name="Label">Its label, or null where it found no place, or stands in a panel above.</param>
public sealed record PlacedReferenceLine(ReferenceAxis Axis, string Says, ReferenceTone? Tone, Box? Band, EquatableList<ReferenceStroke> Lines, ReferenceLabel? Label);

/// <summary>A panel: its plot's box, its vertical axes and its series.</summary>
/// <param name="Name">The panel's name.</param>
/// <param name="Plot">The plot's box.</param>
/// <param name="Left">The left axis, or null when no series reads on it.</param>
/// <param name="Right">The right axis, or null.</param>
/// <param name="ZeroY">The height of zero in pixels, where the plot holds it.</param>
/// <param name="Series">The visible series, in the definition's order.</param>
/// <param name="Legend">Its legend: every series of the panel, hidden ones included (ADR-0271).</param>
public sealed record PanelScene(string Name, Box Plot, VerticalAxis? Left, VerticalAxis? Right, double? ZeroY, EquatableList<SeriesPiece> Series, EquatableList<LegendEntry> Legend)
{
    /// <summary>The Price Range whose volume this panel draws, or null for a panel of the Consumer's (ADR-0300).</summary>
    public string? VolumeOf { get; init; }

    /// <summary>The totals of its Stacks that hold values of both signs, drawn over their bars (ADR-0750).</summary>
    public EquatableList<PlacedTotal> Totals { get; init; } = EquatableList<PlacedTotal>.Empty;

    /// <summary>The lines along the totals of its Stacks of Levels that hold values of both signs, over their areas (ADR-0900).</summary>
    public EquatableList<EquatableList<DrawnPoint>> TotalLines { get; init; } = EquatableList<EquatableList<DrawnPoint>>.Empty;

    /// <summary>What each way its Changes' bars are filled means, after its legend's entries; none where it draws no Change (ADR-0751).</summary>
    public EquatableList<ChangeKeyEntry> ChangeKey { get; init; } = EquatableList<ChangeKeyEntry>.Empty;

    /// <summary>The labels written beside its series' points, over every line and mark (ADR-0813).</summary>
    public EquatableList<PlacedLabel> Labels { get; init; } = EquatableList<PlacedLabel>.Empty;

    /// <summary>The Reference Lines it shows, drawn under its series and labelled over them (ADR-0814).</summary>
    public EquatableList<PlacedReferenceLine> ReferenceLines { get; init; } = EquatableList<PlacedReferenceLine>.Empty;

    /// <summary>The lines the named Event Marks draw down through it, or to a point of one of its series (ADR-0815).</summary>
    public EquatableList<EventStem> EventStems { get; init; } = EquatableList<EventStem>.Empty;

    /// <summary>The rings around the points of its series that Event Marks are about (ADR-0815).</summary>
    public EquatableList<EventRing> EventRings { get; init; } = EquatableList<EventRing>.Empty;

    /// <summary>The frames around the bars of its series that Event Marks are about (ADR-0815).</summary>
    public EquatableList<EventFrame> EventFrames { get; init; } = EquatableList<EventFrame>.Empty;
}

/// <summary>
/// A chart laid out in CSS pixels as immutable pieces (ADR-0252): panels stacked down the chart, the
/// horizontal axis under the last, and the Notes. A change to one series changes only its piece. Where its
/// positions run down (ADR-0753), whatever is placed by a position and a value has its X and its Y changed places:
/// X is where the position stands, down the chart, and Y where the value does, across it. A box is in the chart's
/// own pixels either way.
/// </summary>
/// <param name="Panels">The panels, top to bottom.</param>
/// <param name="XTicks">The horizontal axis' ticks, each with its pixel position.</param>
/// <param name="XFrom">The first position shown.</param>
/// <param name="XTo">The last.</param>
/// <param name="Notes">The lines said under the chart: the Consumer's Notes, each Segment's method, and what the scene itself must say.</param>
/// <param name="Positions">The positions the pointer can be over, each with its pixel position, left to right (ADR-0255).</param>
public sealed record ChartScene(EquatableList<PanelScene> Panels, EquatableList<(double Position, double X, string? Label)> XTicks, double XFrom, double XTo, EquatableList<string> Notes,
    EquatableList<(double Position, double X)> Positions)
{
    /// <summary>Whether the positions run down the chart's left side, and the panels stand side by side (ADR-0753).</summary>
    public bool Down { get; init; }

    /// <summary>Whether a down axis' positions rise, the first at its foot: numbers do, names and dates read from the top (ADR-0753).</summary>
    public bool Rises { get; init; }

    /// <summary>The circle its Stack of shares is drawn as, or null for a chart with axes (ADR-0902).</summary>
    public RoundShape? Round { get; init; }

    /// <summary>Its circles, one a position; none for a chart with axes, or where they do not fit.</summary>
    public EquatableList<PlacedCircle> Circles { get; init; } = EquatableList<PlacedCircle>.Empty;

    /// <summary>Its series as rows of colours, or null for a chart read by height (ADR-0906).</summary>
    public PlacedHeatMap? HeatMap { get; init; }

    /// <summary>Its rows on a scale for each column, or null for a chart with an axis of positions (ADR-0949): its panels are then the plots of every two columns, or one over all the scales.</summary>
    public PlacedProfiles? Profiles { get; init; }

    /// <summary>Its Parts within one another, or null for a chart that has none (ADR-0950): its one panel is then the whole of them.</summary>
    public PlacedParts? Parts { get; init; }

    /// <summary>Its Flows and the Nodes they run between, or null for a chart that has none (ADR-0951): its one panel is then all of them.</summary>
    public PlacedFlows? Flows { get; init; }

    /// <summary>Its Stages, or null for a chart that has none (ADR-0952): its one panel is then all of them.</summary>
    public PlacedStages? Stages { get; init; }

    /// <summary>Its Nodes and the Edges between them, or null for a chart that has none (ADR-0954): its one panel is then all of them.</summary>
    public PlacedNodes? Nodes { get; init; }

    /// <summary>What its series is on dials, or null for a chart read otherwise (ADR-0959): its one panel is then all of them.</summary>
    public PlacedGauge? Gauge { get; init; }

    /// <summary>Its names around a middle and what its series are at them, or null for a chart drawn otherwise (ADR-0960): its one panel is then all of them.</summary>
    public PlacedPolar? Polar { get; init; }

    /// <summary>Its names on a map, or null for a chart drawn otherwise (ADR-0961): its one panel is then all of it.</summary>
    public PlacedMap? Map { get; init; }

    /// <summary>Its tasks in their rows and what joins them, or null for a chart that has none (ADR-0962): its one panel is then all of them, over the axis across.</summary>
    public PlacedTasks? Tasks { get; init; }

    /// <summary>Whether a visible series is an Observation, and a drag then narrows both axes (ADR-0290), or a Profile (ADR-0949): the pointer finds the nearest mark.</summary>
    public bool Scatter { get; init; }

    /// <summary>The Observation series' marks, in drawing order, which the pointer finds the nearest of (ADR-0290), or the Profile series', one a line and one a dot of a matrix (ADR-0949).</summary>
    public EquatableList<ChartMark> Marks { get; init; } = EquatableList<ChartMark>.Empty;

    /// <summary>
    /// The edges drawn, which the pointer finds the nearest of where no mark is within reach (ADR-0321);
    /// the pointer's index counts them after <see cref="Marks"/>.
    /// </summary>
    public EquatableList<ChartEdgeMark> EdgeMarks { get; init; } = EquatableList<ChartEdgeMark>.Empty;

    /// <summary>The strip above the plots that names what happened, or null where the chart shows no Event Mark (ADR-0815).</summary>
    public EventStrip? EventStrip { get; init; }

    /// <summary>Whether the axis across is logarithmic as drawn (ADR-0290).</summary>
    public bool LogarithmicX { get; init; }

    /// <summary>The colour bars of the visible series that take their colour from a column, beside the plot (ADR-0320).</summary>
    public EquatableList<ColourKey> ColourKeys { get; init; } = EquatableList<ColourKey>.Empty;

    /// <summary>The size keys of the visible series that take their size from a column, beside the plot (ADR-0320).</summary>
    public EquatableList<SizeKey> SizeKeys { get; init; } = EquatableList<SizeKey>.Empty;

    /// <summary>The position that stands at <paramref name="x"/> pixels along a proportional or logarithmic axis: across the chart, or down it where its positions run down.</summary>
    public double PositionAt(double x)
    {
        if (Panels.Count == 0) return XFrom;
        var plot = Panels[0].Plot;
        var (start, length) = Down ? (plot.Y, plot.Height) : (plot.X, plot.Width);
        var width = length - 2 * XInset;
        var along = width <= 0 ? 0.5 : (x - start - XInset) / width;
        var share = Rises ? 1 - along : along;
        return LogarithmicX ? XFrom * Math.Pow(XTo / XFrom, share) : XFrom + share * (XTo - XFrom);
    }

    /// <summary>
    /// The horizontal axis' title as drawn: the axis' own, and what the scene must add to it — that the
    /// sessions are packed (ADR-0301), or the period candles were merged into (ADR-0302).
    /// </summary>
    public string XTitle { get; init; } = "";

    /// <summary>The angle the horizontal axis' labels are written at: the one asked for, or the one at which the names under bars fit (ADR-0750).</summary>
    public int XAngle { get; init; }

    /// <summary>The groups the positions of a labels axis stand in, laid out: the outermost level first (ADR-0755).</summary>
    public EquatableList<PlacedGroup> XGroups { get; init; } = EquatableList<PlacedGroup>.Empty;

    /// <summary>How far the first and the last position stand inside the plot's edges, in pixels, so the bars there are whole (ADR-0750); 0 where there are none.</summary>
    public double XInset { get; init; }

    // A volume panel's height against a price panel's.
    private const double VolumeShare = 0.35;

    // Past what fraction of the axis a lone Amount's bar takes its room, as the gap to neighbours it does not have.
    private const double LoneShare = 0.1;

    // The least a bin is wide, in pixels, for a pixel between its bar and the next (ADR-0903).
    private const double LeastParted = 4;

    // A bar's widest, in lines of text (ADR-0750).
    private const double WidestBar = 4;

    // The most of a down axis' chart its names may take across; one that would take more is cut (ADR-0753).
    private const double WidestNames = 0.4;

    // And with the groups they stand in (ADR-0755).
    private const double WidestGrouped = 0.5;

    // How far apart two levels of axis groups stand under the plot, in lines of text: a line, and the name under it (ADR-0755).
    private const double GroupLevel = 1.5;

    // What a level of groups takes beside a down axis' names besides its name, in lines of text: the space on each side of its line.
    private const double BesideGroup = 0.75;

    // The space a group's name keeps from the next one's.
    private const double GroupGap = 4;

    // How many round steps an axis of values takes, about.
    private const int UsualSteps = 5;

    // A candle's body against the width it stands for.
    private const double BodyShare = 0.7;

    /// <summary>
    /// Lays <paramref name="definition"/> out at <paramref name="metrics"/>, narrowed by
    /// <paramref name="view"/>. <paramref name="independentScales"/> lists the panels whose left and
    /// right axes the Consumer declared independent (ADR-0251); <paramref name="legend"/> says where
    /// each panel's legend sits (ADR-0271).
    /// </summary>
    public static ChartScene Build(ChartDefinition definition, ChartMetrics metrics, ChartView? view = null, AxisStyle? style = null,
        IReadOnlySet<string>? independentScales = null, LegendPlacement? legend = null)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentNullException.ThrowIfNull(metrics);
        view ??= ChartView.All;
        style ??= AxisStyle.Default;
        legend ??= LegendPlacement.Default;
        // The declared scale is the view's where the page hands none beside it (ADR-0964). A view's Proportional is the reader's word, which no declaration outranks.
        if (view.YScale is null && definition.YScale == AxisScale.Logarithmic)
            view = view with { YScale = AxisScale.Logarithmic };
        if (definition.Round is { } shape)
            return RoundScene(definition, shape, metrics, view, legend);
        if (definition.HeatMap is { } heat)
            return HeatScene(definition, heat, metrics, view, style);
        if (definition.Profiles is { } drawing)
            return ProfileScene(definition, drawing, metrics, view, legend);
        if (definition.Parts is { } tree)
            return PartScene(definition, tree, metrics, view, legend);
        if (definition.Flows is { } flows)
            return FlowScene(definition, flows, metrics, view, legend);
        if (definition.Gauge is { } gauge)
            return GaugeScene(definition, gauge, metrics, view, legend);
        if (definition.Polar is { } polar)
            return PolarScene(definition, polar, metrics, view, legend);
        if (definition.Map is { } map)
            return MapScene(definition, map, metrics, view, legend);
        if (definition.Stages is { } stages)
            return StageScene(definition, stages, metrics, view, legend);
        if (definition.Nodes is { } nodes)
            return NodeScene(definition, nodes, metrics, view, legend);
        if (definition.Tasks is { } tasks)
            return TaskScene(definition, tasks, metrics, view, style, legend);
        var usual = UsualRoom(metrics);
        var (scene, end) = LayOut(definition, metrics, view, style, independentScales, legend, usual);
        // Laid out once more where a label did not fit beside the plot (ADR-0810). A narrower plot changes no tick's
        // label but a sampled series', so the room is not asked for again.
        double Widest(Func<PanelScene, VerticalAxis?> side) =>
            scene.Panels.Select(side).OfType<VerticalAxis>().SelectMany(a => a.Ticks).Select(t => metrics.EffectiveTextWidth(t.Label)).DefaultIfEmpty(0).Max() + metrics.Padding;
        // The last values written at the plot's right take their room the same way (ADR-0813), and the last tick's label (ADR-0816).
        var room = new AxisRoom(Math.Max(usual.Left, Widest(p => p.Left)), Math.Max(usual.Right, Widest(p => p.Right)), end);
        return room == usual ? scene : LayOut(definition, metrics, view, style, independentScales, legend, room).Scene;
    }

    // `End` is the width the last values' labels (ADR-0813), and the last tick's (ADR-0816), ask for at the plot's right.
    private static (ChartScene Scene, double End) LayOut(ChartDefinition definition, ChartMetrics metrics, ChartView view, AxisStyle style,
        IReadOnlySet<string>? independentScales, LegendPlacement legend, AxisRoom beside)
    {
        var (looks, coloursRepeat) = Appearance.Of(definition, metrics.ColourSlots);
        var framed = Frame(definition, metrics, view, beside, legend);
        var (axis, visible, from, to) = (framed.Axis, framed.Visible, framed.From, framed.To);
        var legendKeys = LegendKeys(definition.Series);
        var categories = axis.EffectiveScale == AxisScale.Categories;
        var logX = axis.EffectiveScale == AxisScale.Logarithmic;
        var scatter = visible.Any(s => s.Kind == SeriesKind.Observation);
        var lh = metrics.LineHeight;
        var pad = metrics.Padding;
        var notes = new List<string>(definition.Notes);

        notes.AddRange(Unmatched(definition, view));
        // A scale asked for and not drawn is said by name (ADR-0290).
        var way = axis.Down ? "down" : "across";
        if (view.Scale == AxisScale.Logarithmic && !logX && axis.BinWidth is not null)
            notes.Add($"The axis {way} stays proportional: it is divided into bins, each one width of its own units.");
        else if (view.Scale == AxisScale.Logarithmic && !logX && axis.Values == AxisValues.Numbers
            && visible.FirstOrDefault(s => LowBound(s.XInterval) is not null) is { } bounded && !visible.Any(s => s.Points.Any(p => !(p.X > 0)) || s.Sampler is { From: <= 0 }))
            notes.Add($"The axis {way} stays proportional: '{bounded.Name}' has a bound of {Alone(LowBound(bounded.XInterval)!.Value.Bound)} in its {bounded.XInterval!.Meaning} at {axis.Write(LowBound(bounded.XInterval)!.Value.X)}, which a logarithmic axis cannot place.");
        else if (view.Scale == AxisScale.Logarithmic && !logX)
            notes.Add(NotLogarithmic(visible.FirstOrDefault(s => s.Points.Any(p => !(p.X > 0)) || s.Sampler is { From: <= 0 } || LowBound(s.XInterval) is not null), way, axis.Values != AxisValues.Numbers));

        // Every series' panel, hidden ones included, so a panel whose series are all hidden keeps
        // its legend and can show them again.
        var panelNames = definition.Series.Select(s => s.Panel).Distinct().ToList();
        string WhereIn(string name) => panelNames.Count > 1 && name.Length > 0 ? $"{name}: " : "";
        string NoteIn(string name, string note) => WhereIn(name) is { Length: > 0 } where ? $"{where}{char.ToLowerInvariant(note[0])}{note[1..]}" : note;
        // Each panel has its own answer to a logarithmic scale, so prices take it over a panel that cannot (ADR-0964).
        var logarithmicPanels = new HashSet<string>();
        foreach (var name in panelNames.Where(n => view.YScale != AxisScale.Proportional && (definition.PanelScales.TryGetValue(n, out var own) ? own : view.YScale) == AxisScale.Logarithmic))
        {
            if ((LogarithmicRefusal(visible.Where(s => s.Panel == name), visible, axis, from, to, framed.DevicePixels) ?? ReferenceBelowZero(definition.ReferenceLines.Where(l => l.OwnPanel == name), visible, axis.Down)) is { } refusal)
                notes.Add(NoteIn(name, refusal));
            else
                logarithmicPanels.Add(name);
        }
        // A visible Price Range with a volume column gets a panel of its own below its panel (ADR-0300).
        var specs = new List<(string Name, ChartSeries? VolumeOf)>();
        foreach (var name in panelNames)
        {
            specs.Add((name, null));
            foreach (var s in visible.Where(s => s.Panel == name && s.Kind == SeriesKind.PriceRange && s.Bars.Any(b => b.Volume is not null)))
                specs.Add((ChartDefinition.VolumePanelOf(s), s));
        }
        double EntryWidth(LegendItem item) => LegendItemWidth(item, metrics);
        List<LegendItem> ItemsOf(string panel) => LegendItems(definition.Series, legendKeys, panel);
        List<List<List<LegendItem>>> RowsWithin(double width) => specs.Select(spec => spec.VolumeOf is null && legend.Position is LegendPosition.Top or LegendPosition.Bottom
            ? Rows(ItemsOf(spec.Name), EntryWidth, width)
            : []).ToList();
        double BandOf(int count) => count == 0 ? 0 : count * lh + pad / 2;

        var slots = CategorySlots(definition, axis, from, to);
        var points = visible.SelectMany(s => s.Points.Select(p => p.X)).ToHashSet();
        // Where the positions run down, the plots stand side by side and share their height (ADR-0753).
        var even = SessionsOf(axis, slots, from);
        var sessions = even ?? BarsAlong(axis, visible, from, to);
        var lain = !axis.Down ? null : LayDown(axis, visible, from, to, framed.Column, slots, points, sessions, style, metrics, specs.Count, beside, width =>
        {
            var bands = RowsWithin(width).Select(r => BandOf(r.Count)).DefaultIfEmpty(0).Max();
            return (legend.Position == LegendPosition.Top ? bands : 0, legend.Position == LegendPosition.Bottom ? bands : 0);
        });
        // Where the positions' axis starts, and how long it is.
        var (plotLeft, plotWidth) = lain is null ? (framed.PlotLeft, framed.PlotWidth) : (lain.Top, lain.Height);
        var devicePixels = lain is null ? framed.DevicePixels : (int)Math.Ceiling(plotWidth * metrics.DevicePixelRatio);
        // Numbers rise on a down axis, as on every vertical axis of numbers; names and dates read down it (ADR-0753).
        var rises = axis.Down && axis.Values == AxisValues.Numbers;

        var room = BarRoomOf(visible, categories ? slots.Places : null, logX, axis.BinWidth, from, to, plotWidth, lh, metrics.DevicePixelRatio);
        var inset = Math.Max(room?.Inset ?? 0, categories ? 0 : CandleInset(visible, from, to, plotWidth));
        var forward = PositionMap(axis, slots, from, to, plotLeft, plotWidth, inset);
        Func<double, double> map = rises ? x => 2 * plotLeft + plotWidth - forward(x) : forward;

        var positions = PositionsOf(visible, from, to, plotWidth, map, categories ? slots.Positions : null, axis.BinWidth is null ? null : definition.Series);
        if (visible.Count > 0 && positions.Count == 0)
            notes.Add($"No series has a point between {axis.WritePoint(from)} and {axis.WritePoint(to)}.");

        var sessionAt = AtSession(even);
        Func<double, double> tickMap = x => map(sessionAt(x));
        var named = axis.Values == AxisValues.Labels;
        var (xTicks, xGroups, ticksBand) = lain is null ? TicksUnder(axis, style, from, to, points, slots, map, tickMap, sessions, (plotLeft, plotWidth), metrics)
            : TicksBeside(axis, style, from, to, points, slots, sessions, forward, (plotLeft, plotWidth), lain, metrics);

        var rows = RowsWithin(lain is null ? plotWidth : lain.Width);
        double Band(int i) => BandOf(rows[i].Count);
        // The volumes go with their prices, unless their own height is said (ADR-0941).
        double Weight((string Name, ChartSeries? VolumeOf) spec) => definition.PanelHeights.GetValueOrDefault(spec.Name,
            spec.VolumeOf is null ? 1 : VolumeShare * definition.PanelHeights.GetValueOrDefault(spec.VolumeOf.Panel, 1));

        // What happened, named above the first plot (ADR-0815): each mark at its position, or at the next session of an axis that has none there.
        var beyond = new List<int>();
        // One about a bar stands over the bar itself, which in a group is beside its position.
        var barLayouts = room is null ? [] : visible.Where(Bars.Beside).Select(s => s.Panel).Distinct()
            .ToDictionary(panel => panel, panel => BarLayoutOf(visible.Where(s => s.Panel == panel).ToList(), room, plotLeft, metrics.DevicePixelRatio, axis));
        double OverBar(EventMark mark, double at) => visible.FirstOrDefault(s => s.Id == mark.Series) is { } of && Bars.Beside(of) && barLayouts.GetValueOrDefault(of.Panel) is { Fits: true } own
            && EventMarks.HeightAt(of, axis, [], sessionAt(at)) is not null ? own.Offsets[of.Id] : 0;
        var shownEvents = new List<ShownEvent>();
        for (var e = 0; e < (visible.Count == 0 ? 0 : definition.EventMarks.Count); e++)
        {
            var mark = definition.EventMarks[e];
            // One about a series is hidden with it.
            if (mark.Series is not null && visible.All(s => s.Id != mark.Series)) continue;
            var at = axis.StandsAt(mark.At);
            var x = at >= from && at <= to ? tickMap(at) : double.NaN;
            if (double.IsFinite(x)) shownEvents.Add(new ShownEvent(e, x + OverBar(mark, at)));
            else beyond.Add(e);
        }
        var events = EventMarks.Lay(shownEvents.OrderBy(e => e.X).ToList(), definition.EventMarks, plotLeft, plotWidth, lh, metrics.EffectiveTextWidth, metrics.Height);
        var stripRoom = EventMarks.StripHeight(events.Rows, lh);

        var bands = stripRoom + Enumerable.Range(0, specs.Count).Sum(Band);
        var unit = specs.Count == 0 ? 0
            : Math.Max(1, (metrics.Height - 2 * pad - ticksBand - bands - metrics.PanelGap * (specs.Count - 1)) / specs.Sum(Weight));

        // Candles merged into the market's own periods where the plot is too narrow for each (ADR-0302).
        var merged = new Dictionary<string, (List<DrawnCandle> Candles, CandlePeriod Period)>();
        foreach (var s in visible.Where(s => s.Kind == SeriesKind.PriceRange))
        {
            var (candles, period, unfit) = s.InBoxes is { } boxes ? RunsIn(s, boxes, slots, devicePixels) : Merge(s, from, to, devicePixels);
            merged[s.Id] = (candles, period);
            if (unfit is not null) notes.Add(unfit);
            else if (period != CandlePeriod.Row)
                notes.Add($"{s.Name}: {PriceRanges.Name(period).ToLowerInvariant()} candles, merged from rows{(s.MergeTo is null ? " to fit" : "")}.");
        }
        // An interval's meaning, in the legend and here (ADR-0303).
        foreach (var s in visible.Where(s => s.Interval is not null))
            notes.Add($"{s.Name}: the {(s.XInterval is null ? "" : "vertical ")}interval is {s.Interval!.Meaning}.");
        foreach (var s in visible.Where(s => s.XInterval is not null))
            notes.Add($"{s.Name}: the horizontal interval is {s.XInterval!.Meaning}.");
        var rowWidth = RowWidth(visible, axis, map, from, to, plotWidth);
        // A run of boxes is as wide as its places, and a candle 70% of its row (ADR-0943).
        Across AcrossOf(ChartSeries s) => s.InBoxes is null ? (first, last) => Extent(first, last, map, rowWidth)
            : (first, _) => (map(first), slots.WidthOf(first) * plotWidth / Math.Max(1, slots.Places) / 2);
        var inBoxes = definition.Series.FirstOrDefault(s => s.InBoxes is not null)?.InBoxes;
        if (axis.Packed && inBoxes is not null)
            notes.Add(inBoxes.As == BoxShape.Bricks ? $"Each place along the axis is a brick, and a {(axis.Clock == AxisClock.Day ? "day" : "time")} that made none has no place."
                : "Each place along the axis is a column, dated by when it began: the spacing is turns, not calendar time.");
        else if (axis.Packed)
            notes.Add($"Dates are packed: the {(axis.Clock == AxisClock.Day ? "days" : "hours and days")} nobody traded are left out, so the spacing is sessions, not calendar time.");
        var allNames = xTicks.Ticks.Count + xGroups.Count;
        var unwritten = allNames - xTicks.Labelled - xGroups.Count(group => group.Label is not null);
        if (named && unwritten > 0)
            notes.Add($"{Grouped(unwritten)} of {Grouped(allNames)} names do not fit {(lain is null ? "under" : "beside")} the plot; the tooltip says each.");

        var panels = new List<PanelScene>();
        var marks = new List<ChartMark>();
        var edgeMarks = new List<ChartEdgeMark>();
        var labelCounts = new List<PointLabelling.Count>();
        var outside = new List<string>();
        var unnamed = new List<string>();
        // What the Reference Lines the chart shows say of how they were made (ADR-0814).
        var stated = new List<ReferenceLine>();
        var onPositions = new List<PositionLine>();
        foreach (var line in visible.Count == 0 ? [] : definition.ReferenceLines.Where(l => l.Axis == ReferenceAxis.Positions))
        {
            var says = Engine.ReferenceLines.Say(line, definition.Axis.WritePlace);
            stated.Add(line);
            if (AlongPositions(line, axis, says, from, to, map, categories ? slots : null, plotWidth) is { } shown)
                onPositions.Add(shown);
            else
                outside.Add(says);
        }
        var labelled = new HashSet<ReferenceLine>(ReferenceEqualityComparer.Instance);
        var (stems, afloat) = EventMarks.Asked(events.Marks, definition,
            at => sessionAt(axis.StandsAt(at)), (s, at) => Bars.StackOf(visible, s, definition.Series) is { OfLevels: true } stack ? StackedAreas.EndAt(stack, s, at)
                : EventMarks.HeightAt(s, axis, s.Kind == SeriesKind.PriceRange ? merged[s.Id].Candles : [], at));
        EventStrip? eventStrip = null;
        var atRight = RightRoom(visible, beside);
        var end = 0d;
        var y = pad;
        for (var pi = 0; pi < specs.Count; pi++)
        {
            var (name, volumeOf) = specs[pi];
            var panelHeight = Weight(specs[pi]) * unit;
            var last = pi == specs.Count - 1;
            double plotY, legendY;
            var strip = pi == 0 ? stripRoom : 0;
            if (lain is not null)
            {
                plotY = lain.Top;
                legendY = legend.Position == LegendPosition.Top ? pad : lain.Top + lain.Height + lh * 1.5;
            }
            else if (legend.Position == LegendPosition.Top)
            {
                legendY = y;
                plotY = y + Band(pi) + strip;
                y = plotY + panelHeight;
            }
            else
            {
                plotY = y + strip;
                legendY = plotY + panelHeight + (last ? ticksBand : pad / 2);
                y = plotY + panelHeight + Band(pi);
            }
            y += metrics.PanelGap;

            var plot = lain is null ? new Box(plotLeft, plotY, plotWidth, panelHeight)
                : new Box(lain.Left + pi * (lain.Width + lain.Gap), plotY, lain.Width, lain.Height);
            if (pi == 0 && events.Rows > 0)
                eventStrip = EventMarks.Place(events, definition.EventMarks, plotLeft, plotWidth, plotY, lh);
            var dots = pi == 0 && eventStrip is not null ? eventStrip.Marks : EquatableList<PlacedEventMark>.Empty;
            var panel = pi;
            // What the Event Marks draw in this panel (ADR-0815): a line to its foot, or to the point of the series one is about, and none past that panel.
            (EquatableList<EventStem> Stems, EquatableList<EventRing> Rings, EquatableList<EventFrame> Frames) HappenedIn(VerticalAxis? left, VerticalAxis? right, EquatableList<SeriesPiece> drawn)
            {
                var eventStems = new List<EventStem>();
                var eventRings = new List<EventRing>();
                var eventFrames = new List<EventFrame>();
                foreach (var stem in stems)
                {
                    var target = stem.Of is null ? specs.Count : specs.FindIndex(spec => spec.VolumeOf is null && spec.Name == stem.Of.Panel);
                    var own = stem.Of is null || panel != target ? null : stem.Of.Axis == AxisSide.Right ? right : left;
                    // Where the line from the strip ends: at the ring or the frame, and not in it.
                    double? foot = null;
                    if (stem.Of is { } of && Bars.Beside(of))
                    {
                        if (drawn.FirstOrDefault(p => p.Id == of.Id) is { } piece && BarAt(piece, stem.At, lh) is { } b)
                        {
                            var top = Math.Min(b.BaseY, b.EndY) - EventMarks.FrameGap;
                            eventFrames.Add(new EventFrame(new Box(b.X - b.HalfWidth - EventMarks.FrameGap, top, 2 * (b.HalfWidth + EventMarks.FrameGap),
                                Math.Abs(b.EndY - b.BaseY) + 2 * EventMarks.FrameGap), stem.Tone));
                            foot = top;
                        }
                    }
                    else if (own is not null && OnAxis(own, stem.Height))
                    {
                        var point = YOf(own, stem.Height, plot);
                        eventRings.Add(new EventRing(stem.X, point, stem.Tone));
                        foot = point - EventMarks.RingRadius(lh);
                    }
                    if (stem.Named && panel <= target)
                        eventStems.Add(new EventStem(stem.X, dots.FirstOrDefault(d => d.X == stem.X)?.Y ?? plot.Y,
                            foot is { } to ? Math.Max(plot.Y, to) : plot.Y + plot.Height, stem.Tone));
                }
                return (eventStems.ToEquatableList(), eventRings.ToEquatableList(), eventFrames.ToEquatableList());
            }
            if (volumeOf is not null)
            {
                panels.Add(VolumePanel(name, volumeOf, looks[volumeOf.Id], merged[volumeOf.Id].Candles, AcrossOf(volumeOf), plot, lh,
                    onPositions.Where(u => u.Line.OwnPanel is null).Select(u => OnPositions(u, plot, false, axis.Down).Unlabelled)) with { EventStems = HappenedIn(null, null, EquatableList<SeriesPiece>.Empty).Stems });
                continue;
            }
            var members = visible.Where(s => s.Panel == name).ToList();
            var stacks = Bars.StacksOf(members, definition.Series);
            var bars = Bars.Of(members, stacks);
            var standing = stacks.Where(stack => stack.OfLevels).ToDictionary(stack => stack.Name, stack => StackedAreas.Of(stack, from, to));
            StandingLevel? StandingOf(ChartSeries s) => s is { Kind: SeriesKind.Level, Stack: { } own } ? standing[own].Series[s.Id] : null;
            var drawings = members.ToDictionary(s => s.Id, s => s.Kind == SeriesKind.PriceRange
                ? new SeriesDrawing([], []) { Candles = merged[s.Id].Candles }
                : s.Kind == SeriesKind.Amount ? new SeriesDrawing([], []) { Bars = bars[s.Id] }
                : s.Kind == SeriesKind.Change ? new SeriesDrawing([], []) { Bars = Walks.Bars(s) }
                : s.Kind == SeriesKind.Distribution ? new SeriesDrawing([], []) { Boxes = Distributions.Of(s) }
                : s.Kind == SeriesKind.Span ? new SeriesDrawing([], []) { Spans = Spans.Of(s) }
                : StandingOf(s) is { } stands ? StandingDrawing(stands)
                : SeriesDrawing.Of(s, axis, from, to, devicePixels, Quotes(s, visible)));
            // Whether the last values have no room of their own at the plot's right, and so stand in the plot.
            var endInside = axis.Down || members.Any(s => s.Axis == AxisSide.Right) || (categories && !axis.Packed);
            List<PointLabelling.LabelledPoint> LabelsOf(ChartSeries s, Func<double, bool> shown) =>
                PointLabelling.Of(s, definition.Axis, drawings[s.Id], stacks.Any(stack => stack.Members.Count > 1 && stack.Members.Contains(s)), StandingOf(s), endInside,
                    stacks.Find(stack => stack.Name == s.Stack)?.Shares?.Wholes, from, to, shown);
            List<PointLabelling.LabelledPoint> TotalLabelsOf(Stack stack, Func<double, bool> shown) => definition.StackLabels is not { } totalLabels ? []
                : PointLabelling.Totals(stack, totalLabels, definition.Axis,
                    s => StandingOf(s) is { } stands ? stands.Points.Select(p => (p.X, p.End)) : drawings[s.Id].Bars.Select(b => (b.X, b.End)), endInside, from, to, shown);
            // What a label takes past its point along the values' axis: its line, or where the bars lie its width.
            List<(PointLabelling.Side Side, double Height, double Room)> Headroom(AxisSide side)
            {
                IEnumerable<(PointLabelling.Side, double, double)> Rooms(IEnumerable<PointLabelling.LabelledPoint> labels, double reach) =>
                    labels.Where(l => l.AtBar != PointLabelling.AtBar.Middle).Select(l => (l.Side, l.Height,
                        reach + (axis.Down ? metrics.EffectiveTextWidth(l.Text) + (l.AtBar is null ? lh / 4 : 0) : PointLabelling.LabelHeight(lh))));
                return members.Where(s => s.Axis == side).SelectMany(s => Rooms(LabelsOf(s, _ => true), LabelReach(s, lh)))
                    .Concat(stacks.Where(stack => stack.Members[0].Axis == side).SelectMany(stack => Rooms(TotalLabelsOf(stack, _ => true), lh / 5))).ToList();
            }
            (VerticalAxis? Left, VerticalAxis? Right, bool Independent, List<Engine.AxisBreaks.Unbroken> Unbroken) Axes(int count) =>
                VerticalAxes(members, drawings, from, to, plot, independentScales?.Contains(name) == true, logarithmicPanels.Contains(name), view.YFrom, view.YTo, axis.Down, axis.BinWidth is not null, count,
                    side => TickWriting.SharedCode(definition.Series, name, side), Headroom,
                side => definition.ReferenceLines.Where(l => l.Axis != ReferenceAxis.Positions && Engine.ReferenceLines.Side(l) == side && l.OwnPanel == name && l.Reach).SelectMany(Engine.ReferenceLines.Values),
                    side => definition.AxisBreaks.Where(b => b.Axis == side && b.Panel == name).ToList(), lh * 1.25);
            var (left, right, independent, unbroken) = lain is null ? UprightAxes(Axes, lh) : LyingAxes(Axes, metrics.EffectiveTextWidth, lh);
            var apart = axis.Down ? "places" : "heights";
            if (independent)
                notes.Add(panelNames.Count > 1 && name.Length > 0
                    ? $"{name}: the left and right axes put zero at different {apart}."
                    : $"The left and right axes put zero at different {apart}.");
            var where = WhereIn(name);
            notes.AddRange(Engine.AxisBreaks.Notes(new[] { left, right }.OfType<VerticalAxis>(), unbroken, ValuesAxis(axis.Down), axis.Down)
                .Select(note => NoteIn(name, note)));
            var laid = barLayouts.GetValueOrDefault(name);
            var totals = new List<PlacedTotal>();
            if (laid is not null)
            {
                notes.AddRange(StackNotes(members, stacks, laid, from, to).Concat(Targets.Notes(members, from, to, PlaceFits(laid), laid.Down)).Concat(BoxNotes(members, laid, from, to))
                    .Concat(members.Where(s => s.Kind == SeriesKind.Change).SelectMany(s => ChangeNotes(s, axis, s.Axis == AxisSide.Right ? right! : left!, from, to)))
                    .Select(note => where + note));
                totals.AddRange(TotalsOf(stacks, laid, left, right, map, plot, from, to));
            }
            var totalLines = new List<EquatableList<DrawnPoint>>();
            foreach (var stack in stacks.Where(stack => stack.OfLevels))
            {
                notes.AddRange(AreaNotes(stack, from, to).Select(note => where + note));
                totalLines.AddRange(TotalLinesOf(stack, standing[stack.Name], stack.Members[0].Axis == AxisSide.Right ? right! : left!, map, plot, from, to, metrics.DevicePixelRatio));
            }
            var pieces = members.Select(s => s.Kind == SeriesKind.Distribution && laid is not null
                ? BoxPiece(s, looks[s.Id], drawings[s.Id], s.Axis == AxisSide.Right ? right! : left!, map, plot, from, to, laid, lh, Shapes.DensestShared(members, s.Axis))
                : s.Kind == SeriesKind.Span && laid is not null
                ? SpanPiece(s, looks[s.Id], drawings[s.Id], s.Axis == AxisSide.Right ? right! : left!, map, plot, from, to, laid)
                : Bars.Drawn(s) && laid is not null
                ? BarPiece(s, looks[s.Id], drawings[s.Id], s.Axis == AxisSide.Right ? right! : left!, map, plot, from, to, laid,
                    s.Kind == SeriesKind.Amount && WidthOfBars(s, laid) < Forecasts.NarrowestOutlined ? 0 : Forecasts.LineStyle(s, definition.Series, looks))
                : s is { Kind: SeriesKind.Level, Stack: { } own } ? AreaPiece(s, looks[s.Id], Marked(s, visible), standing[own], s.Axis == AxisSide.Right ? right! : left!,
                    map, plot, from, to, metrics.DevicePixelRatio, devicePixels, Forecasts.LineStyle(s, definition.Series, looks))
                : Piece(s, looks[s.Id], Marked(s, visible), drawings[s.Id], s.Axis == AxisSide.Right ? right! : left!, map, plot, from, to, metrics.DevicePixelRatio, devicePixels, AcrossOf(s), PointScales.MaxRadius(lh))
                with { Period = merged.TryGetValue(s.Id, out var m) ? m.Period : CandlePeriod.Row, ForecastLineStyle = Forecasts.LineStyle(s, definition.Series, looks) }).ToEquatableList();
            foreach (var p in pieces)
                if (p.Boxes.Count(b => b.Crowded) is > 0 and var crowded)
                    notes.Add($"{where}{p.Name}: the dots of {(crowded == 1 ? "1 box" : $"{Grouped(crowded)} boxes")} lie over one another, for want of room.");
            var (eventStems, eventRings, eventFrames) = HappenedIn(left, right, pieces);
            // A label stands clear of the ring around its own point (ADR-0815).
            double Ringed(double x, double y) => eventRings.Any(r => Math.Abs(r.X - x) < 0.5 && Math.Abs(r.Y - y) < 0.5) ? EventMarks.RingRadius(lh) : 0;
            // And past the end of a bar, of the frame around it.
            double Framed(double x, double y) => eventFrames.Any(f => x > f.Box.X && x < f.Box.X + f.Box.Width
                && (Math.Abs(f.Box.Y + EventMarks.FrameGap - y) < 0.5 || Math.Abs(f.Box.Y + f.Box.Height - EventMarks.FrameGap - y) < 0.5)) ? EventMarks.FrameGap : 0;
            // A label at `x` along the positions and `y` along the values, which change places on a down axis, and its sides with them (ADR-0817).
            PointLabelling.ToPlace ToPlace(PointLabelling.LabelledPoint l, double x, double y, double reach, double across, PointLabelling.Rect? bar) => axis.Down
                ? new(l, Turned(l.Side), y, x, across, reach, bar) : new(l, l.Side, x, y, reach, across, bar);
            PointLabelling.Rect Boxed(double x, double halfWidth, double y0, double y1) => axis.Down
                ? new(Math.Min(y0, y1), x - halfWidth, Math.Max(y0, y1), x + halfWidth) : new(x - halfWidth, Math.Min(y0, y1), x + halfWidth, Math.Max(y0, y1));
            // What a Stack comes to stands past its end, over all of its bars (ADR-0817); its totals have their place before its parts.
            var asked = stacks.Select(stack =>
            {
                var own = stack.Members[0].Axis == AxisSide.Right ? right! : left!;
                return new PointLabelling.Asked(stack.Name, null, !stack.OfLevels && laid is not { Fits: true } ? [] : TotalLabelsOf(stack, v => OnAxis(own, v)).Select(l =>
                {
                    if (stack.OfLevels || laid is null)
                    {
                        var (at, height) = (map(l.From), YOf(own, l.Height, plot));
                        var ring = Math.Max(lh / 5, Ringed(at, height));
                        return ToPlace(l, at, height, ring, ring, null);
                    }
                    var (x, y) = (map(l.From) + laid.Offsets[stack.Members[0].Id], YOf(own, l.Height, plot));
                    return ToPlace(l, x, y, lh / 5 + Framed(x, y), lh / 5, Boxed(x, laid.Width / 2, YOf(own, 0, plot), y));
                }).ToList());
            }).Where(a => a.Labels.Count > 0).Concat(members.Where(s => s.PointLabels is not null).Select(s =>
            {
                var own = s.Axis == AxisSide.Right ? right! : left!;
                var reach = LabelReach(s, lh);
                var drawn = pieces.First(p => p.Id == s.Id);
                var runs = RunsOf(drawn.Areas);
                return new PointLabelling.Asked(s.Name, s, LabelsOf(s, v => OnAxis(own, v)).SelectMany(l =>
                {
                    var y = YOf(own, l.Height, plot);
                    if (l.AtBar == PointLabelling.AtBar.Middle && drawn.Stacked)
                    {
                        var (centre, halfWidth, top, bottom) = InsideArea(drawn.Areas, runs, map(l.From), axis.Down ? PointLabelling.LabelHeight(lh) : metrics.EffectiveTextWidth(l.Text) + lh / 3,
                            axis.Down ? plot.Y : plot.X, axis.Down ? plot.Y + plot.Height : plot.X + plot.Width);
                        return [ToPlace(l, centre, y, 0, 0, Boxed(centre, halfWidth, top, bottom))];
                    }
                    if (l.AtBar is not null)
                        // A bar with no device pixel of its own is drawn with others in one column (ADR-0750), which is not its height.
                        return drawn.Bars.Where(b => b.From <= l.From && l.From <= b.To).Take(1)
                            .Select(b => ToPlace(l, b.X, y, lh / 5 + Framed(b.X, y), lh / 5, Boxed(b.X, b.HalfWidth, b.BaseY, b.Rows == 1 ? b.EndY : y)));
                    var (x, across) = s.Kind == SeriesKind.PriceRange ? AcrossOf(s)(l.From, l.To)
                        : ((map(l.From) + map(l.To)) / 2, (map(l.To) - map(l.From)) / 2 + reach);
                    var ring = Ringed(x, y);
                    return [ToPlace(l, x, y, Math.Max(reach, ring), Math.Max(across, ring), null)];
                }).ToList());
            })).ToList();
            static bool ShowsZero(VerticalAxis axis) => axis.Min <= 0 && axis.Max >= 0 && !Engine.AxisBreaks.IsLeftOut(axis.LeftOut, 0);
            var zero = left is { } l && ShowsZero(l) ? YOf(l, 0, plot) : right is { } r && ShowsZero(r) ? YOf(r, 0, plot) : (double?)null;
            var references = new List<ReferenceLines.Piece>();
            foreach (var line in definition.ReferenceLines.Where(l => l.Axis != ReferenceAxis.Positions && l.OwnPanel == name))
            {
                if ((line.Axis == ReferenceAxis.Right ? right : left) is not { } own)
                    continue;
                stated.Add(line);
                var piece = OnValues(line, own, plot);
                if (piece.Lines.Count == 0 && piece.Band is null)
                    outside.Add(piece.Says);
                else
                    references.Add(piece);
            }
            foreach (var u in onPositions.Where(u => u.Line.OwnPanel is null || u.Line.OwnPanel == name))
                references.Add(OnPositions(u, plot, labelled.Add(u.Line), axis.Down));
            var drawnPieces = asked.Count == 0 && references.Count == 0 ? EquatableList<SeriesPiece>.Empty : pieces;
            var columns = DrawnColumns(drawnPieces, plot, zero, axis.Down);
            foreach (var stroke in references.SelectMany(p => p.Lines))
                columns.Line([new DrawnPoint(stroke.X1, stroke.Y1), new DrawnPoint(stroke.X2, stroke.Y2)]);
            var upright = totalLines.Select(l => axis.Down ? l.Select(p => new DrawnPoint(p.Y, p.X)).ToEquatableList() : l).ToList();
            foreach (var line in upright)
                columns.Line(line);
            foreach (var stem in eventStems)
                columns.Line([new DrawnPoint(stem.X, plot.Y), new DrawnPoint(stem.X, stem.Y2)]);
            var covered = MarkColumns(drawnPieces, plot, lh, axis.Down);
            // A value written on the line of the total would be read as the total.
            foreach (var line in upright)
                covered.Line(line);
            var ringRadius = EventMarks.RingRadius(lh);
            foreach (var ring in eventRings)
                covered.Box(ring.X - ringRadius, ring.Y - ringRadius, ring.X + ringRadius, ring.Y + ringRadius);
            // A frame's own lines, and not the bar inside them.
            foreach (var (x, top, width, height) in eventFrames.Select(f => f.Box))
            {
                foreach (var edge in (double[])[x, x + width])
                    covered.Box(edge - 1, top, edge + 1, top + height);
                foreach (var edge in (double[])[top, top + height])
                    covered.Box(x, edge - 1, x + width, edge + 1);
            }
            // Where a Stack's total stands among its parts, and a bar's target, the line across it with its halo.
            foreach (var (across, half, height) in totals.Select(t => (t.X, t.HalfWidth, t.Y)).Concat(drawnPieces.SelectMany(p => p.Targets).Select(t => (t.X, t.HalfWidth, t.Y))))
                BoxOn(covered, axis.Down, across - half, height - 2.5, across + half, height + 2.5);
            // A point whose series draws no marker is kept clear as one that has it.
            foreach (var p in asked.SelectMany(a => a.Labels).Where(p => p.Bar is null))
            {
                var reach = axis.Down ? p.Across : p.Reach;
                covered.Box(p.X - reach, p.Y - reach, p.X + reach, p.Y + reach);
            }
            var labelRoom = new PointLabelling.Room(plot, columns, covered, BarColumns(drawnPieces, plot, axis.Down), right is null ? atRight : 0,
                endInside, lh, metrics.EffectiveTextWidth);
            var referenceLines = EquatableList<PlacedReferenceLine>.Empty;
            var (labels, panelEnd, counts) = PointLabelling.PlaceAll(asked, labelRoom, taken =>
            {
                (referenceLines, var boxes, var unplaced) = Engine.ReferenceLines.Place(references, labelRoom, taken);
                unnamed.AddRange(unplaced);
                return boxes;
            });
            labelCounts.AddRange(counts);
            end = Math.Max(end, panelEnd);
            if (scatter)
                foreach (var piece in pieces.Where(p => p.Kind == SeriesKind.Observation))
                    foreach (var m in piece.Markers)
                        marks.Add(new ChartMark(piece.Id, pi, m.X, m.Y, m.Point, m.Count));
            foreach (var piece in pieces)
                foreach (var e in piece.Edges)
                    edgeMarks.Add(new ChartEdgeMark(piece.Id, pi, e));
            // At the chart's side the legends of plots side by side are one column.
            (int Above, int All)? column = lain is null ? null
                : (specs.Take(pi).Sum(p => ItemsOf(p.Name).Count), specs.Sum(p => ItemsOf(p.Name).Count));
            var places = PlaceLegend(ItemsOf(name), rows[pi], legend, metrics, plot, legendY, EntryWidth, column);
            var entries = new List<LegendEntry>();
            var changeKey = new List<ChangeKeyEntry>();
            foreach (var (item, box) in places)
                if (item.Role is { } role)
                    changeKey.Add(new ChangeKeyEntry(role, item.Name, item.Series is { } only ? looks[only.Id] : null, box));
                else if (item.Series is { } s)
                {
                    var sharing = definition.Series.Where(o => legendKeys[o.Id] == legendKeys[s.Id]).ToList();
                    entries.Add(new LegendEntry(legendKeys[s.Id], item.Name, looks[s.Id], sharing.All(o => !visible.Contains(o)), box)
                    {
                        Kind = s.Kind,
                        Stacked = StackedAreas.Is(s),
                        Paired = s.Ends is not null,
                        Unjoined = sharing.All(o => o.Kind == SeriesKind.Observation),
                        Unmarked = sharing.All(o => IsUnmarked(o, definition)),
                    });
                }
            panels.Add(new PanelScene(name, plot, left, right, zero, pieces, entries.ToEquatableList()) { Totals = totals.ToEquatableList(), TotalLines = totalLines.ToEquatableList(), ChangeKey = changeKey.ToEquatableList(), Labels = labels.ToEquatableList(), ReferenceLines = referenceLines, EventStems = eventStems, EventRings = eventRings, EventFrames = eventFrames });
        }

        foreach (var s in visible.Where(s => s.Segments.Count > 0))
            foreach (var g in s.Segments)
                notes.Add($"{s.Name}: {PositionSaid(axis, style, g.From)}–{PositionSaid(axis, style, g.To)} {g.Method}{(g.Extrapolated ? " (extrapolated)" : "")}");
        notes.AddRange(Forecasts.Notes(visible, s => panels.SelectMany(p => p.Series).Where(p => p.Id == s.Id && (!Bars.Drawn(s) || p.Bars.Count > 0))
            .Select(p => (int?)p.ForecastLineStyle).FirstOrDefault(), x => PositionSaid(axis, style, x), round: false));
        foreach (var s in visible)
            notes.AddRange(PointScales.Notes(s));
        if (inBoxes?.As == BoxShape.Columns && panels.Any(p => p.Series.Any(s => s.Bricks.Any(b => b.Shape == BrickShape.Bar))))
            notes.Add("An X or an O would be smaller than five pixels, so a column stands as a bar: hollow for X, filled for O.");
        notes.AddRange(Engine.ReferenceLines.Notes(outside, unnamed, stated));
        notes.AddRange(EventMarks.Notes(definition.EventMarks, definition.Axis, beyond, afloat, events.Unnamed));
        notes.AddRange(PointLabelling.Notes(labelCounts, visible.Where(s => s.Kind == SeriesKind.AmountPerPeriod).ToList()));
        var plots = panels.Where(p => p.VolumeOf is null).ToList();
        var (colourKeys, sizeKeys) = plots.Count == 0 ? ([], []) : PointScales.Keys(visible,
            plotLeft + plotWidth + atRight + PointScales.Gap(metrics),
            plots[0].Plot.Y, plots[^1].Plot.Y + plots[^1].Plot.Height - plots[0].Plot.Y, metrics);
        if (coloursRepeat)
            notes.Add(Repeating);

        var scene = new ChartScene(panels.ToEquatableList(),
            xTicks.Ticks.Select(t => (t.Position, tickMap(t.Position), t.Label)).Where(t => double.IsFinite(t.Item2)).ToEquatableList(), from, to, notes.ToEquatableList(),
            positions.ToEquatableList())
        {
            XTitle = TitleOf(axis, inBoxes, merged.Select(m => (m.Value.Period, visible.First(s => s.Id == m.Key).MergeTo is not null))),
            Down = axis.Down,
            Rises = rises,
            Scatter = scatter,
            Marks = marks.ToEquatableList(),
            EdgeMarks = edgeMarks.ToEquatableList(),
            EventStrip = eventStrip,
            LogarithmicX = logX,
            ColourKeys = colourKeys.ToEquatableList(),
            SizeKeys = sizeKeys.ToEquatableList(),
            XAngle = xTicks.Angle,
            XGroups = xGroups,
            XInset = inset,
        };
        return (scene, Math.Max(end, lain is not null || named ? 0 : LastTicksRoom(scene, plotLeft, plotWidth, atRight, metrics)));
    }

    // How far past the last position of a chart a task goes that has no end yet, as a share of what there is (ADR-0962).
    private const double OpenShare = 0.04;

    private const string Repeating = "Colours repeat: there are more series than colours. The legend and the tooltip name each series.";

    // What no longer matches is said, not ignored (ADR-0272).
    private static IEnumerable<string> Unmatched(ChartDefinition definition, ChartView view) =>
        view.Hidden.Where(k => definition.Series.All(s => s.Id != k)).Order(StringComparer.Ordinal).Select(key => $"\"{key}\" is hidden, but no series has that key.");

    // A Stack of shares drawn round (ADR-0902): its legend, and a circle at each name of the axis in what is left of the chart.
    private static ChartScene RoundScene(ChartDefinition definition, RoundShape shape, ChartMetrics metrics, ChartView view, LegendPlacement placement)
    {
        var (looks, coloursRepeat) = Appearance.Of(definition, metrics.ColourSlots);
        var framed = Frame(definition, metrics, view, new AxisRoom(0, 0, 0), placement);
        var (axis, visible, from, to) = (framed.Axis, framed.Visible, framed.From, framed.To);
        var lh = metrics.LineHeight;
        var pad = metrics.Padding;
        var keys = LegendKeys(definition.Series);
        var panel = definition.Series.Count == 0 ? null : definition.Series[0].Panel;
        var items = panel is null ? [] : LegendItems(definition.Series, keys, panel);
        double EntryWidth(LegendItem item) => LegendItemWidth(item, metrics);
        var rows = placement.Position is LegendPosition.Top or LegendPosition.Bottom ? Rows(items, EntryWidth, framed.PlotWidth) : [];
        var band = rows.Count == 0 ? 0 : rows.Count * lh + pad / 2;
        var onTop = placement.Position == LegendPosition.Top;
        var plot = new Box(framed.PlotLeft, pad + (onTop ? band : 0), framed.PlotWidth, Math.Max(1, metrics.Height - 2 * pad - band));
        var notes = new List<string>(definition.Notes);
        notes.AddRange(Unmatched(definition, view));
        if (view.YScale == AxisScale.Logarithmic)
            notes.Add($"A {Engine.Round.Name(shape)} has no axis to be logarithmic.");

        var ids = visible.Select(s => s.Id).ToHashSet();
        var stack = Bars.StacksOf(visible, definition.Series).FirstOrDefault();
        var all = Bars.StacksOf(definition.Series, definition.Series).FirstOrDefault();
        var bars = Bars.Of(visible.Where(s => s.Kind == SeriesKind.Amount), stack is null ? [] : [stack]);
        var standing = stack is { OfLevels: true } ? StackedAreas.Of(stack) : null;
        StandingLevel? StandingOf(ChartSeries s) => standing?.Series.GetValueOrDefault(s.Id);
        var said = visible.ToDictionary(s => s.Id, s => PointLabelling.Of(s, definition.Axis, new SeriesDrawing([], []) { Bars = s.Kind == SeriesKind.Amount ? bars[s.Id] : [] }, true, StandingOf(s),
            true, stack?.Shares?.Wholes, from, to, _ => true).ToDictionary(l => l.From, l => l.Text));
        var totals = stack is null || definition.StackLabels is not { } totalLabels ? []
            : PointLabelling.Totals(stack, totalLabels, definition.Axis, s => StandingOf(s) is { } stands ? stands.Points.Select(p => (p.X, p.End)) : bars[s.Id].Select(b => (b.X, b.End)), true, from, to, _ => true)
                .ToDictionary(l => l.From, l => l.Text);
        var asked = all is null ? [] : CategorySlots(definition, axis, from, to).Positions.Select(x =>
        {
            var slices = Engine.Round.SlicesAt(all, x, ids);
            return new Engine.Round.AskedCircle(x, definition.Axis.Write(x),
                (slices ?? []).ConvertAll(s => new Engine.Round.AskedSlice(new PlacedSlice(s.Series.Id, looks[s.Series.Id], s.From, s.To, Forecasts.At(s.Series, x) is not null), s.Point, said[s.Series.Id].GetValueOrDefault(x))),
                slices is not null, totals.GetValueOrDefault(x));
        }).ToList();
        var (circles, labels, counts, thin, unnamed) = Engine.Round.Place(all?.Name ?? "", asked, shape, plot, lh, metrics.EffectiveTextWidth);
        if (all is not null && stack is not null)
        {
            notes.AddRange(ShareNotes(stack, all.Shares!, from, to));
            if (thin > 0)
                notes.Add($"{all.Name}: {(thin == 1 ? "1 slice is" : $"{Grouped(thin)} slices are")} too thin to see.");
        }
        if (circles.Count < asked.Count)
            notes.Add(asked.Count == 1 ? "The circle does not fit; widen the chart or make it taller." : $"The {Grouped(asked.Count)} circles do not fit; narrow the range or widen the chart.");
        if (unnamed > 0)
            notes.Add($"{Grouped(unnamed)} of {Grouped(asked.Count)} names do not fit over the circles; the tooltip says each.");
        int StyleOf(ChartSeries s) => Forecasts.LineStyle(s, definition.Series, looks);
        if (circles.Count > 0)
            notes.AddRange(Forecasts.Notes(visible, s => StyleOf(s), axis.Write, round: true));
        notes.AddRange(PointLabelling.Notes(visible.Where(s => counts.ContainsKey(s.Id)).Select(s => new PointLabelling.Count(s.Name, s, counts[s.Id].Asked, counts[s.Id].Left, false)).ToList(), []));
        if (coloursRepeat)
            notes.Add(Repeating);
        // A slice is filled as a bar is, whichever kind its series is of, and so is its key.
        var legend = PlaceLegend(items, rows, placement, metrics, plot, onTop ? pad : plot.Y + plot.Height + pad / 2, EntryWidth).Select(p => EntryAs(SeriesKind.Amount, p.Item.Series!, p.Box, definition, keys, looks, ids));
        var panels = panel is null ? EquatableList<PanelScene>.Empty
            : new[] { new PanelScene(panel, plot, null, null, null, visible.Select(s => new SeriesPiece(s.Id, s.Name, s.EffectiveKeys, looks[s.Id], s.Kind, s.Interpolated, EquatableList<EquatableList<DrawnPoint>>.Empty,
                EquatableList<DrawnMarker>.Empty, EquatableList<(double, double)>.Empty, EquatableList<PixelSummary>.Empty) { ForecastLineStyle = StyleOf(s) }).ToEquatableList(), legend.ToEquatableList()) { Labels = labels.ToEquatableList() } }.ToEquatableList();
        return new ChartScene(panels, EquatableList<(double, double, string?)>.Empty, from, to, notes.ToEquatableList(), circles.Select(c => (c.Position, c.X)).ToEquatableList())
        {
            Round = shape,
            Circles = circles.ToEquatableList(),
            XTitle = axis.Title,
        };
    }

    // A series' entry in the legend with the key of `kind`, of a chart with no Change, whose words would be entries of their own.
    private static LegendEntry EntryAs(SeriesKind kind, ChartSeries s, Box box, ChartDefinition definition, Dictionary<string, string> keys, IReadOnlyDictionary<string, SeriesLook> looks, HashSet<string> visible) =>
        new(keys[s.Id], LegendName(s), looks[s.Id], definition.Series.Where(o => keys[o.Id] == keys[s.Id]).All(o => !visible.Contains(o.Id)), box) { Kind = kind, ByColour = kind is SeriesKind.Profile or SeriesKind.Part && s.ColourBy is not null, Unjoined = kind == SeriesKind.Observation, Unmarked = definition.Series.Where(o => keys[o.Id] == keys[s.Id]).All(o => IsUnmarked(o, definition)) };

    // What a chart with no axis has beside its marks: the legend, a key for each column a colour is read from over every series' values, and the box left for it.
    private sealed record FramedPieces(List<ChartSeries> Visible, IReadOnlyDictionary<string, SeriesLook> Looks, bool ColoursRepeat, double From, double To, Box Box,
        Func<SeriesKind, EquatableList<LegendEntry>> LegendOf, EquatableList<ColourKey> ColourKeys, EquatableList<SizeKey> SizeKeys);

    // What the keys beside a chart with no axis are of, where that is not what its series take from columns, and whether it has a legend.
    private sealed record KeysAsked(IReadOnlyList<ChartSeries> Keyed, bool HasLegend);

    private static FramedPieces Pieces(ChartDefinition definition, ChartMetrics metrics, ChartView view, LegendPlacement legend, KeysAsked? asked = null)
    {
        var placement = asked is { HasLegend: false } ? new LegendPlacement() : legend;
        var (looks, coloursRepeat) = Appearance.Of(definition, metrics.ColourSlots);
        // What it is of is read together, so no range of it is shown, whatever the view asks.
        var framed = Frame(definition, metrics, new ChartView(view.Hidden), new AxisRoom(0, 0, 0), placement);
        var visible = framed.Visible;
        // A key for each column a colour is read from, over the values of every series, where a scatter has one for each series.
        var keyed = asked is not null ? asked.Keyed : visible.Select(s => Engine.Profiles.WholeColour(s, definition.Series) is { } whole ? s with { ColourBy = whole } : s).DistinctBy(s => (s.ColourBy?.Title, s.ColourBy?.Centre)).ToList();
        var plotWidth = Math.Max(1, framed.PlotWidth + PointScales.ColumnWidth(visible, metrics) - PointScales.ColumnWidth(keyed, metrics));
        var pad = metrics.Padding;
        var keys = LegendKeys(definition.Series);
        var items = asked is { HasLegend: false } ? [] : LegendItems(definition.Series, keys, definition.Series[0].Panel);
        double EntryWidth(LegendItem item) => LegendItemWidth(item, metrics);
        var rows = placement.Position is LegendPosition.Top or LegendPosition.Bottom ? Rows(items, EntryWidth, plotWidth) : [];
        var band = rows.Count == 0 ? 0 : rows.Count * metrics.LineHeight + pad / 2;
        var onTop = placement.Position == LegendPosition.Top;
        var box = new Box(framed.PlotLeft, pad + (onTop ? band : 0), plotWidth, Math.Max(1, metrics.Height - 2 * pad - band));
        var ids = visible.Select(s => s.Id).ToHashSet();
        var (colourKeys, sizeKeys) = PointScales.Keys(keyed, framed.PlotLeft + plotWidth + PointScales.Gap(metrics), box.Y, box.Height, metrics);
        return new FramedPieces(visible, looks, coloursRepeat, framed.From, framed.To, box,
            kind => PlaceLegend(items, rows, placement, metrics, box, onTop ? pad : box.Y + box.Height + pad / 2, EntryWidth).Select(p => EntryAs(kind, p.Item.Series!, p.Box, definition, keys, looks, ids)).ToEquatableList(),
            colourKeys.ToEquatableList(), sizeKeys.ToEquatableList());
    }

    // Parts within one another (ADR-0950): the legend, and in what is left of the chart a rectangle or a ring for each.
    private static ChartScene PartScene(ChartDefinition definition, PartDrawing drawing, ChartMetrics metrics, ChartView view, LegendPlacement placement)
    {
        var (visible, looks, coloursRepeat, from, to, box, legendOf, colourKeys, sizeKeys) = Pieces(definition, metrics, view, placement);
        var (parts, said) = PartLayout.Place(new(definition.Axis, drawing, definition.Series, visible, box, metrics));
        var notes = new List<string>(definition.Notes);
        notes.AddRange(Unmatched(definition, view));
        notes.AddRange(said);
        if (coloursRepeat)
            notes.Add(Repeating);
        var pieces = visible.Select(s => new SeriesPiece(s.Id, s.Name, s.EffectiveKeys, looks[s.Id], s.Kind, false, EquatableList<EquatableList<DrawnPoint>>.Empty, EquatableList<DrawnMarker>.Empty,
            EquatableList<(double, double)>.Empty, EquatableList<PixelSummary>.Empty) { ColourDiverging = s.ColourBy?.Centre is not null }).ToEquatableList();
        return new ChartScene(new[] { new PanelScene(definition.Series[0].Panel, box, null, null, null, pieces, legendOf(SeriesKind.Part)) }.ToEquatableList(),
            EquatableList<(double, double, string?)>.Empty, from, to, notes.ToEquatableList(), EquatableList<(double, double)>.Empty)
        {
            Parts = parts,
            ColourKeys = colourKeys,
            SizeKeys = sizeKeys,
        };
    }

    // Flows between Nodes: the legend, and in what is left of the chart the Nodes in their columns with a band for each flow (ADR-0951), or around a ring (ADR-0953).
    private static ChartScene FlowScene(ChartDefinition definition, FlowDrawing drawing, ChartMetrics metrics, ChartView view, LegendPlacement placement)
    {
        var (visible, looks, coloursRepeat, from, to, box, legendOf, _, _) = Pieces(definition, metrics, view, placement);
        var room = new FlowLayout.Room(definition.Axis, drawing, definition.Series, visible, box, metrics);
        var (flows, said) = drawing.As == FlowShape.Chord ? ChordLayout.Place(room) : FlowLayout.Place(room);
        var notes = new List<string>(definition.Notes);
        notes.AddRange(Unmatched(definition, view));
        notes.AddRange(said);
        if (coloursRepeat)
            notes.Add(Repeating);
        var pieces = visible.Select(s => new SeriesPiece(s.Id, s.Name, s.EffectiveKeys, looks[s.Id], s.Kind, false, EquatableList<EquatableList<DrawnPoint>>.Empty, EquatableList<DrawnMarker>.Empty,
            EquatableList<(double, double)>.Empty, EquatableList<PixelSummary>.Empty)).ToEquatableList();
        return new ChartScene(new[] { new PanelScene(definition.Series[0].Panel, box, null, null, null, pieces, legendOf(SeriesKind.Flow)) }.ToEquatableList(),
            EquatableList<(double, double, string?)>.Empty, from, to, notes.ToEquatableList(), EquatableList<(double, double)>.Empty)
        {
            Flows = flows,
        };
    }

    // Stages one after another (ADR-0952): the legend, and in what is left of the chart a lane for each series with a bar at each stage.
    private static ChartScene StageScene(ChartDefinition definition, StageDrawing drawing, ChartMetrics metrics, ChartView view, LegendPlacement placement)
    {
        var (visible, looks, coloursRepeat, from, to, box, legendOf, _, _) = Pieces(definition, metrics, view, placement);
        var (stages, said) = StageLayout.Place(new(definition.Axis, drawing, visible, box, metrics));
        var notes = new List<string>(definition.Notes);
        notes.AddRange(Unmatched(definition, view));
        notes.AddRange(said);
        if (coloursRepeat)
            notes.Add(Repeating);
        var pieces = visible.Select(s => new SeriesPiece(s.Id, s.Name, s.EffectiveKeys, looks[s.Id], s.Kind, false, EquatableList<EquatableList<DrawnPoint>>.Empty, EquatableList<DrawnMarker>.Empty,
            EquatableList<(double, double)>.Empty, EquatableList<PixelSummary>.Empty)).ToEquatableList();
        return new ChartScene(new[] { new PanelScene(definition.Series[0].Panel, box, null, null, null, pieces, legendOf(SeriesKind.Stage)) }.ToEquatableList(),
            EquatableList<(double, double, string?)>.Empty, from, to, notes.ToEquatableList(), EquatableList<(double, double)>.Empty)
        {
            Stages = stages,
        };
    }

    // A series read on dials (ADR-0959): the legend, and in what is left of the chart a dial for each name, or a ring of one.
    private static ChartScene GaugeScene(ChartDefinition definition, GaugeDrawing drawing, ChartMetrics metrics, ChartView view, LegendPlacement placement)
    {
        var (visible, looks, coloursRepeat, from, to, box, legendOf, _, _) = Pieces(definition, metrics, view, placement);
        var (gauge, said) = GaugeLayout.Place(new(definition.Axis, drawing, visible.FirstOrDefault(), definition.ReferenceLines, box, metrics));
        var notes = new List<string>(definition.Notes);
        notes.AddRange(Unmatched(definition, view));
        if (view.YScale == AxisScale.Logarithmic)
            notes.Add("A gauge has no axis to be logarithmic.");
        notes.AddRange(said);
        if (coloursRepeat)
            notes.Add(Repeating);
        var pieces = visible.Select(s => new SeriesPiece(s.Id, s.Name, s.EffectiveKeys, looks[s.Id], s.Kind, false, EquatableList<EquatableList<DrawnPoint>>.Empty, EquatableList<DrawnMarker>.Empty,
            EquatableList<(double, double)>.Empty, EquatableList<PixelSummary>.Empty)).ToEquatableList();
        return new ChartScene(new[] { new PanelScene(definition.Series[0].Panel, box, null, null, null, pieces, legendOf(SeriesKind.Amount)) }.ToEquatableList(),
            EquatableList<(double, double, string?)>.Empty, from, to, notes.ToEquatableList(), EquatableList<(double, double)>.Empty)
        {
            Gauge = gauge,
        };
    }

    // Names around a middle (ADR-0960): the legend, and in what is left of the chart the shapes of Levels, or the bars of Amounts.
    private static ChartScene PolarScene(ChartDefinition definition, PolarDrawing drawing, ChartMetrics metrics, ChartView view, LegendPlacement placement)
    {
        var (visible, looks, coloursRepeat, from, to, box, legendOf, _, _) = Pieces(definition, metrics, view, placement);
        var (polar, said) = PolarLayout.Place(new(definition.Axis, drawing, definition.Series, visible, definition.ReferenceLines, box, metrics));
        var notes = new List<string>(definition.Notes);
        notes.AddRange(Unmatched(definition, view));
        if (view.YScale == AxisScale.Logarithmic)
            notes.Add("The scale around a middle is not logarithmic.");
        notes.AddRange(said);
        if (coloursRepeat)
            notes.Add(Repeating);
        var pieces = visible.Select(s => new SeriesPiece(s.Id, s.Name, s.EffectiveKeys, looks[s.Id], s.Kind, false, EquatableList<EquatableList<DrawnPoint>>.Empty, EquatableList<DrawnMarker>.Empty,
            EquatableList<(double, double)>.Empty, EquatableList<PixelSummary>.Empty)).ToEquatableList();
        return new ChartScene(new[] { new PanelScene(definition.Series[0].Panel, box, null, null, null, pieces, legendOf(definition.Series[0].Kind)) }.ToEquatableList(),
            EquatableList<(double, double, string?)>.Empty, from, to, notes.ToEquatableList(), EquatableList<(double, double)>.Empty)
        {
            Polar = polar,
        };
    }

    // Names on a map (ADR-0961): the colour bar of its Level and the size key of its Amount, a legend where it has both, and in what is left of the chart the map.
    private static ChartScene MapScene(ChartDefinition definition, MapDrawing drawing, ChartMetrics metrics, ChartView view, LegendPlacement placement)
    {
        var series = definition.Series;
        var keyed = Frame(definition, metrics, new ChartView(view.Hidden), new AxisRoom(0, 0, 0), placement).Visible
            .Select(s => s.Kind == SeriesKind.Level ? s with { ColourBy = Maps.ColourOf(drawing, s) } : s with { SizeBy = new PointSize(s.Name, s.Points.Select(p => p.Y).ToList()) }).ToList();
        var (visible, looks, coloursRepeat, from, to, box, legendOf, colourKeys, sizeKeys) = Pieces(definition, metrics, view, placement, new(keyed, series.Count > 1));
        var (map, said) = MapLayout.Place(new(definition.Axis, drawing, series, visible, box, metrics));
        var notes = new List<string>(definition.Notes);
        notes.AddRange(Unmatched(definition, view));
        if (view.YScale == AxisScale.Logarithmic)
            notes.Add("A map has no axis to be logarithmic.");
        notes.AddRange(said);
        if (coloursRepeat)
            notes.Add(Repeating);
        var pieces = visible.Select(s => new SeriesPiece(s.Id, s.Name, s.EffectiveKeys, looks[s.Id], s.Kind, false, EquatableList<EquatableList<DrawnPoint>>.Empty, EquatableList<DrawnMarker>.Empty,
            EquatableList<(double, double)>.Empty, EquatableList<PixelSummary>.Empty) { ColourDiverging = map.Diverging }).ToEquatableList();
        // A square of its colours stands for the Level, as for Parts coloured from a column.
        var legend = legendOf(SeriesKind.Part).Select(e => series.Any(s => s.Id == e.Id && s.Kind == SeriesKind.Level) ? e with { ByColour = true } : e with { Kind = SeriesKind.Amount }).ToEquatableList();
        return new ChartScene(new[] { new PanelScene(series[0].Panel, box, null, null, null, pieces, legend) }.ToEquatableList(),
            EquatableList<(double, double, string?)>.Empty, from, to, notes.ToEquatableList(), EquatableList<(double, double)>.Empty)
        {
            Map = map,
            ColourKeys = colourKeys,
            SizeKeys = sizeKeys,
        };
    }

    // Nodes and the Edges between them (ADR-0954): the legend, the key of the dots' areas where a network's Nodes have values, and in what is left of the chart a tree or a network.
    private static ChartScene NodeScene(ChartDefinition definition, NodeDrawing drawing, ChartMetrics metrics, ChartView view, LegendPlacement placement)
    {
        var series = definition.Series;
        // One key for the values of every series, written as they are where they all are alike.
        var area = drawing.As == NodeShape.Network && Engine.Nodes.HasValues(series)
            ? series[0] with
            {
                SizeBy = new PointSize(drawing.Title, series.SelectMany(Engine.Nodes.Of).Select(n => n.Value).ToList()),
                FormatCode = TickWriting.SharedCode(series, series[0].Panel, series[0].Axis),
            } : null;
        var (visible, looks, coloursRepeat, from, to, box, legendOf, _, sizeKeys) = Pieces(definition, metrics, view, placement, area is null ? null : new([area], true));
        var room = new NodeLayout.Room(drawing, series, visible, Engine.Nodes.GraphOf(series, drawing), box, metrics);
        var (nodes, said) = drawing.As == NodeShape.Tree ? TreeLayout.Place(room) : NetworkLayout.Place(room);
        var notes = new List<string>(definition.Notes);
        notes.AddRange(Unmatched(definition, view));
        notes.AddRange(said);
        if (coloursRepeat)
            notes.Add(Repeating);
        var pieces = visible.Select(s => new SeriesPiece(s.Id, s.Name, s.EffectiveKeys, looks[s.Id], s.Kind, false, EquatableList<EquatableList<DrawnPoint>>.Empty, EquatableList<DrawnMarker>.Empty,
            EquatableList<(double, double)>.Empty, EquatableList<PixelSummary>.Empty)).ToEquatableList();
        return new ChartScene(new[] { new PanelScene(series[0].Panel, box, null, null, null, pieces, legendOf(SeriesKind.Node)) }.ToEquatableList(),
            EquatableList<(double, double, string?)>.Empty, from, to, notes.ToEquatableList(), EquatableList<(double, double)>.Empty)
        {
            Nodes = nodes,
            SizeKeys = sizeKeys,
        };
    }

    // Rows read on several columns (ADR-0949): the legend, and in what is left of the chart a scale for each column or a plot for every two.
    private static ChartScene ProfileScene(ChartDefinition definition, ProfileDrawing drawing, ChartMetrics metrics, ChartView view, LegendPlacement placement)
    {
        var (visible, looks, coloursRepeat, from, to, box, legendOf, colourKeys, sizeKeys) = Pieces(definition, metrics, view, placement);
        var lh = metrics.LineHeight;
        var panel = definition.Series[0].Panel;
        var (profiles, plots, unfit) = Engine.Profiles.Place(new(definition.Axis, drawing, definition.Series, visible, box, metrics));
        var matrix = drawing.As == ProfileShape.Matrix;
        var drawn = profiles.Placed.Count > 0;

        var pieces = plots.Select((plot, i) => visible.Select(s => new SeriesPiece(s.Id, s.Name, s.EffectiveKeys, looks[s.Id], s.Kind, false, EquatableList<EquatableList<DrawnPoint>>.Empty,
            matrix && drawn ? Merged(Engine.Profiles.Dots(profiles, i, plot, s, lh), metrics.DevicePixelRatio).ToEquatableList() : EquatableList<DrawnMarker>.Empty,
            EquatableList<(double, double)>.Empty, EquatableList<PixelSummary>.Empty) { ColourDiverging = s.ColourBy?.Centre is not null }).ToEquatableList()).ToList();
        var marks = matrix ? pieces.SelectMany((own, i) => own.SelectMany(p => p.Markers.Select(m => new ChartMark(p.Id, i, m.X, m.Y, m.Point, m.Count))))
            : profiles.Lines.Select(line => Engine.Profiles.StartOf(profiles, line) is var start ? new ChartMark(line.SeriesId, 0, start.X, start.Y, line.Point, line.Count) : default);

        var notes = new List<string>(definition.Notes);
        notes.AddRange(Unmatched(definition, view));
        notes.AddRange(unfit);
        if (drawn)
            notes.AddRange(Engine.Profiles.Notes(profiles, drawing, visible));
        if (view.Scale == AxisScale.Logarithmic || view.YScale == AxisScale.Logarithmic)
            notes.Add("Each column stays on a proportional scale of its own.");
        if (coloursRepeat)
            notes.Add(Repeating);
        var legend = legendOf(matrix ? SeriesKind.Observation : SeriesKind.Profile);
        // A plot of a matrix is known by its two columns, which are the axis' own names and none twice.
        string NameOf(int i) => drawn && matrix ? $"{profiles.Scales[profiles.Pairs[i].Up].Name} by {profiles.Scales[profiles.Pairs[i].Across].Name}" : panel;
        return new ChartScene(plots.Select((plot, i) => new PanelScene(NameOf(i), plot, null, null, null, pieces[i], i == 0 ? legend : EquatableList<LegendEntry>.Empty)).ToEquatableList(),
            EquatableList<(double, double, string?)>.Empty, from, to, notes.ToEquatableList(), EquatableList<(double, double)>.Empty)
        {
            Profiles = profiles,
            Scatter = true,
            Marks = marks.ToEquatableList(),
            ColourKeys = colourKeys,
            SizeKeys = sizeKeys,
            XTitle = definition.Axis.Title,
        };
    }

    // Tasks in rows down the page, over an axis of dates or numbers (ADR-0962): the legend, what happened above the plot, the rows' names beside it and the axis under it.
    private static ChartScene TaskScene(ChartDefinition definition, TaskDrawing drawing, ChartMetrics metrics, ChartView view, AxisStyle style, LegendPlacement placement)
    {
        var series = definition.Series;
        var (lh, pad) = (metrics.LineHeight, metrics.Padding);
        var (looks, coloursRepeat) = Appearance.Of(definition, metrics.ColourSlots);
        var plan = Engine.Tasks.PlanOf(series, drawing);

        // The names stand beside the plot as a heat map's do, none wider than its share of the chart.
        var widest = metrics.Width * WidestNames;
        var besides = TaskLayout.NamesBeside(plan, lh).Select(n => Math.Min(widest, n.Indent + metrics.EffectiveTextWidth(n.Name))).DefaultIfEmpty(0).Max();
        var (axis, visible, from, to, plotLeft, plotWidth, _, _) = Frame(definition, metrics, view with { Scale = null, YScale = null }, new AxisRoom(besides == 0 ? 0 : besides + lh / 2, 0, 0), placement);
        // A day is as wide as another, the first and the last whole; by the clock a diamond at either end is whole.
        var days = Engine.Tasks.CountsDays(axis);
        var hasMilestone = visible.Any(s => Engine.Tasks.Of(s).Any(t => t.Milestone));
        var inset = days ? to > from ? plotWidth / 2 / (to - from + 1) : 0 : hasMilestone ? Math.Min(lh * 0.75, plotWidth / 4) : 0;
        var slots = CategorySlots(definition, axis, from, to);
        var map = PositionMap(axis, slots, from, to, plotLeft, plotWidth, inset);
        Func<double, double> at = days ? x => plotLeft + (x - from + 0.5) / (to - from + 1) * plotWidth : map;

        var keys = LegendKeys(series);
        var items = series.Count == 1 ? [] : LegendItems(series, keys, series[0].Panel);
        double EntryWidth(LegendItem item) => LegendItemWidth(item, metrics);
        var rows = placement.Position is LegendPosition.Top or LegendPosition.Bottom ? Rows(items, EntryWidth, plotWidth) : [];
        var band = rows.Count == 0 ? 0 : rows.Count * lh + pad / 2;
        var (ticks, groups, under) = TicksUnder(axis, style, from, to, visible.SelectMany(Engine.Tasks.Held).ToHashSet(), slots, map, map, null, (plotLeft, plotWidth), metrics);
        // The tick of a month or a week stands where its first day begins, as the tasks of that day do, and one of every day in the middle of its own.
        var ticked = ticks.Ticks.Select(t => t.Position).ToList();
        var begins = days && to > from && ticked.Zip(ticked.Skip(1)).All(pair => pair.Second - pair.First > 1);
        Func<double, double> tickAt = begins ? x => at(x - 0.5) : map;

        var beyond = new List<int>();
        var shown = new List<ShownEvent>();
        for (var e = 0; e < (visible.Count == 0 ? 0 : definition.EventMarks.Count); e++)
        {
            var stands = axis.StandsAt(definition.EventMarks[e].At);
            if (stands >= from && stands <= to) shown.Add(new ShownEvent(e, map(stands)));
            else beyond.Add(e);
        }
        var events = EventMarks.Lay(shown.OrderBy(e => e.X).ToList(), definition.EventMarks, plotLeft, plotWidth, lh, metrics.EffectiveTextWidth, metrics.Height);

        var (onTop, onBottom) = (placement.Position == LegendPosition.Top, placement.Position == LegendPosition.Bottom);
        var top = pad + (onTop ? band : 0) + EventMarks.StripHeight(events.Rows, lh);
        var plot = new Box(plotLeft, top, plotWidth, Math.Max(1, metrics.Height - pad - under - (onBottom ? band : 0) - top));
        var strip = events.Rows == 0 ? null : EventMarks.Place(events, definition.EventMarks, plotLeft, plotWidth, plot.Y, lh);
        var grid = ticked.Select(days ? x => at(x - 0.5) : map).Distinct().Where(x => x > plot.X && x < plot.X + plot.Width).ToEquatableList();
        var (tasks, said) = TaskLayout.Place(new(axis, plan, visible, plot, (plotLeft - besides - lh / 2, widest), from, to, at, grid, metrics));

        var notes = new List<string>(definition.Notes);
        notes.AddRange(Unmatched(definition, view));
        if (view.Scale is AxisScale.Categories or AxisScale.Logarithmic)
            notes.Add("The axis across stays proportional: a task is as long as it takes.");
        if (view.YScale == AxisScale.Logarithmic)
            notes.Add("The rows of a chart of tasks are on no axis to be logarithmic.");
        notes.AddRange(said);
        notes.AddRange(EventMarks.Notes(definition.EventMarks, definition.Axis, beyond, [], events.Unnamed));
        if (coloursRepeat)
            notes.Add(Repeating);
        var ids = visible.Select(s => s.Id).ToHashSet();
        var legend = PlaceLegend(items, rows, placement, metrics, plot, onTop ? pad : plot.Y + plot.Height + under + pad / 2, EntryWidth)
            .Select(p => EntryAs(SeriesKind.Task, p.Item.Series!, p.Box, definition, keys, looks, ids)).ToEquatableList();
        var pieces = visible.Select(s => new SeriesPiece(s.Id, s.Name, s.EffectiveKeys, looks[s.Id], s.Kind, false, EquatableList<EquatableList<DrawnPoint>>.Empty, EquatableList<DrawnMarker>.Empty,
            EquatableList<(double, double)>.Empty, EquatableList<PixelSummary>.Empty)).ToEquatableList();
        var panel = new PanelScene(series[0].Panel, plot, null, null, null, pieces, legend)
        {
            // One that has no name draws no line, so the lines are as few as the names (ADR-0815).
            EventStems = strip is null ? EquatableList<EventStem>.Empty : strip.Marks.Where(m => m.Label is not null).Select(m => new EventStem(m.X, m.Y, plot.Y + plot.Height, m.Tone)).ToEquatableList(),
        };
        return new ChartScene(new[] { panel }.ToEquatableList(), ticks.Ticks.Select(t => (t.Position, tickAt(t.Position), t.Label)).ToEquatableList(), from, to, notes.ToEquatableList(),
            EquatableList<(double, double)>.Empty)
        {
            Tasks = tasks,
            EventStrip = strip,
            XTitle = axis.Title,
            XAngle = ticks.Angle,
            XGroups = groups,
            XInset = inset,
        };
    }

    // A chart whose series are rows of colours (ADR-0906): their names at its left, the colour bar at its right, and the positions' axis under them.
    private static ChartScene HeatScene(ChartDefinition definition, HeatMap heat, ChartMetrics metrics, ChartView view, AxisStyle style)
    {
        var (looks, _) = Appearance.Of(definition, metrics.ColourSlots);
        var lh = metrics.LineHeight;
        var pad = metrics.Padding;
        Func<string, double> textWidth = metrics.EffectiveTextWidth;
        var dpr = metrics.DevicePixelRatio;
        var notes = new List<string>(definition.Notes);
        notes.AddRange(Unmatched(definition, view));
        var names = VisibleOf(definition, view).ConvertAll(s => TickLayout.Cut(s.Name, metrics.Width * WidestNames, textWidth));
        var scale = HeatMaps.ScaleOf(heat, definition.Series);
        var code = definition.Series.Count == 0 ? null : TickWriting.SharedCode(definition.Series, definition.Series[0].Panel, AxisSide.Left);
        EquatableList<KeyTick> KeyTicks(Box box) => scale.Run is { } run ? HeatMaps.Ticks(run, heat.Centre, box, lh, code) : EquatableList<KeyTick>.Empty;
        // What the bar's labels take is known before the bar stands.
        var keyWidth = scale.Run is null ? 0
            : PointScales.BarWidth + lh / 3 + KeyTicks(new Box(0, 0, PointScales.BarWidth, metrics.Height)).Select(t => textWidth(t.Label)).DefaultIfEmpty(0).Max();
        var (axis, visible, from, to, plotLeft, plotWidth, _, _) = Frame(definition, metrics, view,
            new AxisRoom(names.Select(textWidth).DefaultIfEmpty(0).Max() + (names.Count == 0 ? 0 : lh / 2), 0, keyWidth == 0 ? 0 : keyWidth + lh), null);
        if (view.Scale == AxisScale.Logarithmic)
            notes.Add("The axis across stays proportional: each column of a heat map is a step of its own units.");
        if (view.YScale == AxisScale.Logarithmic)
            notes.Add("A heat map has no vertical axis to be logarithmic.");

        var categories = axis.EffectiveScale == AxisScale.Categories;
        var slots = CategorySlots(definition, axis, from, to);
        var step = HeatMaps.StepOf(definition.Series);
        // Half a step is kept at each end, where the first and the last column reach past their positions; a bin's edges are the range's own.
        var inset = categories || axis.BinWidth is not null || step is not { } apart || to == from ? 0 : plotWidth * apart / 2 / (to - from + apart);
        var map = PositionMap(axis, slots, from, to, plotLeft, plotWidth, inset);
        var points = visible.SelectMany(s => s.Points.Select(p => p.X)).ToHashSet();
        var shown = (categories ? slots.Positions.AsEnumerable() : points.Where(x => x >= from && x <= to).Order()).ToArray();
        if (visible.Count > 0 && shown.Length == 0)
            notes.Add($"No series has a point between {axis.WritePoint(from)} and {axis.WritePoint(to)}.");
        // A date's tick stands at the first column of its step, and never between two, and a number's names a column where it is as wide as a line of text.
        var sessions = categories || axis.Values != AxisValues.Dates ? SessionsOf(axis, slots, from) : new Sessions(shown, points.Where(x => x < from).Select(x => (double?)x).Max());
        var sessionAt = AtSession(sessions);
        var wide = step is { } width && plotWidth * width / (to - from + width) >= lh;
        var named = axis.Values == AxisValues.Numbers && !categories && axis.BinWidth is null && axis.Named.Count == 0 && style.Placement == TickPlacement.Auto && wide;
        var (ticks, groups, band) = TicksUnder(axis, named ? style with { Placement = TickPlacement.EveryPoint } : style, from, to, points, slots, map, x => map(sessionAt(x)), sessions,
            (plotLeft, plotWidth), metrics);
        var unwritten = ticks.Ticks.Count + groups.Count - ticks.Labelled - groups.Count(g => g.Label is not null);
        if (axis.Values == AxisValues.Labels && unwritten > 0)
            notes.Add($"{Grouped(unwritten)} of {Grouped(ticks.Ticks.Count + groups.Count)} names do not fit under the plot; the tooltip says each.");

        var title = scale.Run is null || string.IsNullOrWhiteSpace(heat.Title) ? null : TickLayout.Cut(heat.Title, metrics.Width - 2 * pad, textWidth);
        var top = pad + (title is null ? 0 : lh * 1.5);
        var plot = new Box(plotLeft, top, plotWidth, Math.Max(1, metrics.Height - pad - band - top));
        var tops = HeatMaps.Rows(visible.Count, plot, dpr);
        var columns = tops is null ? [] : HeatMaps.Columns(new HeatMaps.Span(shown, categories, axis.BinWidth, step, map, plot, dpr));
        var parted = tops is not null && HeatMaps.Parted(tops, columns);
        if (tops is null)
            notes.Add($"The {Grouped(visible.Count)} rows do not fit; hide some or make the chart taller.");
        var written = tops is null ? null
            : TickLayout.Fit(names.Select((name, i) => ((double)i, name)).ToList(), 0, i => (tops[(int)i].Top + tops[(int)i].Bottom) / 2, _ => lh, lh, 0);
        if (written is not null && written.Labelled < names.Count)
            notes.Add($"{Grouped(names.Count - written.Labelled)} of {Grouped(names.Count)} names do not fit beside the plot; the tooltip says each.");
        var rows = tops is null ? [] : visible.Select((s, i) => new HeatRow(s.Id, written!.Ticks[i].Label, tops[i].Top, tops[i].Bottom - tops[i].Top)).ToList();
        var (asked, left) = (0, 0);
        var bars = Bars.Of(visible.Where(s => s.Kind == SeriesKind.Amount), []);
        var cells = rows.SelectMany((row, i) =>
        {
            var s = visible[i];
            var drawn = new SeriesDrawing([], []) { Bars = s.Kind == SeriesKind.Amount ? bars[s.Id] : [] };
            var texts = PointLabelling.Of(s, definition.Axis, drawn, false, null, true, null, from, to, _ => true).ToDictionary(l => l.Point, l => l.Text);
            asked += texts.Count;
            left += texts.Count;
            return HeatMaps.Cells(s, columns, scale).Select((cell, c) =>
            {
                if (cell.Count > 1 || !texts.TryGetValue(cell.Point, out var text) || row.Height < PointLabelling.LabelHeight(lh) || columns[c].Width < textWidth(text) + lh / 3)
                    return cell;
                left--;
                return cell with { Label = text };
            });
        }).ToEquatableList();
        if (left > 0)
            notes.Add($"{Grouped(left)} of {Grouped(asked)} values do not fit in their cells; the tooltip says each.");
        var empty = cells.Count(c => c.Band is null);
        if (empty > 0)
            notes.Add($"{(empty == 1 ? "1 cell has" : $"{Grouped(empty)} cells have")} no value{(parted ? ", crossed by a thin line" : " and no colour")}.");
        if (columns.Exists(c => c.From != c.To))
            notes.Add($"The columns are narrower than a pixel: of the values that share one, the {(heat.Centre is { } centre ? $"farthest from {TickWriting.Within(centre, 0, code)}" : "highest")} is shown.");

        var right = metrics.Width - pad;
        var keyX = right - keyWidth;
        var over = title is not null && textWidth(title) > keyWidth;
        var bar = new Box(keyX, top, PointScales.BarWidth, Math.Min(10 * lh, plot.Height));
        var panels = definition.Series.Take(1).Select(s => new PanelScene(s.Panel, plot, null, null, null, visible.Select(v => new SeriesPiece(v.Id, v.Name, v.EffectiveKeys, looks[v.Id], v.Kind, v.Interpolated,
            EquatableList<EquatableList<DrawnPoint>>.Empty, EquatableList<DrawnMarker>.Empty, EquatableList<(double, double)>.Empty, EquatableList<PixelSummary>.Empty)).ToEquatableList(), EquatableList<LegendEntry>.Empty));
        return new ChartScene(panels.ToEquatableList(), ticks.Ticks.Select(t => (t.Position, map(sessionAt(t.Position)), t.Label)).Where(t => double.IsFinite(t.Item2)).ToEquatableList(), from, to,
            notes.ToEquatableList(), columns.Select(c => (c.From, c.X + c.Width / 2)).ToEquatableList())
        {
            HeatMap = new PlacedHeatMap(rows.ToEquatableList(), columns.ToEquatableList(), cells, heat.Centre is not null, parted, scale.Run is not { } run ? null
                : new HeatKey(title, over ? right : keyX, over ? HeatTitleAnchor.End : HeatTitleAnchor.Start, run.From, run.To, KeyTicks(bar), bar)),
            XTitle = axis.Title,
            XAngle = ticks.Angle,
            XGroups = groups,
            XInset = inset,
        };
    }

    // The room at the plot's right that keeps the last tick's label in the chart (ADR-0816): what stands there now, and as much more as a plot
    // narrower by it draws the label back. A label at an angle ends at its tick.
    private static double LastTicksRoom(ChartScene scene, double plotLeft, double plotWidth, double now, ChartMetrics m)
    {
        if (scene.XAngle != 0 || scene.XTicks.LastOrDefault(t => t.Label is not null) is not { Label: { } label } last) return 0;
        var over = last.X + m.EffectiveTextWidth(label) / 2 - m.Width;
        return over <= 0 ? 0 : now + over * plotWidth / (last.X - plotLeft);
    }

    // A value named in a sentence of its own, to three digits, or to four decimals where that is more (ADR-0810).
    private static string Alone(double value) => TickWriting.Within(value, Math.Abs(value));

    private static string NotLogarithmic(ChartSeries? s, string which, bool notNumbers) =>
        notNumbers ? $"The axis {which} stays proportional: only numbers can be placed on a logarithmic axis."
        : $"The axis {which} stays proportional: '{s?.Name}' has a value at or below zero, which a logarithmic axis cannot place.";

    // A vertical log axis is refused, by name, by a series with a value at or below zero, or one that
    // always reaches zero (ADR-0290). A value is never dropped to make the axis fit.
    private static string? LogarithmicRefusal(IEnumerable<ChartSeries> members, List<ChartSeries> visible, ChartAxis axis, double from, double to, int devicePixels)
    {
        var upright = ValuesAxis(axis.Down);
        foreach (var s in members)
        {
            if (s.Kind == SeriesKind.AmountPerPeriod)
                return $"{upright} stays proportional: '{s.Name}' is an Amount per period, which is drawn from zero.";
            if (s.Kind == SeriesKind.Amount)
                return $"{upright} stays proportional: '{s.Name}' is an Amount, which is drawn from zero.";
            if (StackedAreas.Is(s))
                return $"{upright} stays proportional: '{s.Name}' stands in the stack '{s.Stack}', which is drawn from zero.";
            if (s.Kind == SeriesKind.Change)
                return $"{upright} stays proportional: '{s.Name}' is a Change, whose bars' lengths add up.";
            if (s.Distribution?.Boxes.Any(b => b.Outline.Count > 0) == true)
                return $"{upright} stays proportional: '{s.Name}' has outlines, whose widths are densities a unit of the axis, and a logarithmic axis has no one unit.";
            if (Distributions.Of(s).Find(b => !(b.Reach.Low > 0)) is { } reaching)
                return $"{upright} stays proportional: '{s.Name}' reaches {s.Write(reaching.Reach.Low)} at {axis.Write(reaching.X)}, which a logarithmic axis cannot place.";
            if (Spans.Of(s).Find(b => !(b.Reach.Low > 0)) is { } spanning)
                return $"{upright} stays proportional: '{s.Name}' reaches {s.Write(spanning.Reach.Low)} at {axis.Write(spanning.X)}, which a logarithmic axis cannot place.";
            // A function is judged by the samples it would be drawn from, such as a fitted line that
            // crosses zero inside its range.
            var low = s.Sampler is null ? [] : SeriesDrawing.Of(s, axis, from, to, devicePixels, Quotes(s, visible)).Lines.SelectMany(l => l).Where(p => !(p.Y > 0)).Take(1).ToList();
            if (low is [var sample])
                return $"{upright} stays proportional: '{s.Name}' reaches {Alone(sample.Y)} at {axis.Write(sample.X)}, which a logarithmic axis cannot place.";
            var point = s.Sampler is null ? s.Points.FirstOrDefault(p => p.Y is { } v && !(v.ToDouble() > 0)) : default;
            if (s.Sampler is null && point.Y is { } value)
                return $"{upright} stays proportional: '{s.Name}' has {s.Write(value)} at {axis.Write(point.X)}, which a logarithmic axis cannot place.";
            if (LowBound(s.Interval) is { } low0)
                return $"{upright} stays proportional: '{s.Name}' has a bound of {Alone(low0.Bound)} in its {s.Interval!.Meaning} at {axis.Write(low0.X)}, which a logarithmic axis cannot place.";
        }
        return null;
    }

    /// <summary>
    /// What both the scene and the CSV read: the axis as the viewer switched it, the visible series,
    /// the range shown, and the plot's span in pixels and in device pixels.
    /// </summary>
    internal static (ChartAxis Axis, List<ChartSeries> Visible, double From, double To, double PlotLeft, double PlotWidth, int DevicePixels, (double Left, double Right) Column) Frame(
        ChartDefinition definition, ChartMetrics metrics, ChartView view, LegendPlacement? legend = null) =>
        Frame(definition, metrics, view, UsualRoom(metrics), legend);

    private static (ChartAxis Axis, List<ChartSeries> Visible, double From, double To, double PlotLeft, double PlotWidth, int DevicePixels, (double Left, double Right) Column) Frame(
        ChartDefinition definition, ChartMetrics metrics, ChartView view, AxisRoom room, LegendPlacement? legend)
    {
        var axis = AxisOf(definition, view);
        var keys = LegendKeys(definition.Series);
        var visible = VisibleOf(definition, view);
        var (from, to) = Domain(axis, visible, view);
        var pad = metrics.Padding;
        var column = legend?.Position is LegendPosition.Left or LegendPosition.Right && definition.Series.Count > 0
            ? definition.Series.Select(s => s.Panel).Distinct().SelectMany(panel => LegendItems(definition.Series, keys, panel)).Max(item => LegendItemWidth(item, metrics))
            : 0;
        var plotLeft = pad + (legend?.Position == LegendPosition.Left ? column : 0) + room.Left;
        var plotRight = metrics.Width - pad - (legend?.Position == LegendPosition.Right ? column : 0)
            - RightRoom(visible, room)
            - PointScales.ColumnWidth(visible, metrics);
        var plotWidth = Math.Max(1, plotRight - plotLeft);
        return (axis, visible, from, to, plotLeft, plotWidth, (int)Math.Ceiling(plotWidth * metrics.DevicePixelRatio),
            (legend?.Position == LegendPosition.Left ? column : 0, legend?.Position == LegendPosition.Right ? column : 0));
    }

    private static List<ChartSeries> VisibleOf(ChartDefinition definition, ChartView view)
    {
        var keys = LegendKeys(definition.Series);
        return definition.Series.Where(s => !view.Hidden.Contains(s.Id) && !view.Hidden.Contains(keys[s.Id])).ToList();
    }

    // The axis as the viewer switched it (ADR-0251). A Number or Date axis drawn as categories with
    // no named positions takes each position a series has, written as the axis writes it.
    private static ChartAxis AxisOf(ChartDefinition d, ChartView view)
    {
        var axis = d.Axis;
        // A packed axis is the candles' positions as categories (ADR-0301); boxes stand on no other (ADR-0943).
        if (axis.Packed && (view.Scale != AxisScale.Proportional || d.Series.Any(s => s.InBoxes is not null)))
            return axis with
            {
                Scale = AxisScale.Categories,
                Named = PackedSessions(d).Order()
                    .Select(x => (x, axis.Write(x))).ToArray(),
            };
        if (axis.Packed) axis = axis with { Packed = false };
        if (view.Scale is not { } scale || scale == axis.EffectiveScale || axis.Values == AxisValues.Labels)
            return axis;
        if (scale == AxisScale.Categories && d.Series.Any(s => s.Sampler is not null || s.Kind == SeriesKind.Observation))
            return axis;
        if (scale == AxisScale.Logarithmic && (axis.Values != AxisValues.Numbers || d.HeatMap is not null || axis.BinWidth is not null
                || d.Series.Any(s => s.Points.Any(p => !(p.X > 0)) || s.Sampler is { From: <= 0 } || LowBound(s.XInterval) is not null)))
            return axis;
        if (scale == AxisScale.Categories && axis.Named.Count == 0)
            axis = axis with
            {
                Named = d.Series.SelectMany(s => s.Points.Select(p => p.X)).Distinct().Order()
                    .Select(x => (x, axis.Write(x))).ToArray(),
            };
        return axis with { Scale = scale };
    }

    // The positions the pointer can be over: each point a visible series has in range, every slot of
    // a category axis, and for a sampled series one position per CSS pixel, which is as finely as
    // the pointer can tell them apart. On an axis divided into bins they are the bins, those of the series the viewer hid where
    // none is left, and a curve over them is read at each one's middle (ADR-0903).
    private static List<(double Position, double X)> PositionsOf(List<ChartSeries> visible, double from, double to, double plotWidth, Func<double, double> map, IEnumerable<double>? categories,
        IReadOnlyList<ChartSeries>? binned)
    {
        HashSet<double> Held(IEnumerable<ChartSeries> series) => series.SelectMany(s => s.Points.Select(p => p.X)).Where(x => x >= from && x <= to).ToHashSet();
        var seen = Held(visible);
        var xs = categories is not null ? categories.ToHashSet() : seen.Count == 0 && binned is not null ? Held(binned) : seen;
        if (categories is null && binned is null)
            foreach (var f in visible.Select(s => s.Sampler).OfType<SeriesSampler>())
            {
                var n = Math.Max(1, (int)Math.Ceiling(plotWidth));
                for (var c = 0; c <= n; c++)
                {
                    var x = to == from ? from : from + (to - from) * c / n;
                    if (x >= f.From && x <= f.To) xs.Add(x);
                }
            }
        return xs.Select(x => (x, map(x))).OrderBy(p => p.Item2).ThenBy(p => p.x).ToList();
    }

    // What a panel's legend holds: an entry for a series, or, with a role, a word of the key of its Changes' bars, whose
    // series is the panel's only Change (ADR-0751).
    private readonly record struct LegendItem(BarRole? Role, string Name, ChartSeries? Series);

    private static List<LegendItem> LegendItems(IReadOnlyList<ChartSeries> all, Dictionary<string, string> keys, string panel)
    {
        var series = LegendSeries(all, keys, panel);
        var items = series.Select(s => new LegendItem(null, LegendName(s), s)).ToList();
        var changes = series.Where(s => s.Kind == SeriesKind.Change).ToList();
        if (changes.Count == 0) return items;
        var only = changes.Count == 1 ? changes[0] : null;
        items.Add(new LegendItem(BarRole.Rise, "Increase", only));
        items.Add(new LegendItem(BarRole.Fall, "Decrease", only));
        // A walk that is handed no total and asks for none has no solid bar for the word to explain.
        if (changes.Any(s => s.Points.Any(p => p.Part != WalkPart.Change))) items.Add(new LegendItem(BarRole.Total, "Total", only));
        return items;
    }

    private static double LegendItemWidth(LegendItem item, ChartMetrics m) => m.LineHeight * 1.5 + m.Padding / 2 + m.EffectiveTextWidth(item.Name) + m.Padding;

    // Top and bottom legends wrap their entries into rows the plot's width.
    private static List<List<LegendItem>> Rows(List<LegendItem> items, Func<LegendItem, double> width, double plotWidth)
    {
        var rows = new List<List<LegendItem>>();
        var used = 0d;
        foreach (var item in items)
        {
            var w = width(item);
            if (rows.Count == 0 || used + w > plotWidth && rows[^1].Count > 0)
            {
                rows.Add([]);
                used = 0;
            }
            rows[^1].Add(item);
            used += w;
        }
        return rows;
    }

    private static List<(LegendItem Item, Box Box)> PlaceLegend(List<LegendItem> items, List<List<LegendItem>> rows, LegendPlacement legend, ChartMetrics metrics,
        Box plot, double legendY, Func<LegendItem, double> width, (int Above, int All)? shared = null)
    {
        var lh = metrics.LineHeight;
        var pad = metrics.Padding;
        var placed = new List<(LegendItem Item, Box Box)>();
        void Place(LegendItem item, double x, double y) => placed.Add((item, new Box(x, y, width(item), lh)));
        double Offset(double space, double used) => legend.Align switch
        {
            LegendAlign.Centre => (space - used) / 2,
            LegendAlign.End => space - used,
            _ => 0,
        };
        switch (legend.Position)
        {
            case LegendPosition.Top or LegendPosition.Bottom:
                for (var r = 0; r < rows.Count; r++)
                {
                    var x = plot.X + Math.Max(0, Offset(plot.Width, rows[r].Sum(width)));
                    foreach (var item in rows[r])
                    {
                        Place(item, x, legendY + r * lh);
                        x += width(item);
                    }
                }
                break;
            case LegendPosition.Left or LegendPosition.Right:
                var column = items.Count == 0 ? 0 : items.Max(width);
                var x0 = legend.Position == LegendPosition.Left ? pad : metrics.Width - pad - column;
                var (above, all) = shared ?? (0, items.Count);
                var y = plot.Y + Math.Max(0, Offset(plot.Height, all * lh)) + above * lh;
                foreach (var item in items)
                {
                    Place(item, x0, y);
                    y += lh;
                }
                break;
        }
        return placed;
    }

    /// <summary>The quotes an Interpolated series is paired with.</summary>
    internal static IReadOnlyCollection<double> QuotesOf(ChartSeries s, List<ChartSeries> visible) => Quotes(s, visible);

    // The width beside the plots each side's vertical axes write their labels in (ADR-0810), and the last values' labels at the right (ADR-0813).
    private readonly record struct AxisRoom(double Left, double Right, double End);

    // What stands at the plots' right: a right axis' labels, or the last values', whichever is wider.
    private static double RightRoom(List<ChartSeries> visible, AxisRoom room) => Math.Max(visible.Any(s => s.Axis == AxisSide.Right) ? room.Right : 0, room.End);

    // The least an axis is given, so a chart whose labels are short keeps its plot where it was.
    private static AxisRoom UsualRoom(ChartMetrics m)
    {
        var width = m.EffectiveTextWidth("-0,000.00") + m.Padding;
        return new(width, width, 0);
    }

    // The categories in range, each with its place: evenly spaced, in order, a run of bricks taking one for each (ADR-0943).
    private static Slots CategorySlots(ChartDefinition definition, ChartAxis axis, double from, double to) =>
        new([.. (axis.Values == AxisValues.Labels ? Enumerable.Range(0, axis.Labels.Count).Select(i => (double)i) : axis.Named.Select(n => n.Position))
            .Where(x => x >= from && x <= to).Order()], axis.Packed ? Boxes.PlacesTaken(definition.Series) : _ => 1);

    private static (double From, double To) Domain(ChartAxis axis, List<ChartSeries> visible, ChartView view)
    {
        if (axis.EffectiveScale == AxisScale.Categories)
        {
            // Positions stay in their own units; only the map spaces them evenly.
            var (first, last) = axis.Values == AxisValues.Labels ? (0d, Math.Max(0, axis.Labels.Count - 1))
                : axis.Named.Count == 0 ? (0d, 0d) : (axis.Named.Min(n => n.Position), axis.Named.Max(n => n.Position));
            return (view.From ?? first, view.To ?? last);
        }
        var xs = visible.SelectMany(s => Engine.Tasks.Held(s).Concat(s.Sampler is { } f ? [f.From, f.To] : []).Concat(BoundValues(s.XInterval))).ToList();
        var lo = xs.Count > 0 ? xs.Min() : axis.EffectiveScale == AxisScale.Logarithmic ? 1 : 0;
        var hi = xs.Count > 0 ? xs.Max() : axis.EffectiveScale == AxisScale.Logarithmic ? 10 : 1;
        // A scatter's marks are not drawn on the plot's edge: its bounds are rounded out, to whole
        // decades on a logarithmic axis (ADR-0290).
        if (visible.Any(s => s.Kind == SeriesKind.Observation) && axis.Values == AxisValues.Numbers)
        {
            var nice = TickLayout.Nice(lo, hi, 6);
            (lo, hi) = axis.EffectiveScale == AxisScale.Logarithmic ? TickLayout.Decades(lo, hi) : (nice.Min, nice.Max);
        }
        // A task without an end goes on past the last there is, so that it is seen to (ADR-0962).
        if (visible.Any(s => s.Tasks?.Any(Engine.Tasks.IsRunning) == true))
        {
            var further = hi == lo ? 1 : (hi - lo) * OpenShare;
            hi += Engine.Tasks.CountsDays(axis) ? Math.Ceiling(further) : further;
        }
        var (from, to) = (view.From ?? lo, view.To ?? hi);
        if (axis.BinWidth is not { } width) return (from, to);
        // Every bin whose middle is in the range, whole, whatever a curve over the bars reaches to (ADR-0903).
        var middles = visible.SelectMany(s => s.Points.Select(p => p.X)).Where(x => x >= from && x <= to).ToList();
        return middles.Count == 0 ? (from, to) : (Bins.Edges(middles.Min(), width).From, Bins.Edges(middles.Max(), width).To);
    }

    // The key each series' legend entry hides it by, by its identity (ADR-0257): the quotes and the
    // Interpolated curves of one panel sharing a colour key are one entry, keyed by the quotes' identity,
    // so no key can name another series; any other series is its own. Two quote series of one colour key
    // are not guessed between: each keeps its entry, as its curves do (spine rule 1).
    internal static Dictionary<string, string> LegendKeys(IReadOnlyList<ChartSeries> all)
    {
        var keys = all.ToDictionary(s => s.Id, s => s.Id);
        foreach (var shared in all.GroupBy(s => (s.Panel, s.EffectiveKeys.Colour)))
            if (shared.Any(s => s.Interpolated) && shared.Where(s => !s.Interpolated).ToList() is [var quotes])
                foreach (var s in shared)
                    keys[s.Id] = quotes.Id;
        return keys;
    }

    /// <summary>
    /// The identities of the series the legend entry keyed <paramref name="key"/> stands for (ADR-0257):
    /// the quotes and their Interpolated curves for a pair's entry, otherwise the series itself. Showing
    /// the entry again shows each of them, however one came to be hidden.
    /// </summary>
    public static IReadOnlyList<string> LegendMembers(ChartDefinition definition, string key)
    {
        ArgumentNullException.ThrowIfNull(definition);
        var keys = LegendKeys(definition.Series);
        return definition.Series.Where(s => keys[s.Id] == key).Select(s => s.Id).ToList();
    }

    // The series a panel's legend has an entry for: one per legend key, the quotes standing for a pair.
    private static List<ChartSeries> LegendSeries(IReadOnlyList<ChartSeries> all, Dictionary<string, string> keys, string panel) =>
        all.Where(s => s.Panel == panel)
            .GroupBy(s => keys[s.Id])
            .Select(g => g.First(s => s.Id == g.Key))
            .ToList();

    // The quotes an Interpolated series is paired with: the positions of the series that share its colour key.
    private static IReadOnlyCollection<double> Quotes(ChartSeries s, List<ChartSeries> visible) =>
        s.Sampler is null ? [] : visible.Where(o => o.Id != s.Id && !o.Interpolated && o.EffectiveKeys.Colour == s.EffectiveKeys.Colour)
            .SelectMany(o => o.Points.Select(p => p.X)).ToList();

    // The map of the positions' axis, from start and length pixels long: proportional or logarithmic, or categories evenly
    // spaced and centred in their slots.
    private static Func<double, double> PositionMap(ChartAxis axis, Slots slots, double from, double to, double start, double length, double inset)
    {
        var span = length - 2 * inset;
        return axis.EffectiveScale switch
        {
            AxisScale.Categories => x => slots.RoomOf(x) is var (a, b) ? start + (a + b) / 2.0 * length / Math.Max(1, slots.Places) : double.NaN,
            AxisScale.Logarithmic => x => start + inset + (to == from ? 0.5 : Math.Log(x / from) / Math.Log(to / from)) * span,
            _ => x => start + inset + (to == from ? 0.5 : (x - from) / (to - from)) * span,
        };
    }

    // A down axis' chart, laid out (ADR-0753): the plots side by side, sharing the names at their left and their height.
    // Gap is the space between two plots, a value label wide, so that two axes' ends do not touch; Names is the widest a
    // name may be, and Groups, for each level of groups, how far its line stands from the plot and the widest its names may be (ADR-0755).
    private sealed record LaidDown(double Left, double Top, double Width, double Height, double Gap, double Names, List<(double Away, double Widest)> Groups);

    private static LaidDown LayDown(ChartAxis axis, List<ChartSeries> visible, double from, double to, (double Left, double Right) column, Slots slots,
        IReadOnlyCollection<double> points, Sessions? standing, AxisStyle style, ChartMetrics m, int plots, AxisRoom usual, Func<double, (double Above, double Below)> legendBands)
    {
        var lh = m.LineHeight;
        var pad = m.Padding;
        var width = m.EffectiveTextWidth;
        var label = Math.Max(usual.Left, usual.Right);
        var groups = AxisGroups.Of(axis, axis.Values == AxisValues.Labels ? slots.Positions : []);
        var levels = AxisGroups.Levels(groups);
        var room = m.Width * (levels == 0 ? WidestNames : WidestGrouped) - levels * BesideGroup * lh;
        // As many ticks as the chart's whole height would take: the plot is lower, and takes no wider ones.
        var tall = PositionMap(axis, slots, from, to, 0, m.Height, 0);
        var written = (axis.Values == AxisValues.Labels ? slots.Positions.Select(i => axis.Labels[(int)i])
            : BesideTicks(axis, style, from, to, points, slots, standing, tall, width, lh, room).Ticks.Select(t => t.Label).OfType<string>()).ToList();
        // The names and each level's, the innermost first, each as wide as its widest and no more than its share.
        var wide = Enumerable.Range(0, levels).Select(i => groups.Where(g => g.Level == levels - 1 - i).Select(g => width(g.Name)).DefaultIfEmpty(0).Max())
            .Prepend(written.Select(width).DefaultIfEmpty(0).Max()).ToList();
        var widest = AxisGroups.ShareRoom(wide, Math.Max(0, room));
        var names = widest[0];
        // A cut name is a little narrower than its share.
        var reach = written.Select(t => width(TickLayout.Cut(t, names, width))).DefaultIfEmpty(0).Max() + lh / 2;
        var beside = new List<(double Away, double Widest)>();
        foreach (var share in widest.Skip(1))
        {
            reach += lh / 2;
            beside.Insert(0, (reach, share));
            reach += lh / 4 + share;
        }
        // A value label stands centred at the plot's edge, so half of one is kept clear at each end.
        var left = pad + column.Left + Math.Max(reach, label / 2);
        var gap = Math.Max(m.PanelGap, label);
        var plot = Math.Max(1, (m.Width - pad - column.Right - label / 2 - left - gap * (plots - 1)) / Math.Max(1, plots));
        var (above, below) = legendBands(plot);
        var top = pad + above + (visible.Any(s => s.Axis == AxisSide.Right) ? lh * 1.5 : 0);
        return new LaidDown(left, top, plot, Math.Max(1, m.Height - pad - lh * 1.5 - below - top), gap, names, beside);
    }

    // The ticks of a down axis (ADR-0753): a line of text each, one below the other. Every category is named, and any
    // other axis is ticked as it is across, with a line's height for its labels' width.
    private static AxisTicks BesideTicks(ChartAxis axis, AxisStyle style, double from, double to, IReadOnlyCollection<double> points, Slots slots, Sessions? sessions,
        Func<double, double> map, Func<string, double> textWidth, double lineHeight, double widest)
    {
        double Line(string text) => lineHeight;
        var ticks = axis.Values == AxisValues.Labels
            ? TickLayout.Fit(slots.Positions.Select(i => (i, axis.Labels[(int)i])).ToList(), 0, map, Line, lineHeight, 0)
            : TickLayout.Horizontal(axis, style with { Angle = 0 }, from, to, points, map, sessions, Line, lineHeight, 4);
        // No line under them says a time's day here, so each says its own (ADR-0816).
        string Said(double position, string label) => ticks.Under is null ? label : Moments.Text(position, axis.Clock);
        return ticks with { Under = null, Ticks = ticks.Ticks.Select(t => t.Label is { } label ? t with { Label = TickLayout.Cut(Said(t.Position, label), widest, textWidth) } : t).ToList() };
    }

    // Those under the plot, which `along` starts and is as long as, with the groups or the days that stand past them, and how much of the chart they take.
    private static (AxisTicks Ticks, EquatableList<PlacedGroup> Groups, double Band) TicksUnder(ChartAxis axis, AxisStyle style, double from, double to, IReadOnlyCollection<double> points,
        Slots slots, Func<double, double> map, Func<double, double> tickMap, Sessions? sessions, (double Start, double Length) along, ChartMetrics m)
    {
        var lh = m.LineHeight;
        var named = axis.Values == AxisValues.Labels;
        var groups = AxisGroups.Of(axis, named ? slots.Positions : []);
        var levels = AxisGroups.Levels(groups);
        var ticks = named ? TickLayout.Names(slots.Positions.Select(i => (i, axis.Labels[(int)i])).ToList(), style.Angle, map, m.EffectiveTextWidth, lh, m.Width, m.Height / 3)
            : TickLayout.Horizontal(axis, style, from, to, points, tickMap, sessions, m.EffectiveTextWidth, lh, 4);
        return (ticks, ticks.Under is { } span
            ? AxisGroups.PlaceSpans(span, from, to, map, sessions, along.Start, along.Length, m.EffectiveTextWidth, ticks.Depth + lh / 2, GroupGap)
            : AxisGroups.Place(groups, along.Start, along.Length / Math.Max(1, slots.Places), m.EffectiveTextWidth,
                (level, length) => (ticks.Depth + lh / 2 + (levels - 1 - level) * GroupLevel * lh, Math.Max(0, length - GroupGap))), GroupsBand(ticks, levels, lh));
    }

    // Those beside the plots of a down axis (ADR-0753).
    private static (AxisTicks Ticks, EquatableList<PlacedGroup> Groups, double Band) TicksBeside(ChartAxis axis, AxisStyle style, double from, double to, IReadOnlyCollection<double> points,
        Slots slots, Sessions? sessions, Func<double, double> map, (double Start, double Length) along, LaidDown lain, ChartMetrics m)
    {
        var lh = m.LineHeight;
        var groups = AxisGroups.Of(axis, axis.Values == AxisValues.Labels ? slots.Positions : []);
        var ticks = BesideTicks(axis, style, from, to, points, slots, sessions, map, m.EffectiveTextWidth, lh, lain.Names);
        return (ticks, AxisGroups.Place(groups, along.Start, along.Length / Math.Max(1, slots.Places), m.EffectiveTextWidth,
            (level, length) => (lain.Groups[level].Away, length < lh ? null : lain.Groups[level].Widest)), GroupsBand(ticks, AxisGroups.Levels(groups), lh));
    }

    private static double GroupsBand(AxisTicks ticks, int levels, double lineHeight) => ticks.Depth + lineHeight / 2 + (ticks.Under is null ? levels : 1) * GroupLevel * lineHeight;

    // The map of an axis' ticks: on packed sessions a date tick (a month's start) stands at the first session on or after it (ADR-0301).
    private static Func<double, double> AtSession(Sessions? sessions) => sessions is null ? x => x : x =>
    {
        var i = AxisSpans.LowerBound(sessions.Shown, x);
        return i < sessions.Shown.Length ? sessions.Shown[i] : double.NaN;
    };

    // Where the bars and the candles of an axis in proportion to time stand, which its ticks are of: a bar of 31 March is March's, and a tick at 1 April would lie under it
    // (ADR-0946). Null where there are none, and for one alone, whose axis has no length.
    private static Sessions? BarsAlong(ChartAxis axis, List<ChartSeries> visible, double from, double to)
    {
        if (axis is not { Values: AxisValues.Dates, EffectiveScale: not AxisScale.Categories, BinWidth: null } || from == to) return null;
        var at = visible.SelectMany(s => s.Kind == SeriesKind.PriceRange ? s.Bars.Select(b => b.X) : Bars.Beside(s) ? s.Points.Select(p => p.X) : []).Distinct().Order().ToArray();
        double[] shown = [.. at.Where(x => x >= from && x <= to)];
        return shown.Length == 0 ? null : new(shown, at.Where(x => x < from).Select(x => (double?)x).LastOrDefault(), (Bars.NarrowestGap(shown) ?? LoneShare * (to - from)) / 2);
    }

    // The dates an axis spaces evenly, in order; null for any other axis.
    private static Sessions? SessionsOf(ChartAxis axis, Slots slots, double from) =>
        axis is { Values: AxisValues.Dates, EffectiveScale: AxisScale.Categories }
            ? new([.. slots.Positions], axis.Named.Select(n => (double?)n.Position).Where(x => x < from).Max()) : null;

    // The axes with as many round steps as their labels have room for above one another, each a line high (ADR-0941).
    private static (VerticalAxis? Left, VerticalAxis? Right, bool Independent, List<Engine.AxisBreaks.Unbroken> Unbroken) UprightAxes(Func<int, (VerticalAxis? Left, VerticalAxis? Right, bool Independent, List<Engine.AxisBreaks.Unbroken> Unbroken)> axes, double lineHeight)
    {
        bool StandsClear(VerticalAxis? axis) => axis is null || axis.Ticks.Zip(axis.Ticks.Skip(1)).All(t => Math.Abs(t.Second.Y - t.First.Y) >= lineHeight);
        for (var count = UsualSteps; ; count--)
        {
            var made = axes(count);
            if (count == 1 || (StandsClear(made.Left) && StandsClear(made.Right))) return made;
        }
    }

    // The axes with as many round steps as their labels have room for side by side (ADR-0753).
    private static (VerticalAxis? Left, VerticalAxis? Right, bool Independent, List<Engine.AxisBreaks.Unbroken> Unbroken) LyingAxes(Func<int, (VerticalAxis? Left, VerticalAxis? Right, bool Independent, List<Engine.AxisBreaks.Unbroken> Unbroken)> axes,
        Func<string, double> textWidth, double lineHeight)
    {
        // The labels that stand clear of the one before; those that do not are empty.
        VerticalAxis? Clear(VerticalAxis? axis)
        {
            if (axis is null) return null;
            var end = double.NegativeInfinity;
            return axis with
            {
                Ticks = axis.Ticks.Select(t =>
                {
                    var half = textWidth(t.Label) / 2;
                    if (t.Y - half < end) return (t.Value, t.Y, "");
                    end = t.Y + half + lineHeight / 2;
                    return t;
                }).ToEquatableList(),
            };
        }
        static bool Whole(VerticalAxis? axis) => axis is null || axis.Ticks.All(t => t.Label.Length > 0);
        for (var count = UsualSteps; ; count--)
        {
            var (left, right, independent, unbroken) = axes(count);
            var (l, r) = (Clear(left), Clear(right));
            if (count == 1 || (Whole(l) && Whole(r))) return (l, r, independent, unbroken);
        }
    }

    private static (VerticalAxis? Left, VerticalAxis? Right, bool Independent, List<Engine.AxisBreaks.Unbroken> Unbroken) VerticalAxes(List<ChartSeries> members, Dictionary<string, SeriesDrawing> drawings, double from, double to, Box plot, bool declaredIndependent,
        bool logarithmic, double? yFrom, double? yTo, bool lies, bool binned, int count, Func<AxisSide, string?> codeOf,
        Func<AxisSide, List<(PointLabelling.Side Side, double Height, double Room)>> headroom, Func<AxisSide, IEnumerable<double>> reaching,
        Func<AxisSide, List<AxisBreak>> breaks, double gap)
    {
        var unbroken = new List<Engine.AxisBreaks.Unbroken>();
        AxisRange? Range(AxisSide side)
        {
            var ss = members.Where(s => s.Axis == side).ToList();
            if (ss.Count == 0) return null;
            var ys = ss.SelectMany(s => drawings[s.Id].Lines.SelectMany(l => l).Where(p => p.X >= from && p.X <= to).Select(p => p.Y)
                .Concat(drawings[s.Id].Markers.Where(m => m.X >= from && m.X <= to).SelectMany(m => m.YBounds is { } yb ? [m.Y, yb.Lower, yb.Upper] : new[] { m.Y }))
                .Concat(drawings[s.Id].Candles.SelectMany(c => ReachIn(s.InBoxes, c, logarithmic)))
                .Concat(drawings[s.Id].Boxes.Where(b => b.X >= from && b.X <= to).SelectMany(b => new[] { b.Reach.Low, b.Reach.High }))
                .Concat(drawings[s.Id].Spans.Where(b => b.X >= from && b.X <= to).SelectMany(b => b.Held))
                // And so is what a bar is read against (ADR-0909).
                .Concat((s.Target?.Values ?? []).Where(t => t.Value is not null && t.X >= from && t.X <= to).Select(t => t.Value!.Value.ToDouble()))
                // A walk that may leave zero is not held to it by its totals (ADR-0751).
                .Concat(drawings[s.Id].Bars.Where(b => b.X >= from && b.X <= to).SelectMany(b => b.Role == BarRole.Total && !s.ReachesZero ? new[] { b.End } : [b.Base, b.End]))
                .Concat(drawings[s.Id].Whiskers.Concat(drawings[s.Id].Bands.SelectMany(b => b)).Where(w => w.X >= from && w.X <= to).SelectMany(w => new[] { w.Lower, w.Upper }))).ToList();
            var counts = binned && ys.TrueForAll(double.IsInteger);
            // A line the values are read against is on the chart however far from them it lies (ADR-0814).
            ys.AddRange(reaching(side));
            var lo = ys.Count > 0 ? ys.Min() : logarithmic ? 1 : 0;
            var hi = ys.Count > 0 ? ys.Max() : logarithmic ? 10 : 1;
            // The left axis narrowed by a rectangle shows what was asked, unrounded (ADR-0290).
            var narrowed = side == AxisSide.Left && (yFrom is not null || yTo is not null);
            if (narrowed) { lo = yFrom ?? lo; hi = yTo ?? hi; }
            var ofShares = ss.Exists(s => s.Share);
            var lengths = ss.Exists(s => s.BackToBack);
            if (logarithmic)
            {
                var (dlo, dhi) = narrowed && lo > 0 && hi > lo ? (lo, hi) : TickLayout.Decades(lo, hi);
                return new(dlo, dhi, 0, false, ofShares);
            }
            var asked = breaks(side);
            var length = lies ? plot.Width : plot.Height;
            // Counts, and nothing between two of them (ADR-0903).
            Func<double, double, int, (double, double, double)> round = counts ? TickLayout.NiceCounts : TickLayout.Nice;
            // The axis without what it is asked to leave out, or null where it is whole (ADR-0945).
            Engine.AxisBreaks.BrokenScale? Parted()
            {
                if (asked.Count == 0) return null;
                var within = ys.Concat(ss.SelectMany(s => Engine.AxisBreaks.InsideOf(drawings[s.Id], from, to))).Where(v => v >= lo && v <= hi).ToList();
                var (made, inside) = Engine.AxisBreaks.Broken(asked, new(lo, hi, narrowed, within, headroom(side), length, gap, count, round));
                unbroken.AddRange(inside);
                return made;
            }
            if (narrowed && hi > lo)
                return Parted() is { } own ? new(own.Lo, own.Hi, own.Step, lo <= 0 && hi >= 0 && !Engine.AxisBreaks.IsLeftOut(own.LeftOut, 0), ofShares) { LeftOut = own.LeftOut, Lengths = lengths }
                    : new(lo, hi, TickLayout.Nice(lo, hi, count).Step, lo <= 0 && hi >= 0, ofShares) { Lengths = lengths };
            if (ofShares)
            {
                var (plain, mirrored) = (ss.Exists(s => !s.Mirrored), ss.Exists(s => s.Mirrored));
                // Two wholes back to back share the plot, and each has the room the labels past either need (ADR-0955).
                var end = RoomOverWhole(headroom(side), plain && mirrored ? length / 2 : length);
                return new(mirrored ? -end : 0, plain ? end : 0, TickLayout.Nice(mirrored ? -1 : 0, plain ? 1 : 0, count).Step, true, ofShares) { Lengths = lengths };
            }
            if (ss.Any(s => s.ReachesZero)) { lo = Math.Min(lo, 0); hi = Math.Max(hi, 0); }
            var parted = Parted();
            var (nlo, nhi, step) = parted is not null ? (parted.Lo, parted.Hi, parted.Step)
                : NiceWithLabels(lies ? round : (from, to, about) => OrItsEnds(round, from, to, about), lo, hi, count, headroom(side), length);
            // Away from zero, a total that ends on the axis' foot, or its head where negative, would have no bar to
            // see: the axis goes one step further (ADR-0751).
            var ends = ss.SelectMany(s => drawings[s.Id].Bars).Where(b => b.Role == BarRole.Total && b.X >= from && b.X <= to).Select(b => b.End).ToList();
            if (nlo > 0 && ends.Any(end => end - nlo < step / 2)) nlo = Math.Max(0, nlo - step);
            else if (nhi < 0 && ends.Any(end => nhi - end < step / 2)) nhi = Math.Min(0, nhi + step);
            var leftOut = parted is null ? EquatableList<LeftOut>.Empty : parted.LeftOut;
            return new(nlo, nhi, step, nlo <= 0 && nhi >= 0 && !Engine.AxisBreaks.IsLeftOut(leftOut, 0), ofShares) { LeftOut = leftOut, Lengths = lengths };
        }
        var l = Range(AxisSide.Left);
        var r = Range(AxisSide.Right);
        var independent = false;
        // A logarithmic axis has no zero to align (ADR-0290).
        if (logarithmic)
            return (l is { } la ? LogAxis(AxisSide.Left, la.Lo, la.Hi, plot, lies, codeOf(AxisSide.Left)) : null, r is { } ra ? LogAxis(AxisSide.Right, ra.Lo, ra.Hi, plot, lies, codeOf(AxisSide.Right)) : null, false, unbroken);
        if (l is { } a && r is { } b)
        {
            if (declaredIndependent || !a.Zero || !b.Zero) independent = true;
            else
            {
                // Zero at the same height on both sides (ADR-0251): each axis is stretched until its
                // share below zero is the larger of the two.
                var (under, over) = (Math.Max(Below(a.Lo, a.Hi), Below(b.Lo, b.Hi)), Math.Min(Below(a.Lo, a.Hi), Below(b.Lo, b.Hi)));
                // One wholly below zero would leave no height to the other's values above it: zero stands in the middle then.
                var share = under >= 1 && over < 1 ? 0.5 : under;
                l = Stretch(a, share);
                r = Stretch(b, share);
            }
        }
        return (l is { } x ? Axis(AxisSide.Left, x, plot, lies, codeOf(AxisSide.Left), gap) : null, r is { } y ? Axis(AxisSide.Right, y, plot, lies, codeOf(AxisSide.Right), gap) : null, independent, unbroken);
    }

    // Where there is room for one step alone, the ends of the usual scale, whose round steps no one step this long would keep to: from 0 to 300 and
    // not to 500 (ADR-0941). It is a step from zero, so any other scale is as `round` has it.
    private static (double Min, double Max, double Step) OrItsEnds(Func<double, double, int, (double Min, double Max, double Step)> round, double lo, double hi, int count)
    {
        var (min, max, _) = round(lo, hi, UsualSteps);
        return count == 1 && (min == 0 || max == 0) ? (min, max, max - min) : round(lo, hi, count);
    }

    // Round steps from `lo` to `hi`, and as many more as the labels above the highest and below the lowest of the points
    // need inside the plot (ADR-0813), never past zero for a label's sake.
    private static (double Min, double Max, double Step) NiceWithLabels(Func<double, double, int, (double Min, double Max, double Step)> round, double lo, double hi, int count, List<(PointLabelling.Side Side, double Height, double Room)> labels, double height)
    {
        var n = round(lo, hi, count);
        var above = labels.Where(l => l.Side == PointLabelling.Side.Above).ToList();
        var below = labels.Where(l => l.Side == PointLabelling.Side.Below).ToList();
        if (above.Count + below.Count == 0 || height <= 4 * labels.Max(l => l.Room))
            return n;
        // A step more makes every pixel worth more, so the room is asked for again; three times settles it.
        for (var i = 0; i < 3; i++)
        {
            var pixel = (n.Max - n.Min) / height;
            var top = above.Select(l => l.Height + l.Room * pixel).Append(hi).Max();
            var foot = below.Select(l => l.Height - l.Room * pixel).Append(lo).Min();
            var from = lo >= 0 ? Math.Max(0, foot) : foot;
            var to = hi <= 0 ? Math.Min(0, top) : top;
            if (from >= n.Min && to <= n.Max)
                break;
            n = round(Math.Min(from, n.Min), Math.Max(to, n.Max), count);
        }
        return n;
    }

    // A vertical axis before its ticks are laid: `OfShares` is one of shares (ADR-0901), which has no tick under 0% or over 100%.
    private readonly record struct AxisRange(double Lo, double Hi, double Step, bool Zero, bool OfShares)
    {
        // Whether its ticks say lengths, on either side of zero (ADR-0955).
        public bool Lengths { get; init; }

        // What it leaves out (ADR-0945).
        public EquatableList<LeftOut> LeftOut { get; init; } = EquatableList<LeftOut>.Empty;
    }

    // What a label over the whole keeps between itself and the plot's frame, in pixels.
    private const double ClearOfFrame = 4;

    // Where an axis of shares ends (ADR-0901): at the whole, or as far over it as the labels that stand there need, where they leave a plot to see.
    private static double RoomOverWhole(List<(PointLabelling.Side Side, double Height, double Room)> labels, double height) =>
        // A mirrored bar's label stands below it (ADR-0955).
        labels.Where(l => (l.Side == PointLabelling.Side.Above || l is { Side: PointLabelling.Side.Below, Height: < 0 }) && height > 4 * l.Room)
            .Select(l => Math.Abs(l.Height) * height / (height - l.Room - ClearOfFrame)).Append(1).Max();

    // How far what is drawn at a series' point reaches from it, which its label stands clear of.
    private static double LabelReach(ChartSeries s, double lineHeight) =>
        s.SizeBy is not null ? PointScales.MaxRadius(lineHeight) : s.Kind == SeriesKind.PriceRange ? 0 : lineHeight / 5;

    // Whether the axis shows a height; one narrowed by a rectangle does not show every one (ADR-0290), and none shows what it leaves out (ADR-0945).
    private static bool OnAxis(VerticalAxis axis, double height)
    {
        var reach = Math.Abs(axis.Max - axis.Min) * 1e-9;
        return height >= axis.Min - reach && height <= axis.Max + reach && !Engine.AxisBreaks.IsLeftOut(axis.LeftOut, height);
    }

    // A Reference Line at zero or below, which a logarithmic axis that must reach it cannot place (ADR-0814).
    private static string? ReferenceBelowZero(IEnumerable<ReferenceLine> lines, List<ChartSeries> visible, bool down)
    {
        foreach (var line in lines.Where(l => l.Axis != ReferenceAxis.Positions && l.Reach && visible.Any(s => s.Panel == l.OwnPanel && s.Axis == Engine.ReferenceLines.Side(l))))
            foreach (var value in Engine.ReferenceLines.Values(line).Where(v => !(v > 0)))
                return $"{ValuesAxis(down)} stays proportional: '{line.Name}' stands at {Engine.ReferenceLines.Write(line, value, Math.Abs(value), null)}, which a logarithmic axis cannot place.";
        return null;
    }

    // The axis the values stand along, as a sentence names it.
    private static string ValuesAxis(bool down) => down ? "The values' axis" : "The vertical axis";

    // The box between two places along an axis that runs across or, `standing`, up the plot, whichever of the two is the greater.
    private static Box BandBox(bool standing, double a, double b, Box plot) => standing
        ? new Box(Math.Min(a, b), plot.Y, Math.Abs(b - a), plot.Height)
        : new Box(plot.X, Math.Min(a, b), plot.Width, Math.Abs(b - a));

    // A line through the whole plot at `at`: from its head to its foot where it stands, or from side to side.
    private static ReferenceStroke ThroughPlot(bool standing, double at, Box plot) => standing
        ? new(at, plot.Y, at, plot.Y + plot.Height)
        : new(plot.X, at, plot.X + plot.Width, at);

    // A Reference Line of a value axis on `plot`, which stands where the values run across (ADR-0753); with neither a line nor
    // a band where the axis shows none of it.
    private static ReferenceLines.Piece OnValues(ReferenceLine line, VerticalAxis axis, Box plot)
    {
        var (from, to) = Engine.ReferenceLines.Ends(line);
        var says = Engine.ReferenceLines.Say(line, v => Engine.ReferenceLines.Write(line, v, axis.Max - axis.Min, axis.FormatCode));
        var lines = Engine.ReferenceLines.Values(line).Where(v => OnAxis(axis, v))
            .Select(v => ThroughPlot(axis.Lies, YOf(axis, v, plot), plot)).ToEquatableList();
        var away = lines.Count == 0 && (from > axis.Max || to < axis.Min || axis.LeftOut.Any(b => from > b.From && to < b.To));
        double Inside(double v) => YOf(axis, Math.Min(Math.Max(v, axis.Min), axis.Max), plot);
        return new(line, says, says, axis.Lies, line.At is not null || away ? null : BandBox(axis.Lies, Inside(to ?? axis.Max), Inside(from ?? axis.Min), plot), lines);
    }

    // A Reference Line on the axis of the positions, in pixels along it: a band's reach, or null for a line at one position, and
    // the line, or a band's ends the range shows.
    private readonly record struct PositionLine(ReferenceLine Line, string Says, (double First, double Last)? Band, EquatableList<double> Xs);

    // Where a line stands along the positions' axis, or null where the range shows none of it: a position is a category's slot, the whole of it for
    // a band, on an axis of categories.
    private static PositionLine? AlongPositions(ReferenceLine line, ChartAxis axis, string says, double first, double last, Func<double, double> map, Slots? slots, double plotWidth)
    {
        var ends = Engine.ReferenceLines.Ends(line);
        double? from = ends.From is { } start ? axis.StandsAt(start) : null;
        double? to = ends.To is { } end ? axis.StandsAt(end) : null;
        (double First, double Last) band;
        if (slots is not null)
        {
            var own = slots.Positions.Where(x => !(x < from) && !(x > to)).ToList();
            if (own.Count == 0)
                return null;
            if (line.At is not null)
                return new(line, says, null, new[] { map(own[0]) }.ToEquatableList());
            double Half(double x) => slots.WidthOf(x) * plotWidth / slots.Places / 2;
            band = (map(own[0]) - Half(own[0]), map(own[^1]) + Half(own[^1]));
        }
        else
        {
            if (from > last || to < first)
                return null;
            double Inside(double x) => map(Math.Min(Math.Max(x, first), last));
            band = (Inside(from ?? first), Inside(to ?? last));
            if (line.At is not null)
                return new(line, says, null, new[] { band.First }.ToEquatableList());
        }
        double[] edges = [.. from >= first ? [band.First] : Array.Empty<double>(), .. to <= last ? [band.Last] : Array.Empty<double>()];
        return new(line, says, band, edges.ToEquatableList());
    }

    // One on the axis of the positions, which stands but where they run down.
    private static ReferenceLines.Piece OnPositions(PositionLine u, Box plot, bool labels, bool down) =>
        new(u.Line, u.Says, labels ? u.Line.Name : null, !down, u.Band is { } b ? BandBox(!down, b.First, b.Last, plot) : null,
            u.Xs.Select(x => ThroughPlot(!down, x, plot)).ToEquatableList());

    // The panel's marks, by pixel column, which its labels never cover (ADR-0813): its markers, and the end of each bar, which
    // says what the bar's value is.
    private static PointLabelling.DrawnColumns MarkColumns(IEnumerable<SeriesPiece> pieces, Box plot, double lineHeight, bool down)
    {
        var columns = new PointLabelling.DrawnColumns(plot);
        foreach (var p in pieces)
        {
            foreach (var m in p.Markers)
            {
                var r = m.Radius ?? lineHeight / 5;
                BoxOn(columns, down, m.X - r, m.Y - r, m.X + r, m.Y + r);
            }
            foreach (var b in p.Bars)
                BoxOn(columns, down, b.X - b.HalfWidth, b.EndY - 1, b.X + b.HalfWidth, b.EndY + 1);
        }
        return columns;
    }

    // The panel's bars, by pixel column, no longer one of which a bar's label stands over (ADR-0817).
    private static PointLabelling.DrawnColumns BarColumns(IEnumerable<SeriesPiece> pieces, Box plot, bool down)
    {
        var columns = new PointLabelling.DrawnColumns(plot);
        foreach (var b in pieces.SelectMany(p => p.Bars))
            BoxOn(columns, down, b.X - b.HalfWidth, b.BaseY, b.X + b.HalfWidth, b.EndY);
        return columns;
    }

    // The sides of a point where the axis runs down (ADR-0817): what is larger stands to the right, and what is later below.
    private static PointLabelling.Side Turned(PointLabelling.Side side) => side switch
    {
        PointLabelling.Side.Above => PointLabelling.Side.Right,
        PointLabelling.Side.Below => PointLabelling.Side.Left,
        PointLabelling.Side.Left => PointLabelling.Side.Above,
        _ => PointLabelling.Side.Below,
    };

    // A box on the columns by its reach along the positions' axis and along the values', which change places on a down axis (ADR-0753).
    private static void BoxOn(PointLabelling.DrawnColumns columns, bool down, double x0, double y0, double x1, double y1)
    {
        if (down) columns.Box(Math.Min(y0, y1), x0, Math.Max(y0, y1), x1);
        else columns.Box(x0, y0, x1, y1);
    }

    // What the panel's series draw and its line at zero, by pixel column, for its labels to cross the least of (ADR-0813).
    private static PointLabelling.DrawnColumns DrawnColumns(EquatableList<SeriesPiece> pieces, Box plot, double? zeroY, bool down)
    {
        var columns = new PointLabelling.DrawnColumns(plot);
        if (pieces.Count > 0 && zeroY is { } zero)
        {
            var stroke = ThroughPlot(down, zero, plot);
            columns.Line([new DrawnPoint(stroke.X1, stroke.Y1), new DrawnPoint(stroke.X2, stroke.Y2)]);
        }
        foreach (var p in pieces)
        {
            foreach (var l in p.Lines.Concat(p.ForecastLines))
                columns.Line(down ? l.Select(at => new DrawnPoint(at.Y, at.X)).ToEquatableList() : l);
            foreach (var b in p.Bars)
                BoxOn(columns, down, b.X - b.HalfWidth, b.BaseY, b.X + b.HalfWidth, b.EndY);
            foreach (var b in p.Boxes)
                BoxOn(columns, down, b.X - b.HalfWidth, b.Extent.Top, b.X + b.HalfWidth, b.Extent.Foot);
            foreach (var b in p.Spans)
                BoxOn(columns, down, b.X - b.HalfWidth, b.Extent.Top, b.X + b.HalfWidth, b.Extent.Foot);
            foreach (var c in p.Candles)
            {
                columns.Box(c.X, c.HighY, c.X, c.LowY);
                columns.Box(c.X - c.HalfWidth, c.OpenY ?? c.CloseY, c.X + c.HalfWidth, c.CloseY);
            }
            foreach (var w in p.Whiskers)
                BoxOn(columns, down, w.X, w.Lower, w.X, w.Upper);
            foreach (var e in p.Edges)
                columns.Line([new DrawnPoint(e.X1, e.Y1), new DrawnPoint(e.X2, e.Y2)]);
        }
        return columns;
    }

    private static double Below(double lo, double hi) => hi == lo ? 0 : -lo / (hi - lo);

    private static AxisRange Stretch(AxisRange a, double share)
    {
        if (share >= 1) return a with { Lo = Math.Min(a.Lo, -a.Step), Hi = 0, Zero = true };
        if (Below(a.Lo, a.Hi) < share) return a with { Lo = -share * a.Hi / (1 - share), Zero = true };
        if (Below(a.Lo, a.Hi) > share) return a with { Hi = -a.Lo * (1 - share) / share, Zero = true };
        return a;
    }

    private static VerticalAxis Axis(AxisSide side, AxisRange a, Box plot, bool lies, string? formatCode, double gap = 0)
    {
        var leftOut = a.LeftOut;
        var v = new VerticalAxis(side, a.Lo, a.Hi, EquatableList<(double, double, string)>.Empty, Broken: !a.Zero)
        {
            Lies = lies, BackToBack = a.Lengths, FormatCode = formatCode, LeftOut = leftOut, Gap = leftOut.Count == 0 ? 0 : gap,
        };
        var digits = TickWriting.OfStep(a.Step, a.Lo, a.Hi);
        var ticks = new List<(double, double, string)>();
        // Each part of the axis on its own, so that what lies between them costs nothing (ADR-0945).
        for (var part = 0; part <= leftOut.Count; part++)
        {
            LeftOut? before = part == 0 ? null : leftOut[part - 1], after = part == leftOut.Count ? null : leftOut[part];
            var (from, to) = (before is { } last ? last.To : a.Lo, after is { } next ? next.From : a.Hi);
            var steps = new List<double>();
            for (var t = Math.Ceiling(from / a.Step - 1e-9) * a.Step; t <= to + a.Step * 1e-9; t += a.Step)
            {
                var step = Math.Round(t, 12);
                steps.Add(step == 0 ? 0 : step); // never "-0"
            }
            // An end that was written need stand on no step. It is said all the same, and a step too near it gives way.
            List<double> ends = [.. before is null ? [] : new[] { from }, .. after is null || lies ? [] : new[] { to }];
            ends.RemoveAll(end => steps.Any(s => Math.Abs(s - end) <= a.Step * 1e-9));
            foreach (var value in steps.Where(s => ends.All(end => Math.Abs(s - end) > a.Step * 0.499)).Concat(ends).Order())
            {
                // Side by side there is room for one label at a break: the one the axis goes on from.
                if ((a.OfShares && (value < (a.Lengths ? -1 : 0) || value > 1)) || (lies && value == after?.From)) continue;
                var own = ends.Contains(value) ? digits with { Places = Math.Max(digits.Places, TickWriting.OfTick(value).Places) } : digits;
                ticks.Add((value, YOf(v, value, plot), TickWriting.Write(BackToBack.Written(v, value), own, formatCode)));
            }
        }
        return v with { Ticks = ticks.ToEquatableList() };
    }

    private static VerticalAxis LogAxis(AxisSide side, double lo, double hi, Box plot, bool lies, string? formatCode)
    {
        var v = new VerticalAxis(side, lo, hi, EquatableList<(double, double, string)>.Empty, Broken: false) { Logarithmic = true, Lies = lies, FormatCode = formatCode };
        var ticks = TickLayout.LogSteps(lo, hi).Select(t => (t, v.YOf(t, plot), TickWriting.Write(t, TickWriting.OfTick(t), formatCode))).ToEquatableList();
        return v with { Ticks = ticks };
    }

    private static double YOf(VerticalAxis axis, double value, Box plot) => axis.YOf(value, plot);

    // A level's points are marked when its marker key asks for it, or when they are the quotes an
    // Interpolated series is drawn through, which the markers tell apart from the curve (ADR-0257).
    // A step's ends are always marked: filled and open say which end takes the value (ADR-0253). A point no line
    // reaches is marked whatever this says: it would not be on the chart at all.
    private static bool Marked(ChartSeries s, IReadOnlyList<ChartSeries> visible) =>
        s.Kind != SeriesKind.Level || s.Keys?.Marker is not null || s.Interpolated
        || visible.Any(o => o.Id != s.Id && o.Interpolated && o.EffectiveKeys.Colour == s.EffectiveKeys.Colour);

    // Whether `s` is a line with no marker on its points, whatever is hidden, which its swatch shows it by. A Level of a Stack is
    // an area, and around a middle a shape has a dot at every name (ADR-0960).
    internal static bool IsUnmarked(ChartSeries s, ChartDefinition definition) => definition.Polar is null && !StackedAreas.Is(s) && !Marked(s, definition.Series);

    private static SeriesPiece Piece(ChartSeries s, SeriesLook look, bool marked, SeriesDrawing drawing, VerticalAxis axis, Func<double, double> map, Box plot, double from, double to, double dpr, int devicePixels, Across across, double maxRadius)
    {
        if (s.Kind == SeriesKind.PriceRange)
            return new SeriesPiece(s.Id, s.Name, s.EffectiveKeys, look, s.Kind, s.Interpolated, EquatableList<EquatableList<DrawnPoint>>.Empty,
                EquatableList<DrawnMarker>.Empty, EquatableList<(double, double)>.Empty, EquatableList<PixelSummary>.Empty)
            {
                Candles = drawing.Candles.Select(c =>
                {
                    var (x, half) = across(c.From, c.To);
                    return new PlacedCandle(x, half, c.Open is { } o ? YOf(axis, o, plot) : null, YOf(axis, c.High, plot), YOf(axis, c.Low, plot), YOf(axis, c.Close, plot),
                        c.Rising, c.Unchanged, c.Rows, c.From, c.To);
                }).ToEquatableList(),
                Bricks = s.InBoxes is { } boxes ? BricksOf(boxes, drawing.Candles, axis, plot, across, dpr) : EquatableList<PlacedBrick>.Empty,
            };

        var inRange = new SeriesDrawing(
            drawing.Lines.Select(l => (IReadOnlyList<DrawnPoint>)l.Where(p => p.X >= from && p.X <= to).ToList()).Where(l => l.Count > 1).ToList(),
            drawing.Markers.Where(m => m.X >= from && m.X <= to).ToList());
        // What the axis does not show is not drawn: a mark outside it is left out, and a line is cut at
        // its edge (a rectangle narrows the left axis, ADR-0290).
        bool Shown(double v) => OnAxis(axis, v);
        inRange = new SeriesDrawing(inRange.Lines.SelectMany(l => ClipLine(l, axis.Min, axis.Max, axis.Logarithmic)).ToList(), inRange.Markers.Where(m => Shown(m.Y)).ToList());
        if (s.Kind == SeriesKind.Observation)
            return new SeriesPiece(s.Id, s.Name, s.EffectiveKeys, look, s.Kind, s.Interpolated, EquatableList<EquatableList<DrawnPoint>>.Empty,
                Merged(inRange.Markers.Select(m => m with
                {
                    X = map(m.X),
                    Y = YOf(axis, m.Y, plot),
                    // A whisker stops at the plot's edge when the range is narrowed past it (ADR-0304).
                    YBounds = m.YBounds is { } yb ? Ordered(YOf(axis, Math.Clamp(yb.Lower, axis.Min, axis.Max), plot), YOf(axis, Math.Clamp(yb.Upper, axis.Min, axis.Max), plot)) : null,
                    XBounds = m.XBounds is { } xb ? Ordered(map(Math.Clamp(xb.Lower, from, to)), map(Math.Clamp(xb.Upper, from, to))) : null,
                    Radius = m.Radius is { } share ? Math.Max(0.75, share * maxRadius) : null,
                }), dpr).ToEquatableList(),
                EquatableList<(double, double)>.Empty, EquatableList<PixelSummary>.Empty)
            {
                ColourDiverging = s.ColourBy?.Centre is not null,
                Edges = ExChart.Engine.Edges.Pixels(s, map, v => YOf(axis, v, plot), plot).ToEquatableList(),
            };
        var thinned = Thinning.Of(inRange, x => (map(x) - (axis.Lies ? plot.Y : plot.X)) * dpr, devicePixels);
        var (whiskers, bands) = Intervals(drawing with
        {
            Whiskers = drawing.Whiskers.Where(w => w.X >= from && w.X <= to).ToList(),
            Bands = drawing.Bands.Select(b => (IReadOnlyList<DrawnWhisker>)b.Where(w => w.X >= from && w.X <= to).ToList()).Where(b => b.Count > 0).ToList(),
        }, x => (map(x) - (axis.Lies ? plot.Y : plot.X)) * dpr, devicePixels);
        DrawnPoint Px(DrawnPoint p) => new(map(p.X), YOf(axis, p.Y, plot));
        DrawnWhisker Wpx(DrawnWhisker w) => new(map(w.X), YOf(axis, w.Lower, plot), YOf(axis, w.Upper, plot));
        // Parted after Thinning, so a pixel holds what it held whichever side of a forecast its points lie on (ADR-0812).
        var (measured, expected) = Forecasts.Part(thinned.Drawing.Lines, Forecasts.Reaches(s));
        return new SeriesPiece(s.Id, s.Name, s.EffectiveKeys, look, s.Kind, s.Interpolated,
            measured.Select(l => l.Select(Px).ToEquatableList()).ToEquatableList(),
            (marked ? thinned.Drawing.Markers : Thinning.Alone(thinned.Drawing)).Select(m => m with
            {
                X = map(m.X),
                Y = YOf(axis, m.Y, plot),
                // A Level's forecast is an outline; a step's ends say which side the value is taken at (ADR-0253).
                Filled = m.Filled && !(s.Kind == SeriesKind.Level && Forecasts.At(s, m.X) is not null),
            }).ToEquatableList(),
            s.Segments.Where(g => g.Extrapolated).Select(g => (map(Math.Max(g.From, from)), map(Math.Min(g.To, to)))).ToEquatableList(),
            Thinning.Through(s.Thinned.Where(t => t.To >= from && t.From <= to).ToList(), thinned.Thinned,
                KeptIn(s, inRange.Lines)).ToEquatableList())
        {
            ForecastLines = expected.Select(l => l.Select(Px).ToEquatableList()).ToEquatableList(),
            Whiskers = whiskers.Select(Wpx).ToEquatableList(),
            Bands = bands.Select(b => b.Select(Wpx).ToEquatableList()).ToEquatableList(),
            IntervalMeaning = s.Interval?.Meaning,
        };
    }

    // The positions a series' lines have a point at: of stairs each once, and none where the range cuts them (ADR-0944).
    private static List<double> KeptIn(ChartSeries s, IReadOnlyList<IReadOnlyList<DrawnPoint>> lines)
    {
        var xs = lines.SelectMany(l => l.Select(p => p.X));
        if (s.Held is null)
            return xs.ToList();
        var own = s.Points.Select(p => p.X).ToHashSet();
        return xs.Distinct().Where(own.Contains).ToList();
    }

    // A stacked Level as the axes and the labels take it: a line and a marker at what it and the ones before it come to.
    private static SeriesDrawing StandingDrawing(StandingLevel level) =>
        new([level.Points.Select(p => new DrawnPoint(p.X, p.End)).ToList()], level.Points.Where(p => p.Own).Select(p => new DrawnMarker(p.X, p.End, true) { Point = p.Point }).ToList());

    // Where a Stack's positions are in pixels, each a whole number along it and what is between two a fraction of the way (ADR-0900): straight there
    // is straight on the chart, whatever the axis' scale.
    private static Func<double, double> AlongStack(StandingStack stack, Func<double, double> map) => at =>
    {
        var k = (int)Math.Floor(at);
        var x = map(stack.Positions[k]);
        return at == k ? x : x + (at - k) * (map(stack.Positions[k + 1]) - x);
    };

    private static SeriesPiece AreaPiece(ChartSeries s, SeriesLook look, bool marked, StandingStack stack, VerticalAxis axis, Func<double, double> map, Box plot, double from, double to,
        double dpr, int devicePixels, int forecastStyle)
    {
        var (points, areas) = stack.Series[s.Id];
        // The first and the last of the Stack's positions from one to another.
        var (first, past) = (stack.IndexOf(from), stack.IndexOf(to));
        var last = past < stack.Positions.Length && stack.Positions[past] == to ? past : past - 1;
        var start = axis.Lies ? plot.Y : plot.X;
        var along = AlongStack(stack, map);
        double ToPixel(double at) => (along(at) - start) * dpr;
        DrawnPoint Px(DrawnPoint p) => new(along(p.X), YOf(axis, p.Y, plot));
        var shown = areas.Select(knots => (IReadOnlyList<AreaKnot>)knots.Where(k => k.At >= first && k.At <= last).ToList()).Where(knots => knots.Count > 1).ToList();
        var standing = points.Where(p => p.Own && p.X >= from && p.X <= to).ToList();
        var reaches = Forecasts.Reaches(s).Select(r => ((double)stack.IndexOf(r.From), (double)stack.IndexOf(r.To))).ToList();
        var drawing = Thinning.Of(new SeriesDrawing(
            shown.SelectMany(knots => ClipLine(knots.Select(k => new DrawnPoint(k.At, k.End)).ToList(), axis.Min, axis.Max, false)).ToList(),
            standing.Where(p => OnAxis(axis, p.End)).Select(p => new DrawnMarker(stack.IndexOf(p.X), p.End, Forecasts.At(s, p.X) is null) { Point = p.Point }).ToList()), ToPixel, devicePixels).Drawing;
        var (measured, expected) = Forecasts.Part(drawing.Lines, reaches);
        // Each edge is thinned by itself, so that two areas' shared one stays one.
        EquatableList<DrawnPoint> Edge(IEnumerable<DrawnPoint> line) => Thinning.Line(HeldLine(line.ToList(), axis.Min, axis.Max), ToPixel).Select(Px).ToEquatableList();
        PlacedArea Placed(IReadOnlyList<AreaKnot> knots, bool forecast) => new(Edge(knots.Select(k => new DrawnPoint(k.At, k.End))), Edge(knots.Select(k => new DrawnPoint(k.At, k.Base))), forecast);
        var (certain, expectedAreas) = Forecasts.Part(shown, reaches, k => k.At);
        return new SeriesPiece(s.Id, s.Name, s.EffectiveKeys, look, s.Kind, false,
            measured.Select(l => l.Select(Px).ToEquatableList()).ToEquatableList(),
            (marked ? drawing.Markers : Thinning.Alone(drawing)).Select(m => m with { X = along(m.X), Y = YOf(axis, m.Y, plot) }).ToEquatableList(),
            EquatableList<(double, double)>.Empty,
            // What a pixel holds is of the series' own values, and not of the heights they stand at.
            Thinning.Of(new SeriesDrawing([standing.Select(p => new DrawnPoint(p.X, p.Value.ToDouble())).ToList()], []), x => (map(x) - start) * dpr, devicePixels).Thinned.ToEquatableList())
        {
            Stacked = true,
            ForecastLines = expected.Select(l => l.Select(Px).ToEquatableList()).ToEquatableList(),
            ForecastLineStyle = forecastStyle,
            Areas = certain.Select(knots => Placed(knots, false)).Concat(expectedAreas.Select(knots => Placed(knots, true))).ToEquatableList(),
        };
    }

    // A line kept from `lo` to `hi`: where it leaves them it runs along the edge it crossed, as the area it bounds is cut there.
    private static List<DrawnPoint> HeldLine(List<DrawnPoint> line, double lo, double hi)
    {
        var held = new List<DrawnPoint>();
        for (var i = 0; i < line.Count; i++)
        {
            var p = line[i];
            if (i > 0)
            {
                var q = line[i - 1];
                held.AddRange(new[] { lo, hi }.Where(edge => (q.Y < edge && p.Y > edge) || (q.Y > edge && p.Y < edge))
                    .Select(edge => new DrawnPoint(q.X + (p.X - q.X) * (edge - q.Y) / (p.Y - q.Y), edge)).OrderBy(c => c.X));
            }
            held.Add(new DrawnPoint(p.X, Math.Min(Math.Max(p.Y, lo), hi)));
        }
        return held;
    }

    // From where to where a series' areas follow one another without a gap, on either side of zero and measured or not.
    private static List<(double From, double To)> RunsOf(IEnumerable<PlacedArea> areas)
    {
        var runs = new List<(double From, double To)>();
        foreach (var (from, to) in areas.Select(a => (a.Outer[0].X, a.Outer[^1].X)).OrderBy(a => a.Item1))
            if (runs.Count == 0 || from > runs[^1].To)
                runs.Add((from, to));
            else
                runs[^1] = (runs[^1].From, Math.Max(runs[^1].To, to));
        return runs;
    }

    // The room inside a series' areas about `x` for a label that takes `length` along the positions, moved in from the ends of the plot and of the
    // areas that go on there without a gap: from the lowest their upper edge comes to there to the highest their lower one does, and none where they
    // are shorter than the label.
    private static (double X, double HalfWidth, double From, double To) InsideArea(IEnumerable<PlacedArea> areas, List<(double From, double To)> runs, double x, double length, double plotStart, double plotEnd)
    {
        var run = runs.Where(r => r.From <= x && x <= r.To).DefaultIfEmpty((plotStart, plotEnd)).First();
        var (start, end) = (Math.Max(run.Item1, plotStart), Math.Min(run.Item2, plotEnd));
        var centre = Math.Min(Math.Max(x, start + length / 2), end - length / 2);
        var (a, b) = (centre - length / 2, centre + length / 2);
        var covered = 0d;
        var (from, to) = (double.NegativeInfinity, double.PositiveInfinity);
        foreach (var area in areas)
        {
            var (ends, starts) = (HeightsWithin(area.Outer, a, b), HeightsWithin(area.Inner, a, b));
            if (ends.Heights.Count == 0 || starts.Heights.Count == 0)
                continue;
            covered += ends.Length;
            var (upper, lower) = ends.Heights.Min() + ends.Heights.Max() <= starts.Heights.Min() + starts.Heights.Max() ? (ends, starts) : (starts, ends);
            from = Math.Max(from, upper.Heights.Max());
            to = Math.Min(to, lower.Heights.Min());
        }
        // Not for a hundredth of a pixel the ends were rounded by.
        return covered < length - 0.01 || to <= from ? (centre, length / 2, 0, 0) : (centre, length / 2, from, to);
    }

    // The heights a line comes to from `a` to `b`, its own points' and those at the two ends, and how much of the way it reaches.
    private static (List<double> Heights, double Length) HeightsWithin(EquatableList<DrawnPoint> line, double a, double b)
    {
        var heights = new List<double>();
        var length = 0d;
        // The first of its points, which run from left to right, that is not before `a`.
        var i = 0;
        for (var high = line.Count; i < high;)
        {
            var middle = (i + high) / 2;
            if (line[middle].X < a) i = middle + 1;
            else high = middle;
        }
        for (i = Math.Max(i, 1); i < line.Count && line[i - 1].X <= b; i++)
        {
            var (p, q) = (line[i - 1], line[i]);
            var (from, to) = (Math.Max(p.X, a), Math.Min(q.X, b));
            double At(double x) => q.X == p.X ? q.Y : p.Y + (q.Y - p.Y) * (x - p.X) / (q.X - p.X);
            heights.Add(At(from));
            heights.Add(At(to));
            length += to - from;
        }
        return (heights, length);
    }

    // The lines along the total of a Stack of Levels, where values of both signs stand in it from `from` to `to`: none of its edges is the total there.
    private static IEnumerable<EquatableList<DrawnPoint>> TotalLinesOf(Stack stack, StandingStack standing, VerticalAxis axis, Func<double, double> map, Box plot, double from, double to, double dpr)
    {
        var at = Bars.Along(stack).Where(a => a.X >= from && a.X <= to).ToDictionary(a => a.X);
        if (stack.Shares is not null || !at.Values.Any(a => a.Mixed && a.Total is not null))
            return [];
        var lines = new List<List<DrawnPoint>> { new() };
        var positions = standing.Positions;
        if (stack.Holds)
        {
            (bool, double) TotalOf(double x) => Bars.At(stack, x)?.Total is { } total ? (true, total.ToDouble()) : (false, 0);
            (bool, double) Over(int k) => stack.Members.Any(s => Held.Over(s, positions[k], positions[k + 1]) < 0) ? (false, 0)
                : TotalOf(stack.Members[0].Held == StepSide.Preceding ? positions[k + 1] : positions[k]);
            lines.AddRange(Held.Stairs(positions.Length, Over, k => TotalOf(positions[k])).Select(run => run.Select(c => new DrawnPoint(c.At, c.Holds)).ToList()));
        }
        else
        {
            for (var k = 0; k < positions.Length; k++)
                if (at.TryGetValue(positions[k], out var here) && here.Total is { } total)
                    lines[^1].Add(new DrawnPoint(k, total.ToDouble()));
                else
                    lines.Add([]);
        }
        var along = AlongStack(standing, map);
        return lines.Where(l => l.Count > 1).SelectMany(l => ClipLine(l, axis.Min, axis.Max, false))
            .Select(l => Thinning.Line(l, k => along(k) * dpr).Select(p => new DrawnPoint(along(p.X), YOf(axis, p.Y, plot))).ToEquatableList());
    }

    // What a Stack of Levels must say of itself (ADR-0900): where it is not drawn, and what the line across it is.
    private static IEnumerable<string> AreaNotes(Stack stack, double from, double to)
    {
        if (stack.Shares is { } shares)
        {
            foreach (var note in ShareNotes(stack, shares, from, to))
                yield return note;
            yield break;
        }
        var at = Bars.Along(stack).Where(a => a.X >= from && a.X <= to).ToList();
        var lacking = at.Count(a => a.Total is null);
        if (lacking > 0)
            yield return $"{stack.Name}: not drawn at {(lacking == 1 ? "1 position" : $"{Grouped(lacking)} positions")}, where a series has no value.";
        if (at.Any(a => a.Mixed && a.Total is not null))
            yield return $"{stack.Name}: the line across the stack is its total, where values of both signs stand in it.";
    }

    // The room the chart's bars have (ADR-0750): one width for all of them, from the narrowest gap between two
    // positions that hold a bar and from the panel with the most bars side by side; whether each bar has a
    // device pixel, and the space beside a group too; and how far the first and the last position stand inside the plot.
    private sealed record BarRoom(double Width, bool Fits, double Inset);

    private static BarRoom? BarRoomOf(List<ChartSeries> visible, int? categories, bool logarithmic, double? binWidth, double from, double to, double plotWidth, double lineHeight, double dpr)
    {
        var amounts = visible.Where(Bars.Beside).ToList();
        if (amounts.Count == 0) return null;
        var groups = amounts.GroupBy(s => s.Panel).Max(panel => Bars.PlacesOf(panel).Count);
        // Outlines and dots are read across as well as up, and take more of a place than a bar (ADR-0947).
        var (widest, beside) = amounts.Exists(Shapes.Shaped) ? (Shapes.Widest, Shapes.BesideGroups) : (WidestBar, 1);
        BarRoom Of(double slot, double inset) => new(Math.Min(slot / (groups + beside), widest * lineHeight), slot * dpr >= groups + 1, inset);
        if (categories is { } count) return Of(plotWidth / Math.Max(1, count), 0);
        if (to == from) return Of(plotWidth, 0);
        if (binWidth is { } width)
        {
            // A bar is as wide as its bin, a pixel of the page between it and the next; several share the bin, half a bar's room beside them (ADR-0903).
            var bin = plotWidth * width / (to - from);
            return new(groups > 1 ? bin / (groups + 0.5) : bin >= LeastParted ? bin - 1 : bin, bin * dpr >= (groups > 1 ? groups + 1 : 1), 0);
        }
        double Share(double x) => logarithmic ? Math.Log(x / from) / Math.Log(to / from) : (x - from) / (to - from);
        // Half a position's room is kept at each end of the plot, and the rest is the axis.
        var between = Bars.NarrowestGap(amounts.SelectMany(s => s.Points.Where(p => p.X >= from && p.X <= to).Select(p => Share(p.X)))) ?? LoneShare;
        var slot = plotWidth * between / (1 + between);
        return Of(slot, slot / 2);
    }

    // How far the first and the last position stand inside the plot of an axis on calendar time for its candles to (ADR-0301): half of one row's width.
    private static double CandleInset(List<ChartSeries> visible, double from, double to, double plotWidth)
    {
        var xs = visible.Where(s => s.Kind == SeriesKind.PriceRange).SelectMany(s => s.Bars).Where(b => b.X >= from && b.X <= to).Select(b => b.X).ToList();
        if (xs.Count == 0 || to == from) return 0;
        var between = Bars.NarrowestGap(xs) is { } gap ? gap / (to - from) : LoneShare;
        return plotWidth * between / (1 + between) / 2;
    }

    // Where the bars of one panel stand: each series' place in the group centred on its position. `Alone` says
    // whether one Amount stands alone at each position, or one on each side of it (ADR-0955), so that a pixel can stand for several of its bars, and `Binned` whether they stand in bins,
    // where one that holds nothing shows no bar (ADR-0903).
    private sealed record BarLayout(bool Down, bool Binned, double Width, bool Fits, double PlotLeft, double Dpr, bool Alone, IReadOnlyDictionary<string, double> Offsets);

    private static BarLayout BarLayoutOf(List<ChartSeries> members, BarRoom room, double plotLeft, double dpr, ChartAxis axis)
    {
        var (places, count) = Bars.PlacesOf(members);
        return new BarLayout(axis.Down, axis.BinWidth is not null, room.Width, room.Fits, plotLeft, dpr,
            members.Where(Bars.Beside).GroupBy(s => s.Mirrored).All(side => side.Count() == 1) && !members.Any(s => s.Kind == SeriesKind.Change),
            places.ToDictionary(p => p.Key, p => (p.Value - (count - 1) / 2d) * room.Width));
    }

    // The narrowest box whose median, whiskers and outline are told apart, in pixels (ADR-0907).
    private const double NarrowestBox = 3;

    // The most two boxes side by side stand apart, in pixels, so that their outlines are two.
    private const double WidestApart = 4;

    // Whether what is drawn in a bar's place beside the bar itself can be told from it: a box, a Span, a target's line.
    private static bool PlaceFits(BarLayout laid) => laid.Fits && laid.Width >= NarrowestBox;

    // How wide the bars of a series are: all of their places, but for those a target's line runs across (ADR-0909).
    private static double WidthOfBars(ChartSeries s, BarLayout laid) => s.Target is null || !PlaceFits(laid) ? laid.Width : laid.Width * Targets.MeasureShare;

    private static double BoxHalfWidth(BarLayout laid) => (laid.Width - Math.Min(WidestApart, laid.Width / 5)) / 2;

    // A Distribution's boxes in their places (ADR-0907); none where they would be too narrow to read, since no two can be made one.
    private static SeriesPiece BoxPiece(ChartSeries s, SeriesLook look, SeriesDrawing drawing, VerticalAxis axis, Func<double, double> map, Box plot, double from, double to, BarLayout laid,
        double lineHeight, double shared)
    {
        var piece = new SeriesPiece(s.Id, s.Name, s.EffectiveKeys, look, s.Kind, false, EquatableList<EquatableList<DrawnPoint>>.Empty,
            EquatableList<DrawnMarker>.Empty, EquatableList<(double, double)>.Empty, EquatableList<PixelSummary>.Empty);
        if (!PlaceFits(laid)) return piece;
        double Y(double v) => YOf(axis, Math.Min(Math.Max(v, axis.Min), axis.Max), plot);
        // Whether the axis shows any of what lies from one value up to another.
        bool Seen(double lower, double upper) => lower <= axis.Max && upper >= axis.Min;
        var halfWidth = BoxHalfWidth(laid);
        var lanes = Shapes.LanesAbout(s, halfWidth, lineHeight);
        PlacedBox Placed(DrawnBox b)
        {
            var x = map(b.X) + laid.Offsets[s.Id];
            var densest = s.Distribution?.Widths == OutlineWidths.Shared ? shared : b.Outline.Select(o => o.Density).DefaultIfEmpty(0).Max();
            var swarm = lanes.Dots is null ? (Dots: EquatableList<PlacedDot>.Empty, Crowded: false)
                : Shapes.Swarm(b.Values.Where(v => OnAxis(axis, v)).Select(v => (Y(v), v < b.Low || v > b.High)).ToList(), x, lanes.Dots, lineHeight, laid.Dpr);
            (double Box, double End)[] whiskers = [(b.LowerQuartile, b.Low), (b.UpperQuartile, b.High)];
            // Those on one device pixel are one circle.
            var pixels = new HashSet<double>();
            return new PlacedBox(x, halfWidth, b.X, b.Point,
                Seen(b.LowerQuartile, b.UpperQuartile) ? (Y(b.LowerQuartile), Y(b.UpperQuartile)) : null,
                OnAxis(axis, b.Median) ? Y(b.Median) : null,
                whiskers.Where(w => w.Box != w.End && Seen(Math.Min(w.Box, w.End), Math.Max(w.Box, w.End))).Select(w => (Y(w.Box), Y(w.End))).ToEquatableList(),
                whiskers.Where(w => OnAxis(axis, w.End)).Select(w => Y(w.End)).ToEquatableList(),
                b.Mean is { } mean && OnAxis(axis, mean) ? Y(mean) : null,
                b.Beyond.Where(v => OnAxis(axis, v)).Select(Y).Where(height => pixels.Add(Math.Floor(height * laid.Dpr))).ToEquatableList())
            {
                BodyHalfWidth = lanes.Body,
                Outline = lanes.Outline is null ? EquatableList<DrawnPoint>.Empty : Shapes.About(b.Outline, axis.Min, axis.Max, x, lanes.Outline, densest, Y),
                Dots = swarm.Dots,
                Crowded = swarm.Crowded,
            };
        }
        return piece with
        {
            Boxes = drawing.Boxes.Where(b => b.X >= from && b.X <= to && double.IsFinite(map(b.X)) && Seen(b.Reach.Low, b.Reach.High)).Select(Placed)
                .Where(b => b.Body is not null || b.Whiskers.Count + b.BeyondY.Count > 0 || b.MeanY is not null).ToEquatableList(),
        };
    }

    // A Span series' Spans in their places (ADR-0908); none where they would be too narrow to read, as boxes are.
    private static SeriesPiece SpanPiece(ChartSeries s, SeriesLook look, SeriesDrawing drawing, VerticalAxis axis, Func<double, double> map, Box plot, double from, double to, BarLayout laid)
    {
        var piece = new SeriesPiece(s.Id, s.Name, s.EffectiveKeys, look, s.Kind, false, EquatableList<EquatableList<DrawnPoint>>.Empty,
            EquatableList<DrawnMarker>.Empty, EquatableList<(double, double)>.Empty, EquatableList<PixelSummary>.Empty);
        if (!PlaceFits(laid)) return piece;
        double Y(double v) => YOf(axis, Math.Min(Math.Max(v, axis.Min), axis.Max), plot);
        double? Shown(double? value) => value is { } v && OnAxis(axis, v) ? Y(v) : null;
        PlacedSpan Placed(DrawnSpan b)
        {
            var (low, high) = b.Reach;
            return new PlacedSpan(map(b.X) + laid.Offsets[s.Id], BoxHalfWidth(laid), b.X, b.Point,
                b.From is not null && b.To is not null && low <= axis.Max && high >= axis.Min ? (Y(low), Y(high)) : null, Shown(b.From), Shown(b.To), s.Ends is not null);
        }
        return piece with
        {
            Spans = drawing.Spans.Where(b => b.X >= from && b.X <= to && double.IsFinite(map(b.X))).Select(Placed)
                .Where(b => b.Body is not null || b.FromY is not null || b.ToY is not null).ToEquatableList(),
        };
    }

    // What a series draws in its place at a position: its bar there, or its box or Span with all that belongs to it.
    private static (double X, double HalfWidth, double BaseY, double EndY)? BarAt(SeriesPiece of, double at, double lineHeight)
    {
        if (of.Boxes.FirstOrDefault(b => b.Position == at) is { } box)
        {
            var (top, foot) = box.Extent;
            // The circle a value beyond the whiskers is drawn as reaches past its height.
            var r = lineHeight / 7;
            return (box.X, box.HalfWidth, foot + r, top - r);
        }
        if (of.Spans.FirstOrDefault(b => b.Position == at) is { } span)
        {
            var (top, foot) = span.Extent;
            // The circles two named ends are drawn as reach past their heights.
            var r = span.Paired ? lineHeight / 4 : 0;
            return (span.X, span.HalfWidth, foot + r, top - r);
        }
        // With the line it is read against (ADR-0909), which its frame would else run along or cut.
        var line = of.Targets.FirstOrDefault(t => t.Position == at);
        return of.Bars.Where(b => b.From <= at && at <= b.To).Select(b => ((double, double, double, double)?)(line is null ? (b.X, b.HalfWidth, b.BaseY, b.EndY)
            : (b.X, line.HalfWidth, Math.Max(Math.Max(b.BaseY, b.EndY), line.Y), Math.Min(Math.Min(b.BaseY, b.EndY), line.Y)))).FirstOrDefault();
    }

    // What a panel's Distributions and Spans say of themselves, or where those are too narrow to be drawn that they are (ADR-0907, ADR-0908).
    private static IEnumerable<string> BoxNotes(List<ChartSeries> members, BarLayout laid, double from, double to)
    {
        var roomy = BoxHalfWidth(laid) >= Shapes.Narrowest;
        if (PlaceFits(laid))
            return Distributions.Notes(members, from, to, roomy)
                .Concat(members.Where(s => !roomy && Shapes.Shaped(s)).Select(s => $"{s.Name}: the boxes have no room about them, and are drawn alone."))
                .Concat(Spans.Notes(members, from, to));
        (int Count, string One, string Many)[] held =
            [(members.Sum(s => Distributions.Of(s).Count(b => b.X >= from && b.X <= to)), "box", "boxes"), (members.Sum(s => Spans.Of(s).Count(b => b.X >= from && b.X <= to)), "span", "spans")];
        return held.Where(h => h.Count > 0).Select(h =>
            $"{(h.Count == 1 ? $"1 {h.One} does" : $"{Grouped(h.Count)} {h.Many} do")} not fit; narrow the range or {(laid.Down ? "make the chart taller" : "widen the chart")}.");
    }

    private static SeriesPiece BarPiece(ChartSeries s, SeriesLook look, SeriesDrawing drawing, VerticalAxis axis, Func<double, double> map, Box plot, double from, double to, BarLayout laid, int forecastStyle)
    {
        // A bar is cut at the axis' edge where the range was narrowed (ADR-0290), and left out where it stands past it.
        double Y(double v) => YOf(axis, Math.Min(Math.Max(v, axis.Min), axis.Max), plot);
        double Seen(double baseY, double endY, bool below) => laid.Binned && endY == baseY ? endY : VisibleEnd(baseY, endY, below, plot, axis.Lies);
        SeriesPiece Of(IEnumerable<PlacedBar> placed, IEnumerable<PixelSummary> thinned) =>
            new(s.Id, s.Name, s.EffectiveKeys, look, s.Kind, false, EquatableList<EquatableList<DrawnPoint>>.Empty,
                EquatableList<DrawnMarker>.Empty, EquatableList<(double, double)>.Empty, thinned.ToEquatableList()) { Bars = placed.ToEquatableList(), ForecastLineStyle = forecastStyle };

        var bars = drawing.Bars.Where(b => b.X >= from && b.X <= to && double.IsFinite(map(b.X))).ToList();
        if (laid.Fits)
        {
            var offset = laid.Offsets[s.Id];
            var width = WidthOfBars(s, laid);
            var lines = (width == laid.Width ? null : s.Target)?.Values
                .Where(t => t.X >= from && t.X <= to && double.IsFinite(map(t.X)) && t.Value is { } held && OnAxis(axis, held.ToDouble()))
                .Select(t => new PlacedTarget(map(t.X) + offset, BoxHalfWidth(laid), Y(t.Value!.Value.ToDouble()), t.X)) ?? [];
            var shown = bars.Where(b => Math.Max(b.Base, b.End) >= axis.Min && Math.Min(b.Base, b.End) <= axis.Max).ToList();
            return Of(shown.Select(b =>
            {
                var baseY = Y(b.Base);
                return new PlacedBar(map(b.X) + offset, width / 2, baseY, s.Stack is null ? Seen(baseY, Y(b.End), s.Mirrored || b.End < b.Base) : Y(b.End), b.Point, 1, b.X, b.X, b.Role,
                    Forecasts.At(s, b.X) is not null);
            }), []) with { Targets = lines.ToEquatableList(), Joins = s.Kind == SeriesKind.Change ? JoinsOf(s, bars, axis, x => map(x) + offset, laid.Width / 2, plot).ToEquatableList() : EquatableList<PlacedJoin>.Empty };
        }
        if (!laid.Alone) return Of([], []) with { ForecastLineStyle = 0 };
        // Several bars on one device pixel are the column they would paint together: from the lowest to the
        // highest, zero included (ADR-0254).
        var summaries = new List<PixelSummary>();
        var columns = new List<PlacedBar>();
        foreach (var column in bars.OrderBy(b => b.X).GroupBy(b => Math.Floor((map(b.X) - laid.PlotLeft) * laid.Dpr)))
        {
            var held = column.ToList();
            var (first, last) = (held[0], held[^1]);
            var lo = Math.Min(0, held.Min(b => b.End));
            var hi = Math.Max(0, held.Max(b => b.End));
            if (hi >= axis.Min && lo <= axis.Max)
            {
                var up = !s.Mirrored && (hi > 0 || lo == 0);
                var baseY = Y(up ? lo : hi);
                columns.Add(new PlacedBar(laid.PlotLeft + (column.Key + 0.5) / laid.Dpr, 0.5 / laid.Dpr, baseY, Seen(baseY, Y(up ? hi : lo), !up),
                    held.Count == 1 ? first.Point : -1, held.Count, first.X, last.X, BarRole.Amount,
                    // A column that holds a forecast is drawn as one: a value expected is never drawn as one measured (ADR-0812).
                    held.Any(b => Forecasts.At(s, b.X) is not null)));
            }
            if (held.Count > 1)
            {
                var (min, max) = (held.Min(b => b.End), held.Max(b => b.End));
                summaries.Add(s.Mirrored ? new PixelSummary(first.X, last.X, 0 - max, 0 - min, held.Count) : new PixelSummary(first.X, last.X, min, max, held.Count));
            }
        }
        return Of(columns, summaries);
    }

    // The lines that join each bar of a walk to the next, where it stands between them; none over a change with no
    // value, after which nobody knows (ADR-0751).
    private static IEnumerable<PlacedJoin> JoinsOf(ChartSeries s, List<DrawnBar> bars, VerticalAxis axis, Func<double, double> across, double half, Box plot)
    {
        var drawn = bars.ToDictionary(b => b.Point);
        DrawnBar? before = null;
        foreach (var step in Walks.Of(s))
        {
            if (step.Part == WalkPart.Change && step.Value is null) before = null;
            if (!drawn.TryGetValue(step.Point, out var bar)) continue;
            if (before is { } last && last.End >= axis.Min && last.End <= axis.Max)
            {
                var (from, to) = (across(last.X), across(bar.X));
                var way = to < from ? -half : half;
                yield return new PlacedJoin(from + way, to - way, YOf(axis, last.End, plot));
            }
            before = bar;
        }
    }

    // What a walk says of itself, and that its totals' bars do not show their size on an axis away from zero (ADR-0751).
    private static IEnumerable<string> ChangeNotes(ChartSeries s, ChartAxis axis, VerticalAxis vertical, double from, double to)
    {
        foreach (var note in Walks.Notes(s, axis, from, to)) yield return note;
        if ((vertical.Min > 0 || vertical.Max < 0) && Walks.Bars(s).Any(b => b.Role == BarRole.Total && b.X >= from && b.X <= to))
            yield return $"{s.Name}: the axis does not reach zero, so its totals' bars do not show their size.";
    }

    // A bar shorter than two pixels is drawn two high, so that zero stands out of the axis' line and is not taken for a
    // missing value.
    private static double VisibleEnd(double baseY, double endY, bool below, Box plot, bool lies) =>
        Math.Abs(endY - baseY) >= 2 ? endY
        : lies ? (below || baseY + 2 > plot.X + plot.Width ? baseY - 2 : baseY + 2)
        : below || baseY - 2 < plot.Y ? baseY + 2 : baseY - 2;

    // What a panel's bars must say of themselves (ADR-0750): bars that do not fit, a Stack that lacks a value, and
    // what the line across a Stack of both signs is.
    private static IEnumerable<string> StackNotes(List<ChartSeries> members, List<Stack> stacks, BarLayout laid, double from, double to)
    {
        if (!laid.Fits && !laid.Alone)
        {
            var positions = members.Where(Bars.Drawn).SelectMany(s => s.Points.Select(p => p.X)).Where(x => x >= from && x <= to).Distinct().Count();
            if (positions > 0)
                yield return $"The bars at {Grouped(positions)} positions do not fit; narrow the range or {(laid.Down ? "make the chart taller" : "widen the chart")}.";
            yield break;
        }
        // Elsewhere a zero shows a bar and a missing value none; in bins neither does, so the missing ones are said (ADR-0903).
        foreach (var s in members.Where(s => laid.Binned && Bars.Drawn(s) && s.Stack is null))
            if (s.Points.Count(p => p.Y is null && p.X >= from && p.X <= to) is > 0 and var missing)
                yield return $"{s.Name}: {(missing == 1 ? "1 bin has no value." : $"{Grouped(missing)} bins have no value.")}";
        foreach (var note in BackToBack.Notes(members, from, to)) yield return note;
        foreach (var stack in stacks.Where(stack => !stack.OfLevels))
        {
            if (stack.Shares is { } shares)
            {
                foreach (var note in ShareNotes(stack, shares, from, to))
                    yield return note;
                continue;
            }
            if (stack.Members.Count < 2) continue;
            var at = Bars.Along(stack).Where(a => a.X >= from && a.X <= to).ToList();
            var lacking = at.Count(a => a.Total is null);
            if (lacking > 0)
                yield return $"{stack.Name}: {(lacking == 1 ? $"1 stack lacks a {Bars.LackOf(stack)}, so it has no total." : $"{Grouped(lacking)} stacks lack a {Bars.LackOf(stack)}, so they have no total.")}";
            if (at.Any(a => a.Mixed && a.Total is not null))
                yield return $"{stack.Name}: the line across a stack marks its total, where values of both signs stand in it.";
        }
    }

    // What the heights of a Stack of shares are, and where it has none and why (ADR-0901).
    private static IEnumerable<string> ShareNotes(Stack stack, Shares shares, double from, double to)
    {
        yield return $"{stack.Name}: drawn as shares of its total{(stack.Members.Count < shares.Of.Members.Count ? ", hidden series included" : "")}.";
        var without = Bars.Along(shares.Of).Where(a => a.X >= from && a.X <= to).Select(Shares.LackAt).ToList();
        foreach (var (lack, where) in new[] { (Shares.Lack.Missing, $"where a series has no {Bars.LackOf(shares.Of)}"), (Shares.Lack.Mixed, "where values of both signs stand in it"), (Shares.Lack.Zero, "where its total is zero") })
            if (without.Count(w => w == lack) is > 0 and var count)
                yield return $"{stack.Name}: no shares at {(count == 1 ? "1 position" : $"{Grouped(count)} positions")}, {where}.";
    }

    private static IEnumerable<PlacedTotal> TotalsOf(List<Stack> stacks, BarLayout laid, VerticalAxis? left, VerticalAxis? right, Func<double, double> map, Box plot, double from, double to)
    {
        if (!laid.Fits) yield break;
        foreach (var stack in stacks.Where(stack => !stack.OfLevels && stack.Members.Count > 1 && stack.Shares is null))
        {
            var first = stack.Members[0];
            var axis = first.Axis == AxisSide.Right ? right! : left!;
            foreach (var a in Bars.Along(stack))
            {
                var x = map(a.X) + laid.Offsets[first.Id];
                if (!a.Mixed || a.Total is not { } sum || a.X < from || a.X > to || !double.IsFinite(x)) continue;
                var total = sum.ToDouble();
                if (total >= axis.Min && total <= axis.Max)
                    yield return new PlacedTotal(stack.Name, a.X, x, laid.Width / 2, YOf(axis, total, plot));
            }
        }
    }

    private static string Grouped(int n) => n.ToString("N0", CultureInfo.InvariantCulture);

    // Past one point a device pixel, whiskers become the band, thinned to the lowest lower and the
    // highest upper per pixel column, so no interval is dropped where markers are (ADR-0303).
    private static (List<DrawnWhisker> Whiskers, List<IReadOnlyList<DrawnWhisker>> Bands) Intervals(SeriesDrawing inRange, Func<double, double> toPixel, int devicePixels)
    {
        var whiskers = inRange.Whiskers.ToList();
        var bands = inRange.Bands.ToList();
        if (whiskers.Count > devicePixels) { bands = [whiskers]; whiskers = []; }
        if (bands.Sum(b => b.Count) <= devicePixels) return (whiskers, bands);
        return (whiskers, bands.Select(b => (IReadOnlyList<DrawnWhisker>)b.GroupBy(w => Math.Floor(toPixel(w.X)))
            .Select(g => new DrawnWhisker((g.First().X + g.Last().X) / 2, g.Min(w => w.Lower), g.Max(w => w.Upper))).ToList()).ToList());
    }

    // A candle centred on what it stands for, 70% as wide: one row's width, or a merged candle's rows
    // from first to last (ADR-0302).
    private static (double X, double Half) Extent(double from, double to, Func<double, double> map, double rowWidth)
    {
        var a = map(from) - rowWidth / 2;
        var b = map(to) + rowWidth / 2;
        return ((a + b) / 2, Math.Max(0.5, BodyShare / 2 * (b - a)));
    }

    // Where a candle, or a run of boxes, stands along the positions, from its first position to its last: its middle, and half of its width.
    private delegate (double X, double Half) Across(double from, double to);

    // From where to where a candle reaches up the axis. An X and an O are centred on their price, and reach half a box past it (ADR-0943).
    private static double[] ReachIn(PriceBoxes? boxes, DrawnCandle c, bool logarithmic)
    {
        if (boxes?.As != BoxShape.Columns) return [c.Low, c.High];
        var half = boxes.Size.ToDouble() / 2;
        return [logarithmic && c.Low <= half ? c.Low : c.Low - half, c.High + half];
    }

    // The runs of boxes in range, or none where a brick or a column would have less than three device pixels (ADR-0943).
    private static (List<DrawnCandle> Candles, CandlePeriod Period, string? Unfit) RunsIn(ChartSeries s, PriceBoxes boxes, Slots slots, int devicePixels)
    {
        if (slots.Places * 3 > devicePixels)
            return ([], CandlePeriod.Row, $"{s.Name}: {Grouped(slots.Places)} {(boxes.As == BoxShape.Bricks ? "bricks" : "columns")} do not fit; narrow the range, widen the chart or take a larger box.");
        var runs = s.Bars.Where(b => slots.RoomOf(b.X) is not null).ToList();
        return (runs.Count == 0 ? [] : PriceRanges.Candles(s, runs[0].X, runs[^1].X, CandlePeriod.Row), CandlePeriod.Row, null);
    }

    // What each run draws: its bricks one past the other, its column's marks, or the column as one bar where a mark has less than five device pixels either way.
    private static EquatableList<PlacedBrick> BricksOf(PriceBoxes boxes, IReadOnlyList<DrawnCandle> runs, VerticalAxis axis, Box plot, Across across, double dpr)
    {
        double Y(double v) => YOf(axis, Math.Min(Math.Max(v, axis.Min), axis.Max), plot);
        var box = boxes.Size.ToDouble();
        return runs.SelectMany(run =>
        {
            var (x, half) = across(run.From, run.To);
            var (open, close, rising) = (run.Open ?? run.Close, run.Close, run.Rising);
            var count = Boxes.In(boxes.Size, open, close);
            PlacedBrick Brick(BrickShape shape, double at, double halfWidth, double a, double b) => new(shape, at, halfWidth, Math.Min(a, b), Math.Max(a, b), rising, run.From);
            if (boxes.As == BoxShape.Bricks)
                return Enumerable.Range(0, count).Select(i =>
                    Brick(BrickShape.Bar, x + half * ((2 * i + 1) / (double)count - 1), half / count, Y(open + (close - open) * i / count), Y(open + (close - open) * (i + 1) / count)));
            count++;
            var (low, high) = (run.Low - box / 2, run.High + box / 2);
            double At(int i) => Y(low + (high - low) * i / count);
            var height = Math.Abs(At(count) - At(0)) / count;
            return 2 * half * dpr < LeastMark || height * dpr < LeastMark ? [Brick(BrickShape.Bar, x, half * BodyShare, At(0), At(count))]
                : Enumerable.Range(0, count).Select(i => Brick(rising ? BrickShape.X : BrickShape.O, x, Math.Min(half, height), At(i), At(i + 1)));
        }).ToEquatableList();
    }

    // The fewest device pixels an X or an O is told by, either way. One is at most twice as wide as it is high, past which rows of them read as stripes.
    private const double LeastMark = 5;

    // The width of one row in pixels: the narrowest gap between neighbouring candles.
    private static double RowWidth(List<ChartSeries> visible, ChartAxis axis, Func<double, double> map, double from, double to, double plotWidth)
    {
        var xs = visible.Where(s => s.Kind == SeriesKind.PriceRange).SelectMany(s => s.Bars.Select(b => b.X)).Where(x => x >= from && x <= to).Distinct().Order().ToList();
        if (xs.Count < 2) return plotWidth / 10;
        var gap = double.PositiveInfinity;
        for (var i = 1; i < xs.Count; i++) gap = Math.Min(gap, map(xs[i]) - map(xs[i - 1]));
        return double.IsFinite(gap) && gap > 0 ? gap : plotWidth / xs.Count;
    }

    // The first of the market's periods whose candles fit three device pixels each, or the Consumer's
    // fixed one, which says so when it does not fit (ADR-0302).
    private static (List<DrawnCandle> Candles, CandlePeriod Period, string? Unfit) Merge(ChartSeries s, double from, double to, int devicePixels)
    {
        var most = Math.Max(1, devicePixels / 3);
        int Count(CandlePeriod period, int limit) => PriceRanges.Count(s, from, to, period, limit);
        static string N(int count) => count.ToString("N0", CultureInfo.InvariantCulture);
        if (s.MergeTo is { } fixedPeriod)
        {
            var what = fixedPeriod == CandlePeriod.Row ? "rows" : PriceRanges.Name(fixedPeriod).ToLowerInvariant() + " candles";
            if (!PriceRanges.Makes(s, fixedPeriod)) return ([], fixedPeriod, $"{s.Name}: rows {PriceRanges.Apart(s)} apart make no {what}.");
            var count = Count(fixedPeriod, int.MaxValue);
            return count <= most ? (PriceRanges.Candles(s, from, to, fixedPeriod), fixedPeriod, null)
                : ([], fixedPeriod, $"{s.Name}: {N(count)} {what} do not fit; narrow the range.");
        }
        // A period is counted only until it is known not to fit, so a long run of minutes costs no candles that are not drawn.
        foreach (var period in PriceRanges.Periods)
            if (PriceRanges.Makes(s, period) && Count(period, most + 1) <= most) return (PriceRanges.Candles(s, from, to, period), period, null);
        // Not even years fit: nothing is drawn in slivers, and the chart says so (ADR-0302).
        return ([], CandlePeriod.Year, $"{s.Name}: {N(Count(CandlePeriod.Year, int.MaxValue))} yearly candles do not fit; narrow the range or widen the chart.");
    }

    private static PanelScene VolumePanel(string name, ChartSeries s, SeriesLook look, List<DrawnCandle> candles, Across across, Box plot, double lineHeight,
        IEnumerable<PlacedReferenceLine> lines)
    {
        var max = candles.Count == 0 ? 1 : Math.Max(candles.Max(c => c.Volume ?? 0), 0);
        // Its series' code is its prices', not its volume's (ADR-0810).
        var (upright, _, _, _) = UprightAxes(count =>
        {
            var (lo, hi, step) = OrItsEnds(TickLayout.Nice, 0, max == 0 ? 1 : max, count);
            return (Axis(AxisSide.Left, new(lo, hi, step, true, false), plot, false, null), null, false, []);
        }, lineHeight);
        var axis = upright!;
        var bars = candles.Where(c => c.Volume is not null).Select(c =>
        {
            var (x, half) = across(c.From, c.To);
            return new PlacedVolume(x, half, YOf(axis, c.Volume!.Value, plot), YOf(axis, 0, plot), c.Rising, c.Unchanged, c.Rows, c.From, c.To);
        }).ToEquatableList();
        var piece = new SeriesPiece(s.Id, name, s.EffectiveKeys, look, s.Kind, false, EquatableList<EquatableList<DrawnPoint>>.Empty,
            EquatableList<DrawnMarker>.Empty, EquatableList<(double, double)>.Empty, EquatableList<PixelSummary>.Empty) { Volumes = bars };
        return new PanelScene(name, plot, axis, null, YOf(axis, 0, plot), new[] { piece }.ToEquatableList(), EquatableList<LegendEntry>.Empty) { VolumeOf = s.Id, ReferenceLines = lines.ToEquatableList() };
    }

    private static string TitleOf(ChartAxis axis, PriceBoxes? boxes, IEnumerable<(CandlePeriod Period, bool Fixed)> periods)
    {
        var title = axis.Title.Length > 0 ? axis.Title : boxes is not null ? (axis.Clock == AxisClock.Day ? "Date" : "Time") : axis.Packed ? (axis.Clock == AxisClock.Day ? "Trading days" : "Trading hours") : periods.Any(p => p.Period != CandlePeriod.Row) ? (axis.Clock == AxisClock.Day ? "Date" : "Time") : "";
        if (boxes is not null) title += boxes.As == BoxShape.Bricks ? " (one place a brick)" : " (one place a column)";
        else if (axis.Packed) title += axis.Clock == AxisClock.Day ? " (closed days packed)" : " (closed hours packed)";
        if (periods.Where(p => p.Period != CandlePeriod.Row).Distinct().ToList() is [var (period, isFixed)])
            title += $" · {PriceRanges.Name(period)} (merged from rows{(isFixed ? "" : " to fit")})";
        return title;
    }

    // A series' name in its legend, with its interval's meaning (ADR-0303).
    internal static string LegendName(ChartSeries s) => (s.Interval?.Meaning, s.XInterval?.Meaning) switch
    {
        (null, null) => s.Name,
        ({ } y, null) => $"{s.Name} ({y})",
        (null, { } x) => $"{s.Name} (x: {x})",
        ({ } y, { } x) when y == x => $"{s.Name} ({y})",
        ({ } y, { } x) => $"{s.Name} (y: {y}; x: {x})",
    };

    // The bounds a series hands in, with values (ADR-0303, ADR-0304).
    private static IEnumerable<double> BoundValues(SeriesInterval? interval) =>
        interval?.Bounds.SelectMany(b => new[] { b.Lower, b.Upper }).OfType<ChartValue>().Select(v => v.ToDouble()) ?? [];

    // A bound a logarithmic axis cannot place: one at or below zero (ADR-0304).
    private static (double X, double Bound)? LowBound(SeriesInterval? interval) =>
        interval?.Bounds.SelectMany(b => new[] { b.Lower, b.Upper }.OfType<ChartValue>().Select(v => (b.X, v.ToDouble()))).Where(e => !(e.Item2 > 0))
            .Select(e => ((double, double)?)e).FirstOrDefault();

    // The packed axis's slots: each row of a Price Range with a value (ADR-0301).
    internal static IEnumerable<double> PackedSessions(ChartDefinition d) =>
        d.Series.Where(s => s.Kind == SeriesKind.PriceRange)
            .SelectMany(s => { var hasOpen = PriceRanges.HasOpen(s); return s.Bars.Where(b => PriceRanges.Whole(b, hasOpen)).Select(b => b.X); })
            .Distinct();

    private static (double Lower, double Upper) Ordered(double a, double b) => (Math.Min(a, b), Math.Max(a, b));

    // Merged marks carry the union of their intervals, so none is dropped (ADR-0304).
    private static (double Lower, double Upper)? Union((double Lower, double Upper)? a, (double Lower, double Upper)? b) =>
        a is { } p ? b is { } q ? (Math.Min(p.Lower, q.Lower), Math.Max(p.Upper, q.Upper)) : p : b;

    // Past the pixels, an Observation's marks centred on one device pixel are one mark, which says how
    // many it stands for (ADR-0290). The first point drawn there names it.
    private static List<DrawnMarker> Merged(IEnumerable<DrawnMarker> marks, double dpr)
    {
        var at = new Dictionary<(long, long, int?, double?, bool), int>();
        var kept = new List<DrawnMarker>();
        foreach (var m in marks)
        {
            // Marks merge only where they look alike, so no colour or size is lost to a merge (ADR-0320).
            var cell = ((long)Math.Floor(m.X * dpr), (long)Math.Floor(m.Y * dpr), m.Band, m.Radius, m.Filled);
            if (at.TryGetValue(cell, out var i))
                kept[i] = kept[i] with { Count = kept[i].Count + m.Count, YBounds = Union(kept[i].YBounds, m.YBounds), XBounds = Union(kept[i].XBounds, m.XBounds) };
            else
            {
                at[cell] = kept.Count;
                kept.Add(m);
            }
        }
        return kept;
    }

    // A line cut where it leaves [lo, hi], each piece ending on the edge it crosses.
    // On a logarithmic axis the segment is straight in the logarithm, so the crossing is found there.
    private static IEnumerable<IReadOnlyList<DrawnPoint>> ClipLine(IReadOnlyList<DrawnPoint> line, double lo, double hi, bool logarithmic)
    {
        // An axis ends at its last tick, which a value as computed may stand a rounding error past: 2.5 a fifth of a year is 12.500000000000002 a year.
        var reach = Math.Abs(hi - lo) * 1e-9;
        bool Inside(DrawnPoint p) => p.Y >= lo - reach && p.Y <= hi + reach;
        if (line.All(Inside)) { yield return line; yield break; }
        var piece = new List<DrawnPoint>();
        double T(double v) => logarithmic ? Math.Log(v) : v;
        DrawnPoint Cross(DrawnPoint a, DrawnPoint b, double edge) => new(a.X + (b.X - a.X) * (T(edge) - T(a.Y)) / (T(b.Y) - T(a.Y)), edge);
        for (var i = 0; i < line.Count; i++)
        {
            var p = line[i];
            var inside = Inside(p);
            if (i > 0)
            {
                var q = line[i - 1];
                var qInside = Inside(q);
                if (qInside && !inside) piece.Add(Cross(q, p, p.Y > hi ? hi : lo));
                else if (!qInside && inside) piece.Add(Cross(q, p, q.Y > hi ? hi : lo));
                else if ((q.Y < lo && p.Y > hi) || (q.Y > hi && p.Y < lo))
                {
                    piece.Add(Cross(q, p, q.Y > hi ? hi : lo));
                    piece.Add(Cross(q, p, q.Y > hi ? lo : hi));
                }
            }
            if (inside) piece.Add(p);
            else if (piece.Count > 0)
            {
                if (piece.Count > 1) yield return piece;
                piece = [];
            }
        }
        if (piece.Count > 1) yield return piece;
    }

    private static string PositionSaid(ChartAxis axis, AxisStyle style, double x) =>
        style.Placement == TickPlacement.Tenors && !axis.Writes && axis.Values == AxisValues.Numbers && axis.Named.All(n => n.Position != x) ? TickLayout.Tenor(x) : axis.Write(x);
}
