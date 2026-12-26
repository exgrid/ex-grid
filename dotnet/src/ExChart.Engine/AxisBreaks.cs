namespace ExChart.Engine;

// The stretches a vertical axis leaves out (ADR-0945): why one is refused, where one the chart chooses lies, and where a value stands on what is left.
internal static class AxisBreaks
{
    // The most stretches the chart leaves out by itself.
    private const int MostChosen = 2;

    // A break that is not drawn, and a value that stands inside it.
    public readonly record struct Unbroken(double From, double To, double Value);

    // An axis with its breaks, before it is placed.
    public sealed record BrokenScale(double Lo, double Hi, double Step, EquatableList<LeftOut> LeftOut);

    // What an axis that may be broken shows: from `Lo` to `Hi` and no further where `Exact`, as one a rectangle narrowed does; every value that stands on it, in any
    // order; the labels at points on it and how many pixels past its point each reaches; the plot's pixels along it, those a break takes, and about how many steps
    // it is divided into, by `Round`.
    public sealed record ScaleToBreak(double Lo, double Hi, bool Exact, List<double> Values, List<(PointLabelling.Side Side, double Height, double Room)> Labels, double Length, double Gap,
        int Count, Func<double, double, int, (double Min, double Max, double Step)> Round);

    // A stretch no value stands in, between the values on either side of it. One the Consumer wrote ends where it was written.
    private readonly record struct Stretch(double Below, double Above, bool Written);

    // Why a chart cannot leave out what `breaks` ask, or null.
    public static string? Refusal(IReadOnlyList<AxisBreak> breaks, IReadOnlyList<ChartSeries> series, HeatMap? heat)
    {
        if (breaks.Count > 0 && heat is not null)
            return "An axis break leaves out a stretch of a vertical axis, and a heat map has none its values stand on.";
        var seen = new Dictionary<(AxisSide, string), List<AxisBreak>>();
        foreach (var b in breaks)
        {
            var where = $"the {(b.Axis == AxisSide.Right ? "right" : "left")} axis{(b.Panel.Length == 0 ? "" : $" of the panel '{b.Panel}'")}";
            var own = series.Where(s => s.Panel == b.Panel && s.Axis == b.Axis).ToList();
            if (own.Count == 0)
                return $"A break is asked for on {where}, which no series reads on.";
            if (series.Any(s => s.Panel == b.Panel && s.Axis != b.Axis))
                return $"A break is asked for on {where}, and series read on the other axis beside it: the break runs across the plot, and they leave nothing out.";
            if (own.Exists(s => s.Mirrored))
                return $"A break is asked for on {where}, whose bars stand back to back to be compared by their length: neither side leaves anything out.";
            if (own.Exists(s => s.Share))
                return $"A break is asked for on {where}, which is one of shares: a whole with a piece left out is not one.";
            if (b.From is null != b.To is null)
                return $"A break on {where} has one end: it runs from a value to a value, or has neither and the chart leaves out the widest stretch nothing stands in.";
            if (b is { From: { } from, To: { } to } && !(double.IsFinite(from.ToDouble()) && double.IsFinite(to.ToDouble()) && from.ToDouble() < to.ToDouble()))
                return $"A break on {where} ends before it starts, or where it does.";
            if (!seen.TryGetValue((b.Axis, b.Panel), out var others))
                seen[(b.Axis, b.Panel)] = others = [];
            if (others.Count > 0 && others.Append(b).Any(o => o.From is null))
                return $"Of the breaks on {where}, one says no ends: the chart chooses them all, or none.";
            if (others.Exists(o => Overlap(o, b)))
                return $"Two breaks on {where} overlap.";
            others.Add(b);
        }
        return null;
    }

    // Whether two breaks that both have ends share a part of the axis, or meet with nothing between them.
    private static bool Overlap(AxisBreak a, AxisBreak b) => a is { From: { } a0, To: { } a1 } && b is { From: { } b0, To: { } b1 }
        && a0.ToDouble() <= b1.ToDouble() && b0.ToDouble() <= a1.ToDouble();

    // The axis with the breaks asked for on it, or null where it is whole; and those that are not drawn because a value stands inside.
    public static (BrokenScale? Scale, List<Unbroken> Unbroken) Broken(IReadOnlyList<AxisBreak> asked, ScaleToBreak scale)
    {
        var unbroken = new List<Unbroken>();
        var written = new List<Stretch>();
        foreach (var b in asked)
        {
            if (b is not { From: { } from, To: { } to })
                return (Chosen(scale), unbroken);
            var (below, above) = (from.ToDouble(), to.ToDouble());
            var inside = scale.Values.FindIndex(v => v > below && v < above);
            if (inside >= 0)
                unbroken.Add(new(below, above, scale.Values[inside]));
            else if (scale.Lo <= below && scale.Hi >= above)
                written.Add(new(below, above, true));
        }
        return (written.Count == 0 ? null : Fitted(scale, written.OrderBy(s => s.Below).ToList()), unbroken);
    }

    // The widest stretch nothing stands in, and the widest of what is left with it, as many as each double the height of the rest: a value half way up keeps one alone
    // from doing so, and two may still.
    private static BrokenScale? Chosen(ScaleToBreak scale)
    {
        var taken = new List<Stretch>();
        BrokenScale? best = null;
        // The most that may be left with the next: half of what the best so far leaves, for each stretch more.
        var most = scale.Hi - scale.Lo;
        while (taken.Count < MostChosen && scale.Length >= 4 * scale.Gap * (taken.Count + 1))
        {
            if (Widest(scale, taken) is not { } next) break;
            taken = taken.Append(next).OrderBy(s => s.Below).ToList();
            most /= 2;
            var made = Fitted(scale, taken);
            var left = made is null ? double.PositiveInfinity : made.Hi - made.Lo - WidthOf(made.LeftOut);
            if (left <= most)
                (best, most) = (made, left);
        }
        return best;
    }

    // How many parts what is left of an axis is searched in. A stretch wider than one of them is found whole, and none narrower doubles the height of the rest.
    private const int Searched = 16;

    // The widest stretch nothing stands in of what is left without those taken, in one pass over the values: the lowest and the highest of each sixteenth of it say what
    // lies between two of them. Null where none is wider than that.
    private static Stretch? Widest(ScaleToBreak scale, List<Stretch> taken)
    {
        var (lo, hi) = (scale.Lo, scale.Hi);
        var kept = hi - lo - WidthOf(taken);
        double Without(double v)
        {
            var left = v;
            foreach (var (below, above, _) in taken)
                if (v >= above)
                    left -= above - below;
            return left - lo;
        }
        var lows = Enumerable.Repeat(double.PositiveInfinity, Searched).ToArray();
        var highs = Enumerable.Repeat(double.NegativeInfinity, Searched).ToArray();
        if (!(kept > 0)) return null;
        void Take(double v)
        {
            var part = (int)Math.Max(0, Math.Min(Searched - 1, Math.Floor(Without(v) / kept * Searched)));
            lows[part] = Math.Min(lows[part], v);
            highs[part] = Math.Max(highs[part], v);
        }
        Take(lo);
        Take(hi);
        scale.Values.ForEach(Take);
        Stretch? found = null;
        var (width, under) = (kept / Searched, lo);
        for (var part = 0; part < Searched; part++)
        {
            if (double.IsPositiveInfinity(lows[part])) continue;
            var apart = Without(lows[part]) - Without(under);
            if (apart > width)
                (found, width) = (new(under, lows[part], false), apart);
            under = highs[part];
        }
        return found;
    }

    private static double WidthOf(List<Stretch> stretches) => stretches.Aggregate(0.0, (sum, s) => sum + (s.Above - s.Below));

    private static double WidthOf(EquatableList<LeftOut> leftOut) => leftOut.Aggregate(0.0, (sum, b) => sum + (b.To - b.From));

    // The axis without `stretches`, on round steps of what is left, with half a step and room for the labels between a value and a break; null where nothing would
    // be left out of it so.
    private static BrokenScale? Fitted(ScaleToBreak scale, List<Stretch> stretches)
    {
        var (lo, hi) = (scale.Lo, scale.Hi);
        var kept = hi - lo - WidthOf(stretches);
        if (!(kept > 0)) return null;
        var last = stretches.Count;
        // The values that stand on each part of the axis, from its first to its last.
        var parts = Enumerable.Range(0, last + 1).Select(i => (First: i == 0 ? lo : stretches[i - 1].Above, Last: i == last ? hi : stretches[i].Below)).ToList();
        var room = scale.Length - GapOn(scale.Length, scale.Gap, last) * last;
        BrokenScale? made = null;
        // Room for a label makes every pixel worth more, so it is asked for again; three times settles it.
        for (var i = 0; i < 3; i++)
        {
            var step = scale.Round(0, kept, scale.Count).Step;
            if (step < Math.Max(Math.Abs(lo), Math.Abs(hi)) * 1e-9) return null;
            var pixel = kept / room;
            var reaches = parts.Select((part, k) =>
            {
                var own = scale.Labels.Where(l => l.Height >= part.First && l.Height <= part.Last).ToList();
                return (Foot: own.Where(l => l.Side == PointLabelling.Side.Below).Select(l => l.Height - l.Room * pixel).Append(k == 0 ? part.First : part.First - step / 2).Min(),
                    Top: own.Where(l => l.Side == PointLabelling.Side.Above).Select(l => l.Height + l.Room * pixel).Append(k == last ? part.Last : part.Last + step / 2).Max());
            }).ToList();
            var (foot, top) = (reaches[0].Foot, reaches[last].Top);
            // Never past zero for a label's sake.
            var min = scale.Exact ? lo : Down(lo >= 0 ? Math.Max(0, foot) : foot, step);
            var max = scale.Exact ? hi : Up(hi <= 0 ? Math.Min(0, top) : top, step);
            var leftOut = stretches.Select((s, k) => s.Written ? new LeftOut(s.Below, s.Above) : new LeftOut(Up(reaches[k].Top, step), Down(reaches[k + 1].Foot, step))).ToEquatableList();
            if (leftOut.Any(b => !(b.From < b.To))) return null;
            made = new(min, max, step, leftOut);
            kept = max - min - WidthOf(leftOut);
        }
        return made;
    }

    // The multiple of `step` at or below `value`, and the one at or above it.
    private static double Down(double value, double step) => Math.Round(Math.Floor(value / step + 1e-9) * step, 12) + 0;
    private static double Up(double value, double step) => Math.Round(Math.Ceiling(value / step - 1e-9) * step, 12) + 0;

    // The pixels each of `breaks` breaks takes of an axis `length` long: half of it between them at the most.
    private static double GapOn(double length, double gap, int breaks) => breaks == 0 ? 0 : Math.Min(gap, length / 2 / breaks);

    // Whether `value` stands inside a break, where the axis shows none.
    public static bool IsLeftOut(EquatableList<LeftOut> leftOut, double value)
    {
        foreach (var b in leftOut)
            if (value > b.From && value < b.To)
                return true;
        return false;
    }

    // What one pixel of an axis `length` long is worth, on either side of its breaks.
    private static double WorthOf(VerticalAxis axis, double length) =>
        (axis.Max - axis.Min - WidthOf(axis.LeftOut)) / (length - GapOn(length, axis.Gap, axis.LeftOut.Count) * axis.LeftOut.Count);

    // How many pixels from its foot `value` stands on an axis `length` long; one inside a break stands inside its gap.
    public static double AlongOf(VerticalAxis axis, double value, double length)
    {
        var (each, worth) = (GapOn(length, axis.Gap, axis.LeftOut.Count), WorthOf(axis, length));
        var (without, gaps) = (0.0, 0.0);
        foreach (var (from, to) in axis.LeftOut)
        {
            if (!(value > from)) continue;
            var share = value >= to ? 1 : (value - from) / (to - from);
            without += share * (to - from);
            gaps += share * each;
        }
        return (value - axis.Min - without) / worth + gaps;
    }

    // The value `along` pixels from the foot of an axis `length` long.
    public static double ValueAlong(VerticalAxis axis, double along, double length)
    {
        var (each, worth) = (GapOn(length, axis.Gap, axis.LeftOut.Count), WorthOf(axis, length));
        var (value, pixel) = (axis.Min, 0.0);
        foreach (var (from, to) in axis.LeftOut)
        {
            var start = pixel + (from - value) / worth;
            if (along <= start) break;
            if (along < start + each) return from + (along - start) / each * (to - from);
            (value, pixel) = (to, start + each);
        }
        return value + (along - pixel) * worth;
    }

    // What a drawing holds between the ends its axis reaches to: the open and the close of a candle, and the quartiles of a box. A break hides none of them.
    public static IEnumerable<double> InsideOf(SeriesDrawing drawing, double from, double to) =>
        drawing.Candles.SelectMany(c => c.Open is { } open ? new[] { open, c.Close } : [c.Close])
            .Concat(drawing.Boxes.Where(b => b.X >= from && b.X <= to).SelectMany(b => new[] { b.Low, b.LowerQuartile, b.Median, b.UpperQuartile, b.High }
                .Concat(b.Mean is { } mean ? new[] { mean } : []).Concat(b.Beyond).Concat(b.Values).Concat(b.Outline.Where(o => o.Density > 0).Select(o => o.Value))));

    // What a panel's Notes say of the breaks on its axis, named `name`, and of those it does not draw.
    public static IEnumerable<string> Notes(IEnumerable<VerticalAxis> axes, List<Unbroken> unbroken, string name, bool down)
    {
        foreach (var axis in axes)
        {
            string Write(double v) => TickWriting.Write(v, TickWriting.OfTick(v), axis.FormatCode);
            if (axis.LeftOut.Count > 0)
                yield return $"{name} leaves out {string.Join(" and ", axis.LeftOut.Select(b => $"{Write(b.From)} to {Write(b.To)}"))}: {(down ? "lengths" : "heights")} across the {(axis.LeftOut.Count == 1 ? "break" : "breaks")} do not compare.";
            foreach (var b in unbroken)
                yield return $"{name} is drawn whole from {Write(b.From)} to {Write(b.To)}: {Write(b.Value)} stands there.";
        }
    }
}
