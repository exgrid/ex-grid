using ExChart;
using ExChart.Engine;

namespace ExGrid.Docs.Examples.Chart;

/// <summary>A quarter's requests for quotes: how many got as far as each step on the way to a settled trade, by client segment.</summary>
public static class QuotePipeline
{
    /// <summary>How many requests of a segment got as far as a step.</summary>
    public sealed record Reached(string Segment, string Step, int Requests)
    {
        /// <summary>What the row is known by.</summary>
        public string Id => $"{Segment}: {Step}";
    }

    /// <summary>The steps, in the order they are taken.</summary>
    public static readonly string[] Steps = ["Requested", "Quoted", "Traded", "Confirmed", "Settled"];

    /// <summary>The quarter, a row a segment and step.</summary>
    public static readonly Reached[] Quarter =
    [
        .. Through("Corporates", 1840, 1725, 980, 968, 958), .. Through("Hedge funds", 2610, 2240, 610, 604, 601), .. Through("Banks", 1120, 1065, 415, 413, 413),
    ];

    /// <summary>The same rows as a query gives them.</summary>
    public static readonly IChartData Table = global::ExChart.Engine.ChartData.Of(("segment", Of(r => r.Segment)), ("step", Of(r => r.Step)), ("requests", Of(r => r.Requests)));

    /// <summary>The chart: a series for each segment, side by side on one scale, with the steps down the page.</summary>
    public static ChartDefinition Chart(StageShape shape) => new(
        ChartAxis.Categories(Steps) with { Down = true },
        [.. Quarter.GroupBy(r => r.Segment).Select(s => ChartSeries.Through(s.Key, s.Key, s.Select((r, step) => new ChartPoint(step, r.Requests) { Row = r.Id })) with { FormatCode = "#,##0" })])
    {
        Stages = new StageDrawing { As = shape, Title = "Requests" },
    };

    /// <summary>What is said of the steps chosen: how many got there, and how many stopped at the one before.</summary>
    public static string Say(ChartSelection selection)
    {
        var chosen = selection.Points.Select(p => Array.FindIndex(Quarter, r => r.Id.Equals(p.Row))).Where(i => i >= 0).ToList();
        return chosen.Count == 0 ? "Click a step to see how many stopped before it." : string.Join(" ", chosen.Select(Stopped));
    }

    private static string Stopped(int i)
    {
        var (segment, step, requests) = Quarter[i];
        return step == Steps[0]
            ? $"{segment} sent {requests:#,##0} requests."
            : $"{segment}: {Quarter[i - 1].Requests - requests:#,##0} of {Quarter[i - 1].Requests:#,##0} requests stopped at {Quarter[i - 1].Step}.";
    }

    private static IEnumerable<Reached> Through(string segment, params int[] requests) => requests.Select((n, step) => new Reached(segment, Steps[step], n));

    private static object?[] Of(Func<Reached, object?> value) => [.. Quarter.Select(value)];
}
