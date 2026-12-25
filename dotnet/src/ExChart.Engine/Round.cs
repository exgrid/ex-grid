namespace ExChart.Engine;

/// <summary>The circle a chart draws its Stack of shares as (ADR-0902).</summary>
public enum RoundShape
{
    /// <summary>A whole circle.</summary>
    Pie,

    /// <summary>A circle with a hole in the middle.</summary>
    Donut,
}

/// <summary>A slice of a circle (ADR-0902): one series' share of its Stack at the circle's position.</summary>
/// <param name="SeriesId">The series' identity.</param>
/// <param name="Look">Its look, which fills it.</param>
/// <param name="From">Where it starts, in turns clockwise from the top.</param>
/// <param name="To">Where it ends: <paramref name="To"/> less <paramref name="From"/> is its share.</param>
/// <param name="Forecast">Whether its value is a forecast (ADR-0812).</param>
public readonly record struct PlacedSlice(string SeriesId, SeriesLook Look, double From, double To, bool Forecast);

/// <summary>A circle: the Stack at one position of the axis (ADR-0902).</summary>
/// <param name="Position">The position.</param>
/// <param name="Name">Its name as written over it, or null where it has none, or it does not fit.</param>
/// <param name="X">Its centre across, in pixels.</param>
/// <param name="Y">Its centre down.</param>
/// <param name="NameY">Where the middle of its name stands, down.</param>
/// <param name="Radius">Its radius.</param>
/// <param name="Hole">The radius of a donut's hole; 0 for a pie.</param>
/// <param name="Slices">Its slices, clockwise; none where the Stack has no shares there, which an empty ring says.</param>
/// <param name="Whole">Whether the Stack has shares there.</param>
public sealed record PlacedCircle(double Position, string? Name, double X, double Y, double NameY, double Radius, double Hole, EquatableList<PlacedSlice> Slices, bool Whole);

/// <summary>
/// A Stack of shares drawn round (ADR-0902): a circle at each position, a slice for each series. Where the circles stand, how large they are, where their
/// labels and their totals stand, and which slice a point is over. Held to the Script Core's <c>round.ts</c> by the shared cases under tests/cases/chart/.
/// </summary>
internal static class Round
{
    // A donut's hole, of its radius.
    private const double HoleShare = 0.6;

    // Where a label may stand in a pie's slice, of its radius: further out than the middle, where the slice is wider, and nearer the centre where the circle's edge would cut it.
    private static readonly double[] LabelShares = [0.65, 0.55, 0.45];

    // The least a circle is drawn with, in lines of text.
    private const double LeastRadius = 1.5;

    // Under how many pixels along its edge a slice is said to be too thin to see: the line between two slices takes one.
    private const double Thinnest = 2;

    /// <summary>A shape as a sentence says it.</summary>
    public static string Name(RoundShape shape) => shape == RoundShape.Pie ? "pie" : "donut";

    /// <summary>Why a chart cannot be drawn round, or null (ADR-0902).</summary>
    public static string? Refusal(RoundShape shape, ChartAxis axis, IReadOnlyList<ChartSeries> series, IReadOnlyList<ReferenceLine> lines, IReadOnlyList<EventMark> marks)
    {
        var a = $"A {Name(shape)}";
        if (axis.Values != AxisValues.Labels)
            return $"{a} stands for each name of a labels axis, and this chart's positions are {(axis.Values == AxisValues.Dates ? "dates" : "numbers")}.";
        if (axis.Down)
            return $"{a} has no axis to run down.";
        if (axis.Opens.Count > 0)
            return $"{a}'s positions do not open: a slice is a series, and a circle is every slice of it.";
        if (series.FirstOrDefault(s => !s.Share) is { } value)
            return $"{a} is drawn of shares, and '{value.Name}' is none: name the stack it is a part of and draw it as its share.";
        if (series.FirstOrDefault(s => s.Mirrored) is { } mirrored)
            return $"'{mirrored.Name}' is mirrored, and a {Name(shape)} has no other side.";
        if (series.FirstOrDefault(s => s.Stack != series[0].Stack || s.Panel != series[0].Panel) is { } other)
            return other.Stack == series[0].Stack ? $"{a} is one panel's, and '{other.Name}' is in another than '{series[0].Name}'."
                : $"{a} is of one stack, and this chart has '{series[0].Stack}' and '{other.Stack}'.";
        var standing = lines.Count > 0 ? lines[0].Name : marks.Count > 0 ? marks[0].Name : null;
        return standing is null ? null : $"{a} has no axis for '{standing}' to stand on.";
    }

    /// <summary>A slice before it is placed.</summary>
    /// <param name="Slice">The slice.</param>
    /// <param name="Point">The index of the series' point.</param>
    /// <param name="Label">What its label says, or null.</param>
    public readonly record struct AskedSlice(PlacedSlice Slice, int Point, string? Label);

    /// <summary>A circle before it is placed.</summary>
    /// <param name="Position">The position.</param>
    /// <param name="Name">Its name.</param>
    /// <param name="Slices">Its slices.</param>
    /// <param name="Whole">Whether the Stack has shares there.</param>
    /// <param name="Total">The total as the Stack's labels write it, or null.</param>
    public sealed record AskedCircle(double Position, string Name, IReadOnlyList<AskedSlice> Slices, bool Whole, string? Total);

    /// <summary>
    /// The slices of <paramref name="visible"/> at <paramref name="x"/>, each where it stands among every series of the Stack, the hidden ones included
    /// (ADR-0901); null where the Stack has no shares there.
    /// </summary>
    public static List<(ChartSeries Series, int Point, double From, double To)>? SlicesAt(Stack all, double x, IReadOnlySet<string> visible)
    {
        if (Bars.At(all, x) is not { } at || Shares.LackAt(at) is not null)
            return null;
        var values = all.Members.Select(s =>
        {
            var point = 0;
            while (s.Points[point].X != x)
                point++;
            return (Series: s, Point: point, Value: Math.Abs(s.Points[point].Y!.Value.ToDouble()));
        }).ToList();
        var whole = 0d;
        foreach (var v in values)
            whole += v.Value;
        var reached = 0d;
        var slices = new List<(ChartSeries, int, double, double)>();
        foreach (var (s, point, value) in values)
        {
            var from = reached / whole;
            reached += value;
            if (visible.Contains(s.Id))
                slices.Add((s, point, from, reached / whole));
        }
        return slices;
    }

    /// <summary>The circles of a chart where they stand, with what is written in and beside them.</summary>
    /// <param name="Circles">The circles, in the order of their positions; none where they do not fit.</param>
    /// <param name="Labels">The labels of their slices, and their totals.</param>
    /// <param name="Counts">How many labels each series asked for and how many found no place.</param>
    /// <param name="Thin">How many slices are too thin to see.</param>
    /// <param name="Unnamed">How many names do not fit over their circles.</param>
    public sealed record Placed(IReadOnlyList<PlacedCircle> Circles, IReadOnlyList<PlacedLabel> Labels, IReadOnlyDictionary<string, (int Asked, int Left)> Counts, int Thin, int Unnamed);

    private readonly record struct Grid(int Columns, int Rows, double Radius);

    private static double MiddleOf(PlacedSlice s) => (s.From + s.To) / 2;

    // The point `radius` away from a circle's centre, `turn` turns clockwise from its top.
    private static (double X, double Y) On(double x, double y, double radius, double turn) => (x + radius * Math.Sin(2 * Math.PI * turn), y - radius * Math.Cos(2 * Math.PI * turn));

    private static bool IsInSlice(PlacedSlice s, double dx, double dy)
    {
        var turn = Math.Atan2(dx, -dy) / (2 * Math.PI);
        if (turn < 0)
            turn += 1;
        return s.To - s.From >= 1 || (turn >= s.From && turn <= s.To);
    }

    // How far from the centre a box about a slice's middle lies in it whole, or null: in the middle of a donut's ring, or at one of the places in a pie's slice, the outermost first.
    private static double? PlaceInside(PlacedSlice s, double radius, double hole, double width, double height)
    {
        foreach (var away in hole == 0 ? LabelShares.Select(share => radius * share) : [(radius + hole) / 2])
            if (Holds(s, radius, hole, away, width, height))
                return away;
        return null;
    }

    // Whether a box about a slice's middle, `away` from the centre, lies in it whole: its corners, and its nearest point to the centre past the hole.
    private static bool Holds(PlacedSlice s, double radius, double hole, double away, double width, double height)
    {
        var (x, y) = On(0, 0, away, MiddleOf(s));
        if (Hypot(Math.Max(0, Math.Abs(x) - width / 2), Math.Max(0, Math.Abs(y) - height / 2)) < hole)
            return false;
        foreach (var i in (int[])[-1, 1])
            foreach (var j in (int[])[-1, 1])
            {
                var (dx, dy) = (x + i * width / 2, y + j * height / 2);
                if (Hypot(dx, dy) > radius || !IsInSlice(s, dx, dy))
                    return false;
            }
        return true;
    }

    private static double Hypot(double a, double b) => Math.Sqrt(a * a + b * b);

    /// <summary>Places the circles of <paramref name="asked"/>, of the Stack <paramref name="stack"/>, in <paramref name="box"/>, all of one size, the largest at which every one fits (ADR-0902).</summary>
    public static Placed Place(string stack, IReadOnlyList<AskedCircle> asked, RoundShape shape, Box box, double lineHeight, Func<string, double> textWidth)
    {
        var lh = lineHeight;
        var tag = PointLabelling.LabelHeight(lh);
        var share = shape == RoundShape.Donut ? HoleShare : 0;
        var written = asked.SelectMany(c => c.Slices).Where(s => s.Label is not null && s.Slice.To > s.Slice.From).Select(s => (s.Slice, Width: textWidth(s.Label!))).ToList();
        double? Inside(double radius, PlacedSlice slice, double width) => PlaceInside(slice, radius, radius * share, width + lh / 3, tag);
        // The most columns first, so that circles as large in one row as in two stand in one.
        Grid GridOf(double head, double side, double pole)
        {
            var best = new Grid(1, asked.Count, double.NegativeInfinity);
            for (var columns = asked.Count; columns > 0; columns--)
            {
                var rows = (asked.Count + columns - 1) / columns;
                var width = (box.Width - lh * (columns - 1)) / columns;
                var height = (box.Height - lh * (rows - 1)) / rows - head;
                var radius = Math.Min(width / 2 - side, height / 2 - pole);
                if (radius > best.Radius)
                    best = new Grid(columns, rows, radius);
            }
            return best;
        }
        var names = asked.Any(c => !string.IsNullOrWhiteSpace(c.Name)) ? lh * 1.25 : 0;
        var totals = asked.Where(c => c.Total is not null).ToList();
        var least = LeastRadius * lh;
        // The circles with room beside them for the labels up to one width, the one that places the most of them; the larger circles where two place as many.
        // For labels the circles give way by no more than half their size.
        (Grid Grid, double Side, double Pole) LayOut(double head)
        {
            var bare = GridOf(head, 0, 0);
            int PlacedWith(double radius, double widest) => written.Count(l => l.Width <= widest || Inside(radius, l.Slice, l.Width) is not null);
            var best = (Grid: bare, Side: 0d, Pole: 0d);
            var most = PlacedWith(bare.Radius, double.NegativeInfinity);
            foreach (var widest in written.Select(l => l.Width).Distinct())
            {
                var laid = GridOf(head, widest + lh, lh);
                var count = laid.Radius < Math.Max(least, bare.Radius / 2) ? -1 : PlacedWith(laid.Radius, widest);
                if (count > most || (count == most && laid.Radius > best.Grid.Radius))
                {
                    best = (laid, widest + lh, lh);
                    most = count;
                }
            }
            return best;
        }
        // A total stands in the hole where every one of the chart's fits there, and under the names otherwise.
        bool HolesHold(double radius) => share > 0 && totals.All(c => Hypot(textWidth(c.Total!) / 2, lh / 2) + lh / 4 <= radius * share);
        var head = names;
        var laid = LayOut(head);
        var under = totals.Count > 0 && !HolesHold(laid.Grid.Radius);
        if (under)
        {
            head += lh;
            laid = LayOut(head);
        }
        var ((columns, rows, radius), side, pole) = laid;
        var counts = new Dictionary<string, (int Asked, int Left)>(StringComparer.Ordinal);
        if (radius < least)
            return new Placed([], [], counts, 0, 0);
        var width = (box.Width - lh * (columns - 1)) / columns;
        var height = (box.Height - lh * (rows - 1)) / rows;
        var hole = radius * share;
        var labels = new List<PlacedLabel>();
        var (thin, unnamed) = (0, 0);
        void Count(string id, int left)
        {
            var so = counts.GetValueOrDefault(id);
            counts[id] = (so.Asked + 1, so.Left + left);
        }
        var circles = new List<PlacedCircle>();
        for (var i = 0; i < asked.Count; i++)
        {
            var c = asked[i];
            var x = box.X + i % columns * (width + lh) + width / 2;
            // Circles that leave height over stand in the middle of it.
            var top = box.Y + i / columns * (height + lh) + (height - head - 2 * (radius + pole)) / 2;
            var y = top + head + pole + radius;
            var named = !string.IsNullOrWhiteSpace(c.Name);
            var fits = textWidth(c.Name) <= width;
            if (named && !fits)
                unnamed++;
            if (c.Total is not null)
                labels.Add(new PlacedLabel(null, -1, c.Total, x, under ? top + names + lh / 2 : y, LabelAnchor.Middle, null) { Stack = stack });
            var beside = new List<(AskedSlice Asked, double At)>();
            foreach (var s in c.Slices)
            {
                var length = 2 * Math.PI * radius * (s.Slice.To - s.Slice.From);
                if (length is > 0 and < Thinnest)
                    thin++;
                if (s.Label is null || s.Slice.To <= s.Slice.From)
                    continue;
                var own = textWidth(s.Label) + lh / 3;
                if (Inside(radius, s.Slice, own - lh / 3) is { } away)
                {
                    var (px, py) = On(x, y, away, MiddleOf(s.Slice));
                    labels.Add(new PlacedLabel(s.Slice.SeriesId, s.Point, s.Label, px, py, LabelAnchor.Middle, null) { Tag = new Box(px - own / 2, py - tag / 2, own, tag) });
                    Count(s.Slice.SeriesId, 0);
                }
                else if (textWidth(s.Label) + lh <= side)
                    beside.Add((s, On(x, y, radius + lh / 2, MiddleOf(s.Slice)).Y));
                else
                    Count(s.Slice.SeriesId, 1);
            }
            foreach (var right in (bool[])[true, false])
            {
                var own = beside.Where(b => MiddleOf(b.Asked.Slice) < 0.5 == right).ToList();
                // Where there is no height for all of them the largest shares keep theirs.
                var kept = own.OrderByDescending(b => b.Asked.Slice.To - b.Asked.Slice.From).Take((int)Math.Floor(2 * radius / lh) + 2).Select(b => b.Asked.Slice.SeriesId).ToHashSet();
                foreach (var b in own.Where(b => !kept.Contains(b.Asked.Slice.SeriesId)))
                    Count(b.Asked.Slice.SeriesId, 1);
                var shown = own.Where(b => kept.Contains(b.Asked.Slice.SeriesId)).ToList();
                var heights = PointLabelling.Spread(shown.ConvertAll(b => b.At), lh, y - radius - lh / 2, y + radius + lh / 2);
                for (var k = 0; k < shown.Count; k++)
                {
                    var (slice, point, label) = shown[k].Asked;
                    var (x1, y1) = On(x, y, radius, MiddleOf(slice));
                    var edge = right ? x + radius + lh * 0.75 : x - radius - lh * 0.75;
                    labels.Add(new PlacedLabel(slice.SeriesId, point, label!, edge, heights[k], right ? LabelAnchor.Start : LabelAnchor.End,
                        new LabelLeader(x1, y1, right ? edge - lh / 8 : edge + lh / 8, heights[k])));
                    Count(slice.SeriesId, 0);
                }
            }
            circles.Add(new PlacedCircle(c.Position, named && fits ? c.Name : null, x, y, top + lh / 2, radius, hole, c.Slices.Select(s => s.Slice).ToEquatableList(), c.Whole));
        }
        return new Placed(circles, labels, counts, thin, unnamed);
    }

    /// <summary>Everything the pointer can be over, in the circles' order: each circle's slices, and a circle that has none as a whole, whose slice is null.</summary>
    public static List<(int Circle, int? Slice)> Pointed(IReadOnlyList<PlacedCircle> circles) =>
        circles.SelectMany((c, circle) => c.Whole ? c.Slices.Select((_, slice) => (circle, (int?)slice)) : [(circle, null)]).ToList();

    /// <summary>The index in <see cref="Pointed"/> of what the pixel is over, or -1.</summary>
    public static int SliceAt(IReadOnlyList<PlacedCircle> circles, double x, double y) => Pointed(circles).FindIndex(at =>
    {
        var c = circles[at.Circle];
        var (dx, dy) = (x - c.X, y - c.Y);
        var away = Hypot(dx, dy);
        return away <= c.Radius && away >= c.Hole && (at.Slice is not { } slice || IsInSlice(c.Slices[slice], dx, dy));
    });
}
