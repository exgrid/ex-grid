namespace ExChart.Engine;

/// <summary>
/// The lines a chart's values are read against (ADR-0814): what may be one, what each says, where its axis must reach to,
/// and where its label stands.
/// </summary>
internal static class ReferenceLines
{
    /// <summary>A line's ends as numbers, both the same for a line at one value; null for one it has not.</summary>
    public static (double? From, double? To) Ends(ReferenceLine line) =>
        line.At is { } at ? (at.ToDouble(), at.ToDouble()) : (line.From?.ToDouble(), line.To?.ToDouble());

    /// <summary>The values a line's axis reaches to, once each.</summary>
    public static IEnumerable<double> Values(ReferenceLine line)
    {
        var (from, to) = Ends(line);
        return new[] { from, to }.OfType<double>().Distinct();
    }

    /// <summary>Why a chart of <paramref name="series"/> cannot draw <paramref name="line"/>, or null.</summary>
    public static string? Refusal(ReferenceLine line, IReadOnlyList<ChartSeries> series)
    {
        if (string.IsNullOrWhiteSpace(line.Name))
            return "A Reference Line does not say what it is: name it (\"Limit\", \"Target\", \"Average\").";
        if (line is { At: null, From: null, To: null })
            return $"'{line.Name}' has no value: a line stands at one, and a band runs from one, to one, or between two.";
        if (line.At is not null && (line.From is not null || line.To is not null))
            return $"'{line.Name}' stands at a value and has a band's ends too: it is a line or a band.";
        if (line is { From: { } from, To: { } to } && !(from.ToDouble() < to.ToDouble()))
            return $"'{line.Name}' is a band that ends before it starts, or where it does: a line stands at one value.";
        var panel = line.OwnPanel;
        if (line.Axis == ReferenceAxis.Positions)
            return panel is null || series.Any(s => s.Panel == panel) ? null : $"'{line.Name}' stands in the panel '{panel}', which no series is drawn in.";
        var own = series.Where(s => s.Panel == panel && s.Axis == Side(line)).ToList();
        if (own.Count == 0)
        {
            var others = series.Where(s => s.Axis == Side(line)).Select(s => s.Panel).Distinct().ToList();
            var named = string.Join(" or ", others.Where(p => p.Length > 0).Select(p => $"'{p}'"));
            var instead = others.Count == 0 ? "" : !others.Contains("") ? $": name its panel, {named}" : $": leave its panel out{(named.Length == 0 ? "" : $", or name {named}")}";
            return $"'{line.Name}' stands on the {(line.Axis == ReferenceAxis.Left ? "left" : "right")} axis{(string.IsNullOrEmpty(panel) ? "" : $" of the panel '{panel}'")}, which no series reads on{instead}.";
        }
        if (own.Find(s => s.Mirrored) is { } mirrored)
            return $"'{line.Name}' stands at a value, on bars that stand back to back, as '{mirrored.Name}' is mirrored: it does not say on which side.";
        if (own.Find(s => s.Share) is { } share && new[] { line.At, line.From, line.To }.FirstOrDefault(v => v is { } at && at.ToDouble() is not (>= 0 and <= 1)) is { } beyond)
            return $"'{line.Name}' stands at {beyond} on the axis of the shares of '{share.Stack}', which run from 0 to 1: 0.25 is 25%.";
        return own.Find(s => s.Kind == SeriesKind.AmountPerPeriod) is not { } amount ? null
            : $"'{line.Name}' stands on the axis of '{amount.Name}', an Amount per period, which is drawn as an amount a year: no amount of its data stands at its own height there.";
    }

    /// <summary>The value axis a line stands on.</summary>
    public static AxisSide Side(ReferenceLine line) => line.Axis == ReferenceAxis.Right ? AxisSide.Right : AxisSide.Left;

    // The line at a value of a series' points, saying how it was made.
    private static ReferenceLine Computed(ChartSeries series, string name, string what, Func<List<double>, double> compute)
    {
        var where = $"The {what} of '{series.Name}'";
        if (series.Kind == SeriesKind.PriceRange)
            throw new ChartRefusedException($"{where} is not one value: each of its candles holds four prices.");
        if (series.Kind == SeriesKind.Distribution)
            throw new ChartRefusedException($"{where} is of values the chart does not hold: each of its boxes stands for many. Compute it from them.");
        if (series.Kind == SeriesKind.Span)
            throw new ChartRefusedException($"{where} is not one value: each of its spans has two.");
        if (series.Kind == SeriesKind.Change)
            throw new ChartRefusedException($"{where} is no height its walk comes to: its values are the steps between them, and its totals.");
        if (series.Stack is { } stack)
            throw new ChartRefusedException($"{where} is no height of the Stack '{stack}', where its {(series.Kind == SeriesKind.Level ? "area stands" : "bars stand")} on the others'.");
        if (series.Kind is not (SeriesKind.Level or SeriesKind.Observation or SeriesKind.Amount))
            throw new ChartRefusedException($"{where} would count each value once, and its values stand for intervals, which may differ in length.");
        if (series.Sampler is not null)
            throw new ChartRefusedException($"{where} would be of the samples it is drawn from: it is a function, which has no values of its own.");
        if (series.Thinned.Count > 0)
            throw new ChartRefusedException($"{where} would be of the points its Chart Source kept, and not of its values.");
        var values = series.Points.Select(p => p.Y).OfType<ChartValue>().Select(v => v.ToDouble()).ToList();
        if (values.Count == 0)
            throw new ChartRefusedException($"{where} is of no values: every one is missing.");
        return new ReferenceLine(name)
        {
            At = compute(values),
            Axis = series.Axis == AxisSide.Right ? ReferenceAxis.Right : ReferenceAxis.Left,
            Panel = series.Panel,
            Method = FormattableString.Invariant($"the {what} of the {values.Count} {(values.Count == 1 ? "value" : "values")} of {series.Name}"),
        };
    }

    /// <summary>The line at the mean of a Level's, an Amount's or an Observation's values, every one the series holds.</summary>
    public static ReferenceLine Mean(ChartSeries series, string name) => Computed(series, name, "mean", values =>
    {
        // Added up in the points' order, as the Script Core adds them, so both end at the same double.
        var sum = 0d;
        foreach (var v in values)
            sum += v;
        return sum / values.Count;
    });

    /// <summary>The line at the median of a Level's, an Amount's or an Observation's values: the middle one, or the mean of the two in the middle.</summary>
    public static ReferenceLine Median(ChartSeries series, string name) => Computed(series, name, "median", values =>
    {
        values.Sort();
        var half = values.Count / 2;
        return values.Count % 2 == 1 ? values[half] : (values[half - 1] + values[half]) / 2;
    });

    /// <summary>A value as a line's label writes it: with every digit it has, or as the axis' ends are written where it was computed.</summary>
    public static string Write(ReferenceLine line, double value, double span, string? code) =>
        line.Method is null ? TickWriting.Write(value, TickWriting.OfTick(value), code) : TickWriting.Within(value, span, code);

    /// <summary>What a line says: its name, and where it stands as <paramref name="write"/> writes it.</summary>
    public static string Say(ReferenceLine line, Func<double, string> write)
    {
        var (after, before) = line.Axis == ReferenceAxis.Positions ? ("from", "to") : ("above", "below");
        return $"{line.Name}: " + Ends(line) switch
        {
            ({ } at, _) when line.At is not null => write(at),
            ({ } from, { } to) => $"{write(from)} to {write(to)}",
            ({ } from, null) => $"{after} {write(from)}",
            (_, { } to) => $"{before} {write(to)}",
            _ => throw new InvalidOperationException($"'{line.Name}' has no value, which the definition refuses."),
        };
    }

    /// <summary>A line inside the plot, its label yet to be placed.</summary>
    /// <param name="Line">The line.</param>
    /// <param name="Says">What it says, name and value.</param>
    /// <param name="Text">What its label says, or null where this panel writes none.</param>
    /// <param name="Standing">Whether it runs from the plot's head to its foot, and not from side to side.</param>
    /// <param name="Band">A band's box, or null for a line at one value.</param>
    /// <param name="Lines">The line, or a band's ends that the plot shows.</param>
    public sealed record Piece(ReferenceLine Line, string Says, string? Text, bool Standing, Box? Band, EquatableList<ReferenceStroke> Lines)
    {
        /// <summary>The line drawn, with no label.</summary>
        public PlacedReferenceLine Unlabelled => new(Line.Axis, Says, Line.Tone, Band, Lines, null);
    }

    private readonly record struct Spot(PointLabelling.Rect Rect, double X, double Y, LabelAnchor Anchor);

    // How far a letter's tail, a comma's and a dollar sign's reach below the line they are written on: a label above its own line stands
    // clear of it by that much more, or the halo of the g in "Target" bites a piece out of the line.
    private static double Tail(double lh) => lh / 5;

    private static Spot At(double left, double y, double width, double lh, LabelAnchor anchor) =>
        new(new(left, y - PointLabelling.LabelHeight(lh) / 2, left + width, y + PointLabelling.LabelHeight(lh) / 2 + Tail(lh)), anchor == LabelAnchor.Start ? left : left + width, y, anchor);

    // Along a line that lies: at its right end, at its left, then every place between, above it before below; inside a band
    // where it is high enough.
    private static IEnumerable<Spot> AlongLying(Piece piece, Box plot, double width, double lh)
    {
        var (gap, below) = (lh / 4, PointLabelling.LabelHeight(lh) / 2 + lh / 8);
        var above = below + Tail(lh);
        var (top, bottom) = piece.Band is { } band ? (band.Y, band.Y + band.Height) : (piece.Lines[0].Y1, piece.Lines[0].Y1);
        double[] ys = bottom - top >= below + above ? [top + below, bottom - above, top - above, bottom + below] : [top - above, bottom + below];
        var right = plot.X + plot.Width - gap - width;
        var lefts = new List<(double Left, LabelAnchor Anchor)> { (right, LabelAnchor.End), (plot.X + gap, LabelAnchor.Start) };
        for (var x = right - width; x > plot.X + gap; x -= width)
            lefts.Add((x, LabelAnchor.Start));
        return lefts.SelectMany(l => ys.Select(y => At(l.Left, y, width, lh, l.Anchor)));
    }

    // Along one that stands: at the plot's head, at its foot, then every line of text between, right of it before left; inside a
    // band where it is wide enough.
    private static IEnumerable<Spot> AlongStanding(Piece piece, Box plot, double width, double lh)
    {
        var height = PointLabelling.LabelHeight(lh);
        var (gap, off) = (lh / 4, height / 2 + lh / 8);
        var (first, last) = piece.Band is { } band ? (band.X, band.X + band.Width) : (piece.Lines[0].X1, piece.Lines[0].X1);
        (double Left, LabelAnchor Anchor)[] lefts = last - first >= width + 2 * gap
            ? [(first + gap, LabelAnchor.Start), (last - gap - width, LabelAnchor.End)]
            : [(last + gap, LabelAnchor.Start), (first - gap - width, LabelAnchor.End)];
        var (head, foot) = (plot.Y + off, plot.Y + plot.Height - off - Tail(lh));
        var ys = new List<double> { head, foot };
        for (var y = head + lh; y < foot - height; y += lh)
            ys.Add(y);
        return ys.SelectMany(y => lefts.Select(l => At(l.Left, y, width, lh, l.Anchor)));
    }

    // Whether another line of the same axis runs through a label, or no farther from it than twice what its own line does.
    private static bool NearerAnother(PointLabelling.Rect rect, Piece own, IReadOnlyList<Piece> pieces, double lh)
    {
        var standing = own.Standing;
        var (first, last, near) = standing ? (rect.Left, rect.Right, lh / 2) : (rect.Top, rect.Bottom, lh / 4);
        IEnumerable<double> Heights(Piece p) => p.Lines.Select(l => standing ? l.X1 : l.Y1);
        // One at the same place as its own is the same line to the eye, and either name is right.
        return pieces.Any(p => !ReferenceEquals(p, own) && p.Standing == standing
            && Heights(p).Any(at => at > first - near && at < last + near && !Heights(own).Any(o => Math.Abs(o - at) < 1)));
    }

    /// <summary>
    /// Places the labels of a panel's lines, each along its own line where it covers no mark and no label placed before it, is
    /// nearest its own line, and crosses the least of what is drawn. <c>Boxes</c> are the labels' own, and <c>Left</c> what those
    /// say whose label found no place.
    /// </summary>
    public static (EquatableList<PlacedReferenceLine> Placed, List<PointLabelling.Rect> Boxes, List<string> Left) Place(
        IReadOnlyList<Piece> pieces, PointLabelling.Room room, IReadOnlyList<PointLabelling.Rect> taken)
    {
        var (plot, lh) = (room.Plot, room.LineHeight);
        var boxes = new List<PointLabelling.Rect>();
        var left = new List<string>();
        var placed = new List<PlacedReferenceLine>();
        foreach (var piece in pieces)
        {
            ReferenceLabel? label = null;
            if (piece.Text is { } text)
            {
                var width = room.TextWidth(text);
                Spot? best = null;
                var fewest = int.MaxValue;
                foreach (var s in piece.Standing ? AlongStanding(piece, plot, width, lh) : AlongLying(piece, plot, width, lh))
                {
                    var r = s.Rect;
                    if (r.Left < plot.X || r.Right > plot.X + plot.Width || r.Top < plot.Y || r.Bottom > plot.Y + plot.Height
                        || room.Marks.Crossed(r.Left, r.Top, r.Right, r.Bottom) > 0
                        || taken.Concat(boxes).Any(t => PointLabelling.Overlaps(t, r, lh / 4)) || NearerAnother(r, piece, pieces, lh))
                        continue;
                    var crossed = room.Drawn.Crossed(r.Left, r.Top + lh / 8, r.Right, r.Bottom - lh / 8);
                    if (crossed < fewest)
                        (best, fewest) = (s, crossed);
                }
                if (best is { } found)
                {
                    boxes.Add(found.Rect);
                    label = new ReferenceLabel(text, found.X, found.Y, found.Anchor);
                }
                else
                {
                    left.Add(piece.Says);
                }
            }
            placed.Add(piece.Unlabelled with { Label = label });
        }
        return (placed.ToEquatableList(), boxes, left);
    }

    /// <summary>What the Notes say of a chart's lines: those not shown, those shown with no room for their label, and how each computed one was made.</summary>
    public static IEnumerable<string> Notes(IReadOnlyCollection<string> outside, IReadOnlyCollection<string> unnamed, IEnumerable<ReferenceLine> stated)
    {
        if (outside.Count > 0)
            yield return $"Not shown, being outside the range drawn: {string.Join(", ", outside)}.";
        if (unnamed.Count > 0)
            yield return $"Drawn with no room for a label: {string.Join(", ", unnamed)}.";
        foreach (var l in stated.Where(l => l.Method is not null))
            yield return $"{l.Name}: {l.Method}.";
    }
}
