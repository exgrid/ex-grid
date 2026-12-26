using System.Globalization;

namespace ExChart.Engine;

/// <summary>
/// The labels a series writes beside its points (ADR-0813), and a Stack past its end (ADR-0817): which points it names, what each
/// label says, where each stands so that none lies over another, and what the Notes say of those left out.
/// </summary>
internal static class PointLabelling
{
    /// <summary>Where a label stands against its point.</summary>
    public enum Side { Above, Below, Left, Right }

    /// <summary>
    /// Where a label stands at a bar (ADR-0817): past its end or inside at its end, past its end alone as a Stack's total does, or in the
    /// middle of a Stack's part, a bar or an area (ADR-0900).
    /// </summary>
    public enum AtBar { End, Past, Middle }

    /// <summary>A point a series labels, in the axes' own units.</summary>
    /// <param name="At">Which of the points asked for it is.</param>
    /// <param name="Height">Its height as drawn.</param>
    /// <param name="From">Where it starts across: its position, or its step's or its candle's first.</param>
    /// <param name="To">Where it ends.</param>
    /// <param name="Point">The index of the series' point, or -1 for a candle's price and a Stack's total.</param>
    /// <param name="Text">What the label says.</param>
    /// <param name="Side">The side it is tried at first, on an axis that runs across.</param>
    /// <param name="AtBar">Where it stands at a bar, or null beside a point.</param>
    public sealed record LabelledPoint(LabelAt At, double Height, double From, double To, int Point, string Text, Side Side, AtBar? AtBar);

    /// <summary>A label to place, in pixels.</summary>
    /// <param name="Label">The point it stands beside.</param>
    /// <param name="Side">The side it is tried at first: the point's own, turned where the axis runs down.</param>
    /// <param name="X">The point's place across.</param>
    /// <param name="Y">Its height.</param>
    /// <param name="Reach">How far what is drawn at the point reaches up and down from it.</param>
    /// <param name="Across">How far it reaches to each side.</param>
    /// <param name="Bar">The bar it stands at the end or in the middle of (ADR-0817), or null.</param>
    public sealed record ToPlace(LabelledPoint Label, Side Side, double X, double Y, double Reach, double Across, Rect? Bar);

    /// <summary>The labels a series, or a Stack, asks for in one panel, ready to place.</summary>
    /// <param name="Name">The series' or the Stack's name.</param>
    /// <param name="Series">The series, or null for a Stack.</param>
    /// <param name="Labels">Its labels, in the order they are placed.</param>
    public sealed record Asked(string Name, ChartSeries? Series, List<ToPlace> Labels);

    /// <summary>What a panel's labels are placed in.</summary>
    /// <param name="Plot">The panel's plot.</param>
    /// <param name="Drawn">Everything its series draw, which a label crosses as little of as it can.</param>
    /// <param name="Marks">Its series' marks and the points labelled, which no label covers.</param>
    /// <param name="Bars">Its bars, no longer one of which a bar's label stands over (ADR-0817).</param>
    /// <param name="End">The width at the plot's right that a last value may take; 0 where an axis or nothing stands there.</param>
    /// <param name="Beside">Whether a last value stands beside its point even at the plot's right, as on categories.</param>
    /// <param name="LineHeight">A label's height.</param>
    /// <param name="TextWidth">A label's estimated width.</param>
    public sealed record Room(Box Plot, DrawnColumns Drawn, DrawnColumns Marks, DrawnColumns Bars, double End, bool Beside, double LineHeight, Func<string, double> TextWidth);

    /// <summary>How a series' or a Stack's labels fared.</summary>
    /// <param name="Name">The series' or the Stack's name.</param>
    /// <param name="Series">The series, or null for a Stack.</param>
    /// <param name="Asked">How many it asked for, without its All where none of that is drawn.</param>
    /// <param name="Left">How many of those found no place.</param>
    /// <param name="None">Whether its All did not fit, and none of it is drawn.</param>
    public readonly record struct Count(string Name, ChartSeries? Series, int Asked, int Left, bool None);

    // The order labels are placed in, so the last value has its place before any series' All.
    private static readonly LabelAt[] Placing = [LabelAt.Last, LabelAt.Highest, LabelAt.Lowest, LabelAt.First, LabelAt.All];

    // The most the last values may take at the plot's right, of the width they share with it.
    private const double WidestEnd = 0.5;

    /// <summary>The height a label keeps free of others: a line of text without the space between lines.</summary>
    public static double LabelHeight(double lineHeight) => lineHeight * 0.8;

    /// <summary>Why a series cannot carry the labels it asks for, or null.</summary>
    public static string? Refusal(ChartSeries s)
    {
        if (s.PointLabels is not { } labels)
            return null;
        if (labels.At.Count == 0)
            return $"'{s.Name}' asks for Point Labels and says at which points: name them (\"last\", \"highest\", \"all\").";
        if (labels.Text.Count == 0)
            return $"'{s.Name}' asks for Point Labels that say nothing: name what they say (\"value\", \"series\", \"name\").";
        if (s.Kind == SeriesKind.Distribution)
            return $"'{s.Name}' asks for Point Labels, but each of its boxes holds five values and those beyond: the tooltip says each.";
        if (s.Kind == SeriesKind.Span)
            return $"'{s.Name}' asks for Point Labels, but each of its spans has two values: the tooltip says both.";
        if (s.Kind == SeriesKind.Part)
            return $"'{s.Name}' asks for Point Labels, but a Part's name and its value are written in it wherever they fit.";
        if (s.Kind == SeriesKind.Flow)
            return $"'{s.Name}' asks for Point Labels, but a Flow is read by pointing at it: the names it runs between and what they come to are written wherever they fit.";
        if (s.Kind == SeriesKind.Stage)
            return $"'{s.Name}' asks for Point Labels, but a Stage's value is written in its bar or beside it wherever it fits.";
        if (s.Kind == SeriesKind.Node)
            return $"'{s.Name}' asks for Point Labels, but a Node's name is written in its box or beside its dot wherever it fits.";
        if (s.Kind == SeriesKind.Task)
            return $"'{s.Name}' asks for Point Labels, but a task has a label of its own, written in its bar or beside it wherever it fits.";
        if (s.Kind == SeriesKind.Profile)
            return $"'{s.Name}' asks for Point Labels, but each of its rows has a value on every column: the tooltip says each.";
        if (s.Sampler is not null)
            return $"'{s.Name}' asks for Point Labels, but it is a function, which has no points of its own to label.";
        if (s.Kind == SeriesKind.Observation && labels.At.Any(a => a is LabelAt.First or LabelAt.Last))
            return $"'{s.Name}' asks for a label at its first or last point, but an Observation's points have no order: label all, the highest or the lowest.";
        if (s.Kind == SeriesKind.PriceRange && labels.At.Contains(LabelAt.All))
            return $"'{s.Name}' asks for a label at all its points, but each candle holds four prices: label the first, the last, the highest or the lowest.";
        return null;
    }

    /// <summary>Why the Stacks of <paramref name="series"/> cannot write their totals as asked (ADR-0817), or null.</summary>
    public static string? StackRefusal(PointLabels labels, IReadOnlyList<ChartSeries> series)
    {
        if (labels.At.Count == 0)
            return "The chart asks its Stacks for their totals and says at which positions: name them (\"all\", \"last\", \"highest\").";
        if (labels.Text.Count == 0)
            return "The chart asks its Stacks for labels that say nothing: name what they say (\"value\", \"series\", \"name\").";
        return series.Any(s => s.Stack is not null) ? null
            : "The chart asks its Stacks for their totals, and none of its series is in a Stack: name one on the Amounts that add up.";
    }

    /// <summary>What a row of a Profile series is called: its name, its Row Key, or its place among the rows, from 1 (ADR-0949).</summary>
    public static string RowName(ChartSeries s, ChartPoint p) =>
        p.Name ?? (p.Row is { } row ? Convert.ToString(row, CultureInfo.InvariantCulture) : null) ?? $"Row {p.X + 1} of {s.Name}";

    /// <summary>What the tooltip's heading and a label call a point: its name, a node's key, or its position as the axis writes it (ADR-0290, ADR-0321).</summary>
    public static string PointName(ChartSeries s, ChartAxis axis, ChartPoint p) =>
        s.Kind == SeriesKind.Profile ? RowName(s, p) : s.Kind == SeriesKind.Part ? Parts.WritePath(Parts.Of(s)[(int)p.X].Path.Prepend(s.Name)) : p.Name ?? (s.Edges.Count > 0 ? Convert.ToString(p.Row, CultureInfo.InvariantCulture) : null) ?? axis.Write(p.X);

    // A point as drawn, before anything is said of it. `Rank` is what it is the highest or the lowest by, or null for a total among
    // changes, which is neither (ADR-0817).
    private sealed record DrawnValue(double Height, double From, double To, int Point, ChartValue Value, string Name, double? Rank, Func<LabelAt, Side> Side, Func<LabelAt, AtBar?> AtBar);

    // Who writes the labels: a series, or a Stack.
    private readonly record struct Writer(string Name, PointLabels Labels, Func<ChartValue, string> Write);

    /// <summary>
    /// The points of <paramref name="s"/> that carry a label, in the order they are placed: among those drawn from
    /// <paramref name="from"/> to <paramref name="to"/> whose height is <paramref name="shown"/>, so narrowing the chart moves its
    /// labels with it. A point named twice carries one label.
    /// </summary>
    /// <param name="s">The series.</param>
    /// <param name="axis">The axis across.</param>
    /// <param name="drawing">What it draws: a Price Range's candles, an Amount's or a Change's bars.</param>
    /// <param name="stacked">Whether other series of its Stack stand on it or under it.</param>
    /// <param name="standing">Where a Level of a Stack stands (ADR-0900); null for any other series.</param>
    /// <param name="endInside">Whether the last value stands inside the plot, and not at its right.</param>
    /// <param name="wholes">What the shares of its Stack are of, by position, where it is drawn in them (ADR-0901): its labels write its shares.</param>
    /// <param name="from">The first position drawn.</param>
    /// <param name="to">The last.</param>
    /// <param name="shown">Whether the vertical axis shows a height.</param>
    public static List<LabelledPoint> Of(ChartSeries s, ChartAxis axis, SeriesDrawing drawing, bool stacked, StandingLevel? standing, bool endInside, IReadOnlyDictionary<double, double>? wholes,
        double from, double to, Func<double, bool> shown)
    {
        if (s.PointLabels is not { } labels)
            return [];
        var writer = new Writer(s.Name, labels, wholes is null ? s.Write : v => Shares.Write(v.ToDouble()));
        if (Bars.Drawn(s))
            return Named(writer, BarValues(s, axis, drawing.Bars, stacked, wholes, from, to).Where(d => shown(d.Height)).ToList());
        if (standing is not null)
            return Named(writer, AreaValues(s, axis, standing, endInside, wholes, from, to).Where(d => shown(d.Height)).ToList());
        if (s.Kind != SeriesKind.PriceRange)
            return Named(writer, DrawnValues(s, axis, from, to, shown));
        var inside = drawing.Candles.Where(c => c.From >= from && c.To <= to).ToList();
        DrawnValue Price(DrawnCandle c, double value, Side side) => new(value, c.From, c.To, -1, value,
            c.From == c.To ? axis.Write(c.From) : $"{axis.Write(c.From)} – {axis.Write(c.To)}", null, _ => side, _ => null);
        return (inside.Count == 0 ? [] : Placing.Where(labels.At.Contains)).Select(at => (At: at, Value: at switch
        {
            LabelAt.Highest => Price(inside.MaxBy(c => c.High), inside.Max(c => c.High), Side.Above),
            LabelAt.Lowest => Price(inside.MinBy(c => c.Low), inside.Min(c => c.Low), Side.Below),
            LabelAt.First => Price(inside[0], inside[0].Close, Side.Left),
            _ => Price(inside[^1], inside[^1].Close, Side.Right),
        })).Where(f => shown(f.Value.Height)).SelectMany(f => Saying(writer, f.At, f.Value)).ToList();
    }

    /// <summary>
    /// The positions at which <paramref name="stack"/> writes its total (ADR-0817), as a series' are found: where its bars or its areas have reached
    /// on the side of zero its total stands on, and none where one of its series has no value.
    /// </summary>
    public static List<LabelledPoint> Totals(Stack stack, PointLabels labels, ChartAxis axis, Func<ChartSeries, IEnumerable<(double X, double End)>> ends,
        bool endInside, double from, double to, Func<double, bool> shown)
    {
        var reached = stack.Members.SelectMany(ends).ToLookup(b => b.X, b => b.End);
        return Named(new Writer(stack.Name, labels, stack.Members[0].Write), Bars.Along(stack)
            .Where(a => a.Total is not null && a.X >= from && a.X <= to && stack.Shares?.Wholes.ContainsKey(a.X) != false).Select(a =>
        {
            var total = a.Total!.Value.ToDouble();
            var below = stack.Members[0].Mirrored || (total < 0 && stack.Shares is null);
            var side = below ? Side.Below : Side.Above;
            var stands = reached[a.X].Append(0);
            return new DrawnValue(below ? stands.Min() : stands.Max(), a.X, a.X, -1, a.Total.Value, axis.Write(a.X), total,
                at => at == LabelAt.Last && stack.OfLevels && !endInside ? Side.Right : side, _ => stack.OfLevels ? null : AtBar.Past);
        }).Where(d => shown(d.Height)).ToList());
    }

    // The labels asked for among the values drawn, in the order of their positions.
    private static List<LabelledPoint> Named(Writer writer, List<DrawnValue> drawn)
    {
        var found = new List<(LabelAt At, DrawnValue Value)>();
        var ranked = drawn.Where(d => d.Rank is not null).ToList();
        foreach (var at in drawn.Count == 0 ? [] : Placing.Where(writer.Labels.At.Contains))
        {
            switch (at)
            {
                case LabelAt.First:
                    found.Add((at, drawn[0]));
                    break;
                case LabelAt.Last:
                    found.Add((at, drawn[^1]));
                    break;
                case LabelAt.Highest or LabelAt.Lowest:
                    if (ranked.Count > 0)
                        found.Add((at, at == LabelAt.Highest ? ranked.MaxBy(d => d.Rank)! : ranked.MinBy(d => d.Rank)!));
                    break;
                default:
                    found.AddRange(drawn.Select(d => (at, d)));
                    break;
            }
        }
        var taken = new HashSet<DrawnValue>(ReferenceEqualityComparer.Instance);
        return found.Where(f => taken.Add(f.Value)).SelectMany(f => Saying(writer, f.At, f.Value)).ToList();
    }

    // The label at `d`: the writer's name and the point's own, then its value; none where that comes to nothing, as a name that is empty does.
    private static IEnumerable<LabelledPoint> Saying(Writer writer, LabelAt at, DrawnValue d)
    {
        var says = writer.Labels.Text;
        var names = string.Join(", ", new[] { says.Contains(LabelText.Series) ? writer.Name : "", says.Contains(LabelText.Name) ? d.Name : "" }.Where(n => n.Length > 0));
        var value = says.Contains(LabelText.Value) ? writer.Write(d.Value) : "";
        var text = names.Length == 0 ? value : value.Length == 0 ? names : $"{names}: {value}";
        if (text.Length > 0)
            yield return new LabelledPoint(at, d.Height, d.From, d.To, d.Point, text, d.Side(at), d.AtBar(at));
    }

    // What a label of `value` at `x` is of: the value, or its share of the whole there.
    private static ChartValue ShareOf(IReadOnlyDictionary<double, double>? wholes, ChartValue value, double x) => wholes is null ? value : ChartValue.Of(value.ToDouble() / wholes[x] + 0d);

    // An Amount's or a Change's bars drawn from `from` to `to`, by position: each at its end, or at its middle in a Stack (ADR-0817).
    private static IEnumerable<DrawnValue> BarValues(ChartSeries s, ChartAxis axis, IReadOnlyList<DrawnBar> bars, bool stacked, IReadOnlyDictionary<double, double>? wholes, double from, double to)
    {
        // A sum has no value of its own: it is what the walk came to.
        var steps = s.Kind == SeriesKind.Change ? Walks.Of(s).ToDictionary(step => step.Point, step => step.Value) : null;
        foreach (var b in bars.Where(b => b.X >= from && b.X <= to).OrderBy(b => b.X))
        {
            var p = s.Points[b.Point];
            var value = ShareOf(wholes, (steps is null ? p.Y : steps[b.Point]) ?? throw new InvalidOperationException($"A bar of '{s.Id}' has no value."), b.X);
            var side = s.Mirrored || b.End < b.Base ? Side.Below : Side.Above;
            yield return new DrawnValue(stacked ? (b.Base + b.End) / 2 : b.End, b.X, b.X, b.Point, value, PointName(s, axis, p),
                b.Role == BarRole.Total ? null : value.ToDouble(), _ => side, _ => stacked ? AtBar.Middle : AtBar.End);
        }
    }

    // A stacked Level's values where its Stack stands from `from` to `to`: each in the middle of its area, the last one at the plot's right where
    // there is room for it (ADR-0900).
    private static IEnumerable<DrawnValue> AreaValues(ChartSeries s, ChartAxis axis, StandingLevel standing, bool endInside, IReadOnlyDictionary<double, double>? wholes, double from, double to) =>
        standing.Points.Where(p => p.Own && p.X >= from && p.X <= to).Select(p => p with { Value = ShareOf(wholes, p.Value, p.X) }).Select(p => new DrawnValue((p.Base + p.End) / 2, p.X, p.X, p.Point, p.Value, PointName(s, axis, s.Points[p.Point]), p.Value.ToDouble(),
            at => at == LabelAt.Last && !endInside ? Side.Right : p.End < p.Base ? Side.Below : Side.Above,
            at => at == LabelAt.Last && !endInside ? null : AtBar.Middle));

    // Outside the bend of a line, where it runs through neither side; an amount or a rate on its zero's far side.
    private static Side SideOf(ChartSeries s, IReadOnlyList<double> heights, int i)
    {
        var height = heights[i];
        if (s.Kind != SeriesKind.Level)
            return s.Kind != SeriesKind.Observation && height < 0 ? Side.Below : Side.Above;
        double[] beside = [.. i > 0 ? [heights[i - 1]] : Array.Empty<double>(), .. i < heights.Count - 1 ? [heights[i + 1]] : Array.Empty<double>()];
        return beside.Any(h => h > height) && beside.All(h => h >= height) ? Side.Below : Side.Above;
    }

    // The values drawn from `from` to `to` that are `shown`: a point where it stands, a step over its interval where the whole of it is drawn.
    private static List<DrawnValue> DrawnValues(ChartSeries s, ChartAxis axis, double from, double to, Func<double, bool> shown)
    {
        var stepped = s.Kind is SeriesKind.RateOverInterval or SeriesKind.AmountPerPeriod;
        var heights = new List<double>();
        var drawn = new List<DrawnValue>();
        for (var i = 0; i < s.Points.Count; i++)
        {
            var p = s.Points[i];
            if (p.Y is not { } y)
                continue;
            // A step at the data's edge has no interval and is a mark of its own.
            var (a, b) = stepped && (s.Step == StepSide.Preceding ? i > 0 : i < s.Points.Count - 1) ? SeriesDrawing.Interval(s, i) : (p.X, p.X);
            var height = a == b ? y.ToDouble() : SeriesDrawing.Height(s, axis, i);
            if (a < from || b > to || !shown(height))
                continue;
            var at = heights.Count;
            heights.Add(height);
            drawn.Add(new DrawnValue(height, a, b, i, y, PointName(s, axis, p), height, asked => asked switch
            {
                LabelAt.Highest => Side.Above,
                LabelAt.Lowest => Side.Below,
                // The end of a line that runs down is at the plot's foot, where the axis' figures are (ADR-0817).
                LabelAt.Last when s.Kind == SeriesKind.Level && !axis.Down => Side.Right,
                _ => SideOf(s, heights, at),
            }, _ => null));
        }
        return drawn;
    }

    /// <summary>
    /// What the Notes say of a chart's labels: those left out, and those not drawn at all. An Amount per period, of which
    /// <paramref name="perPeriod"/> are the chart's, is drawn by its amount a year, and the Notes say that of each, with what
    /// its label is beside it.
    /// </summary>
    public static IEnumerable<string> Notes(IReadOnlyList<Count> counts, IReadOnlyList<ChartSeries> perPeriod)
    {
        static string N(int n) => n.ToString("N0", CultureInfo.InvariantCulture);
        if (counts.Where(c => c.Left > 0).ToList() is { Count: > 0 } left)
            yield return $"Labels left out, which would lie over another label or a mark: {string.Join(", ", left.Select(c => $"{c.Name} {N(c.Left)} of {N(c.Asked)}"))}.";
        if (counts.Where(c => c.None).ToList() is { Count: > 0 } none)
            yield return $"Labels at all points do not fit and are not drawn: {string.Join(", ", none.Select(c => c.Name))}. Narrow the range or widen the chart.";
        // Its height is divided by its interval (ADR-0253), and its label is not.
        var labelled = counts.Where(c => c.Asked > c.Left && c.Series?.PointLabels?.Text.Contains(LabelText.Value) == true).Select(c => c.Series!.Id).ToHashSet();
        foreach (var (series, says) in new[]
        {
            (perPeriod.Where(s => !labelled.Contains(s.Id)).ToList(), "the height is the amount a year"),
            (perPeriod.Where(s => labelled.Contains(s.Id)).ToList(), "a label is the amount, and its height the amount a year"),
        })
            if (series.Count > 0)
                yield return $"{string.Join(", ", series.Select(s => s.Name))}: {says}.";
    }

    /// <summary>A box by its edges, in pixels.</summary>
    public readonly record struct Rect(double Left, double Top, double Right, double Bottom);

    /// <summary>Whether two labels' boxes lie over one another, or closer than <paramref name="gap"/> beside one another.</summary>
    public static bool Overlaps(Rect a, Rect b, double gap) => a.Right + gap > b.Left && b.Right + gap > a.Left && a.Bottom > b.Top && b.Bottom > a.Top;

    // `Clear` is how far it stands from its own point's mark, and `Tagged` whether it is inside a bar, on a tag of its own.
    private readonly record struct Place(Rect Rect, double Clear, double X, double Y, LabelAnchor Anchor, bool Tagged);

    /// <summary>What is drawn in a panel, by the pixel column it is drawn in: its lines, which a label crosses as little as it can, or its marks, which it never covers.</summary>
    public sealed class DrawnColumns(Box plot)
    {
        private readonly double _left = plot.X;
        // Each column's strokes, as the top and the bottom of each.
        private readonly List<(double Top, double Bottom)>?[] _columns = new List<(double, double)>?[Math.Max(1, (int)Math.Ceiling(plot.Width))];

        private void Stroke(int column, double y0, double y1)
        {
            if (column >= 0 && column < _columns.Length)
                (_columns[column] ??= []).Add((Math.Min(y0, y1), Math.Max(y0, y1)));
        }

        /// <summary>A line through <paramref name="points"/>.</summary>
        public void Line(IReadOnlyList<DrawnPoint> points)
        {
            for (var i = 1; i < points.Count; i++)
            {
                var (p, q) = points[i - 1].X <= points[i].X ? (points[i - 1], points[i]) : (points[i], points[i - 1]);
                double At(double x) => q.X == p.X ? q.Y : p.Y + (q.Y - p.Y) * (x - p.X) / (q.X - p.X);
                for (var c = (int)Math.Floor(p.X - _left); c <= (int)Math.Floor(q.X - _left); c++)
                    Stroke(c, c <= p.X - _left ? p.Y : At(_left + c), c + 1 >= q.X - _left ? q.Y : At(_left + c + 1));
            }
        }

        /// <summary>A box, as a marker's or a candle's body.</summary>
        public void Box(double x0, double y0, double x1, double y1)
        {
            for (var c = (int)Math.Floor(x0 - _left); c <= (int)Math.Floor(x1 - _left); c++)
                Stroke(c, y0, y1);
        }

        /// <summary>How many strokes a box from <paramref name="left"/> and <paramref name="top"/> to <paramref name="right"/> and <paramref name="bottom"/> crosses, one a column.</summary>
        public int Crossed(double left, double top, double right, double bottom)
        {
            var count = 0;
            for (var c = Math.Max(0, (int)Math.Floor(left - _left)); c <= Math.Min(_columns.Length - 1, (int)Math.Floor(right - _left)); c++)
                foreach (var (t, b) in _columns[c] ?? [])
                    if (t < bottom && b > top)
                        count++;
            return count;
        }
    }

    // Whether no other mark stands in or near a label, so it is read as its own point's: beside a point as far around it as that
    // point is, and twice as far above and below, where a label is looked for first. Its own mark lies just outside.
    private static bool Clear(DrawnColumns marks, Place p) =>
        marks.Crossed(p.Rect.Left - p.Clear + 1, p.Rect.Top - 2 * p.Clear + 0.5, p.Rect.Right + p.Clear - 1, p.Rect.Bottom + 2 * p.Clear - 0.5) == 0;

    // Where a label of `width` stands on a side of its point, or null where that is not inside the plot. Above and below it is
    // moved in from the plot's edge, still over its point.
    private static Place? Beside(ToPlace l, Side side, double width, Box plot, double height, double gap)
    {
        var right = plot.X + plot.Width;
        var upright = side is Side.Above or Side.Below;
        var y = side == Side.Above ? l.Y - l.Reach - height / 2 : side == Side.Below ? l.Y + l.Reach + height / 2 : l.Y;
        var left = side == Side.Right ? l.X + l.Across + gap : side == Side.Left ? l.X - l.Across - gap - width
            : Math.Min(Math.Max(l.X - width / 2, plot.X), right - width);
        var rect = new Rect(left, y - height / 2, left + width, y + height / 2);
        // Not for a hundredth of a pixel the axis' room was rounded by.
        const double Slack = 0.01;
        return rect.Left < plot.X - Slack || rect.Right > right + Slack || rect.Top < plot.Y - Slack || rect.Bottom > plot.Y + plot.Height + Slack ? null
            : new Place(rect, upright ? 0 : gap, upright ? left + width / 2 : side == Side.Right ? left : rect.Right, y,
                upright ? LabelAnchor.Middle : side == Side.Right ? LabelAnchor.Start : LabelAnchor.End, false);
    }

    // Where a bar's label stands (ADR-0817): past its end where no longer bar stands under it, else inside at its end; a Stack's total past its
    // end alone, and a Stack's part's in its middle. Null where none of them is free, or holds the whole of it.
    private static Place? AtItsBar(ToPlace l, Rect bar, double width, Room room, Func<Place, bool> free)
    {
        var (plot, height) = (room.Plot, LabelHeight(room.LineHeight));
        // Inside a bar its tag reaches a little to each side of the text.
        double Reaches(bool tagged) => (width + (tagged ? room.LineHeight / 3 : 0)) / 2;
        Place Centred(double x, double y, bool tagged) =>
            new(new Rect(x - Reaches(tagged), y - height / 2, x + Reaches(tagged), y + height / 2), 0, x, y, LabelAnchor.Middle, tagged);
        var (x, y) = ((bar.Left + bar.Right) / 2, (bar.Top + bar.Bottom) / 2);
        // Which way the side lies from the bar.
        var (dx, dy) = l.Side switch { Side.Above => (0, -1), Side.Below => (0, 1), Side.Left => (-1, 0), _ => (1, 0) };
        // The whole of it inside the bar, and a pixel from the bar's two ends, which are marks.
        bool InBar(Rect r) => r.Left >= bar.Left + Math.Abs(dx) && r.Right <= bar.Right - Math.Abs(dx) && r.Top >= bar.Top + Math.Abs(dy) && r.Bottom <= bar.Bottom - Math.Abs(dy);
        if (l.Label.AtBar == AtBar.Middle)
        {
            var middle = Centred(x, y, true);
            return InBar(middle.Rect) && free(middle) ? middle : null;
        }
        // The bar's own edges, so that the bar does not stand past its own end by a rounding.
        var (endX, endY) = (dx > 0 ? bar.Right : dx < 0 ? bar.Left : x, dy > 0 ? bar.Bottom : dy < 0 ? bar.Top : y);
        double Away(bool tagged) => l.Reach + (dx == 0 ? height / 2 : Reaches(tagged));
        // At the plot's edge it is moved in, still over its bar.
        var past = dx == 0 ? Centred(Math.Min(Math.Max(endX, plot.X + width / 2), plot.X + plot.Width - width / 2), endY + dy * Away(false), false)
            : Centred(endX + dx * Away(false), Math.Min(Math.Max(endY, plot.Y + height / 2), plot.Y + plot.Height - height / 2), false);
        var r = past.Rect;
        const double Slack = 0.01;
        if (r.Left >= plot.X - Slack && r.Right <= plot.X + plot.Width + Slack && r.Top >= plot.Y - Slack && r.Bottom <= plot.Y + plot.Height + Slack
            // From its far edge to the bar's end, a pixel beyond the bar's own last column.
            && room.Bars.Crossed(dx > 0 ? endX + 1 : r.Left, dy > 0 ? endY : r.Top, dx < 0 ? endX - 1 : r.Right, dy < 0 ? endY : r.Bottom) == 0 && free(past))
            return past;
        var inside = Centred(endX - dx * Away(true), endY - dy * Away(true), true);
        return l.Label.AtBar == AtBar.End && InBar(inside.Rect) && free(inside) ? inside : null;
    }

    /// <summary>
    /// Heights moved apart to a <paramref name="step"/> each, in their order and together as little as it takes, from
    /// <paramref name="top"/> to <paramref name="bottom"/>. Heights that crowd are moved as one about their middle, so none is
    /// moved by where the others are listed.
    /// </summary>
    public static double[] Spread(IReadOnlyList<double> heights, double step, double top, double bottom)
    {
        var ordered = Enumerable.Range(0, heights.Count).OrderBy(i => heights[i]).ToArray();
        var crowds = new List<(double Sum, int Count)>();
        for (var k = 0; k < ordered.Length; k++)
        {
            var crowd = (Sum: heights[ordered[k]] - k * step, Count: 1);
            while (crowds.Count > 0 && crowds[^1].Sum / crowds[^1].Count > crowd.Sum / crowd.Count)
            {
                crowd = (crowds[^1].Sum + crowd.Sum, crowds[^1].Count + crowd.Count);
                crowds.RemoveAt(crowds.Count - 1);
            }
            crowds.Add(crowd);
        }
        var most = Math.Max(top, bottom - (heights.Count - 1) * step);
        var moved = new double[heights.Count];
        var next = 0;
        foreach (var (sum, count) in crowds)
            for (var n = 0; n < count; n++, next++)
                moved[ordered[next]] = Math.Min(Math.Max(sum / count, top), most) + next * step;
        return moved;
    }

    private static Side[] Sides(Side first) => first switch
    {
        Side.Above => [Side.Above, Side.Below, Side.Right, Side.Left],
        Side.Below => [Side.Below, Side.Above, Side.Right, Side.Left],
        Side.Right => [Side.Right, Side.Above, Side.Below, Side.Left],
        _ => [Side.Left, Side.Above, Side.Below, Side.Right],
    };

    /// <summary>
    /// Places a panel's labels: the last values at the plot's right where there is room for them, and every other one on the side
    /// of its point where it covers no mark and no label already placed, and crosses the fewest lines. A label that finds no place
    /// is left out and counted; less than half of an All is none of it, but in a Stack. <c>End</c> is the width the last values would take at the
    /// plot's right, which the next layout gives them; 0 where none asks. <paramref name="between"/> places other labels among those
    /// at the points a series names, before any series' All, and answers their boxes.
    /// </summary>
    public static (List<PlacedLabel> Labels, double End, List<Count> Counts) PlaceAll(IReadOnlyList<Asked> asked, Room room,
        Func<IReadOnlyList<Rect>, IReadOnlyList<Rect>> between)
    {
        var plot = room.Plot;
        var lh = room.LineHeight;
        var gap = lh / 4;
        var right = plot.X + plot.Width;
        var rects = new List<Rect>();
        var all = asked.SelectMany(a => a.Labels.Select(l => (From: a, Label: l, Width: room.TextWidth(l.Label.Text)))).ToList();
        var placed = new PlacedLabel?[all.Count];
        static PlacedLabel Written(Asked from, ToPlace l, double x, double y, LabelAnchor anchor, LabelLeader? leader) =>
            new(from.Series?.Id, l.Label.Point, l.Label.Text, x, y, anchor, leader) { Stack = from.Series is null ? from.Name : null };
        // The last values that have no room beside their points inside the plot: all of them at its right, or none.
        var outside = Enumerable.Range(0, all.Count)
            .Where(i => all[i].Label is { Label.At: LabelAt.Last, Side: Side.Right, Bar: null } l && !room.Beside && l.X + l.Across + gap + all[i].Width > right).ToList();
        var widest = lh + outside.Select(i => all[i].Width).DefaultIfEmpty(0).Max();
        var atEnd = widest <= (plot.Width + room.End) * WidestEnd ? outside : [];
        var end = atEnd.Count == 0 ? 0 : widest;
        var ends = atEnd.Where(i => lh + all[i].Width <= room.End).Take((int)Math.Floor(plot.Height / lh) + 1).ToList();
        var heights = Spread(ends.Select(i => all[i].Label.Y).ToList(), lh, plot.Y, plot.Y + plot.Height);
        bool Away(ToPlace l, double y) => Math.Abs(y - l.Y) > lh / 2;
        // Room for a leader's slope, where one is drawn.
        var x = right + (ends.Where((e, k) => Away(all[e].Label, heights[k])).Any() ? lh : lh / 2);
        for (var k = 0; k < ends.Count; k++)
        {
            var (from, l, _) = all[ends[k]];
            var start = l.X + l.Across;
            placed[ends[k]] = Written(from, l, x, heights[k], LabelAnchor.Start,
                Away(l, heights[k]) || x - start > lh ? new LabelLeader(start, l.Y, x - lh / 8, heights[k]) : null);
        }

        bool Free(Place p) => Clear(room.Marks, p) && !rects.Any(r => Overlaps(r, p.Rect, gap));
        // On the side of its point where it crosses the fewest lines.
        Place? BesideIts(ToPlace l, double width)
        {
            (Place Place, int Crossed)? chosen = null;
            foreach (var side in Sides(l.Side))
            {
                if (Beside(l, side, width, plot, LabelHeight(lh), gap) is not { } c || !Free(c))
                    continue;
                // Its top and its bottom drawn in, where a line of text has no ink.
                var crossed = room.Drawn.Crossed(c.Rect.Left, c.Rect.Top + lh / 8, c.Rect.Right, c.Rect.Bottom - lh / 8);
                if (chosen is not { } best || crossed < best.Crossed)
                    chosen = (c, crossed);
            }
            return chosen?.Place;
        }
        bool TryPlace(int i)
        {
            var (from, l, width) = all[i];
            if ((l.Bar is { } bar ? AtItsBar(l, bar, width, room, Free) : BesideIts(l, width)) is not { } found)
                return false;
            rects.Add(found.Rect);
            var (left, top, r, bottom) = found.Rect;
            placed[i] = Written(from, l, found.X, found.Y, found.Anchor, null) with { Tag = found.Tagged ? new Box(left, top, r - left, bottom - top) : null };
            return true;
        }

        // Where the plot's height holds no more ends, the rest are left out and not written over the lines.
        var named = Enumerable.Range(0, all.Count)
            .Where(i => all[i].Label.Label.At != LabelAt.All && placed[i] is null && !(ends.Count > 0 && atEnd.Contains(i))).ToList();
        foreach (var at in Placing)
            foreach (var i in named.Where(i => all[i].Label.Label.At == at))
                TryPlace(i);
        rects.AddRange(between(rects));
        var counts = new List<Count>();
        var first = 0;
        foreach (var (name, series, own) in asked)
        {
            var mine = Enumerable.Range(first, own.Count).ToList();
            first += own.Count;
            var every = mine.Where(i => all[i].Label.Label.At == LabelAt.All).ToList();
            // More labels than the plot could hold of one digit each are not tried one by one.
            var fits = series is not { Thinned.Count: > 0 } && every.Count <= 4 * plot.Width * plot.Height / (lh * lh);
            var before = rects.Count;
            var found = every.Where(i => fits && TryPlace(i)).ToList();
            // A Stack's parts without one are the thin ones, which the chart shows (ADR-0817).
            var none = found.Count < (every.Any(i => all[i].Label.Label.AtBar == AtBar.Middle) ? 1 : every.Count / 2d);
            if (none)
            {
                rects.RemoveRange(before, rects.Count - before);
                foreach (var i in found)
                    placed[i] = null;
            }
            var counted = mine.Where(i => !none || all[i].Label.Label.At != LabelAt.All).ToList();
            counts.Add(new Count(name, series, counted.Count, counted.Count(i => placed[i] is null), none));
        }
        return (placed.OfType<PlacedLabel>().ToList(), end, counts);
    }
}
