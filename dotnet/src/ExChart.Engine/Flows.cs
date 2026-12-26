namespace ExChart.Engine;

/// <summary>
/// Flows between Nodes (ADR-0951): what such a chart refuses, which column each Node stands in, what comes into it and goes out of it, and what is said of them.
/// </summary>
internal static class Flows
{
    /// <summary>What a flow's value is called where nothing says.</summary>
    public const string Untitled = "Value";

    // How many ends the summary names.
    private const int MostEnds = 8;

    /// <summary>What a chart has beside its series, any of which Flows refuse.</summary>
    public readonly record struct Beside(IReadOnlyList<ReferenceLine> ReferenceLines, IReadOnlyList<EventMark> EventMarks, IReadOnlyList<AxisBreak> AxisBreaks, RoundShape? Round, HeatMap? HeatMap,
        ProfileDrawing? Profiles, PartDrawing? Parts);

    /// <summary>The Nodes a flow runs between, as places in the axis' names.</summary>
    public readonly record struct Ends(int From, int To);

    /// <summary>A flow, among all of a chart's.</summary>
    /// <param name="Series">The series it is in.</param>
    /// <param name="Point">Its place among its series' flows.</param>
    /// <param name="Flow">The flow as it was handed in.</param>
    /// <param name="From">The Node it runs from.</param>
    /// <param name="To">The Node it runs to.</param>
    public sealed record FlowAt(ChartSeries Series, int Point, ChartFlow Flow, int From, int To);

    /// <summary>A Node with what meets it.</summary>
    /// <param name="Place">Its place among the axis' names.</param>
    /// <param name="Column">The column it stands in, from 0; 0 in a chord diagram, which has none.</param>
    /// <param name="ComesIn">What comes into it.</param>
    /// <param name="GoesOut">What goes out of it.</param>
    public sealed record Node(int Place, int Column, FlowSide ComesIn, FlowSide GoesOut);

    /// <summary>The Flows of a chart as a graph, those of the hidden series included.</summary>
    /// <param name="Flows">Every flow, series by series.</param>
    /// <param name="Nodes">The Nodes a flow meets, in the axis' order.</param>
    /// <param name="Columns">How many columns there are; none in a chord diagram.</param>
    /// <param name="As">The form it is drawn in.</param>
    public sealed record Graph(IReadOnlyList<FlowAt> Flows, IReadOnlyList<Node> Nodes, int Columns, FlowShape As);

    public static IReadOnlyList<ChartFlow> Of(ChartSeries s) => s.Flows ?? throw new InvalidOperationException($"'{s.Id}' has no flows.");

    /// <summary>Why a chart cannot draw its Flows as asked, or null; <see cref="ReturnRefusal"/> says apart what a Sankey diagram alone refuses.</summary>
    public static string? Refusal(FlowDrawing? drawing, ChartAxis axis, IReadOnlyList<ChartSeries> series, Beside beside)
    {
        if (series.FirstOrDefault(s => s.Kind == SeriesKind.Flow) is not { } first)
            return series.FirstOrDefault(s => s.Flows is not null) is { } misplaced ? $"'{misplaced.Name}' has flows from one name to another, but is not a Flow."
                : drawing is null || series.Count == 0 ? null : $"The chart says what its Flows are, and '{series[0].Name}' is none.";
        if (series.FirstOrDefault(s => s.Kind != SeriesKind.Flow) is { } other)
            return $"'{first.Name}' is a Flow, and '{other.Name}' beside it is none: only flows between the same names are drawn together.";
        var isChord = drawing?.As == FlowShape.Chord;
        return AxisRefusal(first.Name, axis, isChord) ?? BesideRefusal(first.Name, beside) ?? series.Select(s => FlowsRefusal(s, first, axis)).FirstOrDefault(r => r is not null)
            ?? (isChord ? null : ColumnsRefusal(axis, series));
    }

    private static string? AxisRefusal(string name, ChartAxis axis, bool isChord)
    {
        if (axis.Values != AxisValues.Labels)
            return $"'{name}' is a Flow, which runs between the names of a labels axis, and this chart's positions are {axis.Values.ToString().ToLowerInvariant()}.";
        if (axis.Down)
            return $"'{name}' is a Flow, whose names stand along no axis: it has none that runs down.";
        for (var i = 0; i < axis.Labels.Count; i++)
            if (string.IsNullOrWhiteSpace(axis.Labels[i]))
                return $"Name {i + 1} of the axis is blank, and nothing else says where a flow comes from or goes.";
        var seen = new HashSet<string>(StringComparer.Ordinal);
        if (axis.Labels.Select((_, i) => axis.LabelName(i)).FirstOrDefault(n => !seen.Add(n)) is { } twice)
            return $"Two names of the axis are '{twice}', and no flow says which it means.";
        if (isChord && axis.Groups.Count > 0)
            return "The names of a chord diagram stand around one ring, and in no groups.";
        for (var i = 0; i < axis.Groups.Count; i++)
            if (axis.Groups[i].Count != 1)
                return $"The groups of a chart of Flows are its columns, and '{axis.Labels[i]}' stands in {(axis.Groups[i].Count == 0 ? "none" : "more than one")}.";
        return axis.Opens.Count > 0 ? "The names of a chart of Flows do not open."
            : axis.Navigator ? "A Navigator narrows an axis, and Flows stand along none."
            : axis.Crosshair ? "A Crosshair is read against an axis up and one across, and Flows have neither." : null;
    }

    private static string? BesideRefusal(string name, Beside beside)
    {
        var drawnAs = beside.Round is { } shape ? $"as a {Round.Name(shape)}" : beside.HeatMap is not null ? "as a heat map" : beside.Profiles is not null ? "as Profiles are" : beside.Parts is not null ? "as Parts are" : null;
        return drawnAs is not null ? $"'{name}' is a Flow, which is drawn as a band from one name to another and not {drawnAs}."
            : beside.ReferenceLines is [var line, ..] ? $"'{line.Name}' stands at one value of an axis, and Flows are read by how wide they are."
            : beside.EventMarks is [var mark, ..] ? $"'{mark.Name}' happened somewhere along an axis, and Flows stand along none."
            : beside.AxisBreaks.Count > 0 ? "An axis break leaves out a stretch of an axis, and Flows have none." : null;
    }

    private static string? FlowsRefusal(ChartSeries s, ChartSeries first, ChartAxis axis)
    {
        if (s.Flows is not { } flows)
            return $"'{s.Name}' is a Flow, handed in as its flows, each with the names it runs between and its value, not as points.";
        if (s.Panel != first.Panel)
            return $"Flows between the same names are read in one panel, and '{s.Name}' is in another than '{first.Name}'.";
        if (s.Axis == AxisSide.Right)
            return $"'{s.Name}' is a Flow, which is read by how wide it is and on no right axis.";
        var taken = s.Stack is not null ? "stands in no Stack" : s.Held is not null || s.Interpolated || s.Segments.Count > 0 ? "has nothing between its flows to hold or to interpolate"
            : s.Interval is not null || s.XInterval is not null ? "has no Interval" : s.Sampler is not null ? "is flows and no function" : null;
        if (taken is not null)
            return $"'{s.Name}' is a Flow, which {taken}.";
        var nodes = new NodeNames(axis);
        for (var i = 0; i < flows.Count; i++)
        {
            var (from, to, _, _) = flows[i];
            foreach (var name in new[] { from, to })
                if (nodes.Find(name) is null)
                    return $"Flow {i + 1} of '{s.Name}' {(name == from ? "comes from" : "goes to")} '{name}', {(nodes.Among(name) is [var one, ..] ? $"a name in several columns: say which, as in '{axis.LabelName(one)}'" : "which the axis does not name")}.";
        }
        return null;
    }

    // Why the flows of a chart whose groups are its columns cannot all run on from one to a later one.
    private static string? ColumnsRefusal(ChartAxis axis, IReadOnlyList<ChartSeries> series)
    {
        if (axis.Groups.Count == 0)
            return null;
        var columns = ColumnNames(axis);
        int At(int node) => columns.IndexOf(axis.Groups[node][0]);
        foreach (var s in series)
            foreach (var (from, to) in EndsOf(axis, s))
                if (from != to && At(to) <= At(from))
                    return $"'{s.Name}' flows from '{axis.LabelName(from)}' to '{axis.LabelName(to)}', {(At(to) == At(from) ? "in the same column" : "back to an earlier column")}: the groups are the columns, in their order, and a flow goes on to a later one.";
        return null;
    }

    /// <summary>
    /// Why the Flows of a chart, which <see cref="Refusal"/> finds nothing against, cannot be drawn as a Sankey diagram, or null: one comes back to the name it leaves, at once or in a loop.
    /// A chord diagram draws them (ADR-0953).
    /// </summary>
    public static string? ReturnRefusal(ChartAxis axis, IReadOnlyList<ChartSeries> series)
    {
        if (series.Count == 0 || series[0].Kind != SeriesKind.Flow)
            return null;
        var hops = series.SelectMany(s => EndsOf(axis, s).Select((ends, i) => (Series: s, Flow: i, Ends: ends))).ToList();
        foreach (var (s, i, ends) in hops)
            if (ends.From == ends.To)
                return $"Flow {i + 1} of '{s.Name}' runs from '{Of(s)[i].From}' to itself, and a flow between columns goes on to another: a chord diagram draws such flows.";
        return axis.Groups.Count == 0 && LoopIn(axis.Labels.Count, hops.Select(h => h.Ends)) is { } loop
            ? $"The flows run in a loop, {string.Join(" → ", loop.Select(axis.LabelName))}, and so have no first column and no last: a chord diagram draws such flows." : null;
    }

    // The first way round found, its first Node said again at its end.
    private static List<int>? LoopIn(int count, IEnumerable<Ends> hops)
    {
        var after = Enumerable.Range(0, count).Select(_ => new List<int>()).ToArray();
        foreach (var (from, to) in hops)
            after[from].Add(to);
        var done = new HashSet<int>();
        for (var start = 0; start < count; start++)
        {
            if (done.Contains(start))
                continue;
            // The way taken from `start`, each with how many of its flows were followed: no recursion, which a long chain would exhaust.
            var way = new List<(int Node, int Next)> { (start, 0) };
            while (way.Count > 0)
            {
                var (node, next) = way[^1];
                if (next == after[node].Count)
                {
                    done.Add(node);
                    way.RemoveAt(way.Count - 1);
                    continue;
                }
                way[^1] = (node, next + 1);
                var to = after[node][next];
                if (way.FindIndex(w => w.Node == to) is >= 0 and var seen)
                    return [.. way.Skip(seen).Select(w => w.Node), to];
                if (!done.Contains(to))
                    way.Add((to, 0));
            }
        }
        return null;
    }

    // The Nodes of an axis by their names: alone where no other has the same, and with the column otherwise.
    private sealed class NodeNames
    {
        private readonly Dictionary<string, int> _full = new(StringComparer.Ordinal);
        private readonly Dictionary<string, List<int>> _alone = new(StringComparer.Ordinal);

        public NodeNames(ChartAxis axis)
        {
            for (var i = 0; i < axis.Labels.Count; i++)
            {
                _full[axis.LabelName(i)] = i;
                if (_alone.TryGetValue(axis.Labels[i], out var held)) held.Add(i);
                else _alone[axis.Labels[i]] = [i];
            }
        }

        // The Nodes whose name alone this is.
        public List<int> Among(string name) => _alone.TryGetValue(name, out var own) ? own : [];

        // The one Node this names, or null for none and for several.
        public int? Find(string name) => _full.TryGetValue(name, out var full) ? full : Among(name) is [var only] ? only : null;
    }

    /// <summary>The Nodes each flow of a series runs between.</summary>
    private static List<Ends> EndsOf(ChartAxis axis, ChartSeries s)
    {
        var nodes = new NodeNames(axis);
        int At(string name) => nodes.Find(name) ?? throw new InvalidOperationException($"The axis has no Node '{name}'.");
        return Of(s).Select(f => new Ends(At(f.From), At(f.To))).ToList();
    }

    /// <summary>The columns the axis' groups name, in their order; none where it has no groups.</summary>
    public static List<string> ColumnNames(ChartAxis axis) => axis.Groups.Select(g => g[0]).Distinct(StringComparer.Ordinal).ToList();

    /// <summary>What a chart's Flows are; null for a chart that has none.</summary>
    public static FlowDrawing? Whole(FlowDrawing? drawing, IReadOnlyList<ChartSeries> series) => series.All(s => s.Kind != SeriesKind.Flow) ? null : drawing ?? new FlowDrawing();

    /// <summary>Whether a flow is drawn: it has a value, and that is more than nothing.</summary>
    public static bool IsFlowing(ChartFlow flow) => flow.Value is { } value && value.ToDouble() > 0;

    // Whether nothing says how large a flow is that way: it has no value, or one below zero.
    private static bool IsLacking(FlowAt f) => f.Flow.Value is not { } value || value.ToDouble() < 0;

    /// <summary>The graph of a chart's Flows, which it has been found not to refuse.</summary>
    public static Graph GraphOf(ChartAxis axis, IReadOnlyList<ChartSeries> series, FlowShape drawnAs)
    {
        var flows = series.SelectMany(s => EndsOf(axis, s).Select((ends, point) => new FlowAt(s, point, Of(s)[point], ends.From, ends.To))).ToList();
        var into = Enumerable.Range(0, axis.Labels.Count).Select(_ => new List<FlowAt>()).ToArray();
        var outOf = into.Select(_ => new List<FlowAt>()).ToArray();
        foreach (var f in flows)
        {
            into[f.To].Add(f);
            outOf[f.From].Add(f);
        }
        var named = ColumnNames(axis);
        var isChord = drawnAs == FlowShape.Chord;
        var columns = isChord ? new int[into.Length] : named.Count > 0 ? axis.Groups.Select(g => named.IndexOf(g[0])).ToArray() : StepsTo(into, outOf);
        var nodes = Enumerable.Range(0, axis.Labels.Count).Where(n => into[n].Count + outOf[n].Count > 0).Select(n => new Node(n, columns[n], SideOf(into[n]), SideOf(outOf[n]))).ToList();
        return new(flows, nodes, isChord ? 0 : named.Count > 0 ? named.Count : nodes.Select(n => n.Column + 1).DefaultIfEmpty(0).Max(), drawnAs);
    }

    // How many steps lead to each Node by the longest way: a Node is reached once every one that flows into it is.
    private static int[] StepsTo(List<FlowAt>[] into, List<FlowAt>[] outOf)
    {
        var steps = new int[into.Length];
        var waits = into.Select(i => i.Count).ToArray();
        var ready = Enumerable.Range(0, waits.Length).Where(n => waits[n] == 0).ToList();
        for (var i = 0; i < ready.Count; i++)
        {
            foreach (var f in outOf[ready[i]])
            {
                steps[f.To] = Math.Max(steps[f.To], steps[ready[i]] + 1);
                if (--waits[f.To] == 0)
                    ready.Add(f.To);
            }
        }
        return steps;
    }

    private static FlowSide SideOf(List<FlowAt> flows)
    {
        var lacking = flows.Count(IsLacking);
        return new(lacking > 0 || flows.Count == 0 ? null : Bars.ExactSum(flows.Select(f => f.Flow.Value).OfType<ChartValue>()), flows.Count, lacking);
    }

    /// <summary>What a Node comes to: the one side it has, or both where they are alike; null where they differ, and where one has no total.</summary>
    public static ChartValue? TotalOf(Node node) =>
        node.ComesIn.Count == 0 ? node.GoesOut.Total : node.GoesOut.Count == 0 ? node.ComesIn.Total : IsUneven(node) || node.GoesOut.Total is null ? null : node.ComesIn.Total;

    // Whether what comes into a Node and what goes out of it are both known and differ.
    private static bool IsUneven(Node node) => node.ComesIn.Total is { } comes && node.GoesOut.Total is { } goes && comes.ToDouble() != goes.ToDouble();

    private static string Counted(int count, string what) => $"{count} {what}{(count == 1 ? "" : "s")}";

    /// <summary>What the Notes say of the Flows before any is laid out: those that cannot be drawn, names none meets, and Nodes whose two sides differ.</summary>
    public static IEnumerable<string> GraphNotes(Graph graph, ChartAxis axis, IReadOnlyList<ChartSeries> visible)
    {
        if (graph.Flows.Count == 0)
        {
            yield return "There are no flows.";
            yield break;
        }
        var ids = visible.Select(s => s.Id).ToHashSet();
        var shown = graph.Flows.Where(f => ids.Contains(f.Series.Id)).ToList();
        var missing = shown.Count(f => f.Flow.Value is null);
        var below = shown.Count(f => f.Flow.Value is { } v && v.ToDouble() < 0);
        var zero = shown.Count(f => f.Flow.Value is { } v && v.ToDouble() == 0);
        // That the two differ is what a chord diagram is about (ADR-0953).
        var uneven = graph.As == FlowShape.Chord ? 0 : graph.Nodes.Count(IsUneven);
        var unmet = axis.Labels.Count - graph.Nodes.Count;
        static string Undrawn(int count, string what, string why) => $"{Counted(count, "flow")} {what} and {(count == 1 ? "is" : "are")} not drawn: {why}.";
        if (missing > 0)
            yield return Undrawn(missing, missing == 1 ? "has no value" : "have no value", $"a name {(missing == 1 ? "it meets" : "they meet")} has no total");
        if (below > 0)
            yield return Undrawn(below, below == 1 ? "is below zero" : "are below zero", $"hand {(below == 1 ? "it" : "them")} in the other way round");
        if (zero > 0)
            yield return $"{Counted(zero, "flow")} {(zero == 1 ? "is zero and has" : "are zero and have")} no width.";
        if (uneven > 0)
            yield return $"What comes in and what goes out differ at {Counted(uneven, "name")}: point at {(uneven == 1 ? "it" : "one")} to read both.";
        if (unmet > 0)
            yield return $"{Counted(unmet, "name")} of the axis {(unmet == 1 ? "meets no flow and is" : "meet no flow and are")} not drawn.";
    }

    /// <summary>
    /// A chart of Flows as the summary says it: how many run between how many names, what enters at the beginning and arrives at each end, or in a chord diagram what goes out of each name
    /// and comes in, and the largest flow.
    /// </summary>
    public static List<string> Said(ChartAxis axis, FlowDrawing drawing, IReadOnlyList<ChartSeries> all, IReadOnlySet<string> visible)
    {
        var graph = GraphOf(axis, all, drawing.As);
        if (graph.Flows.Count == 0)
            return [$"{drawing.Title}: no flows."];
        var columns = ColumnNames(axis);
        var between = $"{drawing.Title}: {Counted(graph.Flows.Count, "flow")} between {Counted(graph.Nodes.Count, "name")}";
        List<string> said = drawing.As == FlowShape.Chord ? [$"{between}.", WaysSaid(axis, graph, all)]
            : [$"{between}, in {Counted(graph.Columns, "column")}{(columns.Count == 0 ? "" : $": {string.Join(", ", columns)}")}.", .. EndsSaid(axis, graph, all)];
        var drawn = graph.Flows.Where(f => visible.Contains(f.Series.Id) && IsFlowing(f.Flow)).ToList();
        if (drawn.Count > 1)
        {
            var largest = drawn.MaxBy(f => f.Flow.Value!.Value.ToDouble())!;
            said.Add($"The largest flow is {WayOf(axis, largest.From, largest.To)}, {largest.Series.Write(largest.Flow.Value!.Value)}.");
        }
        return said;
    }

    private static string SumOf(FlowSide side, IReadOnlyList<ChartSeries> all) => side.Total is { } total ? Parts.WriteWhole(all, total) : "without a total";

    // The largest Nodes, each said its way, and how many more there are.
    private static string LargestSaid(List<Node> nodes, Func<Node, double> size, Func<Node, string> say) =>
        $"{string.Join(", ", nodes.OrderByDescending(size).Take(MostEnds).Select(say))}{(nodes.Count > MostEnds ? $", and {nodes.Count - MostEnds} more" : "")}.";

    // Where the flows begin and where they end, with what enters and what arrives there; an end without a total is named last.
    private static IEnumerable<string> EndsSaid(ChartAxis axis, Graph graph, IReadOnlyList<ChartSeries> all)
    {
        string Ends(string which, List<Node> at, Func<Node, FlowSide> side) =>
            $"{which} {LargestSaid(at, n => side(n).Total is { } total ? total.ToDouble() : -1, n => $"{NameOf(axis, n.Place)} {SumOf(side(n), all)}")}";
        if (graph.Nodes.Where(n => n.ComesIn.Count == 0).ToList() is { Count: > 0 } first)
            yield return Ends("It begins at", first, n => n.GoesOut);
        if (graph.Nodes.Where(n => n.GoesOut.Count == 0).ToList() is { Count: > 0 } last)
            yield return Ends("It ends at", last, n => n.ComesIn);
    }

    // What goes out of each name and what comes in, the longest arc of the ring first (ADR-0953).
    private static string WaysSaid(ChartAxis axis, Graph graph, IReadOnlyList<ChartSeries> all)
    {
        string Way(FlowSide side) => side.Count == 0 ? "nothing" : SumOf(side, all);
        static double Size(FlowSide side) => side.Total is { } total ? total.ToDouble() : 0;
        return LargestSaid([.. graph.Nodes], n => Size(n.ComesIn) + Size(n.GoesOut), n => $"{NameOf(axis, n.Place)} {Way(n.GoesOut)} out and {Way(n.ComesIn)} in");
    }

    /// <summary>A Node as a reader is told of it: by its name, with its column's before it where another column has the same one.</summary>
    public static string NameOf(ChartAxis axis, int node) => axis.Labels.Count(n => n == axis.Labels[node]) == 1 ? axis.Labels[node] : axis.LabelName(node);

    /// <summary>Where a flow runs from and to, as a reader is told: <c>Revenue → Gross profit</c>.</summary>
    public static string WayOf(ChartAxis axis, int from, int to) => $"{NameOf(axis, from)} → {NameOf(axis, to)}";
}
