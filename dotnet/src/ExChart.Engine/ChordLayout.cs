namespace ExChart.Engine;

/// <summary>
/// Where the Flows of a chord diagram run (ADR-0953): the names around a ring in the axis' own order, each with an arc as long as all that leaves it and comes to it, and each flow a
/// ribbon as wide at both ends as its value.
/// </summary>
internal static class ChordLayout
{
    // How wide the ring is, in lines of text.
    private const double RingLines = 0.75;

    // The gap between two arcs, in turns, and the most of the ring all of them take.
    private const double GapTurns = 1.0 / 90;
    private const double GapShare = 0.25;

    // How far a name stands from the ring, in lines of text.
    private const double NameGap = 0.4;

    // The least the ring's inner edge is from its middle, in lines of text.
    private const double LeastRadius = 2;

    // The arrow of a ribbon, in lines of text, and as a share of the radius at most.
    private const double HeadLines = 0.7;
    private const double HeadShare = 0.25;

    // The least a ribbon drawn is wide on the ring, in CSS pixels.
    private const double LeastSeen = 0.5;

    // One end of a flow on the arc of a name: how many arcs back the name at its other end stands, and its place among all the flows.
    private sealed record End(Flows.FlowAt Flow, double Size, bool Leaves, double Back, int Order);

    private sealed record Arc(Flows.Node Node, double Size, List<End> Ends, RingStretch Stretch)
    {
        public double Turn => (Stretch.From + Stretch.To) / 2;
    }

    /// <summary>Lays Flows out as a chord diagram, with what the Notes say of them.</summary>
    public static (PlacedFlows Flows, List<string> Notes) Place(FlowLayout.Room room)
    {
        var (axis, drawing, all, visible, box, metrics) = room;
        var lh = metrics.LineHeight;
        var graph = Flows.GraphOf(axis, all, drawing.As);
        var notes = Flows.GraphNotes(graph, axis, visible).ToList();
        var nothing = new PlacedFlows(drawing.As, drawing.Title, EquatableList<PlacedFlowNode>.Empty, EquatableList<PlacedFlow>.Empty, EquatableList<FlowText>.Empty, null);
        var arcs = ArcsOf(graph);
        if (arcs.Count == 0)
        {
            if (graph.Flows.Count > 0)
                notes.Add("No flow has a value above zero: there is nothing to draw.");
            return (nothing, notes);
        }
        var centre = new PartCentre(box.X + box.Width / 2, box.Y + box.Height / 2);
        var names = arcs.ConvertAll(arc => NamesAround.In(axis.Labels[arc.Node.Place], arc.Turn, arc.Size, box.Width, metrics.EffectiveTextWidth));
        var outer = NamesAround.RadiusWithin(names, box, lh, NameGap * lh);
        var inner = outer - RingLines * lh;
        if (inner < LeastRadius * lh)
        {
            notes.Add("The ring does not fit; make the chart larger.");
            return (nothing, notes);
        }
        var shown = visible.Select(s => s.Id).ToHashSet();
        var perUnit = (arcs[0].Stretch.To - arcs[0].Stretch.From) / arcs[0].Size;
        bool IsSeen(End end) => shown.Contains(end.Flow.Series.Id) && end.Size * perUnit * 2 * Math.PI * inner >= LeastSeen;
        // Where two names would meet, the longer arc's stands.
        var texts = NamesAround.Place(names, (centre.X, centre.Y), outer, box, lh, NameGap * lh, []);
        var nodes = new List<PlacedFlowNode>();
        var placeOf = new Dictionary<int, int>();
        // Where each flow stands on the arcs of its two names, those of the hidden series too, whose places stay empty.
        var (leaves, arrives) = (new Dictionary<int, RingStretch>(), new Dictionary<int, RingStretch>());
        for (var i = 0; i < arcs.Count; i++)
        {
            var (node, _, ends, stretch) = arcs[i];
            if (ends.Exists(IsSeen))
            {
                placeOf[node.Place] = nodes.Count;
                nodes.Add(new PlacedFlowNode(node.Place, 0, node.ComesIn, node.GoesOut, null, new PartArc(stretch.From, stretch.To, inner, outer), texts[i].Select(t => new FlowText(t.Says, t.X, t.Y, t.Anchor, true)).ToEquatableList()));
            }
            var at = 0.0;
            foreach (var end in ends)
            {
                var from = stretch.From + at * perUnit;
                at += end.Size;
                (end.Leaves ? leaves : arrives)[end.Order] = new RingStretch(from, stretch.From + at * perUnit);
            }
        }
        var flows = new List<PlacedFlow>();
        var thin = 0;
        foreach (var end in arcs.SelectMany(a => a.Ends).Where(e => e.Leaves && shown.Contains(e.Flow.Series.Id)))
        {
            if (!IsSeen(end) || end.Flow.Flow.Value is not { } value)
            {
                thin++;
                continue;
            }
            var f = end.Flow;
            flows.Add(new PlacedFlow(f.Series.Id, f.Point, placeOf[f.From], placeOf[f.To], value, end.Size * perUnit * 2 * Math.PI * inner, EquatableList<FlowStop>.Empty,
                Ribbons.Between(inner, Math.Min(HeadLines * lh, HeadShare * inner), leaves[end.Order], arrives[end.Order])));
        }
        if (thin > 0)
            notes.Add($"{(thin == 1 ? "1 flow is" : $"{thin} flows are")} too thin to see.");
        if (nodes.Count(n => n.Texts.Count == 0) is > 0 and var unnamed)
            notes.Add($"{(unnamed == 1 ? "1 name has" : $"{unnamed} names have")} no room: point at {(unnamed == 1 ? "its arc" : "an arc")} to read it.");
        return (new PlacedFlows(drawing.As, drawing.Title, nodes.ToEquatableList(), flows.ToEquatableList(), EquatableList<FlowText>.Empty, centre), notes);
    }

    // The names a flow of any size meets, clockwise from the top in the axis' order, each with the ends on its arc: those of the names just before it first and those of the ones just
    // after it last, so that no two ribbons of one name cross; and of one pair of names what leaves before what arrives, the last to leave the first to arrive.
    private static List<Arc> ArcsOf(Flows.Graph graph)
    {
        var drawn = graph.Flows.Index().Where(f => Flows.IsFlowing(f.Item.Flow)).Select(f => (Flow: f.Item, Order: f.Index, Size: f.Item.Flow.Value!.Value.ToDouble())).ToList();
        var met = graph.Nodes.Where(n => drawn.Exists(d => d.Flow.From == n.Place || d.Flow.To == n.Place)).ToList();
        if (met.Count == 0)
            return [];
        var placeOf = met.Index().ToDictionary(n => n.Item.Place, n => n.Index);
        // What a name keeps goes between what it exchanges with those before it and with those after it, which bend away from there to either side.
        double Back(int from, int to) => from == to ? met.Count / 2.0 + 0.25 : (placeOf[from] - placeOf[to] + met.Count) % met.Count;
        var ends = met.ToDictionary(n => n.Place, _ => new List<End>());
        foreach (var (flow, order, size) in drawn)
        {
            ends[flow.From].Add(new End(flow, size, true, Back(flow.From, flow.To), order));
            ends[flow.To].Add(new End(flow, size, false, Back(flow.To, flow.From), order));
        }
        var gap = Math.Min(GapTurns, GapShare / met.Count);
        // Every flow is counted where it leaves and where it arrives.
        var total = 2 * drawn.Aggregate(0.0, (sum, d) => sum + d.Size);
        var at = gap / 2;
        var arcs = new List<Arc>();
        foreach (var node in met)
        {
            var own = ends[node.Place].OrderBy(e => e.Back).ThenByDescending(e => e.Leaves).ThenBy(e => e.Leaves ? e.Order : -e.Order).ToList();
            var size = own.Aggregate(0.0, (sum, e) => sum + e.Size);
            var to = at + size / total * (1 - gap * met.Count);
            arcs.Add(new Arc(node, size, own, new RingStretch(at, to)));
            at = to + gap;
        }
        return arcs;
    }
}
