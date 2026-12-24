using System.Globalization;

namespace ExChart.Engine;

/// <summary>
/// The labels a series writes beside its points (ADR-0813): which points it names, what each label says, where each stands
/// so that none lies over another, and what the Notes say of those left out.
/// </summary>
internal static class PointLabelling
{
    /// <summary>Where a label stands against its point.</summary>
    public enum Side { Above, Below, Left, Right }

    /// <summary>A point a series labels, in the axes' own units.</summary>
    /// <param name="At">Which of the points asked for it is.</param>
    /// <param name="Height">Its height as drawn.</param>
    /// <param name="From">Where it starts across: its position, or its step's or its candle's first.</param>
    /// <param name="To">Where it ends.</param>
    /// <param name="Point">The index of the series' point, or -1 for a candle's price.</param>
    /// <param name="Text">What the label says.</param>
    /// <param name="Side">The side it is tried at first.</param>
    public sealed record LabelledPoint(LabelAt At, double Height, double From, double To, int Point, string Text, Side Side);

    /// <summary>A label to place, in pixels.</summary>
    /// <param name="Label">The point it stands beside.</param>
    /// <param name="X">The point's place across.</param>
    /// <param name="Y">Its height.</param>
    /// <param name="Reach">How far what is drawn at the point reaches up and down from it.</param>
    /// <param name="Across">How far it reaches to each side.</param>
    public sealed record ToPlace(LabelledPoint Label, double X, double Y, double Reach, double Across);

    /// <summary>What a panel's labels are placed in.</summary>
    /// <param name="Plot">The panel's plot.</param>
    /// <param name="Drawn">Everything its series draw, which a label crosses as little of as it can.</param>
    /// <param name="Marks">Its series' marks and the points labelled, which no label covers.</param>
    /// <param name="End">The width at the plot's right that a last value may take; 0 where an axis or nothing stands there.</param>
    /// <param name="Beside">Whether a last value stands beside its point even at the plot's right, as on categories.</param>
    /// <param name="LineHeight">A label's height.</param>
    /// <param name="TextWidth">A label's estimated width.</param>
    public sealed record Room(Box Plot, DrawnColumns Drawn, DrawnColumns Marks, double End, bool Beside, double LineHeight, Func<string, double> TextWidth);

    /// <summary>How a series' labels fared.</summary>
    /// <param name="Series">The series.</param>
    /// <param name="Asked">How many it asked for, without its All where none of that is drawn.</param>
    /// <param name="Left">How many of those found no place.</param>
    /// <param name="None">Whether its All did not fit, and none of it is drawn.</param>
    public readonly record struct Count(ChartSeries Series, int Asked, int Left, bool None);

    // The order labels are placed in, so the last value has its place before any series' All.
    private static readonly LabelAt[] Placing = [LabelAt.Last, LabelAt.Highest, LabelAt.Lowest, LabelAt.First, LabelAt.All];

    // The most the last values may take at the plot's right, of the width they share with it.
    private const double WidestEnd = 0.5;

    /// <summary>The height a label keeps free of others: a line of text without the space between lines.</summary>
    public static double LabelHeight(double lineHeight) => lineHeight * 0.8;

    /// <summary>Why a series cannot carry the labels it asks for, or null.</summary>
    public static string? Refusal(ChartSeries s, ChartAxis axis)
    {
        if (s.PointLabels is not { } labels)
            return null;
        if (labels.At.Count == 0)
            return $"'{s.Name}' asks for Point Labels and says at which points: name them (\"last\", \"highest\", \"all\").";
        if (labels.Text.Count == 0)
            return $"'{s.Name}' asks for Point Labels that say nothing: name what they say (\"value\", \"series\", \"name\").";
        if (s.Kind is SeriesKind.Amount or SeriesKind.Change)
            return $"'{s.Name}' asks for Point Labels, and is drawn as bars, which carry none yet: the tooltip and the table say each value.";
        if (axis.Down)
            return $"'{s.Name}' asks for Point Labels, and the axis runs down, where none are placed yet: the tooltip and the table say each value.";
        if (s.Sampler is not null)
            return $"'{s.Name}' asks for Point Labels, but it is a function, which has no points of its own to label.";
        if (s.Kind == SeriesKind.Observation && labels.At.Any(a => a is LabelAt.First or LabelAt.Last))
            return $"'{s.Name}' asks for a label at its first or last point, but an Observation's points have no order: label all, the highest or the lowest.";
        if (s.Kind == SeriesKind.PriceRange && labels.At.Contains(LabelAt.All))
            return $"'{s.Name}' asks for a label at all its points, but each candle holds four prices: label the first, the last, the highest or the lowest.";
        return null;
    }

    /// <summary>What the tooltip's heading and a label call a point: its name, a node's key, or its position as the axis writes it (ADR-0290, ADR-0321).</summary>
    public static string PointName(ChartSeries s, ChartAxis axis, ChartPoint p) =>
        p.Name ?? (s.Edges.Count > 0 ? Convert.ToString(p.Row, CultureInfo.InvariantCulture) : null) ?? axis.Write(p.X);

    // A point as drawn, before anything is said of it.
    private readonly record struct DrawnValue(double Height, double From, double To, int Point, ChartValue Value, string Name);

    /// <summary>
    /// The points of <paramref name="s"/> that carry a label, in the order they are placed: among those drawn from
    /// <paramref name="from"/> to <paramref name="to"/> whose height is <paramref name="shown"/>, so narrowing the chart moves its
    /// labels with it. A point named twice carries one label.
    /// </summary>
    public static List<LabelledPoint> Of(ChartSeries s, ChartAxis axis, IReadOnlyList<DrawnCandle> candles, double from, double to, Func<double, bool> shown)
    {
        if (s.PointLabels is not { } labels)
            return [];
        var asked = Placing.Where(labels.At.Contains).ToList();
        var found = new List<(LabelAt At, DrawnValue Value, Side Side)>();
        if (s.Kind == SeriesKind.PriceRange)
        {
            var inside = candles.Where(c => c.From >= from && c.To <= to).ToList();
            DrawnValue Price(DrawnCandle c, double value) => new(value, c.From, c.To, -1, value,
                c.From == c.To ? axis.Write(c.From) : $"{axis.Write(c.From)} – {axis.Write(c.To)}");
            foreach (var at in inside.Count == 0 ? [] : asked)
            {
                found.Add(at switch
                {
                    LabelAt.Highest => (at, Price(inside.MaxBy(c => c.High), inside.Max(c => c.High)), Side.Above),
                    LabelAt.Lowest => (at, Price(inside.MinBy(c => c.Low), inside.Min(c => c.Low)), Side.Below),
                    LabelAt.First => (at, Price(inside[0], inside[0].Close), Side.Left),
                    _ => (at, Price(inside[^1], inside[^1].Close), Side.Right),
                });
            }
            return found.Where(f => shown(f.Value.Height)).SelectMany(f => Saying(s, labels, f.At, f.Value, f.Side)).ToList();
        }

        var drawn = DrawnValues(s, axis, from, to).Where(d => shown(d.Height)).ToList();
        if (drawn.Count == 0)
            return [];
        foreach (var at in asked)
        {
            switch (at)
            {
                case LabelAt.First:
                    found.Add((at, drawn[0], SideOf(s, drawn, 0)));
                    break;
                case LabelAt.Last:
                    found.Add((at, drawn[^1], s.Kind == SeriesKind.Level ? Side.Right : SideOf(s, drawn, drawn.Count - 1)));
                    break;
                case LabelAt.Highest:
                    found.Add((at, drawn.MaxBy(d => d.Height), Side.Above));
                    break;
                case LabelAt.Lowest:
                    found.Add((at, drawn.MinBy(d => d.Height), Side.Below));
                    break;
                default:
                    found.AddRange(drawn.Select((d, i) => (at, d, SideOf(s, drawn, i))));
                    break;
            }
        }
        var taken = new HashSet<int>();
        return found.Where(f => taken.Add(f.Value.Point)).SelectMany(f => Saying(s, labels, f.At, f.Value, f.Side)).ToList();
    }

    // The label at `d`: the series' name and the point's own, then its value; none where that comes to nothing, as a name that is empty does.
    private static IEnumerable<LabelledPoint> Saying(ChartSeries s, PointLabels labels, LabelAt at, DrawnValue d, Side side)
    {
        var names = string.Join(", ", new[] { labels.Text.Contains(LabelText.Series) ? s.Name : "", labels.Text.Contains(LabelText.Name) ? d.Name : "" }.Where(n => n.Length > 0));
        var value = labels.Text.Contains(LabelText.Value) ? s.Write(d.Value) : "";
        var text = names.Length == 0 ? value : value.Length == 0 ? names : $"{names}: {value}";
        if (text.Length > 0)
            yield return new LabelledPoint(at, d.Height, d.From, d.To, d.Point, text, side);
    }

    // Outside the bend of a line, where it runs through neither side; an amount or a rate on its zero's far side.
    private static Side SideOf(ChartSeries s, List<DrawnValue> drawn, int i)
    {
        var height = drawn[i].Height;
        if (s.Kind != SeriesKind.Level)
            return s.Kind != SeriesKind.Observation && height < 0 ? Side.Below : Side.Above;
        double[] beside = [.. i > 0 ? [drawn[i - 1].Height] : Array.Empty<double>(), .. i < drawn.Count - 1 ? [drawn[i + 1].Height] : Array.Empty<double>()];
        return beside.Any(h => h > height) && beside.All(h => h >= height) ? Side.Below : Side.Above;
    }

    // The values drawn from `from` to `to`: a point where it stands, a step over its interval where the whole of it is drawn.
    private static IEnumerable<DrawnValue> DrawnValues(ChartSeries s, ChartAxis axis, double from, double to)
    {
        var stepped = s.Kind is SeriesKind.RateOverInterval or SeriesKind.AmountPerPeriod;
        for (var i = 0; i < s.Points.Count; i++)
        {
            var p = s.Points[i];
            if (p.Y is not { } y)
                continue;
            // A step at the data's edge has no interval and is a mark of its own.
            var (a, b) = stepped && (s.Step == StepSide.Preceding ? i > 0 : i < s.Points.Count - 1) ? SeriesDrawing.Interval(s, i) : (p.X, p.X);
            if (a >= from && b <= to)
                yield return new DrawnValue(a == b ? y.ToDouble() : SeriesDrawing.Height(s, axis, i), a, b, i, y, PointName(s, axis, p));
        }
    }

    /// <summary>What the Notes say of a chart's labels: those left out, those not drawn at all, and what an amount's label is beside its height.</summary>
    public static IEnumerable<string> Notes(IReadOnlyList<Count> counts)
    {
        static string N(int n) => n.ToString("N0", CultureInfo.InvariantCulture);
        if (counts.Where(c => c.Left > 0).ToList() is { Count: > 0 } left)
            yield return $"Labels left out, which would lie over another label or a mark: {string.Join(", ", left.Select(c => $"{c.Series.Name} {N(c.Left)} of {N(c.Asked)}"))}.";
        if (counts.Where(c => c.None).ToList() is { Count: > 0 } none)
            yield return $"Labels at all points do not fit and are not drawn: {string.Join(", ", none.Select(c => c.Series.Name))}. Narrow the range or widen the chart.";
        // Its height is divided by its interval (ADR-0253), and its label is not.
        if (counts.Where(c => c.Series.Kind == SeriesKind.AmountPerPeriod && c.Asked > c.Left && c.Series.PointLabels!.Text.Contains(LabelText.Value)).ToList() is { Count: > 0 } amounts)
            yield return $"{string.Join(", ", amounts.Select(c => c.Series.Name))}: a label is the amount, and its height the amount a year.";
    }

    /// <summary>A box by its edges, in pixels.</summary>
    public readonly record struct Rect(double Left, double Top, double Right, double Bottom);

    /// <summary>Whether two labels' boxes lie over one another, or closer than <paramref name="gap"/> beside one another.</summary>
    public static bool Overlaps(Rect a, Rect b, double gap) => a.Right + gap > b.Left && b.Right + gap > a.Left && a.Bottom > b.Top && b.Bottom > a.Top;

    // `Clear` is how far it stands from its own point's mark.
    private readonly record struct Place(Rect Rect, double Clear, double X, double Y, LabelAnchor Anchor);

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
                upright ? LabelAnchor.Middle : side == Side.Right ? LabelAnchor.Start : LabelAnchor.End);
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
    /// is left out and counted; less than half of an All is none of it. <c>End</c> is the width the last values would take at the
    /// plot's right, which the next layout gives them; 0 where none asks. <paramref name="between"/> places other labels among those
    /// at the points a series names, before any series' All, and answers their boxes.
    /// </summary>
    public static (List<PlacedLabel> Labels, double End, List<Count> Counts) PlaceAll(IReadOnlyList<(ChartSeries Series, List<ToPlace> Labels)> asked, Room room,
        Func<IReadOnlyList<Rect>, IReadOnlyList<Rect>> between)
    {
        var plot = room.Plot;
        var lh = room.LineHeight;
        var gap = lh / 4;
        var right = plot.X + plot.Width;
        var rects = new List<Rect>();
        var all = asked.SelectMany(a => a.Labels.Select(l => (a.Series, Label: l, Width: room.TextWidth(l.Label.Text)))).ToList();
        var placed = new PlacedLabel?[all.Count];
        // The last values that have no room beside their points inside the plot: all of them at its right, or none.
        var outside = Enumerable.Range(0, all.Count)
            .Where(i => all[i].Label is { Label: { At: LabelAt.Last, Side: Side.Right } } l && !room.Beside && l.X + l.Across + gap + all[i].Width > right).ToList();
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
            var (series, l, _) = all[ends[k]];
            var start = l.X + l.Across;
            placed[ends[k]] = new PlacedLabel(series.Id, l.Label.Point, l.Label.Text, x, heights[k], LabelAnchor.Start,
                Away(l, heights[k]) || x - start > lh ? new LabelLeader(start, l.Y, x - lh / 8, heights[k]) : null);
        }

        bool TryPlace(int i)
        {
            var (series, l, width) = all[i];
            (Place Place, int Crossed)? chosen = null;
            foreach (var side in Sides(l.Label.Side))
            {
                if (Beside(l, side, width, plot, LabelHeight(lh), gap) is not { } c || !Clear(room.Marks, c)
                    || rects.Any(r => Overlaps(r, c.Rect, gap)))
                    continue;
                // Its top and its bottom drawn in, where a line of text has no ink.
                var crossed = room.Drawn.Crossed(c.Rect.Left, c.Rect.Top + lh / 8, c.Rect.Right, c.Rect.Bottom - lh / 8);
                if (chosen is not { } best || crossed < best.Crossed)
                    chosen = (c, crossed);
            }
            if (chosen is not { } found)
                return false;
            rects.Add(found.Place.Rect);
            placed[i] = new PlacedLabel(series.Id, l.Label.Point, l.Label.Text, found.Place.X, found.Place.Y, found.Place.Anchor, null);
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
        foreach (var (series, own) in asked)
        {
            var mine = Enumerable.Range(first, own.Count).ToList();
            first += own.Count;
            var every = mine.Where(i => all[i].Label.Label.At == LabelAt.All).ToList();
            // More labels than the plot could hold of one digit each are not tried one by one.
            var fits = series.Thinned.Count == 0 && every.Count <= 4 * plot.Width * plot.Height / (lh * lh);
            var before = rects.Count;
            var found = every.Where(i => fits && TryPlace(i)).ToList();
            var none = every.Count > 0 && found.Count * 2 < every.Count;
            if (none)
            {
                rects.RemoveRange(before, rects.Count - before);
                foreach (var i in found)
                    placed[i] = null;
            }
            var counted = mine.Where(i => !none || all[i].Label.Label.At != LabelAt.All).ToList();
            counts.Add(new Count(series, counted.Count, counted.Count(i => placed[i] is null), none));
        }
        return (placed.OfType<PlacedLabel>().ToList(), end, counts);
    }
}
