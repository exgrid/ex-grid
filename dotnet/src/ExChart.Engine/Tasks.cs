using System.Globalization;
using System.Runtime.CompilerServices;

namespace ExChart.Engine;

/// <summary>Tasks that run from one moment to another (ADR-0962): what such a chart refuses, the rows they stand in, what waits for what, and what is said of them.</summary>
internal static class Tasks
{
    // The most links that do not hold which are named one by one.
    private const int MostLinks = 3;

    /// <summary>What a chart has beside its series, any of which tasks may refuse.</summary>
    public readonly record struct Beside(IReadOnlyList<ReferenceLine> ReferenceLines, IReadOnlyList<EventMark> EventMarks, IReadOnlyList<AxisBreak> AxisBreaks, RoundShape? Round, HeatMap? HeatMap);

    /// <summary>A task, among all of a chart's.</summary>
    /// <param name="Series">The series it is in.</param>
    /// <param name="Point">Its place among its series' tasks.</param>
    /// <param name="Task">The task as it was handed in.</param>
    public sealed record TaskAt(ChartSeries Series, int Point, ChartTask Task);

    /// <summary>A link by the places of its two among all of a chart's tasks.</summary>
    public readonly record struct LinkAt(int From, int To, TaskLinkState State);

    /// <summary>A row: its heading or null, its name, and its tasks by their places among all the chart's.</summary>
    public sealed record TaskRow(string? Group, string Name, IReadOnlyList<int> Tasks);

    /// <summary>The tasks of a chart, those of the hidden series included, the rows they stand in, and what waits for what.</summary>
    public sealed record Plan(IReadOnlyList<TaskAt> Tasks, IReadOnlyList<TaskRow> Rows, IReadOnlyList<LinkAt> Links);

    /// <summary>The tasks of a series.</summary>
    public static IReadOnlyList<ChartTask> Of(ChartSeries s) => s.Tasks ?? throw new InvalidOperationException($"'{s.Id}' has no tasks.");

    // What a link names a task by: its Row Key, or its name where it has none.
    private static object KeyOf(ChartTask task) => task.Row ?? task.Name;

    private static string Write(object key) => Convert.ToString(key, CultureInfo.InvariantCulture) ?? "";

    private static string Write(double x) => x.ToString(CultureInfo.InvariantCulture);

    private static string Grouped(int n) => n.ToString("N0", CultureInfo.InvariantCulture);

    private static string Counted(int count, string what) => $"{Grouped(count)} {what}{(count == 1 ? "" : "s")}";

    private static string? GroupOf(ChartTask task) => string.IsNullOrWhiteSpace(task.Group) ? null : task.Group;

    /// <summary>The last position a task is known to take: its end, or its beginning where it has none.</summary>
    public static double LastOf(ChartTask task) => task.To ?? task.From;

    /// <summary>Whether a task goes on, having no end yet.</summary>
    public static bool IsRunning(ChartTask task) => task.To is null && !task.Milestone;

    /// <summary>Every position a series holds: where its points stand, or where its tasks begin and end, whose points are at their places among them.</summary>
    public static IEnumerable<double> Held(ChartSeries s) => s.Tasks is { } tasks ? tasks.SelectMany(t => new[] { t.From, LastOf(t) }) : s.Points.Select(p => p.X);

    /// <summary>Whether an axis counts whole days, of which a task takes its first and its last.</summary>
    public static bool CountsDays(ChartAxis axis) => axis is { Values: AxisValues.Dates, Clock: AxisClock.Day };

    /// <summary>Where a task begins and ends along the axis, its whole last day in it on one of days; its end null where it has none yet. A milestone is a moment.</summary>
    public static (double From, double? To) ReachOf(ChartAxis axis, ChartTask task)
    {
        var half = CountsDays(axis) && !task.Milestone ? 0.5 : 0;
        return (task.From - half, task.Milestone ? task.From : task.To + half);
    }

    /// <summary>
    /// Whether what reaches from <paramref name="from"/> to <paramref name="to"/> stands in the range from <paramref name="first"/> to <paramref name="last"/>, whose last day is
    /// whole on an axis of days: one that ends where the range begins shares nothing with it, and a moment is where it is.
    /// </summary>
    public static bool IsWithin(ChartAxis axis, double from, double? to, double first, double last)
    {
        var half = CountsDays(axis) ? 0.5 : 0;
        return from == to ? from >= first - half && from <= last + half : (to is null || to > first - half) && from < last + half;
    }

    /// <summary>Whether a task stands in the range from <paramref name="first"/> to <paramref name="last"/>.</summary>
    public static bool IsWithin(ChartAxis axis, ChartTask task, double first, double last) => ReachOf(axis, task) is var (from, to) && IsWithin(axis, from, to, first, last);

    /// <summary>Why a chart cannot draw its tasks as asked, or null.</summary>
    public static string? Refusal(TaskDrawing? drawing, ChartAxis axis, IReadOnlyList<ChartSeries> series, Beside beside)
    {
        if (series.FirstOrDefault(s => s.Kind == SeriesKind.Task) is not { } first)
            return series.FirstOrDefault(s => s.Tasks is not null) is { } misplaced ? $"'{misplaced.Name}' has tasks, but is not of the kind Task."
                : drawing is null || series.Count == 0 ? null : $"The chart says what its tasks wait for, and '{series[0].Name}' has none.";
        if (series.FirstOrDefault(s => s.Kind != SeriesKind.Task) is { } other)
            return $"'{first.Name}' is of tasks, and '{other.Name}' beside it is not: the rows of a chart are tasks' or none are.";
        return AxisRefusal(first.Name, axis) ?? BesideRefusal(first.Name, beside) ?? series.Select(s => SeriesRefusal(s, first)).FirstOrDefault(r => r is not null)
            ?? series.SelectMany(s => Of(s).Select(t => OneRefusal(t, s, axis))).FirstOrDefault(r => r is not null) ?? LinksRefusal(series, drawing);
    }

    private static string? AxisRefusal(string name, ChartAxis axis)
    {
        var why = axis.Values == AxisValues.Labels ? "run along dates or numbers, and this axis is of names"
            : axis.Down ? "run across, their rows being down the page"
            : axis.Packed ? "are as long as they take, and this axis leaves out the days without a session"
            : axis.BinWidth is not null ? "run from one position to another, and this axis is divided into bins"
            : axis.EffectiveScale != AxisScale.Proportional ? "are as long as they take, which only a proportional axis draws"
            : axis.Opens.Count > 0 ? "begin and end at positions that do not open"
            : axis.Navigator ? "have no Navigator: narrow the axis by a drag, the wheel or a period"
            : axis.Crosshair ? "stand at no value a Crosshair could be read at" : null;
        return why is null ? null : $"'{name}' is of tasks, which {why}.";
    }

    private static string? BesideRefusal(string name, Beside beside)
    {
        if (beside.Round is not null || beside.HeatMap is not null)
            return $"'{name}' is of tasks, which are drawn in rows and not as a {(beside.Round is { } shape ? shape.ToString().ToLowerInvariant() : "heat map")}.";
        if (beside.ReferenceLines.Count > 0)
            return $"'{beside.ReferenceLines[0].Name}' is a line that values are read against, and tasks have none: a moment is an Event Mark.";
        return beside.EventMarks.FirstOrDefault(m => m.Series is not null) is { } about
            ? $"'{about.Name}' is about a series, and what happened over tasks goes through every row: leave the series out."
            : beside.AxisBreaks.Count > 0 ? "An axis break leaves out a stretch of an axis, and a task is as long as it takes." : null;
    }

    private static string? SeriesRefusal(ChartSeries s, ChartSeries first)
    {
        if (s.Tasks is null)
            return $"'{s.Name}' is of tasks, handed in as its tasks, each with its name and where it begins and ends, not as points.";
        if (s.Panel != first.Panel)
            return $"Tasks are read in one panel, and '{s.Name}' is in another than '{first.Name}'.";
        if (s.Axis == AxisSide.Right)
            return $"'{s.Name}' is of tasks, which are read on no axis up, and on no right one.";
        var taken = s.Stack is not null ? "stand in no Stack" : s.Held is not null || s.Interpolated || s.Segments.Count > 0 ? "have nothing between them to hold or to interpolate"
            : s.Interval is not null || s.XInterval is not null ? "have no Interval" : s.Sampler is not null ? "are no function" : s.Edges.Count > 0 ? "wait for one another by the chart's links and not by an edge"
            : s.Target is not null ? "have no target: what was planned is a series of its own" : s.Forecasts.Count > 0 ? "have no Forecast Part: what is to come is a task that has not begun"
            : s.ColourBy is not null || s.SizeBy is not null ? "take their colour from their series and their length from the axis" : null;
        if (taken is not null)
            return $"'{s.Name}' is of tasks, which {taken}.";
        return s.Keys?.Marker is null ? null : $"'{s.Name}' is of tasks, which are drawn as bars: a marker key has no marker to choose.";
    }

    private static string? OneRefusal(ChartTask t, ChartSeries s, ChartAxis axis)
    {
        if (string.IsNullOrWhiteSpace(t.Name))
            return $"A task of '{s.Name}' has no name, and nothing else says which row it stands in.";
        var who = $"'{t.Name}' of '{s.Name}'";
        foreach (var x in new[] { t.From, LastOf(t) })
            if (!double.IsFinite(x) || (axis.Values == AxisValues.Dates && !Moments.IsDate(x)))
                return $"{who} begins or ends at {Write(x)}, which is no {(axis.Values == AxisValues.Dates ? "date" : "position")}.";
        if (t.Milestone && t.To is { } other && other != t.From)
            return $"{who} is a milestone, a moment, and ends at another: {axis.Write(t.From)} and {axis.Write(other)}.";
        if (LastOf(t) < t.From)
            return $"{who} begins at {axis.Write(t.From)} and ends before it, at {axis.Write(LastOf(t))}.";
        if (t.Done is not { } done)
            return null;
        return !(done >= 0 && done <= 1) ? $"{who} is {Write(done)} done, and what is done is a share from 0 to 1."
            : t.Milestone && done != 0 && done != 1 ? $"{who} is a milestone, which is reached or not: its share done is 1 or 0, and not {Write(done)}." : null;
    }

    // The series whose tasks the links of a chart join.
    private static IEnumerable<ChartSeries> LinkedOf(IReadOnlyList<ChartSeries> series, TaskDrawing drawing) => drawing.Among is { } among ? series.Where(s => among.Contains(s.Id)) : series;

    private static string? LinksRefusal(IReadOnlyList<ChartSeries> series, TaskDrawing? drawing)
    {
        if (drawing?.Among?.FirstOrDefault(id => series.All(s => s.Id != id)) is { } unknown)
            return $"The links of the tasks are said to be among '{unknown}', and no series has that id.";
        if (drawing is null || drawing.Links.Count == 0)
            return null;
        var counts = LinkedOf(series, drawing).SelectMany(Of).CountBy(KeyOf).ToDictionary();
        var said = new HashSet<(object, object)>();
        foreach (var (from, to) in drawing.Links)
        {
            foreach (var key in new[] { from, to })
            {
                if (!counts.TryGetValue(key, out var count))
                    return $"A link runs from {Write(from)} to {Write(to)}, and no task{(drawing.Among is null ? "" : " among them")} is keyed {Write(key)}.";
                if (count > 1)
                    return $"A link names the task {Write(key)}, which {count} tasks are: give them Row Keys of their own.";
            }
            if (from.Equals(to))
                return $"{Write(from)} waits for itself.";
            if (!said.Add((from, to)))
                return $"Two links say that {Write(to)} waits for {Write(from)}, and one says it.";
        }
        return null;
    }

    /// <summary>What joins a chart's tasks, one that says nothing where null is handed in; null for a chart that has none.</summary>
    public static TaskDrawing? Whole(TaskDrawing? drawing, IReadOnlyList<ChartSeries> series) => series.Any(s => s.Kind == SeriesKind.Task) ? drawing ?? new TaskDrawing() : null;

    // A plan is worked out once for what joins the tasks and the series they are in.
    private static readonly ConditionalWeakTable<TaskDrawing, Known> Plans = [];

    private sealed record Known(IReadOnlyList<ChartSeries> Series, Plan Plan);

    /// <summary>The tasks of a chart in their rows, and what waits for what.</summary>
    public static Plan PlanOf(ChartDefinition definition) => PlanOf(definition.Series, definition.Tasks ?? throw new InvalidOperationException("The chart has no tasks."));

    /// <summary>The tasks of these series in their rows, and what waits for what.</summary>
    public static Plan PlanOf(IReadOnlyList<ChartSeries> series, TaskDrawing drawing)
    {
        if (Plans.TryGetValue(drawing, out var known) && ReferenceEquals(known.Series, series))
            return known.Plan;
        var plan = MakePlan(series, drawing);
        Plans.AddOrUpdate(drawing, new Known(series, plan));
        return plan;
    }

    private static Plan MakePlan(IReadOnlyList<ChartSeries> series, TaskDrawing drawing)
    {
        var tasks = series.SelectMany(s => Of(s).Select((task, point) => new TaskAt(s, point, task))).ToArray();
        // The rows of a heading stand together where it is first said, and one of none where its own name is.
        var blocks = new List<List<(string? Group, string Name, List<int> Tasks)>>();
        var under = new Dictionary<string, List<(string? Group, string Name, List<int> Tasks)>>(StringComparer.Ordinal);
        var rows = new Dictionary<(string? Group, string Name), List<int>>();
        for (var i = 0; i < tasks.Length; i++)
        {
            var (group, name) = (GroupOf(tasks[i].Task), tasks[i].Task.Name);
            if (rows.TryGetValue((group, name), out var own))
            {
                own.Add(i);
                continue;
            }
            var row = (group, name, rows[(group, name)] = [i]);
            if (group is not null && under.TryGetValue(group, out var block))
            {
                block.Add(row);
                continue;
            }
            blocks.Add([row]);
            if (group is not null) under[group] = blocks[^1];
        }
        var places = new Dictionary<object, int>();
        var linked = LinkedOf(series, drawing).ToHashSet<ChartSeries>(ReferenceEqualityComparer.Instance);
        for (var i = 0; i < tasks.Length; i++)
            if (linked.Contains(tasks[i].Series)) places[KeyOf(tasks[i].Task)] = i;
        return new Plan(tasks, [.. blocks.SelectMany(b => b).Select(r => new TaskRow(r.Group, r.Name, r.Tasks))],
            [.. drawing.Links.Select(l => new LinkAt(places[l.From], places[l.To], StateOf(tasks[places[l.From]].Task, tasks[places[l.To]].Task)))]);
    }

    // One that begins on the day the other ends may do so after it: nothing says at what hour.
    private static TaskLinkState StateOf(ChartTask from, ChartTask to) => to.From < LastOf(from) ? TaskLinkState.Fails : IsRunning(from) ? TaskLinkState.Open : TaskLinkState.Holds;

    // Whether two tasks share a stretch of the axis, or are the same moment.
    private static bool AreTogether(ChartAxis axis, ChartTask a, ChartTask b)
    {
        var (p, q) = (ReachOf(axis, a), ReachOf(axis, b));
        var (pEnds, qEnds) = (p.To ?? double.PositiveInfinity, q.To ?? double.PositiveInfinity);
        return (p.From < qEnds && q.From < pEnds) || (p.From == q.From && (pEnds == p.From || qEnds == q.From));
    }

    /// <summary>The lines the tasks <paramref name="own"/> of a row stand on, from the top: those at one time under each other, in the order of the series and then of their beginnings.</summary>
    public static List<List<int>> LinesOf(ChartAxis axis, Plan plan, IReadOnlyList<int> own)
    {
        ChartTask Task(int i) => plan.Tasks[i].Task;
        var lines = new List<List<int>>();
        // Sorting is stable, and a series' tasks stand together.
        foreach (var i in own.GroupBy(i => plan.Tasks[i].Series, ReferenceEqualityComparer.Instance).SelectMany(s => s.OrderBy(i => Task(i).From)))
        {
            if (lines.Find(line => line.TrueForAll(other => !AreTogether(axis, Task(i), Task(other)))) is { } free) free.Add(i);
            else lines.Add([i]);
        }
        return lines;
    }

    private static readonly (long Ms, string Name)[] Units = [(86_400_000, "d"), (3_600_000, "h"), (60_000, "min"), (1000, "s"), (1, "ms")];

    /// <summary>
    /// How long a task takes, on an axis of dates: <c>12 days</c>, its first and its last among them, or by the clock <c>2 h 30 min</c>. Null on an axis of numbers, for a
    /// milestone and where it has no end yet.
    /// </summary>
    public static string? LengthSaid(ChartAxis axis, ChartTask task)
    {
        if (axis.Values != AxisValues.Dates || task.Milestone || task.To is not { } to)
            return null;
        if (CountsDays(axis))
            return Counted((int)(to - task.From) + 1, "day");
        var left = (long)Moments.Milliseconds(to) - (long)Moments.Milliseconds(task.From);
        var parts = new List<string>();
        foreach (var (ms, name) in Units)
        {
            var count = left / ms;
            left -= count * ms;
            if (count > 0) parts.Add($"{Grouped((int)count)} {name}");
        }
        return parts.Count == 0 ? "0 min" : string.Join(" ", parts);
    }

    /// <summary>From when to when a task runs: <c>2026-01-05 – 2026-01-16</c>, one day or one moment alone, and <c>from 2026-01-05</c> where it has no end yet.</summary>
    public static string StretchSaid(ChartAxis axis, ChartTask task)
    {
        var from = axis.Write(task.From);
        return task.Milestone || task.To == task.From ? from : task.To is { } to ? $"{from} – {axis.Write(to)}" : $"from {from}";
    }

    /// <summary>How far a task is done: <c>60% done</c>, <c>reached</c> or <c>not reached</c> of a milestone, and null where it does not say.</summary>
    public static string? DoneSaid(ChartTask task) => task.Done is not { } done ? null : task.Milestone ? done == 1 ? "reached" : "not reached" : $"{Percent(done)} done";

    // A share as a whole number of hundredths, one that is not all of it and not none of it never said to be.
    private static string Percent(double done) => done is > 0 and < 0.01 ? "under 1%" : done is < 1 and > 0.99 ? "over 99%" : $"{Math.Floor(done * 100 + 0.5).ToString(CultureInfo.InvariantCulture)}%";

    /// <summary>A task as it is named among others: the heading its row stands under, and the row.</summary>
    public static string Called(ChartTask task) => GroupOf(task) is { } group ? $"{group} / {task.Name}" : task.Name;

    // What does not hold, a link each: `Build begins before Design ends`; of the tasks in `among` alone where it is given, by their places in the plan.
    private static List<string> Broken(Plan plan, HashSet<int>? among) => plan.Links.Where(l => l.State == TaskLinkState.Fails && (among is null || among.Contains(l.From) || among.Contains(l.To))).Select(l =>
    {
        var (first, next) = (plan.Tasks[l.From].Task, plan.Tasks[l.To].Task);
        return $"{next.Name} {(next.Milestone ? "is" : "begins")} before {first.Name}{(first.Milestone ? "" : " ends")}";
    }).ToList();

    private static string Some(List<string> all) => $"{string.Join("; ", all.Take(MostLinks))}{(all.Count > MostLinks ? $"; and {Grouped(all.Count - MostLinks)} more" : "")}";

    private static string? BrokenSaid(Plan plan, HashSet<int>? among = null) => Broken(plan, among) is { Count: > 0 } broken ? $"{Counted(broken.Count, "link")} {(broken.Count == 1 ? "does" : "do")} not hold: {Some(broken)}." : null;

    /// <summary>What the Notes say of the tasks before any is placed: those without an end, those that do not say how far they are, and the links that do not hold or wait for what has no end.</summary>
    public static IEnumerable<string> Notes(Plan plan, IReadOnlyList<ChartSeries> visible)
    {
        if (plan.Tasks.Count == 0)
        {
            yield return "There are no tasks.";
            yield break;
        }
        var running = visible.SelectMany(Of).Where(IsRunning).Select(t => t.Name).ToList();
        if (running.Count > 0)
            yield return $"{Counted(running.Count, "task")} {(running.Count == 1 ? "has no end yet and is" : "have no end yet and are")} drawn to the edge, ending in a point: {Distributions.Listed(running)}.";
        var unsaid = visible.Where(s => Of(s).Any(t => t.Done is not null)).Sum(s => Of(s).Count(t => t.Done is null));
        if (unsaid > 0)
            yield return $"{Counted(unsaid, "task")} {(unsaid == 1 ? "does not say how far it is done, and has" : "do not say how far they are done, and have")} a broken outline.";
        if (BrokenSaid(plan) is { } broken)
            yield return broken;
        var waiting = plan.Links.Where(l => l.State == TaskLinkState.Open).Select(l => $"{plan.Tasks[l.To].Task.Name} waits for {plan.Tasks[l.From].Task.Name}").ToList();
        if (waiting.Count > 0)
            yield return $"What has no end yet is waited for: {Some(waiting)}.";
    }

    /// <summary>
    /// The tasks from <paramref name="first"/> to <paramref name="last"/> as the summary says them: how many in how many rows, from when to when, how many are milestones, are
    /// done or have no end yet, the longest, and the links that do not hold.
    /// </summary>
    public static IEnumerable<string> Said(ChartAxis axis, Plan plan, IReadOnlyList<ChartSeries> visible, double first, double last)
    {
        var all = visible.Sum(s => Of(s).Count);
        var places = Enumerable.Range(0, plan.Tasks.Count)
            .Where(i => visible.Contains(plan.Tasks[i].Series, ReferenceEqualityComparer.Instance) && IsWithin(axis, plan.Tasks[i].Task, first, last)).ToHashSet();
        if (places.Count == 0)
        {
            yield return plan.Tasks.Count == 0 ? "There are no tasks." : all == 0 ? "No task is shown." : $"No task runs between {axis.WritePoint(first)} and {axis.WritePoint(last)}.";
            yield break;
        }
        var shown = places.Order().Select(i => plan.Tasks[i].Task).ToList();
        var rows = plan.Rows.Count(r => r.Tasks.Any(places.Contains));
        var (from, to) = (shown.Min(t => t.From), shown.Max(LastOf));
        yield return $"{(shown.Count == all ? "" : $"{Grouped(shown.Count)} of ")}{Counted(all, "task")} in {Counted(rows, "row")}, {(from == to ? $"at {axis.Write(from)}" : $"from {axis.Write(from)} to {axis.Write(to)}")}.";
        if (shown.Count(t => t.Milestone) is > 0 and var milestones)
            yield return $"{Counted(milestones, "milestone")} among them.";
        if (shown.Count(IsRunning) is > 0 and var running)
            yield return $"{Grouped(running)} without an end yet.";
        if (shown.Where(t => t.Done is not null).ToList() is { Count: > 0 } says)
            yield return $"Done: {Grouped(says.Count(t => t.Done == 1))} of {Grouped(says.Count)} that say how far they are.";
        if (shown.Count > 1 && shown.Where(t => !t.Milestone && t.To is not null).MaxBy(t => LastOf(t) - t.From) is { } longest && LengthSaid(axis, longest) is { } length)
            yield return $"The longest is {Called(longest)}, {length}.";
        if (BrokenSaid(plan, places) is { } broken)
            yield return broken;
    }
}
