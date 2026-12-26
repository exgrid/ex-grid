namespace ExChart.Engine;

/// <summary>A task: something that runs from one moment to another in a row of its own name (ADR-0962).</summary>
/// <param name="Name">The row it stands in; tasks of one name share a row.</param>
/// <param name="From">Where it begins, as <see cref="ChartAxis.PositionOf(DateTime)"/> gives it: on an axis of days, the first day it takes.</param>
/// <param name="To">Where it ends: on an axis of days, the last day it takes. Null where it has no end yet, and for a milestone.</param>
public sealed record ChartTask(string Name, double From, double? To)
{
    /// <summary>Whether it is a moment, drawn as a diamond at <see cref="From"/>. Not by default.</summary>
    public bool Milestone { get; init; }

    /// <summary>How much of it is done, from 0 to 1; of a milestone, 1 or 0. Null, the default, where nothing says.</summary>
    public double? Done { get; init; }

    /// <summary>What is written in its bar, or beside it, where there is room; null for nothing.</summary>
    public string? Label { get; init; }

    /// <summary>The heading its row stands under; null, the default, for none.</summary>
    public string? Group { get; init; }

    /// <summary>Its Row Key, by which a link names it and which a click and a selection carry; null for one known by its name.</summary>
    public object? Row { get; init; }
}

/// <summary>What waits for what among the tasks of a chart (ADR-0962): that the second begins when the first has ended.</summary>
/// <param name="From">The task waited for: its Row Key, or its name where it has none.</param>
/// <param name="To">The task that waits.</param>
public sealed record TaskLink(object From, object To);

/// <summary>How the tasks of a chart are drawn (ADR-0962).</summary>
public sealed record TaskDrawing
{
    /// <summary>What waits for what, drawn as lines, those that do not hold apart. None by default.</summary>
    public IReadOnlyList<TaskLink> Links { get; init; } = [];

    /// <summary>
    /// The series the links are among, by their ids: every one where null, the default. A key is one task's among them, so what was planned and what became of it may stand
    /// in one chart under the same keys, and the links be those of one of the two.
    /// </summary>
    public IReadOnlyList<string>? Among { get; init; }
}

/// <summary>Whether what a link of two tasks says is so (ADR-0962).</summary>
public enum TaskLinkState
{
    /// <summary>The one that waits begins when the other has ended, or that day.</summary>
    Holds,

    /// <summary>It begins before the other has ended.</summary>
    Fails,

    /// <summary>The other has no end yet, so nobody knows.</summary>
    Open,
}

/// <summary>How a task's bar is filled (ADR-0962).</summary>
public enum TaskFill
{
    /// <summary>Full: no task of its series says how far it is done.</summary>
    Whole,

    /// <summary>Full as far as it is done, and pale from there on.</summary>
    Share,

    /// <summary>Pale with a broken outline: it does not say how far it is done, and others of its series do.</summary>
    Unsaid,
}

/// <summary>What is written in a task's bar or beside it (ADR-0962).</summary>
/// <param name="Text">The text, whole.</param>
/// <param name="X">Where it is written across, in CSS pixels: its start, its middle or its end.</param>
/// <param name="Y">The middle of it down.</param>
/// <param name="Anchor">What stands at <paramref name="X"/>: the middle in a bar, an end beside one.</param>
public sealed record TaskText(string Text, double X, double Y, LabelAnchor Anchor);

/// <summary>A task as drawn (ADR-0962).</summary>
/// <param name="SeriesId">The series it is in.</param>
/// <param name="Point">Its place among its series' tasks.</param>
/// <param name="Task">Its place among all the chart's.</param>
/// <param name="Line">The line it stands on, counted from the top, headings among them.</param>
/// <param name="Box">Its bar, as far as it is in what is shown, or the square around a milestone.</param>
/// <param name="Fill">How it is filled.</param>
/// <param name="DoneTo">How far across the part done reaches, or null where there is none to draw.</param>
public sealed record PlacedTask(string SeriesId, int Point, int Task, int Line, Box Box, TaskFill Fill, double? DoneTo)
{
    /// <summary>Whether it is a milestone, drawn as a diamond.</summary>
    public bool Milestone { get; init; }

    /// <summary>Whether it has no end yet, and so ends in a point.</summary>
    public bool Open { get; init; }

    /// <summary>Whether it goes on past the left of what is shown.</summary>
    public bool Before { get; init; }

    /// <summary>Whether it goes on past the right of it.</summary>
    public bool After { get; init; }

    /// <summary>What is written in it or beside it, or null.</summary>
    public TaskText? Text { get; init; }
}

/// <summary>What stands beside a row of tasks or over some: a row's name, or a heading (ADR-0962).</summary>
/// <param name="Text">It, cut where it is long, or null where it would touch the one above it.</param>
/// <param name="X">Where it begins across.</param>
/// <param name="Y">The middle of it down.</param>
/// <param name="Heading">Whether it is a heading.</param>
public sealed record TaskName(string? Text, double X, double Y, bool Heading);

/// <summary>A heading's bracket over what is under it (ADR-0962).</summary>
/// <param name="Name">The heading.</param>
/// <param name="Line">The line it stands on, counted from the top.</param>
/// <param name="Box">What it reaches over, as high as a bar.</param>
/// <param name="Tasks">The tasks under it that are shown, by their places among all the chart's.</param>
public sealed record PlacedTaskGroup(string Name, int Line, Box Box, EquatableList<int> Tasks)
{
    /// <summary>Whether one under it has no end yet.</summary>
    public bool Open { get; init; }

    /// <summary>Whether it goes on past the left of what is shown.</summary>
    public bool Before { get; init; }

    /// <summary>Whether it goes on past the right of it.</summary>
    public bool After { get; init; }
}

/// <summary>A link of two tasks as drawn (ADR-0962).</summary>
/// <param name="From">The task waited for, by its place among all the chart's.</param>
/// <param name="To">The one that waits.</param>
/// <param name="State">Whether it holds.</param>
/// <param name="Line">The corners of its line, from the task waited for.</param>
/// <param name="Arrow">The corners of the arrow it ends in.</param>
public sealed record PlacedTaskLink(int From, int To, TaskLinkState State, EquatableList<NodePlace> Line, EquatableList<NodePlace> Arrow);

/// <summary>A chart of tasks, laid out (ADR-0962).</summary>
/// <param name="Box">The plot.</param>
/// <param name="Names">What stands beside it.</param>
/// <param name="Rules">Where one row ends and the next begins, down the page.</param>
/// <param name="Grid">Where the axis' ticks run up through the rows, across it: at the beginning of a day, where the axis counts days.</param>
/// <param name="Tasks">The tasks drawn, series by series.</param>
/// <param name="Groups">The brackets of the headings.</param>
/// <param name="Links">What waits for what.</param>
public sealed record PlacedTasks(Box Box, EquatableList<TaskName> Names, EquatableList<double> Rules, EquatableList<double> Grid, EquatableList<PlacedTask> Tasks, EquatableList<PlacedTaskGroup> Groups,
    EquatableList<PlacedTaskLink> Links);
