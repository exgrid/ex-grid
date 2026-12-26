namespace ExChart.Engine;

/// <summary>
/// Names written level around a circle: beside the arcs of a chord diagram (ADR-0953) and past the spokes of a polar chart (ADR-0960). The circle gives way to them, and none
/// stands over another or out of the chart.
/// </summary>
internal static class NamesAround
{
    // How many lines a name takes at most: four would reach the circle.
    private const int MostLines = 3;

    // How far to a side of the top or the bottom a name's place is, as a share of the radius, for the name to stand over its middle and not beside it.
    private const double OverShare = 0.1;

    // The most of the chart's width the names on each side take.
    private const double OutsideShare = 0.25;

    // How far the circle gives way to the names: to no less than this share of the chart's smaller side, from its middle.
    private const double LeastShare = 0.28;

    /// <summary>A name in the lines it is written in, at its place around the circle.</summary>
    /// <param name="Turn">Its place, in turns clockwise from the top.</param>
    /// <param name="Weight">What it stands before another by, where the two would meet.</param>
    /// <param name="Lines">Its lines, or none where its words or their number do not fit.</param>
    /// <param name="Width">How wide the widest of them is.</param>
    public sealed record Name(double Turn, double Weight, IReadOnlyList<string> Lines, double Width);

    /// <summary>A line of a name, in CSS pixels: where it starts, its middle or its end stands, and its middle down.</summary>
    public readonly record struct Text(string Says, double X, double Y, LabelAnchor Anchor);

    /// <summary>A name in the lines it has around a circle in a chart <paramref name="chartWidth"/> wide.</summary>
    public static Name In(string name, double turn, double weight, double chartWidth, Func<string, double> textWidth) =>
        WrappedText.WholeWords(name, OutsideShare * chartWidth, textWidth) is { Count: <= MostLines } lines ? new(turn, weight, lines, lines.Select(textWidth).DefaultIfEmpty(0).Max())
            : new(turn, weight, [], 0);

    private static (double Across, double Up) WayOut(double turn) => (Math.Sin(2 * Math.PI * turn), Math.Cos(2 * Math.PI * turn));

    /// <summary>How far the circle may be from the middle of <paramref name="box"/> for every name to stand <paramref name="gap"/> beyond it in the chart.</summary>
    public static double RadiusWithin(IReadOnlyList<Name> names, Box box, double lh, double gap)
    {
        var (halfWidth, halfHeight) = (box.Width / 2, box.Height / 2);
        var whole = Math.Min(halfWidth, halfHeight);
        var room = whole;
        foreach (var name in names.Where(n => n.Lines.Count > 0))
        {
            var (x, y) = WayOut(name.Turn);
            var (across, up) = (Math.Abs(x), Math.Abs(y));
            var half = name.Lines.Count * lh / 2;
            // Beside the top and the bottom a name takes no width, and beside the sides no height.
            if (across > 1e-9)
                room = Math.Min(room, (halfWidth - name.Width) / across - gap);
            if (up > 1e-9)
                room = Math.Min(room, (halfHeight - half * (1 + up)) / up - gap);
        }
        return Math.Min(whole, Math.Max(2 * LeastShare * whole, room));
    }

    /// <summary>
    /// Each name level beside its place on the circle and <paramref name="gap"/> clear of it, in the chart whole and over no other and nothing of <paramref name="taken"/>:
    /// where two would meet, that of the greater weight stands.
    /// </summary>
    public static List<Text>[] Place(IReadOnlyList<Name> names, (double X, double Y) centre, double radius, Box box, double lh, double gap, IEnumerable<Box> taken)
    {
        var placed = taken.ToList();
        var texts = names.Select(_ => new List<Text>()).ToArray();
        foreach (var i in Enumerable.Range(0, names.Count).OrderByDescending(i => names[i].Weight))
        {
            var (turn, _, lines, width) = names[i];
            var (across, up) = WayOut(turn);
            var height = lines.Count * lh;
            var away = radius + gap;
            // Its middle goes up with its place, so that near the top it stands on the circle and at the side beside it.
            var (x, y) = (centre.X + away * across, centre.Y - (away + height / 2) * up);
            var anchor = Math.Abs(across) < OverShare ? LabelAnchor.Middle : across < 0 ? LabelAnchor.End : LabelAnchor.Start;
            var own = new Box(anchor switch { LabelAnchor.Start => x, LabelAnchor.End => x - width, _ => x - width / 2 }, y - height / 2, width, height);
            var isInside = own.X >= box.X - 1e-6 && own.X + own.Width <= box.X + box.Width + 1e-6 && own.Y >= box.Y - 1e-6 && own.Y + own.Height <= box.Y + box.Height + 1e-6;
            if (lines.Count == 0 || !isInside
                || placed.Exists(p => own.X < p.X + p.Width && p.X < own.X + own.Width && own.Y < p.Y + p.Height - 1e-6 && p.Y < own.Y + own.Height - 1e-6))
                continue;
            placed.Add(own);
            for (var line = 0; line < lines.Count; line++)
                texts[i].Add(new Text(lines[line], x, y + lh * (line - (lines.Count - 1) / 2.0), anchor));
        }
        return texts;
    }
}
