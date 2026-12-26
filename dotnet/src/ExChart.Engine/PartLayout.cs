namespace ExChart.Engine;

/// <summary>
/// Where the Parts of a chart stand (ADR-0950): rectangles within rectangles whose areas are their values whatever stands around them, or arcs in a ring for
/// each level.
/// </summary>
internal static class PartLayout
{
    // The least a branch is high and wide, in lines of text, for a strip with its name.
    private const double LeastStripped = 4;

    // The gap between a branch and what is in it, in CSS pixels.
    private const double BranchGap = 2;

    // How often the sizes in the rows are solved for: what is left to gain falls by a third or more each time.
    private const int Passes = 24;

    // The hole of a sunburst, as a share of the ring's width.
    private const double HoleRings = 0.9;

    // The least a ring is wide, in lines of text.
    private const double LeastRing = 1;

    // The least a part drawn is wide and high, or an arc long, in CSS pixels: a smaller one is said to be too small to see.
    private const double LeastSeen = 1;

    /// <summary>What Parts are laid out from: every series, which the sizes are of, those drawn, and the box the whole of it has.</summary>
    public sealed record Room(ChartAxis Axis, PartDrawing Drawing, IReadOnlyList<ChartSeries> All, IReadOnlyList<ChartSeries> Visible, Box Box, ChartMetrics Metrics);

    private sealed record Shape(Parts.Node Node, Box? Box, Box? Strip, PartArc? Arc);

    // A node of the treemap while it is laid out: its rows are chosen once, and its weight is solved for.
    private sealed class Tile(Parts.Node node, List<Tile> tiles)
    {
        public Parts.Node Node { get; } = node;
        public List<Tile> Tiles { get; } = tiles;
        public List<Row> Rows { get; set; } = [];
        public bool Stripped { get; set; }
        public double Weight { get; set; } = node.Size;
        public Box Box { get; set; }

        // The area in it that is no part's: its strip and its gaps.
        public double Beside { get; set; }
    }

    // Some of a branch's tiles, one after another along the shorter side of the room that was left for them.
    private sealed record Row(bool Column, List<Tile> Tiles);

    /// <summary>Lays Parts out as they are asked for, with what the Notes say of them.</summary>
    public static (PlacedParts Parts, List<string> Notes) Place(Room room)
    {
        var (axis, drawing, all, visible, _, metrics) = room;
        var tree = Parts.TreeOf(all);
        var whole = Parts.WholeOf(tree, all);
        var notes = Parts.TreeNotes(whole, visible).ToList();
        var colours = Profiles.ColoursOf(all);
        var (shapes, centre, note) = whole.Undrawn is not null ? ([], null, null) : drawing.As == PartShape.Treemap ? (Rectangles(tree, room), null, null) : Rings(tree, whole, room);
        if (note is not null)
            notes.Add(note);
        var shown = visible.Select(s => s.Id).ToHashSet();
        var nodes = new List<PlacedPart>();
        var (small, unnamedParts, unnamedBranches) = (0, 0, 0);
        foreach (var (node, box, strip, arc) in shapes.Where(s => shown.Contains(s.Node.Series.Id)))
        {
            var seen = box is { } b ? Math.Min(b.Width, b.Height) >= LeastSeen : arc is not null && Math.PI * (arc.Inner + arc.Outer) * (arc.To - arc.From) >= LeastSeen;
            if (!seen)
            {
                small += node.Point is null ? 0 : 1;
                continue;
            }
            var texts = box is { } own ? TextsInBox(node, own, strip, metrics) : TextsInArc(node, arc!, centre!.Value, metrics);
            if (texts.Count == 0)
            {
                if (node.Point is null) unnamedBranches++;
                else unnamedParts++;
            }
            var band = node.Point is { } point ? Profiles.BandsOf(colours, node.Series)(point).Band : null;
            nodes.Add(new PlacedPart(node.Series.Id, node.Path.ToEquatableList(), node.Point, node.Points.ToEquatableList(), node.Total, node.Lacking, node.Size, band, node.Series.ColourBy is not null && band is null,
                box, strip, arc, texts.ToEquatableList()));
        }
        if (small > 0)
            notes.Add($"{(small == 1 ? "1 part is" : $"{small} parts are")} too small to see.");
        if (unnamedParts + unnamedBranches > 0)
        {
            var one = unnamedParts + unnamedBranches == 1;
            string[] said = [.. unnamedParts == 0 ? Array.Empty<string>() : [Counted(unnamedParts, "part", "parts")], .. unnamedBranches == 0 ? Array.Empty<string>() : [Counted(unnamedBranches, "branch", "branches")]];
            notes.Add($"{string.Join(" and ", said)} {(one ? "has" : "have")} no room for {(one ? "its name: point at it" : "their names: point at one")} to read it.");
        }
        if (nodes.Count > 0)
            notes.AddRange(Parts.UncolouredNotes(visible));
        return (new PlacedParts(drawing.As, Parts.Levels(axis).ToEquatableList(), drawing.Title, whole, nodes.ToEquatableList(), colours, centre,
            centre is { } middle ? TextsInHole(middle, room, whole, tree).ToEquatableList() : EquatableList<PartText>.Empty), notes);
    }

    private static string Counted(int count, string one, string more) => $"{count} {(count == 1 ? one : more)}";

    private static double Total<T>(IEnumerable<T> of, Func<T, double> size) => of.Aggregate(0.0, (sum, t) => sum + size(t));

    // The largest first, those alike in the order they were handed in.
    private static List<Tile> TilesOf(IEnumerable<Parts.Node> nodes) => nodes.Where(n => n.Size > 0).OrderByDescending(n => n.Size).Select(n => new Tile(n, TilesOf(n.Children))).ToList();

    private static List<Shape> Rectangles(List<Parts.Node> tree, Room room)
    {
        var (box, lineHeight, dpr) = (room.Box, room.Metrics.LineHeight, room.Metrics.DevicePixelRatio);
        var top = TilesOf(tree);
        var size = Total(top, t => t.Node.Size);
        var area = box.Width * box.Height;
        var rows = RowsOf(top, box);
        LayRows(rows, box);
        top.ForEach(t => ChooseRows(t, lineHeight));
        // The strips and the gaps are room beside the parts: with them taken off, each part has the area of its value.
        for (var pass = 0; pass < Passes; pass++)
        {
            var each = Math.Max(0, area - Total(top, BesideIn)) / size;
            top.ForEach(t => Weigh(t, each));
            LayRows(rows, box);
            top.ForEach(t => LayWithin(t, lineHeight));
        }
        double Snapped(double v) => Math.Floor(v * dpr + 0.5) / dpr;
        Box OnPixels(Box b)
        {
            var (left, over) = (Snapped(b.X), Snapped(b.Y));
            return new Box(left, over, Snapped(b.X + b.Width) - left, Snapped(b.Y + b.Height) - over);
        }
        IEnumerable<Shape> Shapes(Tile t)
        {
            var own = OnPixels(t.Box);
            return t.Rows.SelectMany(r => r.Tiles).SelectMany(Shapes)
                .Prepend(new Shape(t.Node, own, t.Stripped ? own with { Height = Snapped(t.Box.Y + StripHeight(lineHeight)) - own.Y } : null, null));
        }
        return rows.SelectMany(r => r.Tiles).SelectMany(Shapes).ToList();
    }

    private static double StripHeight(double lineHeight) => lineHeight * 1.25;

    private static double BesideIn(Tile t) => t.Tiles.Aggregate(t.Beside, (sum, c) => sum + BesideIn(c));

    // Gives each part the area `each` a unit of its size, and a branch what its parts have with what stands beside them.
    private static void Weigh(Tile t, double each)
    {
        t.Tiles.ForEach(c => Weigh(c, each));
        t.Weight = t.Node.Point is null ? t.Tiles.Aggregate(t.Beside, (sum, c) => sum + c.Weight) : t.Node.Size * each;
    }

    private static Box Inside(Tile t, double lineHeight)
    {
        var (x, y, width, height) = t.Box;
        return !t.Stripped ? t.Box
            : new Box(x + BranchGap, y + StripHeight(lineHeight), Math.Max(0, width - 2 * BranchGap), Math.Max(0, height - StripHeight(lineHeight) - BranchGap));
    }

    private static void ChooseRows(Tile t, double lineHeight)
    {
        if (t.Node.Point is not null)
            return;
        t.Stripped = Math.Min(t.Box.Width, t.Box.Height) >= LeastStripped * lineHeight;
        t.Rows = RowsOf(t.Tiles, Inside(t, lineHeight));
        LayWithin(t, lineHeight, deep: false);
        t.Tiles.ForEach(c => ChooseRows(c, lineHeight));
    }

    private static void LayWithin(Tile t, double lineHeight, bool deep = true)
    {
        if (t.Node.Point is not null)
            return;
        var room = Inside(t, lineHeight);
        LayRows(t.Rows, room);
        t.Beside = t.Box.Width * t.Box.Height - room.Width * room.Height;
        if (deep)
            t.Tiles.ForEach(c => LayWithin(c, lineHeight));
    }

    // The rows of a squarified treemap: along the shorter side of what is left, each taking tiles while the worst of them comes nearer to a square.
    private static List<Row> RowsOf(List<Tile> tiles, Box box)
    {
        var rows = new List<Row>();
        var left = Total(tiles, t => t.Weight);
        var (w, h) = (box.Width, box.Height);
        for (var at = 0; at < tiles.Count;)
        {
            var column = w >= h;
            var (side, other) = column ? (h, w) : (w, h);
            var scale = left > 0 ? side * other / left : 0;
            var row = new List<Tile>();
            var (sum, worst) = (0.0, double.PositiveInfinity);
            for (var i = at; i < tiles.Count; i++)
            {
                var t = tiles[i];
                var more = sum + t.Weight;
                // The row's largest is its first, being the largest left, and its smallest is this one.
                var thick = more * scale / side;
                var ratio = Math.Max(Worst(tiles[at].Weight * scale / thick, thick), Worst(t.Weight * scale / thick, thick));
                if (ratio > worst)
                    break;
                row.Add(t);
                (sum, worst) = (more, ratio);
            }
            if (row.Count == 0)
            {
                row.Add(tiles[at]);
                sum = tiles[at].Weight;
            }
            rows.Add(new Row(column, row));
            var gone = left > 0 ? other * sum / left : 0;
            (w, h) = column ? (w - gone, h) : (w, h - gone);
            left -= sum;
            at += row.Count;
        }
        return rows;
    }

    private static double Worst(double a, double b) => a > b ? a / b : b / a;

    private static void LayRows(List<Row> rows, Box box)
    {
        var sums = rows.ConvertAll(r => Total(r.Tiles, t => t.Weight));
        var left = Total(sums, s => s);
        var (atX, atY, w, h) = box;
        for (var i = 0; i < rows.Count; i++)
        {
            var (column, tiles) = rows[i];
            var sum = sums[i];
            var thick = left > 0 ? (column ? w : h) * Math.Min(1, sum / left) : 0;
            var along = column ? atY : atX;
            foreach (var t in tiles)
            {
                var length = sum > 0 ? (column ? h : w) * t.Weight / sum : 0;
                t.Box = column ? new Box(atX, along, thick, length) : new Box(along, atY, length, thick);
                along += length;
            }
            (atX, atY, w, h) = column ? (atX + thick, atY, w - thick, h) : (atX, atY + thick, w, h - thick);
            left -= sum;
        }
    }

    private static (List<Shape> Shapes, PartCentre? Centre, string? Note) Rings(List<Parts.Node> tree, PartWhole whole, Room room)
    {
        var box = room.Box;
        var count = room.Axis.Labels.Count;
        var ring = Math.Min(box.Width, box.Height) / 2 / (count + HoleRings);
        if (ring < LeastRing * room.Metrics.LineHeight)
            return ([], null, $"The rings of {(count == 1 ? "the level" : $"{count} levels")} do not fit; make the chart larger.");
        var shapes = new List<Shape>();
        void Lay(IEnumerable<Parts.Node> nodes, double from)
        {
            var at = from;
            foreach (var node in nodes)
            {
                var to = at + node.Size / whole.Size;
                var inner = ring * (HoleRings + node.Path.Count - 1);
                if (node.Size > 0)
                {
                    shapes.Add(new Shape(node, null, null, new PartArc(at, to, inner, inner + ring)));
                    Lay(node.Children, at);
                }
                at = to;
            }
        }
        Lay(tree, 0);
        return (shapes, new PartCentre(box.X + box.Width / 2, box.Y + box.Height / 2), null);
    }

    private static string? Written(Parts.Node node) => node.Total is { } total ? node.Series.Write(total) : null;

    // A name at the top left of its rectangle, in as many lines as its words take, with its value under it, or a branch's at both ends of its strip.
    private static List<PartText> TextsInBox(Parts.Node node, Box box, Box? strip, ChartMetrics metrics)
    {
        var (lh, textWidth) = (metrics.LineHeight, metrics.EffectiveTextWidth);
        var (name, value) = (node.Path[^1], Written(node));
        var pad = lh / 4;
        if (strip is { } over)
        {
            var (within, y) = (over.Width - 2 * pad, over.Y + over.Height / 2);
            if (textWidth(name) > within)
                return [];
            var named = new PartText(name, over.X + pad, y, LabelAnchor.Start, 0, true);
            return value is null || textWidth(name) + lh + textWidth(value) > within ? [named] : [named, new PartText(value, over.X + over.Width - pad, y, LabelAnchor.End, 0, false)];
        }
        var room = box.Width - 2 * pad;
        if (node.Point is null || WrappedText.WholeWords(name, room, textWidth) is not { } lines || box.Height < (lines.Count + 0.25) * lh)
            return [];
        PartText Line(string text, int i, bool isName) => new(text, box.X + pad, box.Y + pad / 2 + lh * (i + 0.5), LabelAnchor.Start, 0, isName);
        var texts = lines.Select((own, i) => Line(own, i, true)).ToList();
        if (value is not null && textWidth(value) <= room && box.Height >= (lines.Count + 1.25) * lh)
            texts.Add(Line(value, lines.Count, false));
        return texts;
    }

    // A name across the middle of its arc, in two lines where one is too wide, with its value under it where both fit; or in one line along the radius; or as across,
    // turned to lie along the ring, which is how a wide branch of a thin ring is named.
    private static List<PartText> TextsInArc(Parts.Node node, PartArc arc, PartCentre centre, ChartMetrics metrics)
    {
        var (lh, textWidth) = (metrics.LineHeight, metrics.EffectiveTextWidth);
        var (name, value) = (node.Path[^1], Written(node));
        var (turn, middle) = (WholeRing(arc) ? 0 : (arc.From + arc.To) / 2, (arc.Inner + arc.Outer) / 2);
        (double X, double Y) At(double away) => (away * Math.Sin(2 * Math.PI * turn), -away * Math.Cos(2 * Math.PI * turn));
        var pad = lh / 4;
        var two = InTwoLines(name, textWidth);
        string[] values = value is null ? [] : [value];
        var ways = new (string[] Names, string[] Under)[] { ([name], values), (two, values), ([name], []), (two, []) }.Where(w => w.Names.Length > 0)
            .Select(w => (Lines: (string[])[.. w.Names, .. w.Under], Names: w.Names.Length)).ToList();
        var (dx, dy) = At(middle);
        foreach (var (lines, names) in ways)
        {
            if (InArc(arc, dx, dy, lines.Max(textWidth) + pad, lh * lines.Length))
                return lines.Select((own, i) => new PartText(own, centre.X + dx, centre.Y + dy + lh * (i - (lines.Length - 1) / 2.0), LabelAnchor.Middle, 0, i < names)).ToList();
        }
        // Along the radius it stands no nearer to the middle than where the arc is a line wide.
        var half = textWidth(name) / 2 + pad;
        var along = Math.Max(middle, Math.Max(arc.Inner, lh / (2 * Math.Sin(Math.PI * Math.Min(0.5, arc.To - arc.From)))) + half);
        if (along + half <= arc.Outer)
        {
            var (x, y) = At(along);
            // Read from the middle outward on the right, and inward on the left, so that none stands on its head.
            return [new PartText(name, centre.X + x, centre.Y + y, LabelAnchor.Middle, turn * 360 - (turn < 0.5 ? 90 : 270), true)];
        }
        var upright = turn is <= 0.25 or >= 0.75;
        foreach (var (lines, names) in ways)
        {
            var (wide, high) = (lines.Max(textWidth) / 2 + pad, lh * lines.Length / 2);
            // As near to the middle of the ring as its outer corners let it stand.
            var away = Math.Min(middle, Math.Sqrt(Math.Max(0, arc.Outer * arc.Outer - wide * wide)) - high);
            if (away - high >= arc.Inner && Math.Atan2(wide, away - high) <= Math.PI * (arc.To - arc.From))
            {
                return lines.Select((own, i) =>
                {
                    var (x, y) = At(away + lh * (i - (lines.Length - 1) / 2.0) * (upright ? -1 : 1));
                    return new PartText(own, centre.X + x, centre.Y + y, LabelAnchor.Middle, turn * 360 - (turn <= 0.25 ? 0 : upright ? 360 : 180), i < names);
                }).ToList();
            }
        }
        return [];
    }

    // A name of several words in the two lines whose wider one is the narrowest; nothing for one word.
    private static string[] InTwoLines(string name, Func<string, double> textWidth)
    {
        var words = WrappedText.Words(name);
        return words.Length < 2 ? [] : Enumerable.Range(1, words.Length - 1).Select(i => new[] { string.Join(' ', words[..i]), string.Join(' ', words[i..]) }).MinBy(lines => lines.Max(textWidth))!;
    }

    private static bool WholeRing(PartArc arc) => arc.To - arc.From >= 1 - 1e-9;

    private static double Away(double x, double y) => Math.Sqrt(x * x + y * y);

    // Whether a box about a place, given from the middle of the rings, lies in the arc whole: its corners, and its nearest point to the middle.
    private static bool InArc(PartArc arc, double x, double y, double width, double height)
    {
        if (Away(Math.Max(0, Math.Abs(x) - width / 2), Math.Max(0, Math.Abs(y) - height / 2)) < arc.Inner)
            return false;
        foreach (var i in (int[])[-1, 1])
            foreach (var j in (int[])[-1, 1])
            {
                var (dx, dy) = (x + i * width / 2, y + j * height / 2);
                if (Away(dx, dy) > arc.Outer || !WholeRing(arc) && !(TurnOf(dx, dy) is var turn && turn >= arc.From && turn <= arc.To))
                    return false;
            }
        return true;
    }

    // Where a place stands around the middle of the rings, in turns clockwise from the top.
    private static double TurnOf(double dx, double dy)
    {
        var turn = Math.Atan2(dx, -dy) / (2 * Math.PI);
        return turn < 0 ? turn + 1 : turn;
    }

    private static List<PartText> TextsInHole(PartCentre centre, Room room, PartWhole whole, List<Parts.Node> tree)
    {
        if (whole.Total is not { } total || tree.Count == 0)
            return [];
        var (box, title, lh, textWidth) = (room.Box, room.Drawing.Title, room.Metrics.LineHeight, room.Metrics.EffectiveTextWidth);
        var hole = Math.Min(box.Width, box.Height) / 2 / (room.Axis.Labels.Count + HoleRings) * HoleRings;
        var value = Parts.WriteWhole(room.All, total);
        bool Fits(double width, double height) => Away(width / 2, height / 2) <= hole - lh / 8;
        return Fits(Math.Max(textWidth(title), textWidth(value)), lh * 2)
            ? [new PartText(title, centre.X, centre.Y - lh / 2, LabelAnchor.Middle, 0, false), new PartText(value, centre.X, centre.Y + lh / 2, LabelAnchor.Middle, 0, true)]
            : Fits(textWidth(value), lh) ? [new PartText(value, centre.X, centre.Y, LabelAnchor.Middle, 0, true)] : [];
    }

    /// <summary>Where a tooltip about a branch or a part stands: the middle of its strip, of its rectangle, or of its arc.</summary>
    public static (double X, double Y) MiddleOf(PlacedParts parts, PlacedPart part)
    {
        if ((part.Strip ?? part.Box) is { } about)
            return (about.X + about.Width / 2, about.Y + about.Height / 2);
        if (part.Arc is not { } arc || parts.Centre is not { } centre)
            throw new InvalidOperationException("A part was drawn with neither a rectangle nor an arc.");
        return MiddleOf(centre, arc);
    }

    /// <summary>The middle of an arc of a ring about <paramref name="centre"/>.</summary>
    public static (double X, double Y) MiddleOf(PartCentre centre, PartArc arc)
    {
        var (turn, away) = (WholeRing(arc) ? 0 : (arc.From + arc.To) / 2, (arc.Inner + arc.Outer) / 2);
        return (centre.X + away * Math.Sin(2 * Math.PI * turn), centre.Y - away * Math.Cos(2 * Math.PI * turn));
    }
}
