using System.Runtime.CompilerServices;

namespace ExChart.Engine;

/// <summary>
/// Where the Nodes of a network stand (ADR-0954): the places at which the distance between any two comes nearest to the number of Edges on the shortest way between
/// them, found by stress majorization (Gansner, Koren and North, 2004) from a start that is computed too, so that one table is one picture. Addition, multiplication,
/// division and square roots alone, which every processor rounds alike: the Script Core places them the same way, step for step (tests/cases/chart/nodes.json).
/// </summary>
internal static class NetworkLayout
{
    // The most Nodes a network is laid out for: its work grows with the square of them.
    private const int MostNodes = 1000;

    // The most rounds a piece is laid out in, and the most distances looked at in all of them, which leaves a large one with fewer.
    private const int MostRounds = 300;
    private const int MostWork = 20_000_000;

    // What no Node moves by any more when a piece has come to rest, where an Edge is about 1 long.
    private const double AtRest = 0.001;

    // The most Nodes the others' distances to are what a piece begins from, and how many times the two directions it reaches farthest in are sought.
    private const int MostPivots = 40;
    private const int TurnsToWay = 50;

    // How far each Node is moved from where it would begin, where an Edge is about 1 long.
    private const double ApartAtFirst = 0.03;

    // The cosine and the sine of the golden angle: each is moved that far round from the one before, so that no two go the same way.
    private const double TurnAcross = -0.737_368_878_078_319_7;
    private const double TurnDown = 0.675_490_294_261_523_8;

    // How far apart the pieces of a network stand, where an Edge is about 1 long.
    private const double BetweenPieces = 1;

    // A dot's radius where no Node has a value, and the least of one that has, in lines.
    private const double Dot = 0.35;
    private const double LeastDot = 0.12;

    // The most of the way from one Node to the next a dot's radius is where no Node has a value, and the least it is, in CSS pixels.
    private const double OfTheWay = 0.3;
    private const double LeastPlain = 1.5;

    // What is kept free around the dots on either side, and between a dot and its name, in lines.
    private const double Around = 1.1;
    private const double BesideDot = 0.25;

    // How long an arrow is and half how wide, in lines.
    private const double ArrowLong = 0.55;
    private const double ArrowHalf = 0.22;

    // The longest an Edge is drawn, where there are few of them, in lines.
    private const double LongestEdge = 9;

    /// <summary>Lays a network out in the room there is, with what the Notes say of it.</summary>
    public static (PlacedNodes Nodes, List<string> Notes) Place(NodeLayout.Room room)
    {
        var (drawing, series, visible, graph, box, metrics) = room;
        var lh = metrics.LineHeight;
        PlacedNodes Of(IEnumerable<PlacedNode> nodes, IEnumerable<PlacedNodeEdge> edges, IEnumerable<NodeText> texts) =>
            new(NodeShape.Network, drawing.Title, drawing.Directed, false, nodes.ToEquatableList(), edges.ToEquatableList(), texts.ToEquatableList());
        if (graph.Nodes.Count > MostNodes)
            return (Of([], [], []), [$"{graph.Nodes.Count} names are too many for a network, which is drawn for {MostNodes} at the most: show those that matter."]);
        var shown = visible.Select(s => s.Id).ToHashSet();
        var sized = Nodes.HasValues(series);
        var largest = graph.Nodes.Select(n => n.Node.Value?.ToDouble() ?? 0).Append(0).Max();
        var (middles, apart) = InRoom(PlacesOf(drawing, graph), box, (sized ? PointScales.MaxRadius(lh) : Dot * lh) + Around * lh, LongestEdge * lh);
        // Where they stand close, dots of one size are smaller, so that they do not run into one another; those whose size is a value keep the scale the key gives.
        var plain = Math.Max(LeastPlain, Math.Min(Dot * lh, OfTheWay * apart));
        static bool IsHollow(double? value) => value is null or < 0;
        double RadiusOf(double? value) => !sized ? plain : IsHollow(value) ? Dot * lh : Math.Max(LeastDot * lh, PointScales.MaxRadius(lh) * PointScales.Share(largest, value!.Value));
        var all = graph.Nodes.Select((n, node) => (n.Series, n.Point, Node: node, Value: n.Node.Value?.ToDouble()))
            .Select(n => new PlacedNode(n.Series.Id, n.Point, n.Node, null, middles[n.Node], RadiusOf(n.Value), sized && IsHollow(n.Value), EquatableList<NodeText>.Empty)).ToList();
        var bare = all.FindAll(n => shown.Contains(n.SeriesId));
        var edges = NodeLayout.EdgesDrawn(graph, bare).ConvertAll(e =>
        {
            var (line, arrow) = Between(bare[e.From], bare[e.To], drawing.Directed, lh);
            return new PlacedNodeEdge(e.From, e.To, e.Edge.Text, line.ToEquatableList(), arrow.ToEquatableList());
        });
        var (names, said) = Written(room, all, bare, edges);
        var unsaid = edges.Count(e => e.Text is not null) - said.Count;
        List<string> notes = [.. Nodes.Notes(NodeShape.Network, series, visible), .. NodeLayout.UnwrittenNote(bare.Count - names.Count)];
        if (unsaid > 0)
            notes.Add($"What {unsaid} {(unsaid == 1 ? "edge says has" : "edges say has")} no room: point at {(unsaid == 1 ? "it" : "one")} to read it.");
        return (Of(bare.Select(n => names.TryGetValue(n.Node, out var text) ? n with { Texts = new([text]) } : n), edges, said), notes);
    }

    // ---- Where everything stands, an Edge about 1 long ----

    // A network's places are the same whatever its size on the page, and are found once for a chart, which has a drawing of its own.
    private static readonly ConditionalWeakTable<NodeDrawing, NodePlace[]> Found = [];

    private static NodePlace[] PlacesOf(NodeDrawing drawing, Nodes.Graph graph) => Found.GetValue(drawing, _ =>
    {
        var joined = Nodes.JoinedTo(graph);
        var places = new NodePlace[graph.Nodes.Count];
        // The largest piece first; the others beside one another under it, as a page is filled.
        var laid = Nodes.PiecesOf(joined).Select(piece => (Piece: piece, At: LayPiece(piece, joined))).OrderByDescending(l => l.Piece.Count)
            .Select(l => (l.Piece, l.At, Width: l.At.Max(p => p.X), Height: l.At.Max(p => p.Y))).ToList();
        if (laid.Count == 0)
            return places;
        var area = laid.Aggregate(0.0, (sum, l) => sum + (l.Width + BetweenPieces) * (l.Height + BetweenPieces));
        var line = Math.Max(laid.Max(l => l.Width), laid.Count == 1 ? 0 : 1.25 * Math.Sqrt(area));
        var (x, y, high) = (0.0, 0.0, 0.0);
        foreach (var (piece, at, width, height) in laid)
        {
            if (x > 0 && x + width > line)
                (x, y, high) = (0, y + high + BetweenPieces, 0);
            for (var n = 0; n < piece.Count; n++)
                places[piece[n]] = new(x + at[n].X, y + at[n].Y);
            x += width + BetweenPieces;
            high = Math.Max(high, height);
        }
        return places;
    });

    // One piece: its Nodes' places in its own order, turned so that its longer way lies across, and from 0 both ways.
    private static NodePlace[] LayPiece(List<int> piece, List<List<int>> joined)
    {
        var placeIn = piece.Select((node, i) => (node, i)).ToDictionary(n => n.node, n => n.i);
        var beside = piece.ConvertAll(node => joined[node].ConvertAll(to => placeIn[to]));
        // How many Edges lie on the shortest way from each to each.
        var steps = beside.Select((_, from) => StepsFrom(from, beside)).ToArray();
        var (x, y) = StartOf(steps, beside);
        Settle(x, y, steps);
        return Turned(x, y);
    }

    // Where each Node begins: where its distances to a few dozen of them, spread over the piece, would have it (pivot MDS, Brandes and Pich, 2007), which opens the
    // piece out before a round is run. Two alike in all of those distances would begin at one place and stay there, so each is moved a little, every one another way.
    private static (double[] X, double[] Y) StartOf(int[][] steps, List<List<int>> beside)
    {
        var count = steps.Length;
        var pivots = PivotsOf(steps, beside);
        var squares = pivots.ConvertAll(pivot => Array.ConvertAll(steps[pivot], far => (double)far * far));
        // Centred on the mean of its rows and of its columns, a table of squared distances is one of products of places.
        var ofPivot = squares.ConvertAll(own => own.Aggregate(0.0, (sum, v) => sum + v) / count);
        var all = ofPivot.Aggregate(0.0, (sum, v) => sum + v) / squares.Count;
        var ofNode = steps.Select((_, i) => squares.Aggregate(0.0, (sum, own) => sum + own[i]) / squares.Count).ToArray();
        var centred = squares.Select((own, p) => own.Select((v, i) => (ofPivot[p] + ofNode[i] - all - v) / 2).ToArray()).ToList();
        var products = centred.ConvertAll(a => centred.Select(b => ProductOf(a, b)).ToArray());
        var first = Strongest(products, null);
        var second = Strongest(products, first);
        double[] Along(double[] way) => steps.Select((_, i) => centred.Select((own, p) => own[i] * way[p]).Aggregate(0.0, (sum, v) => sum + v)).ToArray();
        var (x, y) = (Along(first), Along(second));
        // Made as large as the distances say.
        var (asked, drawn) = (0.0, 0.0);
        foreach (var pivot in pivots)
            for (var i = 0; i < count; i++)
            {
                var (dx, dy) = (x[i] - x[pivot], y[i] - y[pivot]);
                asked += steps[pivot][i];
                drawn += Math.Sqrt(dx * dx + dy * dy);
            }
        var scale = drawn > 0 ? asked / drawn : 0;
        var (across, down) = (ApartAtFirst, 0.0);
        for (var i = 0; i < count; i++)
        {
            x[i] = x[i] * scale + across;
            y[i] = y[i] * scale + down;
            (across, down) = Next(across, down);
        }
        return (x, y);
    }

    // A place about 0, moved round by the golden angle.
    private static (double Across, double Down) Next(double across, double down) => (across * TurnAcross - down * TurnDown, across * TurnDown + down * TurnAcross);

    // The Node with the most Edges, and then each time the one farthest from all those taken.
    private static List<int> PivotsOf(int[][] steps, List<List<int>> beside)
    {
        List<int> pivots = [FirstOfMost(beside.ConvertAll(own => own.Count))];
        var near = steps[pivots[0]].ToArray();
        while (pivots.Count < Math.Min(MostPivots, steps.Length))
        {
            var next = FirstOfMost(near);
            pivots.Add(next);
            for (var i = 0; i < near.Length; i++)
                near[i] = Math.Min(near[i], steps[next][i]);
        }
        return pivots;

        static int FirstOfMost(IReadOnlyList<int> counts)
        {
            var best = 0;
            for (var i = 1; i < counts.Count; i++)
                if (counts[i] > counts[best])
                    best = i;
            return best;
        }
    }

    private static double ProductOf(double[] a, double[] b)
    {
        var sum = 0.0;
        for (var i = 0; i < a.Length; i++)
            sum += a[i] * b[i];
        return sum;
    }

    // The direction a table of products reaches farthest in, at right angles to the one `before` it.
    private static double[] Strongest(List<double[]> products, double[]? before)
    {
        var way = new double[products.Count];
        var (across, down) = (1.0, 0.0);
        for (var i = 0; i < way.Length; i++)
        {
            way[i] = across;
            (across, down) = Next(across, down);
        }
        for (var round = 0; round < TurnsToWay; round++)
        {
            var next = products.Select(own => ProductOf(own, way)).ToArray();
            if (before is not null)
            {
                var share = ProductOf(next, before);
                for (var i = 0; i < next.Length; i++)
                    next[i] -= share * before[i];
            }
            var far = Math.Sqrt(ProductOf(next, next));
            if (far == 0)
                return next;
            way = Array.ConvertAll(next, v => v / far);
        }
        return way;
    }

    private static int[] StepsFrom(int from, List<List<int>> beside)
    {
        var steps = new int[beside.Count];
        Array.Fill(steps, -1);
        steps[from] = 0;
        List<int> reached = [from];
        for (var i = 0; i < reached.Count; i++)
            foreach (var to in beside[reached[i]])
                if (steps[to] < 0)
                {
                    steps[to] = steps[reached[i]] + 1;
                    reached.Add(to);
                }
        return steps;
    }

    // Each Node in turn goes to the mean of where every other one would have it, the nearer ones counting for more, until none moves.
    private static void Settle(double[] x, double[] y, int[][] steps)
    {
        var count = steps.Length;
        var rounds = Math.Min(MostRounds, Math.Max(1, MostWork / (count * count)));
        for (var round = 0; round < rounds; round++)
        {
            var moved = 0.0;
            for (var i = 0; i < count; i++)
            {
                var own = steps[i];
                var (ownX, ownY) = (x[i], y[i]);
                var (sumX, sumY, weights) = (0.0, 0.0, 0.0);
                for (var j = 0; j < count; j++)
                {
                    if (j == i)
                        continue;
                    double far = own[j];
                    var weight = 1 / (far * far);
                    var (dx, dy) = (ownX - x[j], ownY - y[j]);
                    var apart = Math.Sqrt(dx * dx + dy * dy);
                    var share = apart == 0 ? 0 : far / apart;
                    sumX += weight * (x[j] + dx * share);
                    sumY += weight * (y[j] + dy * share);
                    weights += weight;
                }
                if (weights > 0)
                {
                    var (toX, toY) = (sumX / weights, sumY / weights);
                    moved = Math.Max(Math.Max(moved, Math.Abs(toX - ownX)), Math.Abs(toY - ownY));
                    (x[i], y[i]) = (toX, toY);
                }
            }
            if (moved < AtRest)
                return;
        }
    }

    // Turned about its middle so that the way it is longest lies across, the first Node of it on the left and at the top, and moved to begin at 0.
    private static NodePlace[] Turned(double[] x, double[] y)
    {
        static double Mean(double[] list) => list.Aggregate(0.0, (sum, v) => sum + v) / list.Length;
        var (mx, my) = (Mean(x), Mean(y));
        var (xx, xy, yy) = (0.0, 0.0, 0.0);
        for (var i = 0; i < x.Length; i++)
        {
            var (dx, dy) = (x[i] - mx, y[i] - my);
            xx += dx * dx;
            xy += dx * dy;
            yy += dy * dy;
        }
        // The longer axis of the spread, as a direction one long.
        var half = (xx - yy) / 2;
        var root = Math.Sqrt(half * half + xy * xy);
        var (ax, ay) = half >= 0 ? (half + root, xy) : (xy, root - half);
        var far = Math.Sqrt(ax * ax + ay * ay);
        var (c, s) = far == 0 ? (1, 0) : (ax / far, ay / far);
        var rotated = x.Select((v, i) =>
        {
            var (dx, dy) = (v - mx, y[i] - my);
            return new NodePlace(dx * c + dy * s, dy * c - dx * s);
        }).ToArray();
        var (flipX, flipY) = (rotated[0].X > 0 ? -1 : 1, rotated[0].Y > 0 ? -1 : 1);
        var flipped = Array.ConvertAll(rotated, p => new NodePlace(p.X * flipX, p.Y * flipY));
        var (left, top) = (flipped.Min(p => p.X), flipped.Min(p => p.Y));
        return Array.ConvertAll(flipped, p => new NodePlace(p.X - left, p.Y - top));
    }

    // ---- On the page ----

    // The places scaled alike both ways to the room there is, `inset` from its sides and an Edge about `longest` at the most, and turned to stand where the room is
    // higher than it is wide; and about how far it is there from one to the next, along an Edge or as they fill the room, whichever is nearer.
    private static (NodePlace[] Places, double Apart) InRoom(NodePlace[] places, Box box, double inset, double longest)
    {
        if (places.Length == 0)
            return (places, longest);
        var own = box.Height > box.Width ? Array.ConvertAll(places, p => new NodePlace(p.Y, p.X)) : places;
        var (wide, high) = (own.Max(p => p.X), own.Max(p => p.Y));
        var (roomX, roomY) = (Math.Max(1, box.Width - 2 * inset), Math.Max(1, box.Height - 2 * inset));
        var scale = Math.Min(Math.Min(wide > 0 ? roomX / wide : double.PositiveInfinity, high > 0 ? roomY / high : double.PositiveInfinity), longest);
        var (left, top) = (box.X + (box.Width - wide * scale) / 2, box.Y + (box.Height - high * scale) / 2);
        return (Array.ConvertAll(own, p => new NodePlace(left + p.X * scale, top + p.Y * scale)), scale * Math.Min(1, Math.Sqrt((wide + 1) * (high + 1) / own.Length)));
    }

    // The line between two dots from the rim of the one to the rim of the other, and the arrow at its end.
    private static (NodePlace[] Line, NodePlace[] Arrow) Between(PlacedNode a, PlacedNode b, bool directed, double lh)
    {
        var (dx, dy) = (b.Middle.X - a.Middle.X, b.Middle.Y - a.Middle.Y);
        var far = Math.Sqrt(dx * dx + dy * dy);
        var (ra, rb) = (a.Radius!.Value, b.Radius!.Value);
        // Dots that touch have no line between them.
        if (far <= ra + rb)
        {
            var at = new NodePlace(a.Middle.X + dx / 2, a.Middle.Y + dy / 2);
            return ([at, at], []);
        }
        var (ux, uy) = (dx / far, dy / far);
        NodePlace Point(double along, double aside) => new(a.Middle.X + ux * along - uy * aside, a.Middle.Y + uy * along + ux * aside);
        var tip = far - rb;
        var head = Math.Min(ArrowLong * lh, (tip - ra) / 2);
        var half = head * ArrowHalf / ArrowLong;
        return directed ? ([Point(ra, 0), Point(tip - head, 0)], [Point(tip, 0), Point(tip - head, half), Point(tip - head, -half)]) : ([Point(ra, 0), Point(tip, 0)], []);
    }

    // The names beside their dots, those with the most Edges first, each on the side the fewest Edges come into; and then what the Edges say, in the middle of each.
    // Neither is written where it would touch a dot or another text. A name stands where it does among `all` the Nodes, so that hiding a series moves none; one that
    // has no room there is written where what is hidden leaves it some.
    private static (Dictionary<int, NodeText> Names, List<NodeText> Said) Written(NodeLayout.Room room, List<PlacedNode> all, List<PlacedNode> nodes, List<PlacedNodeEdge> edges)
    {
        var (graph, box, lh, textWidth) = (room.Graph, room.Box, room.Metrics.LineHeight, room.Metrics.EffectiveTextWidth);
        NodeLayout.Taken TakenBy(List<PlacedNode> dots)
        {
            var own = new NodeLayout.Taken(lh);
            foreach (var n in dots)
                own.Add(new(n.Middle.X - n.Radius!.Value, n.Middle.Y - n.Radius.Value, 2 * n.Radius.Value, 2 * n.Radius.Value));
            return own;
        }
        var lines = graph.Edges.Select(e => (From: all[e.From].Middle, To: all[e.To].Middle)).ToList();
        var joined = Nodes.JoinedTo(graph);
        void Write(IEnumerable<PlacedNode> dots, NodeLayout.Taken among, Dictionary<int, NodeText> into)
        {
            foreach (var n in dots.OrderByDescending(n => joined[n.Node].Count))
            {
                var ((x, y), r) = (n.Middle, n.Radius!.Value);
                var text = graph.Nodes[n.Node].Node.Name;
                var width = textWidth(text);
                NodeText[] ways =
                [
                    new(text, x + r + BesideDot * lh, y, LabelAnchor.Start, NodeSays.Name), new(text, x - r - BesideDot * lh, y, LabelAnchor.End, NodeSays.Name),
                    new(text, x, y + r + 0.6 * lh, LabelAnchor.Middle, NodeSays.Name), new(text, x, y - r - 0.6 * lh, LabelAnchor.Middle, NodeSays.Name),
                ];
                var free = ways.Select(way => (Way: way, Room: NodeLayout.RoomOf(way, width, lh))).Where(w => NodeLayout.IsWithin(w.Room, box) && among.IsFree(w.Room)).ToList();
                if (free.Count == 0)
                    continue;
                var chosen = free.MinBy(w => lines.Count(e => Crosses(e.From, e.To, w.Room)));
                among.Add(chosen.Room);
                into[n.Node] = chosen.Way;
            }
        }
        var (taken, names) = (TakenBy(all), new Dictionary<int, NodeText>());
        Write(all, taken, names);
        if (nodes.Count < all.Count)
        {
            var ofAll = names;
            (taken, names) = (TakenBy(nodes), []);
            foreach (var n in nodes)
            {
                if (!ofAll.TryGetValue(n.Node, out var text))
                    continue;
                taken.Add(NodeLayout.RoomOf(text, textWidth(text.Text), lh));
                names[n.Node] = text;
            }
            Write(nodes.FindAll(n => !ofAll.ContainsKey(n.Node)), taken, names);
        }
        var said = new List<NodeText>();
        foreach (var e in edges)
        {
            if (e.Text is not { } text)
                continue;
            var at = new NodeText(text, (e.Line[0].X + e.Line[1].X) / 2, (e.Line[0].Y + e.Line[1].Y) / 2, LabelAnchor.Middle, NodeSays.Edge);
            var its = NodeLayout.RoomOf(at, textWidth(text), lh);
            if (!NodeLayout.IsWithin(its, box) || !taken.IsFree(its))
                continue;
            taken.Add(its);
            said.Add(at);
        }
        return (names, said);
    }

    // Whether a stretch of a line comes into a box.
    private static bool Crosses(NodePlace a, NodePlace b, Box box)
    {
        // Nearly every line is wholly to one side.
        if ((a.X <= box.X && b.X <= box.X) || (a.X >= box.X + box.Width && b.X >= box.X + box.Width) || (a.Y <= box.Y && b.Y <= box.Y) || (a.Y >= box.Y + box.Height && b.Y >= box.Y + box.Height))
            return false;
        var (from, to) = (0.0, 1.0);
        foreach (var (start, way, low, high) in new[] { (a.X, b.X - a.X, box.X, box.X + box.Width), (a.Y, b.Y - a.Y, box.Y, box.Y + box.Height) })
        {
            if (way == 0)
            {
                if (start <= low || start >= high)
                    return false;
                continue;
            }
            var (one, other) = ((low - start) / way, (high - start) / way);
            (from, to) = (Math.Max(from, Math.Min(one, other)), Math.Min(to, Math.Max(one, other)));
        }
        return from < to;
    }
}
