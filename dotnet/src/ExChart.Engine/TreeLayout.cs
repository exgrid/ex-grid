namespace ExChart.Engine;

/// <summary>
/// Where the Nodes of a tree stand (ADR-0954): boxes under the one above them, the subtrees packed as close as they go with each Node over the middle of its own, in
/// the first of its forms in which every word is whole; and dots with their names beside them where no form has the room. The Script Core lays them out the same way,
/// step for step (tests/cases/chart/nodes.json).
/// </summary>
internal static class TreeLayout
{
    // The most lines a name takes in its box, and a second line.
    private const int NameLines = 3;
    private const int DetailLines = 2;

    // The least and the most a box is wide, in lines of text.
    private const double Narrowest = 2.5;
    private const double Widest = 14;

    // What a text may be wider than the room of a box by, in CSS pixels: a box is made as wide as its widest text, in sums that are rounded.
    private const double Rounding = 1e-6;

    // What a box has around its text on either side, across and down, in lines.
    private const double PadAcross = 0.5;
    private const double PadDown = 0.3;

    // The gap between two boxes of a level, and the least between two of a list or of a column, in lines.
    private const double GapBeside = 0.75;
    private const double GapInList = 0.4;

    // The least and the most of the way from a level to the next, in lines: down the page, and across it.
    private const double LeastDown = 1.25;
    private const double MostDown = 3;
    private const double LeastAcross = 2;
    private const double MostAcross = 5;

    // How far a list is set in under the one above it, in lines; its line comes down in the middle of that.
    private const double SetIn = 1;

    // What an Edge's text has around it, and how far over the line its middle stands, in lines.
    private const double BesideText = 0.25;
    private const double OverLine = 0.6;

    // A dot's radius, and how far before the next level the lines to it turn, where the Nodes are dots, in lines.
    private const double Dot = 0.3;
    private const double Turn = 0.75;

    // How a tree is laid: down the page; down it, those who have nobody under them in a list under the one above where they all have none; or across it.
    private enum Way
    {
        Down,
        Listed,
        Across,
    }

    // A text of a box and what it says.
    private readonly record struct Words(string Text, NodeSays Says);

    // A tree in one of its forms: every Node in its box, and the line to each from the one above it.
    private sealed record Boxes(List<PlacedNode> Nodes, Func<Nodes.EdgeAt, (NodePlace[] Line, NodeText? Text)> LineOf);

    // How far a subtree reaches to the left and to the right of its own Node, level by level from its own.
    private readonly record struct Reach(double Left, double Right);

    /// <summary>Lays a tree out in the room there is, with what the Notes say of it.</summary>
    public static (PlacedNodes Nodes, List<string> Notes) Place(NodeLayout.Room room)
    {
        var (drawing, all, visible, graph, _, _) = room;
        var tree = Nodes.TreeOf(graph);
        var shown = visible.Select(s => s.Id).ToHashSet();
        var notes = Nodes.Notes(NodeShape.Tree, all, visible).ToList();
        Way[] ways = drawing.Across switch { null => [Way.Down, Way.Listed, Way.Across], true => [Way.Across], false => [Way.Down, Way.Listed] };
        foreach (var isWhole in new[] { true, false })
        {
            foreach (var way in ways)
            {
                if (BoxesOf(room, tree, way, isWhole) is not { } laid)
                    continue;
                var nodes = laid.Nodes.Where(n => shown.Contains(n.SeriesId)).ToList();
                var lines = NodeLayout.EdgesDrawn(graph, nodes).Select(e => (Edge: e, Drawn: laid.LineOf(e.Edge))).ToList();
                if (!isWhole && (graph.Edges.Any(e => e.Text is not null) || graph.Nodes.Any(n => Nodes.HasDetail(n.Node) || n.Node.Value is not null)))
                    notes.Add("The boxes have room for the names alone: point at one to read the rest.");
                return (new(NodeShape.Tree, drawing.Title, false, way == Way.Across, nodes.ToEquatableList(), lines.Select(l => EdgeOf(l.Edge, l.Drawn.Line)).ToEquatableList(),
                    lines.Select(l => l.Drawn.Text).OfType<NodeText>().ToEquatableList()), notes);
            }
        }
        return Dotted(room, tree, drawing.Across ?? graph.Nodes.Count > 0, shown, notes);
    }

    private static PlacedNodeEdge EdgeOf(NodeLayout.DrawnEdge e, NodePlace[] line) => new(e.From, e.To, e.Edge.Text, line.ToEquatableList(), EquatableList<NodePlace>.Empty);

    // Where each of some subtrees stands beside the first, as near one another as the nearest two of their Nodes at one level may be. They are packed from the left and
    // from the right, and stand halfway between the two, so that what is loose is loose alike on both sides.
    private static double[] Packed(List<List<Reach>> own)
    {
        var (left, right) = (From(true), From(false));
        var last = own.Count == 0 ? 0 : left[^1];
        return left.Select((at, i) => (at + last - right[i]) / 2).ToArray();

        double[] From(bool isLeft)
        {
            // How far those already placed reach, level by level, towards those still to come.
            var outer = new List<double>();
            var shifts = new double[own.Count];
            for (var n = 0; n < own.Count; n++)
            {
                var i = isLeft ? n : own.Count - 1 - n;
                var mine = own[i];
                // Counted away from the side it is packed against, so that both ways are one sum.
                var shift = n == 0 ? 0 : double.NegativeInfinity;
                for (var l = 0; l < Math.Min(mine.Count, outer.Count); l++)
                    shift = Math.Max(shift, outer[l] - (isLeft ? mine[l].Left : -mine[l].Right) + 1);
                for (var l = 0; l < mine.Count; l++)
                {
                    var far = shift + (isLeft ? mine[l].Right : -mine[l].Left);
                    if (l < outer.Count) outer[l] = Math.Max(outer[l], far);
                    else outer.Add(far);
                }
                shifts[i] = shift;
            }
            return shifts;
        }
    }

    // How far some subtrees reach together, each from where it stands.
    private static List<Reach> Together(List<List<Reach>> own, IReadOnlyList<double> shifts)
    {
        var all = new List<Reach>();
        for (var i = 0; i < own.Count; i++)
            for (var l = 0; l < own[i].Count; l++)
            {
                var (left, right) = (own[i][l].Left + shifts[i], own[i][l].Right + shifts[i]);
                if (l < all.Count) all[l] = new(Math.Min(all[l].Left, left), Math.Max(all[l].Right, right));
                else all.Add(new(left, right));
            }
        return all;
    }

    // The places of the Nodes across the levels, one box each, from 0: each over the middle of those under it. A list takes the place of the Node over it, all the way down.
    private static (double[] At, double Count) SlotsOf(Nodes.Tree tree, IReadOnlySet<int> listed)
    {
        var depth = tree.Levels.Append(0).Max() + 1;
        var reaches = new List<Reach>?[tree.Levels.Count];
        var beside = new double[tree.Levels.Count];
        foreach (var node in tree.Order.Reverse())
        {
            var own = tree.Under[node];
            if (own.Count == 0)
                reaches[node] = [default];
            else if (listed.Contains(node))
                reaches[node] = [.. Enumerable.Repeat(default(Reach), depth - tree.Levels[node])];
            else
            {
                var reach = own.ConvertAll(child => reaches[child]!);
                var shifts = Packed(reach);
                var middle = (shifts[0] + shifts[^1]) / 2;
                for (var i = 0; i < own.Count; i++)
                {
                    shifts[i] -= middle;
                    beside[own[i]] = shifts[i];
                }
                reaches[node] = [default, .. Together(reach, shifts)];
            }
            // What is under it is in its own reach, and is held no longer.
            own.ForEach(child => reaches[child] = null);
        }
        var top = tree.Order.Where(node => tree.Levels[node] == 0).ToList();
        var ofTop = top.ConvertAll(node => reaches[node]!);
        var places = Packed(ofTop);
        var all = Together(ofTop, places);
        var first = all.Aggregate(0.0, (least, r) => Math.Min(least, r.Left));
        for (var i = 0; i < top.Count; i++)
            beside[top[i]] = places[i] - first;
        var at = new double[beside.Length];
        foreach (var node in tree.Order)
        {
            at[node] += beside[node];
            foreach (var child in tree.Under[node])
                at[child] = at[node];
        }
        return (at, all.Aggregate(first, (most, r) => Math.Max(most, r.Right)) - first + 1);
    }

    // The tree in one of its forms, or null where a word would have to be broken or a box would not fit.
    private static Boxes? BoxesOf(NodeLayout.Room room, Nodes.Tree tree, Way way, bool isWhole)
    {
        var (graph, box, lh, textWidth) = (room.Graph, room.Box, room.Metrics.LineHeight, room.Metrics.EffectiveTextWidth);
        var listed = way != Way.Listed ? [] : tree.Order.Where(node => tree.Under[node].Count > 1 && tree.Under[node].TrueForAll(child => tree.Under[child].Count == 0)).ToHashSet();
        if (graph.Nodes.Count == 0 || (way == Way.Listed && listed.Count == 0))
            return null;
        // Those who stand in a list.
        var inLists = listed.SelectMany(node => tree.Under[node]).ToHashSet();
        var says = graph.Nodes.Select(n => WordsOf(n, isWhole)).ToList();
        double WidestEdge(bool isInList) => isWhole
            ? graph.Edges.Where(e => e.Text is not null && inLists.Contains(e.To) == isInList).Select(e => textWidth(e.Text!) + 2 * BesideText * lh).DefaultIfEmpty(0).Max() : 0;
        var inList = Math.Max(SetIn * lh, SetIn / 2 * lh + WidestEdge(true));
        var wide = WidestEdge(false);
        var natural = Math.Min(Widest * lh, says.Select((own, node) => own.Max(t => textWidth(t.Text)) + 2 * PadAcross * lh + (inLists.Contains(node) ? inList : 0)).Append(Narrowest * lh).Max());
        var slots = SlotsOf(tree, listed);
        var count = tree.Levels.Where((_, node) => !inLists.Contains(node)).Max() + 1;
        List<Words>[]? LinesAt(Func<int, double> widthOf)
        {
            var lines = new List<Words>[says.Count];
            for (var node = 0; node < lines.Length; node++)
            {
                if (LinesIn(says[node], widthOf(node) - 2 * PadAcross * lh + Rounding, textWidth) is not { } own)
                    return null;
                lines[node] = own;
            }
            return lines;
        }
        double Height(List<Words> lines) => (lines.Count + 2 * PadDown) * lh;
        // An Edge's text over the end of its line, before the box it comes to.
        NodeText? OverEnd(string? text, NodePlace end) => text is null || !isWhole ? null : new(text, end.X - BesideText * lh, end.Y - OverLine * lh, LabelAnchor.End, NodeSays.Edge);

        return way == Way.Across ? RunAcross() : RunDown();

        Boxes? RunAcross()
        {
            var least = Math.Max(LeastAcross * lh, wide + SetIn / 2 * lh);
            var width = Math.Min(natural, (box.Width - (count - 1) * least) / count);
            if (width < Narrowest * lh || LinesAt(_ => width) is not { } lines)
                return null;
            var high = lines.Max(Height);
            var gap = Math.Min(GapBeside * lh, slots.Count <= 1 ? 0 : (box.Height - slots.Count * high) / (slots.Count - 1));
            if (slots.Count * high > box.Height || (slots.Count > 1 && gap < GapInList * lh))
                return null;
            var join = count == 1 ? 0 : Math.Min(Math.Max(least, MostAcross * lh), (box.Width - count * width) / (count - 1));
            var left = box.X + (box.Width - count * width - (count - 1) * join) / 2;
            var top = box.Y + (box.Height - slots.Count * high - (slots.Count - 1) * gap) / 2;
            var boxes = tree.Levels.Select((level, node) => new Box(left + level * (width + join), top + slots.At[node] * (high + gap), width, high)).ToArray();
            var stub = Math.Max(join / 2, wide);
            return new(Placed(graph, boxes, lines, lh), e =>
            {
                var (a, b) = (boxes[e.From], boxes[e.To]);
                NodePlace start = new(a.X + a.Width, a.Y + a.Height / 2), end = new(b.X, b.Y + b.Height / 2);
                return (Turned(start, end, new(end.X - stub, start.Y), new(end.X - stub, end.Y)), OverEnd(e.Text, end));
            });
        }

        Boxes? RunDown()
        {
            // Beside the line down to a box its text has the half of the box and of the gap.
            var beside = Math.Min(Widest * lh, 2 * wide - GapBeside * lh);
            var width = Math.Min(Math.Max(natural, beside), (box.Width + GapBeside * lh) / slots.Count - GapBeside * lh);
            if (width < Narrowest * lh || wide > (width + GapBeside * lh) / 2 + Rounding || LinesAt(node => width - (inLists.Contains(node) ? inList : 0)) is not { } lines)
                return null;
            var heights = Enumerable.Range(0, count).Select(level => lines.Where((_, node) => tree.Levels[node] == level && !inLists.Contains(node)).Select(Height).DefaultIfEmpty(0).Max()).ToArray();
            var least = wide > 0 ? LeastDown + 1 : LeastDown;
            // How far down each level begins, and how far a list under one of its Nodes ends below that.
            double[] DownTo(double join) => heights.Select((_, level) => heights.Take(level).Aggregate(0.0, (sum, h) => sum + h + join)).ToArray();
            var listHeights = listed.Select(node => (Level: tree.Levels[node], Height: tree.Under[node].Aggregate(0.0, (sum, child) => sum + GapInList * lh + Height(lines[child])))).ToList();
            double Foot(double join)
            {
                var tops = DownTo(join);
                return listHeights.Select(l => tops[l.Level] + heights[l.Level] + l.Height).Append(tops[^1] + heights[^1]).Max();
            }
            var needed = Foot(least * lh);
            if (needed > box.Height)
                return null;
            var join = count == 1 ? 0 : Math.Min(MostDown * lh, least * lh + (box.Height - needed) / (count - 1));
            var tops = DownTo(join);
            var left = box.X + (box.Width - slots.Count * (width + GapBeside * lh) + GapBeside * lh) / 2;
            var top = box.Y + (box.Height - Foot(join)) / 2;
            var boxes = tree.Levels.Select((level, node) => inLists.Contains(node) ? default : new Box(left + slots.At[node] * (width + GapBeside * lh), top + tops[level], width, heights[level])).ToArray();
            foreach (var node in listed)
            {
                var own = boxes[node];
                var y = own.Y + own.Height;
                foreach (var child in tree.Under[node])
                {
                    var high = Height(lines[child]);
                    boxes[child] = new(own.X + inList, y + GapInList * lh, width - inList, high);
                    y += GapInList * lh + high;
                }
            }
            return new(Placed(graph, boxes, lines, lh), e =>
            {
                var (a, b) = (boxes[e.From], boxes[e.To]);
                if (inLists.Contains(e.To))
                {
                    NodePlace from = new(a.X + SetIn / 2 * lh, a.Y + a.Height), to = new(b.X, b.Y + b.Height / 2);
                    return ([from, new(from.X, to.Y), to], OverEnd(e.Text, to));
                }
                NodePlace start = new(a.X + a.Width / 2, a.Y + a.Height), end = new(b.X + b.Width / 2, b.Y);
                return (Turned(start, end, new(start.X, end.Y - join / 2), new(end.X, end.Y - join / 2)),
                    e.Text is null || !isWhole ? null : new(e.Text, end.X + BesideText * lh, end.Y - join / 4, LabelAnchor.Start, NodeSays.Edge));
            });
        }
    }

    // A line that turns twice, or not at all where its ends are opposite.
    private static NodePlace[] Turned(NodePlace start, NodePlace end, NodePlace first, NodePlace second) =>
        first == second || start.X == end.X || start.Y == end.Y ? [start, end] : [start, first, second, end];

    // What a Node's box says, each whole: its name, its second line and its value, or its name alone.
    private static List<Words> WordsOf(Nodes.NodeAt n, bool isWhole)
    {
        List<Words> says = [new(n.Node.Name, NodeSays.Name)];
        if (isWhole && Nodes.HasDetail(n.Node))
            says.Add(new(n.Node.Detail!, NodeSays.Detail));
        if (isWhole && n.Node.Value is { } value)
            says.Add(new(n.Series.Write(value), NodeSays.Value));
        return says;
    }

    // The same in the lines a box of that width holds, or null where a word is too wide for it or there are too many lines.
    private static List<Words>? LinesIn(List<Words> says, double width, Func<string, double> textWidth)
    {
        var lines = new List<Words>();
        foreach (var (text, what) in says)
        {
            var own = what == NodeSays.Value ? (textWidth(text) <= width ? [text] : null) : WrappedText.WholeWords(text, width, textWidth);
            if (own is null || own.Count > (what == NodeSays.Name ? NameLines : DetailLines))
                return null;
            lines.AddRange(own.Select(line => new Words(line, what)));
        }
        return lines;
    }

    private static List<PlacedNode> Placed(Nodes.Graph graph, Box[] boxes, List<Words>[] lines, double lh) => graph.Nodes.Select((n, node) =>
    {
        var (box, own) = (boxes[node], lines[node]);
        var (x, y) = (box.X + box.Width / 2, box.Y + box.Height / 2);
        return new PlacedNode(n.Series.Id, n.Point, node, box, new(x, y), null, false,
            own.Select((t, i) => new NodeText(t.Text, x, y + (i - (own.Count - 1) / 2.0) * lh, LabelAnchor.Middle, t.Says)).ToEquatableList());
    }).ToList();

    // A tree no form of boxes has room for: a dot for each Node, and its name beside it where it touches no other and no line, those nearest the top first.
    private static (PlacedNodes Nodes, List<string> Notes) Dotted(NodeLayout.Room room, Nodes.Tree tree, bool across, HashSet<string> visible, List<string> notes)
    {
        var (graph, box, lh, textWidth) = (room.Graph, room.Box, room.Metrics.LineHeight, room.Metrics.EffectiveTextWidth);
        var slots = SlotsOf(tree, new HashSet<int>());
        var count = tree.Levels.Append(0).Max() + 1;
        var (along, beside) = across ? (box.Width, box.Height) : (box.Height, box.Width);
        // The last level's names have the room of a level after them.
        var way = across ? along / count : Math.Min(along / count, 4 * lh);
        var pitch = Math.Min(beside / Math.Max(1, slots.Count), 2 * lh);
        var radius = Math.Max(1, Math.Min(Dot * lh, 0.35 * pitch));
        var from = across ? box.X + radius : box.Y + (along - way * count) / 2 + radius;
        var side = (across ? box.Y : box.X) + (beside - slots.Count * pitch) / 2;
        var middles = tree.Levels.Select((level, node) =>
        {
            var (l, s) = (from + level * way, side + (slots.At[node] + 0.5) * pitch);
            return across ? new NodePlace(l, s) : new NodePlace(s, l);
        }).ToArray();
        var back = Math.Min(Turn * lh, way / 2);
        var shown = graph.Nodes.Select((n, node) => new PlacedNode(n.Series.Id, n.Point, node, null, middles[node], radius, false, EquatableList<NodeText>.Empty)).Where(n => visible.Contains(n.SeriesId)).ToList();
        var isThere = shown.Select(n => n.Node).ToHashSet();
        var lines = NodeLayout.EdgesDrawn(graph, shown).Select(e =>
        {
            var (start, end) = (middles[e.Edge.From], middles[e.Edge.To]);
            return EdgeOf(e, across ? Turned(start, end, new(end.X - back, start.Y), new(end.X - back, end.Y)) : Turned(start, end, new(start.X, end.Y - back), new(end.X, end.Y - back)));
        }).ToEquatableList();

        var taken = new NodeLayout.Taken(lh);
        foreach (var n in shown)
            taken.Add(new(n.Middle.X - radius, n.Middle.Y - radius, 2 * radius, 2 * radius));
        foreach (var node in tree.Order.Where(isThere.Contains))
        {
            // The line from a Node to where it turns, and the one along those under it.
            var own = tree.Under[node].Where(isThere.Contains).Select(child => middles[child]).ToList();
            if (own.Count == 0)
                continue;
            var (x, y) = middles[node];
            var reach = own.Select(p => across ? p.Y : p.X).Append(across ? y : x).ToList();
            var (a, b) = (reach.Min(), reach.Max());
            taken.Add(across ? new(x, y - 0.5, own[0].X - back - x, 1) : new(x - 0.5, y, 1, own[0].Y - back - y));
            taken.Add(across ? new(own[0].X - back - 0.5, a, 1, b - a) : new(a, own[0].Y - back - 0.5, b - a, 1));
        }
        var written = new Dictionary<int, NodeText>();
        foreach (var node in tree.Order.Where(isThere.Contains))
        {
            var (x, y) = middles[node];
            var isLeaf = tree.Under[node].Count == 0;
            var text = graph.Nodes[node].Node.Name;
            var own = across || !isLeaf ? new NodeText(text, x + radius + BesideText * lh, across && !isLeaf ? y - OverLine * lh : y, LabelAnchor.Start, NodeSays.Name)
                : new NodeText(text, x, y + radius + OverLine * lh, LabelAnchor.Middle, NodeSays.Name);
            var its = NodeLayout.RoomOf(own, textWidth(text), lh);
            if (NodeLayout.IsWithin(its, box) && taken.IsFree(its))
            {
                taken.Add(its);
                written[node] = own;
            }
        }
        var nodes = shown.Select(n => written.TryGetValue(n.Node, out var text) ? n with { Texts = new([text]) } : n).ToEquatableList();
        return (new(NodeShape.Tree, room.Drawing.Title, false, across, nodes, lines, EquatableList<NodeText>.Empty), [.. notes, .. NodeLayout.UnwrittenNote(nodes.Count - written.Count)]);
    }
}
