using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace ExChart.Engine;

/// <summary>
/// What a chart shows, as CSV (ticket 07): the series and range left after the Chart Filters, every
/// point before Thinning (ADR-0254), each value with the digits it was handed in with. Invariant,
/// unformatted, a byte-order mark first so Excel reads it as UTF-8; a missing value is an empty field,
/// never a zero.
/// </summary>
public static partial class ChartCsv
{
    private const string Bom = "﻿";

    /// <summary>
    /// A row per point: Series, the axis' title, Value, Kind (quoted, interpolated, extrapolated, forecast; a
    /// Price Range's columns are "price range", an Interval's bounds "interval", what an Amount is read against "target"; a Change's are change, total and
    /// sum) and Method (the Segment's, or what a forecast is). Its empty Value is only ever a missing one, but in the rows after the points: one
    /// per Event Mark in the range (ADR-0815), its name as the Series, of the Kind "event", which has no value.
    /// </summary>
    /// <param name="definition">The chart.</param>
    /// <param name="metrics">Its size, which decides the points a sampled series shows.</param>
    /// <param name="view">The series and range the user left shown; all of them when null.</param>
    /// <param name="sanitizeFormulas">Whether a field a spreadsheet would read as a formula, one that begins with
    /// <c>=</c>, <c>+</c>, <c>-</c> or <c>@</c>, their full-width forms, a tab, a carriage return or a line feed and is
    /// not a number, is written after a single quote (ADR-0591). Off unless asked: it changes the text the file carries.</param>
    public static string Long(ChartDefinition definition, ChartMetrics metrics, ChartView? view = null, bool sanitizeFormulas = false)
    {
        var sb = new StringBuilder(Bom);
        if (definition.Profiles is not null || definition.Parts is not null || definition.Flows is not null || definition.Nodes is not null)
        {
            foreach (var row in definition.Parts is { } tree ? LongParts(definition, tree, metrics, view) : definition.Flows is { } flows ? LongFlows(definition, flows, metrics, view) : definition.Nodes is { } nodes ? LongNodes(definition, nodes, metrics, view) : LongRows(definition, metrics, view))
                Row(sb, row, sanitizeFormulas);
            return sb.ToString();
        }
        if (definition.Tasks is not null)
        {
            Row(sb, [.. TaskColumns.Select(c => c.Header)], sanitizeFormulas);
            foreach (var row in TaskRows(definition, metrics, view))
                Row(sb, [.. TaskColumns.Select(c => c.Value(row))], sanitizeFormulas);
            return sb.ToString();
        }
        var named = definition.Series.Any(s => s.Kind == SeriesKind.Observation);
        Row(sb, named ? ["Series", "Point", Title(definition.Axis), "Value", "Kind", "Method"] : ["Series", Title(definition.Axis), "Value", "Kind", "Method"], sanitizeFormulas);
        foreach (var (s, points) in Shown(definition, metrics, view ?? ChartView.All))
        {
            // An Observation's bounds follow each of its points, one a row (ADR-0304).
            if (s.Kind == SeriesKind.Observation)
            {
                foreach (var (p, i) in Observed(s, points))
                {
                    Row(sb, [s.Name, p.Name ?? "", X(definition.Axis, p.X), p.Y?.ToInvariantString() ?? "", "observed", ""], sanitizeFormulas);
                    foreach (var (iv, which) in new[] { (s.Interval, s.XInterval is null ? "" : "y "), (s.XInterval, "x ") })
                        if (iv is not null)
                        {
                            Row(sb, [$"{s.Name} {which}lower ({iv.Meaning})", p.Name ?? "", X(definition.Axis, p.X), iv.Bounds[i].Lower?.ToInvariantString() ?? "", "interval", ""], sanitizeFormulas);
                            Row(sb, [$"{s.Name} {which}upper ({iv.Meaning})", p.Name ?? "", X(definition.Axis, p.X), iv.Bounds[i].Upper?.ToInvariantString() ?? "", "interval", ""], sanitizeFormulas);
                        }
                }
                continue;
            }
            if (Extra(s, points) is { Count: > 0 } extra)
            {
                // A Price Range's every row, and an Interval's bounds named by their meaning (ADR-0300, ADR-0303).
                var kind = s.Kind == SeriesKind.PriceRange ? "price range" : s.Kind == SeriesKind.Distribution ? "distribution" : s.Kind == SeriesKind.Span ? "span" : s.Target is not null ? "target" : "interval";
                if (s.Kind is not (SeriesKind.PriceRange or SeriesKind.Distribution or SeriesKind.Span))
                    foreach (var p in points)
                    {
                        var (pk, pm) = KindOf(s, p.X);
                        Row(sb, [s.Name, X(definition.Axis, p.X), p.Y?.ToInvariantString() ?? "", pk, pm], sanitizeFormulas);
                    }
                foreach (var (header, values) in extra)
                    foreach (var (x, v) in values.OrderBy(e => e.Key))
                        Row(sb, [header, X(definition.Axis, x), v, kind, ""], sanitizeFormulas);
                continue;
            }
            foreach (var p in points)
            {
                var (kind, method) = s.Kind == SeriesKind.Change ? (PartName(p.Part), Forecasts.At(s, p.X)?.Meaning ?? "") : KindOf(s, p.X);
                string[] tail = [X(definition.Axis, p.X), p.Y?.ToInvariantString() ?? "", kind, method];
                Row(sb, named ? [s.Name, p.Name ?? "", .. tail] : [s.Name, .. tail], sanitizeFormulas);
            }
        }
        foreach (var mark in ShownEvents(definition, metrics, view ?? ChartView.All))
        {
            string[] tail = [Place(definition.Axis, mark.At), "", "event", mark.Text ?? ""];
            Row(sb, named ? [mark.Name, "", .. tail] : [mark.Name, .. tail], sanitizeFormulas);
        }
        return sb.ToString();
    }

    /// <summary>
    /// A row per position, a column per series — an Interpolated series' column says so, a series with
    /// extrapolated points, or forecast ones (ADR-0812), has a column of its own for them, and a Change has two: its changes, and where
    /// its walk stands after each position; a chart with Event Marks in the range has one of what happened, last (ADR-0815). An empty
    /// cell cannot tell a missing value from a position the series has no point at; the long form can.
    /// </summary>
    /// <param name="definition">The chart.</param>
    /// <param name="metrics">Its size, which decides the points a sampled series shows.</param>
    /// <param name="view">The series and range the user left shown; all of them when null.</param>
    /// <param name="sanitizeFormulas">Whether a field a spreadsheet would read as a formula, one that begins with
    /// <c>=</c>, <c>+</c>, <c>-</c> or <c>@</c>, their full-width forms, a tab, a carriage return or a line feed and is
    /// not a number, is written after a single quote (ADR-0591). Off unless asked: it changes the text the file carries.</param>
    public static string Wide(ChartDefinition definition, ChartMetrics metrics, ChartView? view = null, bool sanitizeFormulas = false)
    {
        var table = WideTable(definition, metrics, view);
        var sb = new StringBuilder(Bom);
        Row(sb, table.Header, sanitizeFormulas);
        foreach (var row in table.Rows)
            Row(sb, row, sanitizeFormulas);
        return sb.ToString();
    }

    /// <summary>
    /// The wide form's header and rows, unquoted: what "View as table" shows (ADR-0275), the same
    /// content as <see cref="Wide"/>.
    /// </summary>
    public static ChartTable WideTable(ChartDefinition definition, ChartMetrics metrics, ChartView? view = null)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentNullException.ThrowIfNull(metrics);
        if (definition.Profiles is { } drawing)
            return RowsTable(definition, drawing, metrics, view);
        if (definition.Parts is { } tree)
            return PartsTable(definition, tree, metrics, view);
        if (definition.Flows is { } flows)
            return new ChartTable(["From", "To", "Series", flows.Title], FlowRows(definition, metrics, view).Select(f => (IReadOnlyList<string>)[f.From, f.To, f.Series, f.Value]).ToList());
        if (definition.Nodes is { } nodes)
            return NodesTable(definition, nodes, metrics, view);
        if (definition.Tasks is not null)
            return TasksTable(definition, metrics, view);
        var shown = Shown(definition, metrics, view ?? ChartView.All);
        var events = ShownEvents(definition, metrics, view ?? ChartView.All);
        // A scatter's points share positions across, so its table is a row per point, never a column
        // per series keyed by position, which would keep one point of each position (ADR-0290).
        if (definition.Series.Any(s => s.Kind == SeriesKind.Observation))
            return Observations(definition, shown, events);
        var columns = new List<(string Header, Dictionary<double, string> Values)>();
        foreach (var (s, points) in shown)
        {
            if (s.Kind is SeriesKind.PriceRange or SeriesKind.Distribution or SeriesKind.Span)
            {
                columns.AddRange(Extra(s, points));
                continue;
            }
            if (s.Kind == SeriesKind.Change)
            {
                columns.AddRange(WalkColumns(s, points));
                continue;
            }
            var main = new Dictionary<double, string>();
            var extra = new Dictionary<double, string>();
            var forecasts = s.Forecasts.Select(f => f.Meaning).Distinct().Select(m => (Meaning: m, Values: new Dictionary<double, string>())).ToList();
            foreach (var p in points)
            {
                var (kind, method) = KindOf(s, p.X);
                (kind == "extrapolated" ? extra : kind == "forecast" ? forecasts.First(f => f.Meaning == method).Values : main)[p.X] = p.Y?.ToInvariantString() ?? "";
            }
            var name = s.Interpolated ? $"{s.Name} (interpolated)" : s.Name;
            columns.Add((name, main));
            if (extra.Count > 0) columns.Add(($"{s.Name} (extrapolated)", extra));
            columns.AddRange(forecasts.Where(f => f.Values.Count > 0).Select(f => ($"{s.Name} ({f.Meaning})", f.Values)));
            columns.AddRange(Extra(s, points));
        }
        var held = columns.SelectMany(c => c.Values.Keys).ToHashSet();
        if (events.Count > 0)
        {
            // One with a time on a chart of days has its day's row, and says its time (ADR-0816).
            var axis = definition.Axis;
            columns.Add(("Events", events.GroupBy(m => axis.StandsAt(m.At))
                .ToDictionary(g => g.Key, g => string.Join("; ", g.Select(m => m.At == g.Key ? EventMarks.Write(m) : $"{Place(axis, m.At)} {EventMarks.Write(m)}")))));
        }
        var rows = columns.SelectMany(c => c.Values.Keys).Distinct().Order()
            .Select(x => (IReadOnlyList<string>)[held.Contains(x) ? X(definition.Axis, x) : Place(definition.Axis, x), .. columns.Select(c => c.Values.GetValueOrDefault(x, ""))]).ToList();
        return new ChartTable([Title(definition.Axis), .. columns.Select(c => c.Header)], rows);
    }

    // A row a row, with a value on each column (ADR-0949), and what colours it in columns after them: files carry every value (ADR-0320).
    private static ChartTable RowsTable(ChartDefinition d, ProfileDrawing drawing, ChartMetrics metrics, ChartView? view)
    {
        var visible = ChartScene.Frame(d, metrics, view ?? ChartView.All).Visible;
        var colours = visible.Select(s => s.ColourBy?.Title).OfType<string>().Distinct().ToList();
        // A name of a column of names, or every digit.
        static string Held(ProfileColumn column, ChartValue? v) => v is not { } own ? "" : column.Names is null ? own.ToInvariantString() : Profiles.Write(column, own);
        return new ChartTable(["Series", "Row", .. d.Axis.Labels.Select((_, i) => d.Axis.LabelName(i)), .. colours],
            visible.SelectMany(s => Profiles.Of(s).Select((p, i) => (IReadOnlyList<string>)[s.Name, PointLabelling.RowName(s, s.Points[i]), .. p.Values.Select((v, c) => Held(drawing.Columns[c], v)),
                .. colours.Select(title => s.ColourBy is { } c && c.Title == title ? c.Values[i]?.ToInvariantString() ?? "" : "")])).ToList());
    }

    // A flow a row, with the names it runs between, its series and its value (ADR-0951).
    private static IEnumerable<(string From, string To, string Series, string Value)> FlowRows(ChartDefinition d, ChartMetrics metrics, ChartView? view) =>
        ChartScene.Frame(d, metrics, view ?? ChartView.All).Visible.SelectMany(s => Flows.Of(s).Select(f => (f.From, f.To, s.Name, f.Value?.ToInvariantString() ?? "")));

    // The same with what the value is beside it: a missing one is an empty Value.
    private static IEnumerable<IReadOnlyList<string>> LongFlows(ChartDefinition d, FlowDrawing drawing, ChartMetrics metrics, ChartView? view) =>
        FlowRows(d, metrics, view).Select(f => (IReadOnlyList<string>)[f.From, f.To, f.Series, drawing.Title, f.Value, "flow"]).Prepend(["From", "To", "Series", "Quantity", "Value", "Kind"]);

    // A Node a row: its name, or its name and its Row Key where another has that name; in a tree who is above it, and what the Edge from there says; its second line, its
    // series and its value. In a network the Edges between them follow, each from a name to another with what it says as its second line (ADR-0954).
    private readonly record struct NodeRow(string Name, string To, string Edge, string Detail, string Series, string Value, bool IsEdge);

    private static List<NodeRow> NodeRows(ChartDefinition d, NodeDrawing drawing, ChartMetrics metrics, ChartView? view)
    {
        var shown = ChartScene.Frame(d, metrics, view ?? ChartView.All).Visible.Select(s => s.Id).ToHashSet();
        var graph = Nodes.GraphOf(d.Series, drawing);
        var names = graph.Nodes.CountBy(n => n.Node.Name).ToDictionary(StringComparer.Ordinal);
        string Called(int i) => graph.Nodes[i].Node is var node && (names[node.Name] == 1 || node.Row is null) ? node.Name : $"{node.Name} ({Convert.ToString(node.Row, CultureInfo.InvariantCulture)})";
        bool IsShown(int i) => shown.Contains(graph.Nodes[i].Series.Id);
        var isTree = drawing.As == NodeShape.Tree;
        var above = isTree ? Nodes.TreeOf(graph).Above : null;
        var rows = new List<NodeRow>();
        for (var i = 0; i < graph.Nodes.Count; i++)
        {
            if (!IsShown(i))
                continue;
            var (s, _, node) = graph.Nodes[i];
            var own = above?[i] is { } edge ? graph.Edges[edge] : (Nodes.EdgeAt?)null;
            rows.Add(new(Called(i), own is { } from ? Called(from.From) : "", own?.Text ?? "", Nodes.HasDetail(node) ? node.Detail! : "", s.Name, node.Value?.ToInvariantString() ?? "", false));
        }
        if (!isTree)
            rows.AddRange(graph.Edges.Where(e => IsShown(e.From) && IsShown(e.To)).Select(e => new NodeRow(Called(e.From), Called(e.To), "", e.Text ?? "", "", "", true)));
        return rows;
    }

    private static string JoinedTitle(NodeDrawing drawing) => drawing.As == NodeShape.Tree ? "Under" : drawing.Directed ? "To" : "Joined to";

    // A column nothing is in is left out.
    private static ChartTable NodesTable(ChartDefinition d, NodeDrawing drawing, ChartMetrics metrics, ChartView? view)
    {
        var rows = NodeRows(d, drawing, metrics, view);
        List<(string Header, Func<NodeRow, string> Value)> columns = [("Name", r => r.Name), (JoinedTitle(drawing), r => r.To)];
        if (rows.Exists(r => r.Edge.Length > 0)) columns.Add(("Edge", r => r.Edge));
        if (rows.Exists(r => r.Detail.Length > 0)) columns.Add(("Detail", r => r.Detail));
        columns.Add(("Series", r => r.Series));
        if (Nodes.HasValues(d.Series)) columns.Add((drawing.Title, r => r.Value));
        return new ChartTable(columns.Select(c => c.Header).ToList(), rows.Select(r => (IReadOnlyList<string>)columns.Select(c => c.Value(r)).ToList()).ToList());
    }

    // The same with what each row is, and what its value is beside it: an empty Value beside a Quantity is a missing one.
    private static IEnumerable<IReadOnlyList<string>> LongNodes(ChartDefinition d, NodeDrawing drawing, ChartMetrics metrics, ChartView? view)
    {
        var quantity = Nodes.HasValues(d.Series) ? drawing.Title : "";
        return NodeRows(d, drawing, metrics, view).Select(r => (IReadOnlyList<string>)[r.Name, r.To, r.Edge, r.Detail, r.Series, r.IsEdge ? "" : quantity, r.Value, r.IsEdge ? "edge" : "node"])
            .Prepend(["Name", JoinedTitle(drawing), "Edge", "Detail", "Series", "Quantity", "Value", "Kind"]);
    }

    // A task a row (ADR-0962), those in the range shown whole: the heading and the row it stands in, from when to when and how long, how far it is done, what is written in it, what
    // it waits for, its series, and whether it is a task, one without an end yet or a milestone. What happened follows, an Event Mark a row.
    private sealed record TaskFileRow(string Name, string From, string Kind)
    {
        public string Group { get; init; } = "";
        public string To { get; init; } = "";
        public string Length { get; init; } = "";
        public string Done { get; init; } = "";
        public string Label { get; init; } = "";
        public string Waits { get; init; } = "";
        public string Series { get; init; } = "";
    }

    private static readonly (string Header, Func<TaskFileRow, string> Value)[] TaskColumns =
    [
        ("Group", r => r.Group), ("Task", r => r.Name), ("From", r => r.From), ("To", r => r.To), ("Length", r => r.Length), ("Done", r => r.Done), ("Label", r => r.Label),
        ("Waits for", r => r.Waits), ("Series", r => r.Series), ("Kind", r => r.Kind),
    ];

    private static List<TaskFileRow> TaskRows(ChartDefinition d, ChartMetrics metrics, ChartView? view)
    {
        var (_, visible, from, to, _, _, _, _) = ChartScene.Frame(d, metrics, view ?? ChartView.All);
        var plan = Tasks.PlanOf(d);
        var rows = new List<TaskFileRow>();
        for (var i = 0; i < plan.Tasks.Count; i++)
        {
            var (series, _, task) = plan.Tasks[i];
            if (!visible.Contains(series, ReferenceEqualityComparer.Instance) || !Tasks.IsWithin(d.Axis, task, from, to))
                continue;
            rows.Add(new(task.Name, X(d.Axis, task.From), task.Milestone ? "milestone" : task.To is null ? "no end yet" : "task")
            {
                Group = task.Group ?? "",
                To = task.Milestone || task.To is not { } end ? "" : X(d.Axis, end),
                Length = Tasks.LengthSaid(d.Axis, task) ?? "",
                Done = task.Done?.ToString(CultureInfo.InvariantCulture) ?? "",
                Label = task.Label ?? "",
                Waits = string.Join("; ", plan.Links.Where(l => l.To == i).Select(l => plan.Tasks[l.From].Task.Name)),
                Series = series.Name,
            });
        }
        rows.AddRange(ShownEvents(d, metrics, view ?? ChartView.All).Select(mark => new TaskFileRow(EventMarks.Write(mark), Place(d.Axis, mark.At), "event")));
        return rows;
    }

    // A column nothing is in is left out, and so is the kind where every row is a task that has ended.
    private static ChartTable TasksTable(ChartDefinition d, ChartMetrics metrics, ChartView? view)
    {
        var rows = TaskRows(d, metrics, view);
        var columns = TaskColumns.Where(c => c.Header is "Task" or "From" or "To" or "Series" || rows.Exists(r => c.Value(r) is not ("" or "task"))).ToList();
        return new ChartTable(columns.Select(c => c.Header).ToList(), rows.Select(r => (IReadOnlyList<string>)columns.Select(c => c.Value(r)).ToList()).ToList());
    }

    // The names of a part at every level, an empty one where it ends early (ADR-0950).
    private static IEnumerable<string> NamesAt(ChartDefinition d, ChartSeries s, ChartPart part) =>
        part.Path.Prepend(s.Name).Concat(Enumerable.Repeat("", d.Axis.Labels.Count - part.Path.Count - 1));

    // A part a row, with its names, its value and what colours it (ADR-0950).
    private static ChartTable PartsTable(ChartDefinition d, PartDrawing drawing, ChartMetrics metrics, ChartView? view)
    {
        var visible = ChartScene.Frame(d, metrics, view ?? ChartView.All).Visible;
        var colours = visible.Select(s => s.ColourBy?.Title).OfType<string>().Distinct().ToList();
        return new ChartTable([.. Parts.Levels(d.Axis), drawing.Title, .. colours],
            visible.SelectMany(s => Parts.Of(s).Select((p, i) => (IReadOnlyList<string>)[.. NamesAt(d, s, p), p.Value?.ToInvariantString() ?? "",
                .. colours.Select(title => s.ColourBy is { } c && c.Title == title ? c.Values[i]?.ToInvariantString() ?? "" : "")])).ToList());
    }

    // The same a value a row: a missing one is an empty Value.
    private static IEnumerable<IReadOnlyList<string>> LongParts(ChartDefinition d, PartDrawing drawing, ChartMetrics metrics, ChartView? view)
    {
        yield return [.. Parts.Levels(d.Axis), "Quantity", "Value", "Kind"];
        foreach (var s in ChartScene.Frame(d, metrics, view ?? ChartView.All).Visible)
            for (var i = 0; i < Parts.Of(s).Count; i++)
            {
                var part = Parts.Of(s)[i];
                var names = NamesAt(d, s, part).ToList();
                yield return [.. names, drawing.Title, part.Value?.ToInvariantString() ?? "", "part"];
                if (s.ColourBy is { } c && c.Values[i] is { } colour)
                    yield return [.. names, c.Title, colour.ToInvariantString(), "colour"];
            }
    }

    // The same a value a row: a missing one is an empty Value.
    private static IEnumerable<IReadOnlyList<string>> LongRows(ChartDefinition d, ChartMetrics metrics, ChartView? view)
    {
        var table = RowsTable(d, d.Profiles!, metrics, view);
        var count = d.Axis.Labels.Count;
        return table.Rows.SelectMany(row => row.Skip(2).Select((value, i) => (value, i)).Where(c => c.i < count || c.value.Length > 0)
            .Select(c => (IReadOnlyList<string>)[row[0], row[1], table.Header[c.i + 2], c.value, c.i < count ? "profile" : "colour"])).Prepend(["Series", "Row", Title(d.Axis), "Value", "Kind"]);
    }

    private static List<(ChartSeries Series, IReadOnlyList<ChartPoint> Points)> Shown(ChartDefinition d, ChartMetrics metrics, ChartView view)
    {
        var (axis, visible, from, to, _, _, devicePixels, _) = ChartScene.Frame(d, metrics, view);
        return visible.Select(s => (s, (IReadOnlyList<ChartPoint>)(s.Sampler is { } f
            ? SeriesDrawing.Sample(f, s.Segments, from, to, devicePixels, ChartScene.QuotesOf(s, visible), axis.EffectiveScale == AxisScale.Logarithmic)
            // A sum is written as what it comes to (ADR-0751).
            : s.Kind == SeriesKind.Change ? Walks.Of(s).Where(step => step.X >= from && step.X <= to).Select(step => new ChartPoint(step.X, step.Value) { Part = step.Part }).ToList()
            : s.Points.Where(p => p.X >= from && p.X <= to).ToList()))).ToList();
    }

    // A walk's changes, and where it stands after each position (ADR-0751), and the same again for each thing its forecasts are (ADR-0812).
    private static IEnumerable<(string Header, Dictionary<double, string> Values)> WalkColumns(ChartSeries s, IReadOnlyList<ChartPoint> points)
    {
        var xs = points.Select(p => p.X).ToHashSet();
        var steps = Walks.Of(s).Where(step => xs.Contains(step.X)).ToList();
        foreach (var meaning in s.Forecasts.Select(f => f.Meaning).Distinct().Prepend(null))
        {
            var changes = steps.Where(step => step.Part == WalkPart.Change && Forecasts.At(s, step.X)?.Meaning == meaning).ToList();
            var stands = steps.Where(step => Forecasts.StandAt(s, step.X)?.Meaning == meaning).ToList();
            if (changes.Count + stands.Count == 0 && meaning is not null)
                continue;
            var says = meaning is null ? "" : $" ({meaning})";
            yield return ($"{s.Name} change{says}", changes.ToDictionary(step => step.X, step => step.Value?.ToInvariantString() ?? ""));
            yield return (s.Name + says, stands.ToDictionary(step => step.X, step => step.Stands?.ToInvariantString() ?? ""));
        }
    }

    private static string PartName(WalkPart part) => part switch { WalkPart.Total => "total", WalkPart.Sum => "sum", _ => "change" };

    // The Event Marks in the range shown, in the order of their positions; one about a series is hidden with it (ADR-0815).
    private static List<EventMark> ShownEvents(ChartDefinition d, ChartMetrics metrics, ChartView view)
    {
        var (_, visible, from, to, _, _, _, _) = ChartScene.Frame(d, metrics, view);
        return visible.Count == 0 ? []
            : d.EventMarks.Where(m => d.Axis.StandsAt(m.At) >= from && d.Axis.StandsAt(m.At) <= to && (m.Series is null || visible.Any(s => s.Id == m.Series))).OrderBy(m => m.At).ToList();
    }

    // A scatter's table, a row per point, with a lower and an upper column for each quantity that has
    // an interval: named by its meaning when every series means the same, else with the meaning in a
    // column of its own (ADR-0304).
    private static ChartTable Observations(ChartDefinition d, List<(ChartSeries Series, IReadOnlyList<ChartPoint> Points)> shown, List<EventMark> events)
    {
        var header = new List<string> { "Series", "Point", Title(d.Axis), "Value" };
        var quantities = new List<(Func<ChartSeries, SeriesInterval?> Of, bool Plain)>();
        foreach (var (of, name) in new (Func<ChartSeries, SeriesInterval?>, string)[] { (s => s.Interval, "Value"), (s => s.XInterval, Title(d.Axis)) })
        {
            var meanings = shown.Where(t => t.Series.Kind == SeriesKind.Observation).Select(t => of(t.Series)?.Meaning).Where(m => m is not null).Distinct().ToList();
            if (meanings.Count == 0) continue;
            var plain = meanings.Count > 1 || shown.Any(t => t.Series.Kind == SeriesKind.Observation && of(t.Series) is null);
            header.AddRange(plain ? [$"{name} lower", $"{name} upper", $"{name} interval"] : [$"{name} lower ({meanings[0]})", $"{name} upper ({meanings[0]})"]);
            quantities.Add((of, plain));
        }
        // A colour or a size read from a column is a column of the file: files carry every value (ADR-0320).
        var scales = shown.Where(t => t.Series.Kind == SeriesKind.Observation)
            .SelectMany(t => new[] { t.Series.ColourBy?.Title, t.Series.SizeBy?.Title }).OfType<string>().Distinct().ToList();
        header.AddRange(scales);
        // So is a column the tooltip says (ADR-0321).
        var details = shown.Where(t => t.Series.Kind == SeriesKind.Observation)
            .SelectMany(t => t.Series.Details.Select(d => d.Title)).Where(t => !scales.Contains(t)).Distinct().ToList();
        header.AddRange(details);
        var rows = new List<IReadOnlyList<string>>();
        foreach (var (s, points) in shown)
            foreach (var (p, i) in Observed(s, points))
            {
                var row = new List<string> { s.Name, p.Name ?? "", X(d.Axis, p.X), p.Y?.ToInvariantString() ?? "" };
                foreach (var (of, plain) in quantities)
                {
                    var iv = s.Kind == SeriesKind.Observation ? of(s) : null;
                    row.Add(iv?.Bounds[i].Lower?.ToInvariantString() ?? "");
                    row.Add(iv?.Bounds[i].Upper?.ToInvariantString() ?? "");
                    if (plain) row.Add(iv?.Meaning ?? "");
                }
                foreach (var title in scales)
                {
                    var values = s.ColourBy?.Title == title ? s.ColourBy.Values : s.SizeBy?.Title == title ? s.SizeBy.Values : null;
                    row.Add(values?[i]?.ToInvariantString() ?? "");
                }
                foreach (var title in details)
                    row.Add(s.Details.FirstOrDefault(d => d.Title == title)?.Values[i] ?? "");
                rows.Add(row);
            }
        // A node series lists its edges after its nodes (ADR-0321).
        foreach (var (s, _) in shown.Where(t => t.Series.Edges.Count > 0))
            foreach (var e in s.Edges)
            {
                var row = new List<string> { s.Name, $"edge {Convert.ToString(e.From, CultureInfo.InvariantCulture)} → {Convert.ToString(e.To, CultureInfo.InvariantCulture)}" };
                while (row.Count < header.Count) row.Add("");
                rows.Add(row);
            }
        // What happened comes last, each named where a point is (ADR-0815).
        foreach (var mark in events)
        {
            var row = new List<string> { "Events", EventMarks.Write(mark), Place(d.Axis, mark.At) };
            while (row.Count < header.Count) row.Add("");
            rows.Add(row);
        }
        return new ChartTable(header, rows);
    }

    // The points shown with their rows: an Observation's every point in range, a sampled series' samples.
    private static IEnumerable<(ChartPoint Point, int Row)> Observed(ChartSeries s, IReadOnlyList<ChartPoint> shown)
    {
        if (s.Kind != SeriesKind.Observation || s.Sampler is not null)
        {
            for (var i = 0; i < shown.Count; i++) yield return (shown[i], -1);
            yield break;
        }
        var kept = shown.ToHashSet();
        for (var i = 0; i < s.Points.Count; i++)
            if (kept.Contains(s.Points[i])) yield return (s.Points[i], i);
    }

    // The columns a series carries beyond its points: a Price Range's open, high, low, close and
    // volume, a Distribution's figures, a Span's two ends, and an Interval's lower and upper bounds, each named by its meaning.
    private static List<(string Header, Dictionary<double, string> Values)> Extra(ChartSeries s, IReadOnlyList<ChartPoint> points)
    {
        var xs = points.Select(p => p.X).ToHashSet();
        string V(ChartValue? v) => v?.ToInvariantString() ?? "";
        List<(string, Dictionary<double, string>)> Of(params (string Name, Func<double, string> Value)[] cols) =>
            cols.Select(c => ($"{s.Name} {c.Name}", xs.ToDictionary(x => x, c.Value))).ToList();
        if (s.Kind == SeriesKind.PriceRange)
        {
            var bars = s.Bars.Where(b => xs.Contains(b.X)).ToDictionary(b => b.X);
            var cols = new List<(string, Func<double, string>)>();
            if (PriceRanges.HasOpen(s)) cols.Add(("open", x => V(bars[x].Open)));
            cols.AddRange([("high", x => V(bars[x].High)), ("low", x => V(bars[x].Low)), ("close", x => V(bars[x].Close))]);
            if (s.Bars.Any(b => b.Volume is not null)) cols.Add(("volume", x => V(bars[x].Volume)));
            return Of([.. cols]);
        }
        if (s.Spans is { } held)
        {
            var spans = held.Where(b => xs.Contains(b.X)).ToDictionary(b => b.X);
            var ends = s.Ends ?? new SpanEnds("from", "to");
            return Of([(ends.From, x => V(spans[x].From)), (ends.To, x => V(spans[x].To))]);
        }
        if (s.Target is { } target)
        {
            var against = target.Values.ToDictionary(t => t.X, t => t.Value);
            return Of([(target.Name, x => V(against.GetValueOrDefault(x)))]);
        }
        if (s.Distribution is { } distribution)
        {
            var boxes = distribution.Boxes.Where(b => xs.Contains(b.X)).ToDictionary(b => b.X);
            // The values beyond the whiskers are too many for a table: how far they reach, and how many they are (ADR-0907).
            string Lowest(DistributionBox b) => V(b.Low is { } low ? b.Beyond.Prepend(low).MinBy(v => v.ToDouble()) : null);
            string Highest(DistributionBox b) => V(b.High is { } high ? b.Beyond.Prepend(high).MaxBy(v => v.ToDouble()) : null);
            var beyond = boxes.Values.Any(b => b.Beyond.Count > 0);
            var cols = new List<(string, Func<double, string>)>();
            if (beyond) cols.Add(("lowest", x => Lowest(boxes[x])));
            cols.AddRange([("lower whisker", x => V(boxes[x].Low)), ("lower quartile", x => V(boxes[x].LowerQuartile)), ("median", x => V(boxes[x].Median)),
                ("upper quartile", x => V(boxes[x].UpperQuartile)), ("upper whisker", x => V(boxes[x].High))]);
            if (beyond)
                cols.AddRange([("highest", x => Highest(boxes[x])), ("values beyond the whiskers", x => boxes[x].Whole ? boxes[x].Beyond.Count.ToString(CultureInfo.InvariantCulture) : "")]);
            if (boxes.Values.Any(b => b.Mean is not null)) cols.Add(("mean", x => V(boxes[x].Mean)));
            if (boxes.Values.Any(b => b.Count is not null)) cols.Add(("values", x => boxes[x].Count?.ToString(CultureInfo.InvariantCulture) ?? ""));
            return Of([.. cols]);
        }
        if (s.Interval is { } iv)
        {
            var bounds = iv.Bounds.Where(b => xs.Contains(b.X)).ToDictionary(b => b.X);
            return Of(($"lower ({iv.Meaning})", x => bounds.TryGetValue(x, out var b) ? V(b.Lower) : ""),
                ($"upper ({iv.Meaning})", x => bounds.TryGetValue(x, out var b) ? V(b.Upper) : ""));
        }
        return [];
    }

    private static (string Kind, string Method) KindOf(ChartSeries s, double x)
    {
        var g = s.Segments.FirstOrDefault(g => g.From <= x && x < g.To) ?? s.Segments.LastOrDefault(g => g.To == x);
        if (s.Kind == SeriesKind.Observation) return ("observed", "");
        if (Forecasts.At(s, x) is { } part) return ("forecast", part.Meaning);
        if (g?.Extrapolated == true) return ("extrapolated", g.Method);
        return (s.Interpolated ? "interpolated" : "quoted", g?.Method ?? "");
    }

    internal static string Title(ChartAxis axis) => axis.Title.Length > 0 ? axis.Title : axis.Values == AxisValues.Dates ? "Date" : "X";

    // A series' position as the files write it: one in bins by its bin's edges, as the chart says it (ADR-0903).
    private static string X(ChartAxis axis, double x) => axis.BinWidth is { } width
        ? string.Create(CultureInfo.InvariantCulture, $"{Bins.Edges(x, width).From:R} – {Bins.Edges(x, width).To:R}") : Place(axis, x);

    // A place on the axis as the files write it.
    private static string Place(ChartAxis axis, double x) => axis.Values switch
    {
        // With its time where it has one (ADR-0816).
        AxisValues.Dates => Moments.Text(x, Moments.Finer(axis.Clock, Moments.ClockOf(x))),
        AxisValues.Labels => axis.LabelName((int)x),
        _ => x.ToString("R", CultureInfo.InvariantCulture),
    };

    private static void Row(StringBuilder sb, IEnumerable<string> fields, bool sanitizeFormulas)
    {
        sb.AppendJoin(',', fields.Select(f => Field(sanitizeFormulas ? FormulaSafe(f) : f)));
        sb.Append("\r\n");
    }

    // What a spreadsheet reads as the start of a formula, as AG Grid's sanitizeFormulas and OWASP list it; a number is
    // a value whatever its sign, as the file writes it (ADR-0591).
    private static string FormulaSafe(string f) =>
        f.Length > 0 && "=+-@\uFF1D\uFF0B\uFF0D\uFF20\t\r\n".Contains(f[0]) && !PlainNumber().IsMatch(f) ? "'" + f : f;

    [GeneratedRegex(@"^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$", RegexOptions.CultureInvariant)]
    private static partial Regex PlainNumber();

    private static string Field(string f) =>
        f.AsSpan().IndexOfAny(",\"\r\n") >= 0 ? "\"" + f.Replace("\"", "\"\"") + "\"" : f;
}

/// <summary>A table of what the chart shows: a header and rows of invariant text.</summary>
/// <param name="Header">The column headers: the axis' title, then a column per series.</param>
/// <param name="Rows">A row per position.</param>
public sealed record ChartTable(IReadOnlyList<string> Header, IReadOnlyList<IReadOnlyList<string>> Rows);
