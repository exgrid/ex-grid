using ExChart.Engine;
using Xunit;

namespace ExChart.Engine.Tests;

/// <summary>
/// ADR-0938: how a chart is known to come of another by its updates. Where an update's points go in is shared with the Script Core
/// (tests/cases/chart/updates.json).
/// </summary>
public class ChartUpdateTests
{
    private static ChartDefinition Start() => new(ChartAxis.Numbers(), [ChartSeries.Of("a", "A", SeriesKind.Level, [new(0, 1), new(1, 2)])]);

    private static ChartUpdate Tick(double x, double y) => ChartUpdate.Of("a", new ChartPoint(x, y));

    [Fact] // ADR-0938: an updated chart is known by what it was made from, however many updates back, and by nothing else
    public void ADR0938_an_updated_chart_is_known_by_what_it_was_made_from()
    {
        var start = Start();
        var one = start.Updated(Tick(2, 3));
        var two = one.Updated(Tick(3, 4));
        Assert.Equal([2, 3], two.UpdatesSince(start)!.Select(u => u.Points["a"][0].X));
        Assert.Single(two.UpdatesSince(one)!);
        Assert.Null(start.UpdatesSince(start));
        Assert.Null(one.UpdatesSince(two));
        Assert.Null(one.UpdatesSince(Start()));
        // Two of one chart come of each other in neither way.
        var other = start.Updated(Tick(2, 5));
        Assert.Single(other.UpdatesSince(start)!);
        Assert.Null(other.UpdatesSince(one));
    }

    [Fact] // ADR-0938: how a chart was made is no part of what it says: a copy that says something else comes of none
    public void ADR0938_a_copy_that_says_something_else_is_another_chart()
    {
        var start = Start();
        var one = start.Updated(Tick(2, 3));
        var said = one with { ReferenceLines = [new ReferenceLine("Limit") { At = 3 }] };
        Assert.Null(said.UpdatesSince(start));
        Assert.Single(said.Updated(Tick(3, 4)).UpdatesSince(said)!);
    }

    [Fact] // ADR-0938: a stream forgets where it began, and never what it lately was
    public void ADR0938_a_stream_forgets_where_it_began()
    {
        var all = new List<ChartDefinition> { Start() };
        for (var i = 0; i < 1200; i++)
            all.Add(all[^1].Updated(Tick(2 + i, i)));
        var known = all.Select(d => all[^1].UpdatesSince(d)?.Count).ToList();
        Assert.Equal(Enumerable.Range(0, 256).Select(i => (int?)(256 - i)), known[^257..^1]);
        Assert.Null(known[0]);
        Assert.Null(known[400]);
    }

    [Fact] // ADR-0938: what the Consumer does with its lists afterwards changes neither the chart nor what is known of it
    public void ADR0938_an_update_is_held_apart_from_the_consumers_lists()
    {
        var points = new List<ChartPoint> { new(2, 3) };
        var start = Start();
        var next = start.Updated(new ChartUpdate { Points = new Dictionary<string, IReadOnlyList<ChartPoint>> { ["a"] = points } });
        points[0] = new(2, 9);
        points.Add(new(3, 4));
        Assert.Equal(3, next.Series[0].Points.Count);
        Assert.Equal(new ChartPoint(2, 3), Assert.Single(Assert.Single(next.UpdatesSince(start)!).Points["a"]));
    }
}
