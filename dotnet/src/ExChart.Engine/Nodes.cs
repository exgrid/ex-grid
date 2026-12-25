using System.Globalization;
using System.Runtime.CompilerServices;

namespace ExChart.Engine;

/// <summary>Nodes that Edges join (ADR-0954): what such a chart refuses, who stands above whom, and what is said of them.</summary>
internal static class Nodes
{
    // How many names the summary says of those at the top of a tree, and of those most joined in a network.
    private const int MostNamed = 8;
    private const int MostJoined = 3;

    /// <summary>What a chart has beside its series, any of which Nodes refuse.</summary>
    public readonly record struct Beside(IReadOnlyList<ReferenceLine> ReferenceLines, IReadOnlyList<EventMark> EventMarks, IReadOnlyList<AxisBreak> AxisBreaks, RoundShape? Round, HeatMap? HeatMap,
        ProfileDrawing? Profiles, PartDrawing? Parts, FlowDrawing? Flows, StageDrawing? Stages);

    /// <summary>A Node, among all of a chart's.</summary>
    /// <param name="Series">The series it is in.</param>
    /// <param name="Point">Its place among its series' Nodes.</param>
    /// <param name="Node">The Node as it was handed in.</param>
    public sealed record NodeAt(ChartSeries Series, int Point, ChartNode Node);

    /// <summary>An Edge by the places of the Nodes it joins among all of a chart's.</summary>
    /// <param name="From">The Node it starts at.</param>
    /// <param name="To">The Node it ends at.</param>
    /// <param name="Text">What is written beside it, or null.</param>
    public readonly record struct EdgeAt(int From, int To, string? Text);

    /// <summary>The Nodes of a chart, those of the hidden series included, and what joins them.</summary>
    /// <param name="Nodes">Every Node, series by series.</param>
    /// <param name="Edges">Every Edge, in their own order.</param>
    public sealed record Graph(IReadOnlyList<NodeAt> Nodes, IReadOnlyList<EdgeAt> Edges);

    /// <summary>Who stands above whom.</summary>
    /// <param name="Above">For each Node the Edge that comes to it, by its place among the chart's, or null for one at the top.</param>
    /// <param name="Under">For each Node those directly under it, in the order of their Edges.</param>
    /// <param name="Levels">For each Node its level, from 0 at the top.</param>
    /// <param name="Order">Every Node, level by level.</param>
    public sealed record Tree(IReadOnlyList<int?> Above, IReadOnlyList<List<int>> Under, IReadOnlyList<int> Levels, IReadOnlyList<int> Order);

    /// <summary>The Nodes of a series.</summary>
    public static IReadOnlyList<ChartNode> Of(ChartSeries s) => s.Nodes ?? throw new InvalidOperationException($"'{s.Id}' has no Nodes.");

    // What an Edge names a Node by: its Row Key, or its name where it has none.
    private static object KeyOf(ChartNode node) => node.Row ?? node.Name;

    // A Row Key as a message and a file say it.
    private static string Write(object key) => Convert.ToString(key, CultureInfo.InvariantCulture) ?? "";

    /// <summary>Why a chart cannot draw its Nodes as asked, or null.</summary>
    public static string? Refusal(NodeDrawing? drawing, ChartAxis axis, IReadOnlyList<ChartSeries> series, Beside beside)
    {
        if (series.FirstOrDefault(s => s.Kind == SeriesKind.Node) is not { } first)
            return series.FirstOrDefault(s => s.Nodes is not null) is { } misplaced ? $"'{misplaced.Name}' has Nodes that Edges join, but is not of the kind Node."
                : drawing is null || series.Count == 0 ? null : $"The chart says how its Nodes are drawn, and '{series[0].Name}' has none.";
        if (series.FirstOrDefault(s => s.Kind != SeriesKind.Node) is { } other)
            return $"'{first.Name}' is of Nodes, and '{other.Name}' beside it is not: only what the same Edges join is drawn together.";
        return AxisRefusal(first.Name, axis) ?? BesideRefusal(first.Name, beside) ?? series.Select(s => SeriesRefusal(s, first)).FirstOrDefault(r => r is not null)
            ?? KeyRefusal(series) ?? EdgesRefusal(series, drawing ?? new NodeDrawing());
    }

    private static string? AxisRefusal(string name, ChartAxis axis)
    {
        var count = axis.Labels.Count;
        if (axis.Values != AxisValues.Labels || count > 0)
            return $"'{name}' is of Nodes, which the chart places and which stand along no axis: theirs is a labels axis without a name, and this one "
                + $"{(axis.Values == AxisValues.Labels ? $"names {(count == 1 ? "1 position" : $"{count} positions")}" : $"is of {axis.Values.ToString().ToLowerInvariant()}")}.";
        return axis.Navigator ? "A Navigator narrows an axis, and Nodes stand along none."
            : axis.Crosshair ? "A Crosshair is read against an axis up and one across, and Nodes have neither." : null;
    }

    private static string? BesideRefusal(string name, Beside beside)
    {
        var drawnAs = beside.Round is { } shape ? $"as a {Round.Name(shape)}" : beside.HeatMap is not null ? "as a heat map" : beside.Profiles is not null ? "as Profiles are"
            : beside.Parts is not null ? "as Parts are" : beside.Flows is not null ? "as Flows are" : beside.Stages is not null ? "as Stages are" : null;
        return drawnAs is not null ? $"'{name}' is of Nodes, which are drawn as a tree or a network and not {drawnAs}."
            : beside.ReferenceLines is [var line, ..] ? $"'{line.Name}' stands at one value of an axis, and Nodes have no axis."
            : beside.EventMarks is [var mark, ..] ? $"'{mark.Name}' happened somewhere along an axis, and Nodes stand along none."
            : beside.AxisBreaks.Count > 0 ? "An axis break leaves out a stretch of an axis, and Nodes have none." : null;
    }

    private static string? SeriesRefusal(ChartSeries s, ChartSeries first)
    {
        if (s.Nodes is not { } nodes)
            return $"'{s.Name}' is of Nodes, handed in as its nodes, each with its name, not as points.";
        if (s.Panel != first.Panel)
            return $"Nodes that Edges join are read in one panel, and '{s.Name}' is in another than '{first.Name}'.";
        if (s.Axis == AxisSide.Right)
            return $"'{s.Name}' is of Nodes, which are read on no axis, and on no right one.";
        var taken = s.Stack is not null ? "stand in no Stack" : s.Held is not null || s.Interpolated || s.Segments.Count > 0 ? "have nothing between them to hold or to interpolate"
            : s.Interval is not null || s.XInterval is not null ? "have no Interval" : s.Sampler is not null ? "are no function"
            : s.Edges.Count > 0 ? "are joined by the chart's Edges, across its series, and not by a series' own" : null;
        if (taken is not null)
            return $"'{s.Name}' is of Nodes, which {taken}.";
        if (s.Keys?.Marker is not null)
            return $"'{s.Name}' is of Nodes, which are drawn as boxes or as dots: a marker key has no marker to choose.";
        for (var i = 0; i < nodes.Count; i++)
            if (string.IsNullOrWhiteSpace(nodes[i].Name))
                return $"Node {i + 1} of '{s.Name}' has no name, and nothing else says what it is.";
        return null;
    }

    private static string? KeyRefusal(IReadOnlyList<ChartSeries> series)
    {
        var keys = new HashSet<object>();
        foreach (var n in series.SelectMany(Of))
            if (!keys.Add(KeyOf(n)))
                return n.Row is null ? $"Two Nodes are called '{n.Name}' and have no Row Key, so an Edge could not say which it joins."
                    : $"Two Nodes are keyed {Write(n.Row)}, so an Edge could not say which it joins.";
        return null;
    }

    private static string? EdgesRefusal(IReadOnlyList<ChartSeries> series, NodeDrawing drawing)
    {
        var names = series.SelectMany(Of).ToDictionary(KeyOf, n => n.Name);
        var ends = new HashSet<(object From, object To)>();
        var isTree = drawing.As == NodeShape.Tree;
        foreach (var (from, to, _) in drawing.Edges)
        {
            if (!names.TryGetValue(from, out var a) | !names.TryGetValue(to, out var b))
                return $"An Edge runs from {Write(from)} to {Write(to)}, and no Node is keyed {Write(a is null ? from : to)}.";
            if (from.Equals(to))
                return $"An Edge joins '{a}' to itself.";
            if (!ends.Add((from, to)) || (!isTree && !drawing.Directed && ends.Contains((to, from))))
                return $"Two Edges join '{a}' and '{b}'{(isTree || drawing.Directed ? " the same way" : "")}, and one says it.";
        }
        return !isTree ? (drawing.Across is null ? null : "Which way it runs is said of a tree, and these Nodes are drawn as a network.")
            : drawing.Directed ? "That its Edges have a direction is said of a network: a tree's run from the one above to the one under it." : TreeRefusal(series, drawing.Edges, names);
    }

    // Why the Edges of a chart make no tree: a Node under two, or a way round.
    private static string? TreeRefusal(IReadOnlyList<ChartSeries> series, IReadOnlyList<NodeEdge> edges, Dictionary<object, string> names)
    {
        var above = new Dictionary<object, object>();
        foreach (var (from, to, _) in edges)
            if (!above.TryAdd(to, from))
                return $"'{names[to]}' is under '{names[above[to]]}' and under '{names[from]}': in a tree one at the most is above each, and a network draws both.";
        // Every Node has one above at the most, so the way up from any either ends at the top or comes round.
        var done = new HashSet<object>();
        foreach (var start in series.SelectMany(Of).Select(KeyOf))
        {
            var way = new List<object>();
            var seen = new HashSet<object>();
            var at = start;
            while (!done.Contains(at))
            {
                if (!seen.Add(at))
                {
                    var round = way.Skip(way.IndexOf(at)).Append(at).Reverse();
                    return $"The Edges run in a loop, {string.Join(" → ", round.Select(key => $"'{names[key]}'"))}, and nobody in it is at the top: a network draws such Edges.";
                }
                way.Add(at);
                if (!above.TryGetValue(at, out var next))
                    break;
                at = next;
            }
            done.UnionWith(way);
        }
        return null;
    }

    /// <summary>How a chart's Nodes are drawn, in a drawing of its own, or null for a chart that has none.</summary>
    public static NodeDrawing? Whole(NodeDrawing? drawing, IReadOnlyList<ChartSeries> series) => series.All(s => s.Kind != SeriesKind.Node) ? null
        : (drawing ?? new NodeDrawing()) with { Edges = [.. (drawing?.Edges ?? []).Select(e => string.IsNullOrWhiteSpace(e.Text) ? e with { Text = null } : e)] };

    // A chart's own, found once: it is asked for at every reading, and the drawing is the chart's alone and never changes.
    private static readonly ConditionalWeakTable<NodeDrawing, Graph> Graphs = [];

    /// <summary>The Nodes of a chart and the Edges between them, which it has been found not to refuse; <paramref name="drawing"/> is the one the chart itself holds.</summary>
    public static Graph GraphOf(IReadOnlyList<ChartSeries> series, NodeDrawing drawing) => Graphs.GetValue(drawing, own =>
    {
        var nodes = series.SelectMany(s => Of(s).Select((node, point) => new NodeAt(s, point, node))).ToList();
        var places = nodes.Select((n, i) => (Key: KeyOf(n.Node), At: i)).ToDictionary(n => n.Key, n => n.At);
        return new Graph(nodes, own.Edges.Select(e => new EdgeAt(places[e.From], places[e.To], e.Text)).ToList());
    });

    /// <summary>Who stands above whom, of Edges that make a tree.</summary>
    public static Tree TreeOf(Graph graph)
    {
        var above = new int?[graph.Nodes.Count];
        var under = graph.Nodes.Select(_ => new List<int>()).ToList();
        for (var i = 0; i < graph.Edges.Count; i++)
        {
            above[graph.Edges[i].To] = i;
            under[graph.Edges[i].From].Add(graph.Edges[i].To);
        }
        var levels = new int[above.Length];
        var order = Enumerable.Range(0, above.Length).Where(i => above[i] is null).ToList();
        for (var i = 0; i < order.Count; i++)
            foreach (var own in under[order[i]])
            {
                levels[own] = levels[order[i]] + 1;
                order.Add(own);
            }
        return new(above, under, levels, order);
    }

    /// <summary>How many stand under each Node, directly or further down.</summary>
    public static int[] AllUnder(Tree tree)
    {
        var counts = new int[tree.Order.Count];
        foreach (var at in tree.Order.Reverse())
            counts[at] = tree.Under[at].Sum(own => 1 + counts[own]);
        return counts;
    }

    /// <summary>For each Node those an Edge joins it to, in the order of the Edges.</summary>
    public static List<List<int>> JoinedTo(Graph graph)
    {
        var to = graph.Nodes.Select(_ => new List<int>()).ToList();
        foreach (var e in graph.Edges)
        {
            to[e.From].Add(e.To);
            to[e.To].Add(e.From);
        }
        return to;
    }

    /// <summary>The Nodes that ways of Edges join to one another, piece by piece: each piece in the order it is reached from its first, and the pieces by their first.</summary>
    public static List<List<int>> PiecesOf(List<List<int>> joined)
    {
        var seen = new HashSet<int>();
        var pieces = new List<List<int>>();
        for (var start = 0; start < joined.Count; start++)
        {
            if (!seen.Add(start))
                continue;
            List<int> piece = [start];
            for (var i = 0; i < piece.Count; i++)
                piece.AddRange(joined[piece[i]].Where(seen.Add));
            pieces.Add(piece);
        }
        return pieces;
    }

    /// <summary>An Edge as a reader is told of it: <c>Alpha → Beta</c> where it has a direction, and <c>Alpha – Beta</c> where it has none.</summary>
    public static string EdgeName(Graph graph, int from, int to, bool directed) => $"{graph.Nodes[from].Node.Name} {(directed ? '→' : '–')} {graph.Nodes[to].Node.Name}";

    /// <summary>A Node by its name with its second line after it, as a reader is told of it alone.</summary>
    public static string Called(ChartNode node) => HasDetail(node) ? $"{node.Name}, {node.Detail}" : node.Name;

    /// <summary>Whether a Node has a second line.</summary>
    public static bool HasDetail(ChartNode node) => !string.IsNullOrWhiteSpace(node.Detail);

    /// <summary>Whether any Node of a chart has a value.</summary>
    public static bool HasValues(IReadOnlyList<ChartSeries> series) => series.Any(s => Of(s).Any(n => n.Value is not null));

    private static string Counted(int count, string what) => $"{count} {what}{(count == 1 ? "" : "s")}";

    /// <summary>What the Notes say of the Nodes before any is placed: those without a value where others have one, and those whose value has no area.</summary>
    public static IEnumerable<string> Notes(NodeShape drawnAs, IReadOnlyList<ChartSeries> all, IReadOnlyList<ChartSeries> visible)
    {
        if (all.All(s => Of(s).Count == 0))
        {
            yield return "There are no nodes.";
            yield break;
        }
        if (!HasValues(all))
            yield break;
        var isTree = drawnAs == NodeShape.Tree;
        var shown = visible.SelectMany(Of).ToList();
        var lacking = shown.Count(n => n.Value is null);
        var below = isTree ? 0 : shown.Count(n => n.Value is { } v && v.ToDouble() < 0);
        if (lacking > 0)
            yield return $"{Counted(lacking, "name")} {(lacking == 1 ? "has" : "have")} no value{(isTree ? "" : $", drawn as {(lacking == 1 ? "a ring" : "rings")}")}.";
        if (below > 0)
            yield return $"{Counted(below, "value")} {(below == 1 ? "is" : "are")} below zero and {(below == 1 ? "has" : "have")} no area, drawn as {(below == 1 ? "a ring" : "rings")}: point at {(below == 1 ? "it" : "one")} to read it.";
    }

    // Where the greatest of `counts` stand, the greatest first, those of none left out.
    private static List<int> Most(IReadOnlyList<int> counts) => Enumerable.Range(0, counts.Count).Where(i => counts[i] > 0).OrderByDescending(i => counts[i]).ToList();

    /// <summary>
    /// The Nodes as the summary says them: how many, how a tree or a network of them is built, and which stands out, those of the hidden series counted and said to be hidden.
    /// </summary>
    public static List<string> Said(NodeDrawing drawing, IReadOnlyList<ChartSeries> all, IReadOnlyList<ChartSeries> visible)
    {
        var graph = GraphOf(all, drawing);
        var isTree = drawing.As == NodeShape.Tree;
        if (graph.Nodes.Count == 0)
            return [isTree ? "A tree of no names." : "A network of no names."];
        string NameOf(int i) => graph.Nodes[i].Node.Name;
        List<string> said;
        if (isTree)
        {
            var tree = TreeOf(graph);
            var top = tree.Order.Where(i => tree.Above[i] is null).ToList();
            said =
            [
                $"A tree of {Counted(graph.Nodes.Count, "name")} in {Counted(tree.Levels.Max() + 1, "level")}.",
                $"At the top: {string.Join(", ", top.Take(MostNamed).Select(NameOf))}{(top.Count > MostNamed ? $" and {top.Count - MostNamed} more" : "")}.",
            ];
            if (Most([.. tree.Under.Select(u => u.Count)]) is [var widest, ..])
                said.Add($"The most directly under one name: {tree.Under[widest].Count}, under {NameOf(widest)}.");
        }
        else
        {
            var joined = JoinedTo(graph);
            var pieces = PiecesOf(joined).Count;
            var direction = !drawing.Directed ? "" : graph.Edges.Count == 1 ? ", which has a direction" : ", each with a direction";
            said = [$"A network of {Counted(graph.Nodes.Count, "name")} and {Counted(graph.Edges.Count, "edge")}{direction}{(pieces == 1 ? "" : $", in {pieces} pieces that nothing joins")}."];
            if (Most([.. joined.Select(j => j.Count)]) is { Count: > 0 } busiest)
                said.Add($"The most joined: {string.Join(", ", busiest.Take(MostJoined).Select(i => $"{NameOf(i)} {joined[i].Count}"))}.");
        }
        if (graph.Nodes.Count(n => visible.All(s => s.Id != n.Series.Id)) is > 0 and var hidden)
            said.Add($"{Counted(hidden, "name")} of them {(hidden == 1 ? "is" : "are")} hidden.");
        if (ValuesSaid(drawing.Title, visible) is { } values)
            said.Add(values);
        return said;
    }

    // The largest and the least of the Nodes' values, of the series shown; null where none has one.
    private static string? ValuesSaid(string title, IReadOnlyList<ChartSeries> visible)
    {
        var held = visible.SelectMany(s => Of(s).Where(n => n.Value is not null).Select(n => (Series: s, n.Name, Value: n.Value!.Value))).ToList();
        if (held.Count == 0)
            return null;
        static string OneSaid((ChartSeries Series, string Name, ChartValue Value) n) => $"{n.Series.Write(n.Value)}, {n.Name}";
        return held is [var only] ? $"{title}: {OneSaid(only)}." : $"{title}: maximum {OneSaid(held.MaxBy(n => n.Value.ToDouble()))}; minimum {OneSaid(held.MinBy(n => n.Value.ToDouble()))}.";
    }
}
