namespace ExChart.Engine;

/// <summary>
/// Nodes and the Edges between them, as they are placed (ADR-0954): what a tree (<see cref="TreeLayout"/>) and a network (<see cref="NetworkLayout"/>) have alike.
/// </summary>
internal static class NodeLayout
{
    /// <summary>What Nodes are laid out from.</summary>
    /// <param name="Drawing">How they are drawn.</param>
    /// <param name="All">Every series, the hidden ones too, whose Nodes keep their places.</param>
    /// <param name="Visible">The series drawn.</param>
    /// <param name="Graph">The Nodes and what joins them.</param>
    /// <param name="Box">The room there is.</param>
    /// <param name="Metrics">The geometry.</param>
    public sealed record Room(NodeDrawing Drawing, IReadOnlyList<ChartSeries> All, IReadOnlyList<ChartSeries> Visible, Nodes.Graph Graph, Box Box, ChartMetrics Metrics);

    /// <summary>An Edge between two Nodes that are drawn.</summary>
    /// <param name="Edge">The Edge, by the places of its ends among all the chart's Nodes.</param>
    /// <param name="From">The Node it starts at, as its place among those drawn.</param>
    /// <param name="To">The Node it ends at.</param>
    public readonly record struct DrawnEdge(Nodes.EdgeAt Edge, int From, int To);

    /// <summary>The Edges between Nodes that are drawn.</summary>
    public static List<DrawnEdge> EdgesDrawn(Nodes.Graph graph, IReadOnlyList<PlacedNode> drawn)
    {
        var places = drawn.Select((n, i) => (n.Node, At: i)).ToDictionary(n => n.Node, n => n.At);
        return graph.Edges.Where(e => places.ContainsKey(e.From) && places.ContainsKey(e.To)).Select(e => new DrawnEdge(e, places[e.From], places[e.To])).ToList();
    }

    /// <summary>Rectangles that no two may touch, kept by the rows they reach so that one is held against those near it alone.</summary>
    /// <param name="row">About how high most of them are.</param>
    public sealed class Taken(double row)
    {
        private readonly Dictionary<int, List<Box>> _rows = [];

        /// <summary>Whether nothing taken touches <paramref name="box"/>.</summary>
        public bool IsFree(Box box) => RowsOf(box).All(at => !_rows.TryGetValue(at, out var own)
            || own.TrueForAll(b => b.X >= box.X + box.Width || b.X + b.Width <= box.X || b.Y >= box.Y + box.Height || b.Y + b.Height <= box.Y));

        /// <summary>Takes <paramref name="box"/>.</summary>
        public void Add(Box box)
        {
            foreach (var at in RowsOf(box))
            {
                if (_rows.TryGetValue(at, out var own)) own.Add(box);
                else _rows[at] = [box];
            }
        }

        private IEnumerable<int> RowsOf(Box box)
        {
            var from = (int)Math.Floor(box.Y / row);
            return Enumerable.Range(from, (int)Math.Floor((box.Y + box.Height) / row) - from + 1);
        }
    }

    /// <summary>The room a line of text takes.</summary>
    public static Box RoomOf(NodeText text, double width, double height) =>
        new(text.Anchor switch { LabelAnchor.Start => text.X, LabelAnchor.End => text.X - width, _ => text.X - width / 2 }, text.Y - height / 2, width, height);

    /// <summary>Whether <paramref name="inner"/> lies in <paramref name="outer"/>.</summary>
    public static bool IsWithin(Box inner, Box outer) =>
        inner.X >= outer.X && inner.X + inner.Width <= outer.X + outer.Width && inner.Y >= outer.Y && inner.Y + inner.Height <= outer.Y + outer.Height;

    /// <summary>Whether a stretch of a line comes into a box.</summary>
    public static bool Crosses(NodePlace a, NodePlace b, Box box)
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

    /// <summary>How many places of a chart of Nodes are read: each Node, and each Edge of a network after them.</summary>
    public static int CountOf(PlacedNodes placed) => placed.Nodes.Count + (placed.As == NodeShape.Network ? placed.Edges.Count : 0);

    /// <summary>Where the reading of a Node, or of an Edge after them, stands.</summary>
    public static NodePlace MiddleOf(PlacedNodes placed, int index)
    {
        if (index < placed.Nodes.Count)
            return placed.Nodes[index].Middle;
        var line = placed.Edges[index - placed.Nodes.Count].Line;
        return new((line[0].X + line[^1].X) / 2, (line[0].Y + line[^1].Y) / 2);
    }

    /// <summary>Names that are not written, as the Notes count them.</summary>
    public static IEnumerable<string> UnwrittenNote(int count) =>
        count == 0 ? [] : [$"{count} {(count == 1 ? "name has" : "names have")} no room: point at {(count == 1 ? "its dot" : "a dot")} to read it."];
}
