namespace ExChart.Engine;

/// <summary>
/// Where the Flows of a chart run (ADR-0951): the Nodes in their columns, in an order that keeps the bands from crossing, and each band as high as its value from
/// one end to the other.
/// </summary>
internal static class FlowLayout
{
    // How wide a Node is, in lines of text.
    private const double NodeLines = 0.75;

    // The gap between two that stand in one column, in lines of text, and the most of the height all of a column's gaps take.
    private const double GapLines = 1.5;
    private const double GapShare = 0.5;

    // The most of the chart's width the names outside the first column and the last take, each.
    private const double OutsideShare = 0.25;

    // The least two columns stand apart, in lines of text.
    private const double LeastApart = 2;

    // How often every column is drawn toward what it is joined to, and how much less each time.
    private const int Passes = 24;
    private const double Cooling = 0.97;

    // The least a band drawn is high, in CSS pixels: a thinner one is said to be too thin to see.
    private const double LeastSeen = 0.5;

    /// <summary>What Flows are laid out from: every series, which the places are of, those drawn, and the box all of it has.</summary>
    public sealed record Room(ChartAxis Axis, FlowDrawing Drawing, IReadOnlyList<ChartSeries> All, IReadOnlyList<ChartSeries> Visible, Box Box, ChartMetrics Metrics);

    // What stands in a column and takes room there: a Node, or a bundle of flows on its way past it.
    private sealed class Slot(Flows.Node? node, int column, double size)
    {
        public Flows.Node? Node { get; } = node;
        public int Column { get; } = column;
        public double Size { get; } = size;
        public double Height { get; set; }
        public double Y { get; set; }
        public List<Hop> Before { get; private set; } = [];
        public List<Hop> After { get; private set; } = [];

        public double Middle => Y + Height / 2;

        // The hops at both sides in the order of what they are joined to, so that two never cross on the way from one Node.
        public void Order()
        {
            After = After.OrderBy(h => h.To.Middle).ToList();
            Before = Before.OrderBy(h => h.From.Middle).ToList();
            var under = 0.0;
            foreach (var hop in After)
            {
                hop.Leaves = under;
                under += hop.Size;
            }
            under = 0;
            foreach (var hop in Before)
            {
                hop.Arrives = under;
                under += hop.Size;
            }
        }
    }

    // The flows from one Node to another, for the stretch between two columns next to each other.
    private sealed class Hop(Slot from, Slot to, double size)
    {
        public Slot From { get; } = from;
        public Slot To { get; } = to;
        public double Size { get; } = size;

        // How far under the top of `From` it leaves, and under that of `To` it arrives, in the values' own units.
        public double Leaves { get; set; }
        public double Arrives { get; set; }
    }

    // The flows from one Node to another, which run side by side all the way.
    private sealed class Bundle
    {
        public List<Flows.FlowAt> Flows { get; } = [];
        public double Size { get; set; }
        public List<Hop> Hops { get; } = [];
    }

    private static double SizeOf(Flows.FlowAt f) => f.Flow.Value is { } value ? Math.Max(0, value.ToDouble()) : 0;

    /// <summary>Lays Flows out as a Sankey diagram, with what the Notes say of them.</summary>
    public static (PlacedFlows Flows, List<string> Notes) Place(Room room)
    {
        var (axis, drawing, all, visible, box, metrics) = room;
        var (lh, textWidth) = (metrics.LineHeight, metrics.EffectiveTextWidth);
        var graph = Flows.GraphOf(axis, all, drawing.As);
        var notes = Flows.GraphNotes(graph, axis, visible).ToList();
        var nothing = new PlacedFlows(drawing.As, drawing.Title, EquatableList<PlacedFlowNode>.Empty, EquatableList<PlacedFlow>.Empty, EquatableList<FlowText>.Empty, null);
        var (columns, bundles) = SlotsOf(graph);
        if (bundles.Count == 0)
        {
            if (graph.Flows.Count > 0)
                notes.Add("No flow has a value above zero: there is nothing to draw.");
            return (nothing, notes);
        }
        var names = Flows.ColumnNames(axis);
        var head = names.Count == 0 ? 0 : lh * 1.25;
        var most = columns.Max(c => c.Count);
        var gap = Math.Min(GapLines * lh, most < 2 ? double.PositiveInfinity : GapShare * box.Height / (most - 1));
        var height = box.Height - head - gap;
        var width = NodeLines * lh;
        var pad = lh / 3;
        // The names of the first column and the last stand outside, in as much room as the widest takes.
        double Outside(List<Slot> column) => Math.Min(OutsideShare * box.Width,
            column.Where(s => s.Node is not null).SelectMany(s => new[] { axis.Labels[s.Node!.Place], Written(s.Node, all) }).Select(textWidth).Append(0).Max());
        var (ownLeft, ownRight) = (Outside(columns[0]), Outside(columns[^1]));
        var (left, right) = (ownLeft + pad, ownRight + pad);
        var apart = (box.Width - left - right - width) / (columns.Length - 1);
        if (apart - width < LeastApart * lh || height < lh)
        {
            notes.Add($"The {columns.Length} columns do not fit; make the chart larger.");
            return (nothing, notes);
        }
        var scale = columns.Min(c =>
        {
            var sum = c.Aggregate(0.0, (total, slot) => total + slot.Size);
            return sum == 0 ? double.PositiveInfinity : (height - gap * (c.Count - 1)) / sum;
        });
        Settle(columns, scale, gap, height);

        var top = box.Y + head + gap / 2;
        double XOf(int column) => box.X + left + column * apart;
        var shown = visible.Select(s => s.Id).ToHashSet();
        double RoomBeside(int column) => column == 0 ? ownLeft : column == columns.Length - 1 ? ownRight : apart - width - 2 * pad;
        var nodes = new List<PlacedFlowNode>();
        var placeOf = new Dictionary<int, int>();
        var unnamed = 0;
        var met = graph.Flows.Where(f => shown.Contains(f.Series.Id) && SizeOf(f) * scale >= LeastSeen).SelectMany(f => new[] { f.From, f.To }).ToHashSet();
        foreach (var slot in columns.SelectMany(c => c))
        {
            if (slot.Node is not { } node || !met.Contains(node.Place))
                continue;
            var own = new Box(XOf(slot.Column), top + slot.Y, width, slot.Height);
            var texts = TextsBeside(axis.Labels[node.Place], Written(node, all), own, new(slot.Column == 0, RoomBeside(slot.Column), slot.Height + gap, pad, top - gap / 2, top + height + gap / 2), metrics);
            unnamed += texts.Count == 0 ? 1 : 0;
            placeOf[node.Place] = nodes.Count;
            nodes.Add(new PlacedFlowNode(node.Place, slot.Column, node.ComesIn, node.GoesOut, own, null, texts.ToEquatableList()));
        }
        var thin = 0;
        var flows = new List<PlacedFlow>();
        foreach (var bundle in InOrder(columns, bundles))
        {
            var under = 0.0;
            foreach (var f in bundle.Flows)
            {
                var size = SizeOf(f);
                var at = under;
                under += size;
                if (!shown.Contains(f.Series.Id))
                    continue;
                if (size * scale < LeastSeen || f.Flow.Value is not { } value)
                {
                    thin++;
                    continue;
                }
                flows.Add(new PlacedFlow(f.Series.Id, f.Point, placeOf[f.From], placeOf[f.To], value, size * scale, bundle.Hops.SelectMany(hop => new[]
                {
                    new FlowStop(XOf(hop.From.Column) + width, top + hop.From.Y + (hop.Leaves + at) * scale), new FlowStop(XOf(hop.To.Column), top + hop.To.Y + (hop.Arrives + at) * scale),
                }).ToEquatableList(), null));
            }
        }
        if (thin > 0)
            notes.Add($"{(thin == 1 ? "1 flow is" : $"{thin} flows are")} too thin to see.");
        if (unnamed > 0)
            notes.Add($"{(unnamed == 1 ? "1 name has" : $"{unnamed} names have")} no room: point at {(unnamed == 1 ? "its bar" : "a bar")} to read it.");
        var heads = new List<FlowText>();
        for (var i = 0; i < names.Count; i++)
        {
            var wide = i == 0 ? left + width : i == columns.Length - 1 ? right + width : apart - pad;
            if (textWidth(names[i]) <= wide)
                heads.Add(new FlowText(names[i], i == 0 ? XOf(0) + width : XOf(i), box.Y + lh / 2, i == 0 ? LabelAnchor.End : LabelAnchor.Start, true));
        }
        if (names.Count - heads.Count is > 0 and var without)
            notes.Add($"{(without == 1 ? "1 column has" : $"{without} columns have")} no room for {(without == 1 ? "its name" : "their names")}.");
        return (new PlacedFlows(drawing.As, drawing.Title, nodes.ToEquatableList(), flows.ToEquatableList(), heads.ToEquatableList(), null), notes);
    }

    // What a Node comes to as it is written beside it, or nothing where its two sides differ or one has no total.
    private static string Written(Flows.Node node, IReadOnlyList<ChartSeries> all) => Flows.TotalOf(node) is { } total ? Parts.WriteWhole(all, total) : "";

    // The columns with what stands in each, in the axis' order, and the bundles that join them; what has no size takes no room.
    private static (List<Slot>[] Columns, List<Bundle> Bundles) SlotsOf(Flows.Graph graph)
    {
        var columns = Enumerable.Range(0, graph.Columns).Select(_ => new List<Slot>()).ToArray();
        var (into, outOf) = (new Dictionary<int, double>(), new Dictionary<int, double>());
        var bundles = new OrderedDictionary<(int From, int To), Bundle>();
        foreach (var f in graph.Flows.Where(f => Flows.IsFlowing(f.Flow)))
        {
            var size = SizeOf(f);
            into[f.To] = into.GetValueOrDefault(f.To) + size;
            outOf[f.From] = outOf.GetValueOrDefault(f.From) + size;
            if (!bundles.TryGetValue((f.From, f.To), out var own))
                bundles[(f.From, f.To)] = own = new Bundle();
            own.Flows.Add(f);
            own.Size += size;
        }
        Slot Stand(Flows.Node? node, int column, double size)
        {
            var made = new Slot(node, column, size);
            columns[column].Add(made);
            return made;
        }
        var slots = new Dictionary<int, Slot>();
        foreach (var n in graph.Nodes)
            if (Math.Max(into.GetValueOrDefault(n.Place), outOf.GetValueOrDefault(n.Place)) is > 0 and var size)
                slots[n.Place] = Stand(n, n.Column, size);
        foreach (var ((first, last), bundle) in bundles)
        {
            var (from, end) = (slots[first], slots[last]);
            for (var column = from.Column + 1; column <= end.Column; column++)
            {
                var to = column == end.Column ? end : Stand(null, column, bundle.Size);
                var hop = new Hop(from, to, bundle.Size);
                from.After.Add(hop);
                to.Before.Add(hop);
                bundle.Hops.Add(hop);
                from = to;
            }
        }
        return (columns, bundles.Values.ToList());
    }

    // Draws each column toward what it is joined to, there and back, a little less each time, and keeps what stands in one apart (after d3-sankey's relaxation).
    private static void Settle(List<Slot>[] columns, double scale, double gap, double height)
    {
        foreach (var column in columns)
        {
            var taken = column.Aggregate(0.0, (sum, s) => sum + s.Size * scale) + gap * (column.Count - 1);
            var y = (height - taken) / 2;
            foreach (var s in column)
            {
                s.Height = s.Size * scale;
                s.Y = y;
                y += s.Height + gap;
            }
        }
        foreach (var s in columns.SelectMany(c => c))
            s.Order();
        var pull = 1.0;
        for (var i = 0; i < Passes; i++)
        {
            // Onward first, so that the first column keeps the axis' order wherever that crosses no more.
            for (var c = 1; c < columns.Length; c++)
                Draw(columns, c, s => s.Before, h => h.From.Y + (h.Leaves - h.Arrives) * scale, pull, gap, height);
            for (var c = columns.Length - 2; c >= 0; c--)
                Draw(columns, c, s => s.After, h => h.To.Y - (h.Leaves - h.Arrives) * scale, pull, gap, height);
            pull *= Cooling;
        }
    }

    // Moves what stands in a column to where the hops on one side of it would run level, the wider ones counting for more, and puts them in that order.
    private static void Draw(List<Slot>[] columns, int at, Func<Slot, List<Hop>> side, Func<Hop, double> level, double pull, double gap, double height)
    {
        foreach (var s in columns[at])
        {
            var hops = side(s);
            var size = hops.Aggregate(0.0, (sum, h) => sum + h.Size);
            if (size > 0)
                s.Y += (hops.Aggregate(0.0, (sum, h) => sum + h.Size * level(h)) / size - s.Y) * pull;
        }
        // The order of those whose middles are alike is kept, which `List.Sort` does not.
        var column = columns[at] = columns[at].OrderBy(s => s.Middle).ToList();
        var free = 0.0;
        foreach (var s in column)
        {
            s.Y = Math.Max(s.Y, free);
            free = s.Y + s.Height + gap;
        }
        var foot = height;
        for (var i = column.Count - 1; i >= 0; i--)
        {
            column[i].Y = Math.Min(column[i].Y, foot - column[i].Height);
            foot = column[i].Y - gap;
        }
        foreach (var s in column)
        {
            s.Order();
            foreach (var h in s.Before)
                h.From.Order();
            foreach (var h in s.After)
                h.To.Order();
        }
    }

    // The bundles as they leave their Nodes, column by column from the top.
    private static IEnumerable<Bundle> InOrder(List<Slot>[] columns, List<Bundle> bundles)
    {
        var first = bundles.ToDictionary(b => b.Hops[0]);
        return columns.SelectMany(c => c).SelectMany(s => s.After).Where(first.ContainsKey).Select(hop => first[hop]);
    }

    // The room beside a Node: how much of the column's height is its own, where no other text stands, and how far up and down the names go.
    private readonly record struct Beside(bool IsLeft, double Width, double Height, double Pad, double Top, double Foot);

    // A Node's name beside it, in as many lines as its words take, with what it comes to under it where both fit.
    private static List<FlowText> TextsBeside(string name, string value, Box box, Beside beside, ChartMetrics metrics)
    {
        var (lh, textWidth) = (metrics.LineHeight, metrics.EffectiveTextWidth);
        if (WrappedText.WholeWords(name, beside.Width, textWidth) is not { } names || names.Count * lh > beside.Height)
            return [];
        var hasValue = value.Length > 0 && textWidth(value) <= beside.Width && (names.Count + 1) * lh <= beside.Height;
        List<string> lines = hasValue ? [.. names, value] : names;
        var half = lines.Count * lh / 2;
        var middle = Math.Min(Math.Max(box.Y + box.Height / 2, beside.Top + half), beside.Foot - half);
        var x = beside.IsLeft ? box.X - beside.Pad : box.X + box.Width + beside.Pad;
        return lines.Select((text, i) => new FlowText(text, x, middle + lh * (i - (lines.Count - 1) / 2.0), beside.IsLeft ? LabelAnchor.End : LabelAnchor.Start, i < names.Count)).ToList();
    }

    /// <summary>The middle of a Node or of a flow, by its place among the Nodes and then the flows: where a tooltip about it stands.</summary>
    public static (double X, double Y) MiddleOf(PlacedFlows placed, int index)
    {
        if (index < placed.Nodes.Count)
        {
            var node = placed.Nodes[index];
            return node.Box is { } box ? (box.X + box.Width / 2, box.Y + box.Height / 2) : PartLayout.MiddleOf(CentreOf(placed), node.Arc ?? throw new InvalidOperationException("A name was drawn with neither a bar nor an arc."));
        }
        var flow = placed.Flows[index - placed.Nodes.Count];
        if (flow.Ribbon is { } ribbon)
            return Ribbons.MiddleOf(CentreOf(placed), ribbon);
        // Half way along its first curve, whose middle stands half way between its ends.
        var (a, b) = (flow.Stops[0], flow.Stops[1]);
        return ((a.X + b.X) / 2, (a.Y + b.Y + flow.Height) / 2);
    }

    private static PartCentre CentreOf(PlacedFlows placed) => placed.Centre ?? throw new InvalidOperationException("A chord diagram was laid out without its middle.");
}
