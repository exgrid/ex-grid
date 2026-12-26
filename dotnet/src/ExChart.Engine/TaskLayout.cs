using System.Globalization;

namespace ExChart.Engine;

/// <summary>Tasks laid out in rows down the page over an axis across (ADR-0962): their bars and diamonds, the names and the headings beside them, the labels, and what waits for what.</summary>
internal static class TaskLayout
{
    // How far a row's name stands in from its heading, in lines of text.
    private const double Inset = 0.75;

    // The least a line of tasks is high, in pixels of the device: two on one would be a row nobody has.
    private const double LeastLine = 2;

    // How far from a task its link turns, in lines of text.
    private const double TurnAt = 0.5;

    /// <summary>What tasks are laid out from.</summary>
    /// <param name="Axis">The axis across.</param>
    /// <param name="Plan">The tasks in their rows.</param>
    /// <param name="Visible">The series shown.</param>
    /// <param name="Box">The plot, what stands beside it left of it.</param>
    /// <param name="Beside">Where what stands beside the plot begins, and how wide it may be.</param>
    /// <param name="From">The first position shown.</param>
    /// <param name="To">The last.</param>
    /// <param name="At">Where a position stands across.</param>
    /// <param name="Grid">Where the axis' ticks run up through the rows.</param>
    /// <param name="Metrics">The chart's metrics.</param>
    public sealed record Room(ChartAxis Axis, Tasks.Plan Plan, IReadOnlyList<ChartSeries> Visible, Box Box, (double X, double Width) Beside, double From, double To, Func<double, double> At,
        EquatableList<double> Grid, ChartMetrics Metrics);

    // A heading, or a row with the lines its tasks take: what stands down the page, and how many lines of it.
    private sealed record Slot(string? Heading, string Name, List<List<int>> Lines, int First, int Count, List<int> Tasks);

    // A task drawn, before what is written about it.
    private sealed record Drawn(PlacedTask Task, string? Label);

    private static string Grouped(int n) => n.ToString("N0", CultureInfo.InvariantCulture);

    private static double OnPixel(double y, double dpr) => Math.Floor(y * dpr + 0.5) / dpr;

    /// <summary>The names beside the plot, whole, each with how far it stands in: what the column beside it is as wide as.</summary>
    public static List<(string Name, double Indent)> NamesBeside(Tasks.Plan plan, double lineHeight)
    {
        var names = new List<(string Name, double Indent)>();
        for (var i = 0; i < plan.Rows.Count; i++)
        {
            var (group, name, _) = plan.Rows[i];
            if (group is not null && (i == 0 || plan.Rows[i - 1].Group != group)) names.Add((group, 0));
            names.Add((name, group is null ? 0 : Inset * lineHeight));
        }
        return names;
    }

    /// <summary>The tasks of a chart in their places, with what the Notes say of them.</summary>
    public static (PlacedTasks Tasks, List<string> Notes) Place(Room room)
    {
        var (axis, plan, visible, box, beside, from, to, _, grid, m) = room;
        var slots = SlotsOf(axis, plan, visible);
        var total = slots.Sum(s => s.Count);
        var line = box.Height / Math.Max(1, total);
        var notes = Tasks.Notes(plan, visible).ToList();
        if (total == 0 || line * m.DevicePixelRatio < LeastLine)
        {
            if (total > 0) notes.Add($"The {Grouped(plan.Rows.Count)} rows do not fit; hide some or make the chart taller.");
            return (new PlacedTasks(box, EquatableList<TaskName>.Empty, EquatableList<double>.Empty, grid, EquatableList<PlacedTask>.Empty, EquatableList<PlacedTaskGroup>.Empty,
                EquatableList<PlacedTaskLink>.Empty), notes);
        }
        var (tasks, groups, links, asked) = PlaceTasks(room, slots, line);
        if (visible.Any(s => Tasks.Of(s).Count > 0) && tasks.Count == 0)
            notes.Add($"No task runs between {axis.WritePoint(from)} and {axis.WritePoint(to)}.");
        if (tasks.Any(t => t.DoneTo is not null))
            notes.Add("The full part of a bar is the share of it that is done.");
        double MiddleOf(Slot s) => box.Y + (s.First + s.Count / 2d) * line;
        var indents = NamesBeside(plan, m.LineHeight);
        var written = TickLayout.Fit(slots.Select((s, i) => ((double)i, TickLayout.Cut(s.Name, beside.Width - indents[i].Indent, m.EffectiveTextWidth))).ToList(), 0, i => MiddleOf(slots[(int)i]),
            _ => m.LineHeight, m.LineHeight, 0);
        if (written.Labelled < slots.Count)
            notes.Add($"{Grouped(slots.Count - written.Labelled)} of {Grouped(slots.Count)} names do not fit beside the plot; the tooltip says each.");
        var unwritten = asked - tasks.Count(t => t.Text is not null);
        if (unwritten > 0)
            notes.Add($"{Grouped(unwritten)} of {Grouped(asked)} labels have no room; the tooltip says each.");
        return (new PlacedTasks(box, slots.Select((s, i) => new TaskName(written.Ticks[i].Label, beside.X + indents[i].Indent, MiddleOf(s), s.Heading is not null)).ToEquatableList(),
            slots.Skip(1).Select(s => OnPixel(box.Y + s.First * line, m.DevicePixelRatio)).ToEquatableList(), grid, tasks.ToEquatableList(), groups.ToEquatableList(), links.ToEquatableList()), notes);
    }

    // The rows from the top, a heading over the first of its own. A row of which nothing is shown keeps a line, so that hiding a series takes none away.
    private static List<Slot> SlotsOf(ChartAxis axis, Tasks.Plan plan, IReadOnlyList<ChartSeries> visible)
    {
        var shown = new HashSet<ChartSeries>(visible, ReferenceEqualityComparer.Instance);
        bool IsShown(int i) => shown.Contains(plan.Tasks[i].Series);
        var slots = new List<Slot>();
        var first = 0;
        void Add(string? heading, string name, List<List<int>> lines, List<int> tasks)
        {
            var count = Math.Max(1, lines.Count);
            slots.Add(new Slot(heading, name, lines, first, count, tasks));
            first += count;
        }
        for (var i = 0; i < plan.Rows.Count; i++)
        {
            var (group, name, tasks) = plan.Rows[i];
            if (group is not null && (i == 0 || plan.Rows[i - 1].Group != group))
                Add(group, group, [], plan.Rows.Where(r => r.Group == group).SelectMany(r => r.Tasks).Where(IsShown).ToList());
            var own = tasks.Where(IsShown).ToList();
            Add(null, name, Tasks.LinesOf(axis, plan, own), own);
        }
        return slots;
    }

    // The tasks, the brackets and the links in what is shown, and how many labels were asked for.
    private static (List<PlacedTask> Tasks, List<PlacedTaskGroup> Groups, List<PlacedTaskLink> Links, int Asked) PlaceTasks(Room room, List<Slot> slots, double line)
    {
        var (plan, box, m) = (room.Plan, room.Box, room.Metrics);
        var (lh, dpr) = (m.LineHeight, m.DevicePixelRatio);
        var high = Math.Max(1 / dpr, OnPixel(Math.Min(line * 0.7, lh * 1.5), dpr));
        double TopOf(int at) => OnPixel(box.Y + (at + 0.5) * line - high / 2, dpr);
        var says = new HashSet<ChartSeries>(room.Visible.Where(s => Tasks.Of(s).Any(t => t.Done is not null)), ReferenceEqualityComparer.Instance);
        var drawn = slots.SelectMany(s => s.Lines.SelectMany((own, l) => own.Select(i => PlaceTask(room, i, says.Contains(plan.Tasks[i].Series), s.First + l, TopOf(s.First + l), high))))
            .OfType<PlacedTask>().OrderBy(t => t.Task).Select(t => new Drawn(t, string.IsNullOrWhiteSpace(plan.Tasks[t.Task].Task.Label) ? null : plan.Tasks[t.Task].Task.Label)).ToList();
        var byLine = drawn.ToLookup(d => d.Task.Line, d => d.Task.Box);
        var places = drawn.ToDictionary(d => d.Task.Task, d => d.Task);
        var links = plan.Links.Where(l => places.ContainsKey(l.From) && places.ContainsKey(l.To)).Select(l =>
        {
            var (way, arrow) = WayBetween(places[l.From], places[l.To], l.State, box, line, lh);
            return new PlacedTaskLink(l.From, l.To, l.State, way.ToEquatableList(), arrow.ToEquatableList());
        }).ToList();
        var ways = links.SelectMany(l => new[] { (Task: l.From, Link: l), (Task: l.To, Link: l) }).ToLookup(w => w.Task, w => w.Link);
        var tasks = drawn.Select(d => d.Label is not { } label ? d.Task
            : d.Task with { Text = TextOf(room, d.Task, label, high, line, byLine[d.Task.Line].ToList(), ways[d.Task.Task].ToList()) }).ToList();
        var groups = slots.Select(s => s.Heading is not { } heading ? null : PlaceGroup(room, heading, s.Tasks, s.First, TopOf(s.First), high)).OfType<PlacedTaskGroup>().ToList();
        return (tasks, groups, links, drawn.Count(d => d.Label is not null));
    }

    // Where a stretch of the axis stands in what is shown, or null where none of it does.
    private static (double X, double End, bool Before, bool After)? StretchOf(Room room, double from, double? to)
    {
        var half = Tasks.CountsDays(room.Axis) ? 0.5 : 0;
        var ends = to ?? double.PositiveInfinity;
        var (first, last) = (room.From - half, room.To + half);
        if (!Tasks.IsWithin(room.Axis, from, to, room.From, room.To))
            return null;
        var (low, high) = (room.Box.X, room.Box.X + room.Box.Width);
        var (before, after) = (from < first, ends > last);
        return (before ? low : Math.Max(low, Math.Min(high, room.At(from))), after || to is null ? high : Math.Max(low, Math.Min(high, room.At(to.Value))), before, after && to is not null);
    }

    private static PlacedTask? PlaceTask(Room room, int index, bool says, int line, double y, double height)
    {
        var (series, point, task) = room.Plan.Tasks[index];
        var (from, to) = Tasks.ReachOf(room.Axis, task);
        if (StretchOf(room, from, to) is not { } stretch)
            return null;
        var fill = !says ? TaskFill.Whole : task.Done is null ? TaskFill.Unsaid : TaskFill.Share;
        PlacedTask Placed(Box box, double? doneTo) => new(series.Id, point, index, line, box, fill, doneTo) { Milestone = task.Milestone, Open = Tasks.IsRunning(task), Before = stretch.Before, After = stretch.After };
        if (task.Milestone)
            return Placed(new Box(stretch.X - height / 2, y, height, height), task.Done == 1 ? stretch.X + height / 2 : null);
        // A task of a minute on an axis of weeks is there to be seen, a pixel wide, and stays in the plot.
        var width = Math.Max(1 / room.Metrics.DevicePixelRatio, stretch.End - stretch.X);
        var x = Math.Min(stretch.X, room.Box.X + room.Box.Width - width);
        double? reached = task.Done is not { } done || done == 0 || to is not { } end ? null : Math.Min(x + width, done == 1 ? x + width : room.At(from + done * (end - from)));
        return Placed(new Box(x, y, width, height), reached <= x ? null : reached);
    }

    // A label in its bar where it fits whole; beside it, after it or before it, where nothing else stands on its line and none of its own links runs, which may be past
    // the turn they take there; and none otherwise.
    private static TaskText? TextOf(Room room, PlacedTask task, string text, double high, double pitch, List<Box> line, List<PlacedTaskLink> links)
    {
        var (plot, box, lh) = (room.Box, task.Box, room.Metrics.LineHeight);
        var width = room.Metrics.EffectiveTextWidth(text);
        var y = box.Y + box.Height / 2;
        if (!task.Milestone && high >= PointLabelling.LabelHeight(lh) && width + lh / 2 <= box.Width)
            return new TaskText(text, box.X + box.Width / 2, y, LabelAnchor.Middle);
        // Beside a bar it would touch the text of the line above or below.
        if (pitch < lh)
            return null;
        var (own, apart) = (lh / 4, lh / 2);
        bool IsClear(double from, double to) => from >= plot.X && to <= plot.X + plot.Width
            && line.TrueForAll(other => other == box || other.X + other.Width + apart <= from || other.X >= to + apart)
            && links.TrueForAll(link => link.Line.Zip(link.Line.Skip(1)).All(way => Math.Max(way.First.X, way.Second.X) <= from || Math.Min(way.First.X, way.Second.X) >= to
                || Math.Max(way.First.Y, way.Second.Y) <= y - lh / 2 || Math.Min(way.First.Y, way.Second.Y) >= y + lh / 2));
        foreach (var away in new[] { own, own + TurnAt * lh })
        {
            var (after, before) = (box.X + box.Width + away, box.X - away);
            if (IsClear(after, after + width))
                return new TaskText(text, after, y, LabelAnchor.Start);
            if (IsClear(before - width, before))
                return new TaskText(text, before, y, LabelAnchor.End);
        }
        return null;
    }

    // A heading's bracket: over what is shown of the chart's series under it, cut to what is shown of the axis.
    private static PlacedTaskGroup? PlaceGroup(Room room, string name, List<int> tasks, int line, double y, double high)
    {
        if (tasks.Count == 0)
            return null;
        var reach = tasks.ConvertAll(i => Tasks.ReachOf(room.Axis, room.Plan.Tasks[i].Task));
        var open = reach.Exists(r => r.To is null);
        return StretchOf(room, reach.Min(r => r.From), open ? null : reach.Max(r => r.To)) is not { } stretch ? null
            : new PlacedTaskGroup(name, line, new Box(stretch.X, y, Math.Max(1 / room.Metrics.DevicePixelRatio, stretch.End - stretch.X), high), tasks.ToEquatableList())
            {
                Open = open, Before = stretch.Before, After = stretch.After,
            };
    }

    // The line from the end of one task to the beginning of another, and the arrow it ends in. Where the second begins at once, down into its bar near its beginning; with room between
    // them, along to its beginning; and where it begins before the first has ended, back between two rows.
    private static (NodePlace[] Line, NodePlace[] Arrow) WayBetween(PlacedTask a, PlacedTask b, TaskLinkState state, Box plot, double line, double lh)
    {
        var (gap, size) = (lh * TurnAt, lh * 0.3);
        var (x1, y1, x2, y2) = (a.Box.X + a.Box.Width, a.Box.Y + a.Box.Height / 2, b.Box.X, b.Box.Y + b.Box.Height / 2);
        NodePlace[] right = [new(x2, y2), new(x2 - size, y2 - size * 0.6), new(x2 - size, y2 + size * 0.6)];
        if (x2 - x1 >= 2 * gap || (y1 == y2 && x2 >= x1))
        {
            var turn = x1 + gap;
            return (y1 == y2 ? [new(x1, y1), new(x2, y2)] : [new(x1, y1), new(turn, y1), new(turn, y2), new(x2, y2)], right);
        }
        var way = Math.Sign(y2 - y1);
        var moment = x1 - a.Box.Width / 2;
        var (into, edge) = (x2 + (b.Milestone ? b.Box.Width / 2 : Math.Min(gap, b.Box.Width / 2)), y2 - way * b.Box.Height / 2);
        var between = y1 + way * line / 2;
        if (x2 >= x1 - 0.5 || (a.Milestone && state == TaskLinkState.Holds))
        {
            // A milestone is a moment, and its diamond reaches past it: what begins that day or right after it is reached from the corner that points there.
            var x = Math.Max(x2 >= x1 - 0.5 ? x1 : moment, into);
            return (x2 >= x1 - 0.5 ? [new(x1, y1), new(x, y1), new(x, edge)] : [new(moment, y1 + way * a.Box.Height / 2), new(moment, between), new(x, between), new(x, edge)],
                [new(x, edge), new(x - size * 0.6, edge - way * size), new(x + size * 0.6, edge - way * size)]);
        }
        var (outTo, back) = (Math.Min(plot.X + plot.Width, x1 + gap), Math.Max(plot.X, x2 - gap));
        return ([new(x1, y1), new(outTo, y1), new(outTo, between), new(back, between), new(back, y2), new(x2, y2)], right);
    }

    /// <summary>How many pieces the pointer can be on: the tasks drawn, and after them the brackets of the headings.</summary>
    public static int CountOf(PlacedTasks placed) => placed.Tasks.Count + placed.Groups.Count;
}
