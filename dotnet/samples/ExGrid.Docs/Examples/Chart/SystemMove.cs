using ExChart;
using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>What runs from one moment to another: a desk's move to a new risk system, and a night's jobs on three machines.</summary>
public static class SystemMove
{
    private sealed record Step(string Key, string Phase, string Name, string From, string? To, double? Done, string Label)
    {
        // The days the plan of the summer had for it, where it has slipped since.
        public (string From, string To)? Planned { get; init; }

        public bool Milestone { get; init; }

        // What it waits for, by key.
        public string After { get; init; } = "";
    }

    private static readonly Step[] Steps =
    [
        new("A1", "Prepare", "Agree the scope", "2026-09-01", "2026-09-11", 1, "Ito"),
        new("A2", "Prepare", "Map the positions", "2026-09-14", "2026-10-02", 1, "Berg") { After = "A1", Planned = ("2026-09-14", "2026-09-25") },
        new("A3", "Prepare", "Scope signed", "2026-10-05", null, 1, "5 Oct") { After = "A2", Milestone = true },
        new("B1", "Build", "Feed the trades", "2026-10-06", "2026-10-30", 0.8, "Berg") { After = "A3", Planned = ("2026-09-29", "2026-10-23") },
        new("B2", "Build", "Rebuild the curves", "2026-10-12", "2026-11-20", 0.45, "Novak") { After = "A3", Planned = ("2026-10-05", "2026-11-06") },
        new("B3", "Build", "Clean old books", "2026-10-19", null, null, "Ito"),
        new("C1", "Prove", "Run both side by side", "2026-11-16", "2026-12-11", 0, "Novak") { After = "B1, B2", Planned = ("2026-11-09", "2026-12-04") },
        new("C2", "Prove", "Explain the differences", "2026-11-23", "2026-12-16", 0, "Berg") { After = "C1" },
        new("C3", "Prove", "Go live", "2026-12-18", null, 0, "18 Dec") { After = "C2, B3", Milestone = true },
    ];

    /// <summary>The steps as a table, for a Chart Spec: a row a step, what it waits for in a column of its own.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(
        ("key", Column(s => s.Key)), ("phase", Column(s => s.Phase)), ("step", Column(s => s.Name)), ("start", Column(s => DateOnly.Parse(s.From))), ("end", Column(s => s.To is null ? null : DateOnly.Parse(s.To))),
        ("progress", Column(s => s.Done)), ("owner", Column(s => s.Label)), ("milestone", Column(s => s.Milestone)), ("after", Column(s => s.After)));

    /// <summary>The move as it stands, each step with what it waits for, and beside it, where asked for, the days it was planned for.</summary>
    public static ChartDefinition Plan(bool planned) => new(new ChartAxis { Values = AxisValues.Dates },
    [
        ChartSeries.Planned("now", "As it stands", Steps.Select(s => new ChartTask(s.Name, On(s.From), s.To is null ? null : On(s.To))
        {
            Group = s.Phase, Milestone = s.Milestone, Done = s.Done, Label = s.Label, Row = s.Key,
        })),
        .. planned ? [ChartSeries.Planned("planned", "As planned", from s in Steps where s.Planned is not null select new ChartTask(s.Name, On(s.Planned!.Value.From), On(s.Planned.Value.To)) { Group = s.Phase, Row = s.Key })] : Array.Empty<ChartSeries>(),
    ])
    {
        Tasks = new TaskDrawing
        {
            // The keys are the steps' in both series: the links are those of the one that stands.
            Links = [.. Steps.SelectMany(s => s.After.Split(", ", StringSplitOptions.RemoveEmptyEntries).Select(key => new TaskLink(key, s.Key)))],
            Among = ["now"],
        },
        EventMarks = [new EventMark(On("2026-10-26"), "Today")],
    };

    /// <summary>What each machine ran in a night, and what it ran again. Each is a row, so what ran at one time on several stands under one another.</summary>
    public static readonly ChartDefinition Night = new(new ChartAxis { Values = AxisValues.Dates },
    [
        ChartSeries.Planned("ran", "Ran",
        [
            Job("Node 1", "Trades", "14T18:05", "14T19:40"), Job("Node 1", "Curves", "14T19:55", "14T23:10"), Job("Node 1", "VaR", "15T01:00", "15T03:20"), Job("Node 2", "Prices", "14T18:05", "14T21:15"),
            Job("Node 2", "CVA", "14T22:40", "15T02:05"), Job("Node 3", "Limits", "14T19:10", "14T20:05"), Job("Node 3", "Stress", "14T20:30", "15T00:45"),
        ]),
        ChartSeries.Planned("again", "Ran again", [Job("Node 2", "Prices", "14T21:20", "14T22:35"), Job("Node 3", "Stress", "14T23:50", "15T02:30")]),
    ]);

    /// <summary>What is said of the steps chosen: when they end, and who is on them.</summary>
    public static string Say(ChartSelection selection)
    {
        var chosen = Steps.Where(s => selection.Points.Any(p => s.Key.Equals(p.Row))).ToList();
        return chosen.Count == 0 ? "Click a step to choose it, or the bracket of a phase for all of its steps."
            : $"{string.Join(", ", chosen.Select(s => s.Name))}: {(chosen.Exists(s => s is { To: null, Milestone: false }) ? "no end yet" : $"through {chosen.Max(s => s.To ?? s.From)}")}.";
    }

    private static ChartTask Job(string machine, string job, string from, string to) => new(machine, At(from), At(to)) { Label = job, Row = $"{job} {from}" };

    private static object?[] Column(Func<Step, object?> of) => [.. Steps.Select(of)];

    private static double On(string day) => ChartAxis.PositionOf(DateOnly.Parse(day));

    private static double At(string time) => ChartAxis.PositionOf(DateTime.Parse($"2026-10-{time}"));
}
