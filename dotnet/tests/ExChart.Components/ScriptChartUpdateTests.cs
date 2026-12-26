using System.Globalization;
using System.Text.Json;
using Bunit;
using ExChart.Engine;
using ExChart.Components;
using Microsoft.JSInterop;
using Xunit;
using ScriptChart = ExChart.Components.ExChart;

namespace ExChart.Components.Tests;

/// <summary>
/// ADR-0938: a chart handed a definition its last was updated to sends the browser what came and nothing it has already, written as the whole would have been;
/// and what the user did on it before the newest arrived still holds, but for what was done on points let go of (spine rule 6).
/// </summary>
public class ScriptChartUpdateTests : BunitContext
{
    private readonly BunitJSModuleInterop _module;
    private readonly BunitJSModuleInterop _chart;
    private readonly JSRuntimeInvocationHandler<bool> _updateBy;

    public ScriptChartUpdateTests()
    {
        _module = JSInterop.SetupModule(invocation => invocation.Identifier == "import"
            && invocation.Arguments[0] is string address && address.Contains("ex-chart-core.min.js", StringComparison.Ordinal));
        _module.Setup<string?>("stamp").SetResult(ScriptCoreAsset.Stamp);
        _chart = _module.SetupModule("attachChart", _ => true);
        _chart.SetupVoid("update", _ => true).SetVoidResult();
        _updateBy = _chart.Setup<bool>("updateBy", _ => true).SetResult(true);
        _chart.SetupVoid("dispose", _ => true).SetVoidResult();
        _chart.SetupVoid("dropRange", _ => true).SetVoidResult();
        _chart.SetupVoid("raiseSelection", _ => true).SetVoidResult();
    }

    private static ChartPoint P(double x, ChartValue? y, object? row = null) => new(x, y) { Row = row };

    private static ChartDefinition Line(params ChartPoint[] points) => new(ChartAxis.Numbers(), [ChartSeries.Of("p", "Price", SeriesKind.Level, points)]);

    private static ChartDefinition Trades(params ChartPoint[] points) => new(ChartAxis.Numbers(), [ChartSeries.Of("t", "Trades", SeriesKind.Observation, points)]);

    private static JsonElement Parsed(object? json)
    {
        using var document = JsonDocument.Parse(Assert.IsType<string>(json));
        return document.RootElement.Clone();
    }

    private ScriptBridge Bridge => Assert.IsType<DotNetObjectReference<ScriptBridge>>(Assert.Single(_module.Invocations["attachChart"]).Arguments[1]).Value;

    private List<JsonElement> Whole => _chart.Invocations["update"].Select(i => Parsed(i.Arguments[0])).Where(u => u.TryGetProperty("definition", out _)).ToList();

    private List<JsonElement> Came => _chart.Invocations["updateBy"].Select(i => Parsed(i.Arguments[0])).ToList();

    private static string Texts(JsonElement of) => of.GetProperty("updates").GetProperty("each")[0].GetProperty("points")[0].GetProperty("texts").GetRawText();

    [Fact] // ADR-0938, CH-78: only what came crosses, in the order it came, under the number of the definition it makes
    public void Only_what_came_crosses()
    {
        var first = Line(P(0, 1), P(1, 2));
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Definition, first));
        var next = first.Updated(ChartUpdate.Of("p", new ChartPoint(2, 3)));
        cut.Render(ps => ps.Add(c => c.Definition, next));
        var sent = Assert.Single(Came);
        Assert.Equal(2, sent.GetProperty("generation").GetInt32());
        Assert.Equal("""
            {"each":[{"points":[{"id":"p","x":[2],"y":[3],"names":null,"rows":null,"parts":null,"texts":[[3,"3"]]}],"bars":[],"from":null,"referenceLines":null,"eventMarks":null,"notes":null}],"texts":null}
            """.Trim(), sent.GetProperty("updates").GetRawText());

        // Two the page let pass between two renders cross as two.
        next = next.Updated(ChartUpdate.Of("p", new ChartPoint(3, 4))).Updated(new ChartUpdate { From = 1, Notes = ["Live"], ReferenceLines = [new ReferenceLine("Last") { At = 4 }] });
        cut.Render(ps => ps.Add(c => c.Definition, next));
        var each = Came[^1].GetProperty("updates").GetProperty("each");
        Assert.Equal([1, 0], each.EnumerateArray().Select(u => u.GetProperty("points").GetArrayLength()));
        Assert.Equal((1, "[\"Live\"]", "Last"), (each[1].GetProperty("from").GetInt32(), each[1].GetProperty("notes").GetRawText(), each[1].GetProperty("referenceLines")[0].GetProperty("name").GetString()));

        // The parameters alone, and then the same again: neither is an update.
        cut.Render(ps => ps.Add(c => c.Title, "Live"));
        cut.Render(ps => ps.Add(c => c.Title, "Live"));
        Assert.Equal((2, 0, 1), (Came.Count, Whole.Count, _chart.Invocations["update"].Count));
    }

    [Fact] // ADR-0938: a definition made another way is another chart, and crosses whole, as does one the last was updated past
    public void What_the_last_was_not_updated_to_crosses_whole()
    {
        var first = Line(P(0, 1), P(1, 2));
        var next = first.Updated(ChartUpdate.Of("p", new ChartPoint(2, 3)));
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Definition, next));
        cut.Render(ps => ps.Add(c => c.Definition, first));
        cut.Render(ps => ps.Add(c => c.Definition, Line(P(0, 1), P(1, 2), P(2, 3))));
        cut.Render(ps => ps.Add(c => c.Definition, next with { ReferenceLines = [new ReferenceLine("Limit") { At = 3 }] }));
        Assert.Empty(Came);
        Assert.Equal(3, Whole.Count);
    }

    [Fact] // ADR-0938, ADR-0420: where the browser has nothing to update, a script having been refused in the chart's place, it is sent the whole
    public void A_browser_with_nothing_to_update_is_sent_the_whole()
    {
        _updateBy.SetResult(false);
        var first = Line(P(0, 1.50m));
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Definition, first));
        cut.Render(ps => ps.Add(c => c.Definition, first.Updated(ChartUpdate.Of("p", new ChartPoint(1, 2.50m)))));
        var whole = Assert.Single(Whole);
        Assert.Equal(2, whole.GetProperty("generation").GetInt32());
        var series = whole.GetProperty("definition").GetProperty("series")[0];
        Assert.Equal(("[0,1]", """[[1.5,"1.50"],[2.5,"2.50"]]"""), (series.GetProperty("x").GetRawText(), series.GetProperty("texts").GetRawText()));
    }

    [Fact] // ADR-0938, ADR-0370 s1: a value that came is written as .NET writes it, a decimal's zeros and a Format's words with it
    public void What_came_is_written_as_the_whole_would_have_been()
    {
        // No decimal yet keeps a zero at its end, and one that comes does.
        var first = Line(P(0, 101.25m));
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Definition, first));
        Assert.Equal("[]", Parsed(Assert.Single(_module.Invocations["attachChart"]).Arguments[2]).GetProperty("definition").GetProperty("series")[0].GetProperty("texts").GetRawText());
        var next = first.Updated(ChartUpdate.Of("p", new ChartPoint(1, 101.50m)));
        cut.Render(ps => ps.Add(c => c.Definition, next));
        Assert.Equal("""[[101.5,"101.50"]]""", Texts(Came[^1]));

        var written = new ChartDefinition(ChartAxis.Numbers(), [Line(P(0, 1)).Series[0] with { Format = v => $"{Convert.ToDouble(v, CultureInfo.InvariantCulture):0.0} bp" }]);
        cut.Render(ps => ps.Add(c => c.Definition, written));
        cut.Render(ps => ps.Add(c => c.Definition, written.Updated(ChartUpdate.Of("p", new ChartPoint(1, 2)))));
        Assert.Equal("""[[2,"2.0 bp"]]""", Texts(Came[^1]));
    }

    [Fact] // ADR-0938, ADR-0909: with a value that came crosses what it is read against, and how far it is from it
    public void What_a_value_is_read_against_is_written_with_it()
    {
        var bars = new ChartDefinition(ChartAxis.Categories(["Rates", "FX"]), [ChartSeries.Of("p", "P&L", SeriesKind.Amount, [P(0, 3.5m), P(1, null)]) with
        {
            Target = new SeriesTarget("Budget", [new(0, 4m), new(1, 2.25m)]),
        }]);
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Definition, bars));
        cut.Render(ps => ps.Add(c => c.Definition, bars.Updated(ChartUpdate.Of("p", new ChartPoint(1, 5.25m)))));
        Assert.Equal("""[[5.25,"5.25"],[2.25,"2.25"],[3,"3"]]""", Texts(Came[^1]));
    }

    [Fact] // ADR-0370 s1, spine rule 1: two values the browser would hold as one are refused as they are in a whole chart, and no longer once the first was let go of
    public void Two_values_held_as_one_are_refused_while_both_are_there()
    {
        var first = Line(P(0, 3.3m), P(1, 2m));
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Definition, first));
        var again = ChartUpdate.Of("p", new ChartPoint(2, 3.30m));
        Assert.Contains("writes the value 3.3 both as \"3.3\" and as \"3.30\"",
            Assert.Throws<NotSupportedException>(() => cut.Render(ps => ps.Add(c => c.Definition, first.Updated(again)))).Message, StringComparison.Ordinal);

        var other = Render<ScriptChart>(ps => ps.Add(c => c.Definition, first));
        var sent = Came.Count + Whole.Count;
        other.Render(ps => ps.Add(c => c.Definition, first.Updated(again with { From = 1 })));
        Assert.Equal(sent + 1, Came.Count + Whole.Count);
    }

    [Fact] // ADR-0938: what a stream let go of is not held for ever, in .NET or in the browser
    public void What_was_let_go_of_is_forgotten()
    {
        var at = Line(P(0, 0.50m, row: 0));
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Definition, at));
        for (var i = 1; i <= 1100; i++)
        {
            at = at.Updated(ChartUpdate.Of("p", P(i, i + 0.50m, row: i)) with { From = i - 1 });
            cut.Render(ps => ps.Add(c => c.Definition, at));
        }
        Assert.Empty(Whole);
        Assert.Equal(1100, Came.Count);
        var trimmed = Came.Select(u => u.GetProperty("updates").GetProperty("texts")).Where(t => t.ValueKind == JsonValueKind.Array).ToList();
        // One chart of two points: what it holds, and nothing of the thousand before.
        Assert.Equal(2, Assert.Single(trimmed)[0].GetProperty("texts").GetArrayLength());
        // The value let go of may come again, written another way.
        at = at.Updated(ChartUpdate.Of("p", P(1101, 0.5m, row: 0m)));
        cut.Render(ps => ps.Add(c => c.Definition, at));
        Assert.Equal("""[[0.5,"0.5"]]""", Texts(Came[^1]));
    }

    [Fact] // ADR-0938, ADR-0258, spine rule 6: a click taken before the newest update arrived is raised, unless its point was let go of
    public async Task A_click_on_an_earlier_update_is_raised_while_its_point_is_held()
    {
        var clicks = new List<ChartPointClick>();
        var trades = Trades(P(1, 5, row: "a"), P(2, 6, row: "b"));
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Definition, trades).Add(c => c.OnPointClick, (ChartPointClick c) => clicks.Add(c)));
        var next = trades.Updated(ChartUpdate.Of("t", P(3, 7, row: "c")));
        cut.Render(ps => ps.Add(c => c.Definition, next));
        await Bridge.Heard("pointClick", Parsed("""{"generation":1,"seriesId":"t","position":2,"row":"b"}"""));
        Assert.Equal([new ChartPointClick("t", 2, "b")], clicks);

        cut.Render(ps => ps.Add(c => c.Definition, next.Updated(new ChartUpdate { From = 3 })));
        await Bridge.Heard("pointClick", Parsed("""{"generation":2,"seriesId":"t","position":2,"row":"b"}"""));
        await Bridge.Heard("pointClick", Parsed("""{"generation":2,"seriesId":"t","position":3,"row":"c"}"""));
        Assert.Equal([new ChartPointClick("t", 2, "b"), new ChartPointClick("t", 3, "c")], clicks);

        // Another chart: what was done on the last holds no longer, however many updates it had.
        cut.Render(ps => ps.Add(c => c.Definition, Trades(P(3, 7, row: "c"))));
        await Bridge.Heard("pointClick", Parsed("""{"generation":3,"seriesId":"t","position":3,"row":"c"}"""));
        Assert.Equal(2, clicks.Count);
    }

    [Fact] // ADR-0938, ADR-0272, spine rule 6: a range narrowed before the newest update arrived is raised, and not returned to the whole
    public async Task A_range_narrowed_on_an_earlier_update_is_raised()
    {
        var ranges = new List<ChartRange?>();
        var line = Line(P(0, 1), P(5, 2));
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Definition, line).Add(c => c.OnRangeChanged, (ChartRange? r) => ranges.Add(r)));
        cut.Render(ps => ps.Add(c => c.Definition, line.Updated(ChartUpdate.Of("p", new ChartPoint(6, 3))).Updated(ChartUpdate.Of("p", new ChartPoint(7, 3)))));
        await Bridge.Heard("rangeChanged", Parsed("""{"generation":1,"raised":1,"range":{"from":0,"to":5}}"""));
        Assert.Equal([new ChartRange(0, 5)], ranges);
        Assert.Empty(_chart.Invocations["dropRange"]);
    }

    [Fact] // ADR-0938, ADR-0935, spine rule 6: a selection made before the newest update arrived is raised without what was let go of since, and is not asked for again
    public async Task A_selection_made_on_an_earlier_update_is_raised_without_what_was_let_go_of()
    {
        var selections = new List<ChartSelection>();
        var trades = Trades(P(1, 5, row: "a"), P(2, 6, row: "b"), P(3, 7, row: "c"));
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Definition, trades).Add(c => c.OnSelectionChanged, (ChartSelection s) => selections.Add(s)));
        cut.Render(ps => ps.Add(c => c.Definition, trades.Updated(new ChartUpdate { From = 2 })));
        await Bridge.Heard("selectionChanged", Parsed("""{"generation":1,"raised":1,"selected":[{"id":"t","positions":[1,3],"rows":["a","c"]}]}"""));
        Assert.Equal([new SelectedPoint("t", 3, "c")], Assert.Single(selections).Points);
        Assert.Empty(_chart.Invocations["raiseSelection"]);
    }

    [Fact] // ADR-0938: what an update brought is marked unless the page wants none
    public void Whether_updates_are_marked_crosses()
    {
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Definition, Line(P(0, 1))));
        Assert.True(Parsed(Assert.Single(_module.Invocations["attachChart"]).Arguments[2]).GetProperty("options").GetProperty("marksUpdates").GetBoolean());
        cut.Render(ps => ps.Add(c => c.MarksUpdates, false));
        Assert.False(Parsed(_chart.Invocations["update"][^1].Arguments[0]).GetProperty("options").GetProperty("marksUpdates").GetBoolean());
    }

    [Fact] // ADR-0963: a chart moves only where the page says so, and as it says
    public void How_a_chart_moves_crosses()
    {
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Definition, Line(P(0, 1))));
        Assert.Equal(JsonValueKind.Null, Parsed(Assert.Single(_module.Invocations["attachChart"]).Arguments[2]).GetProperty("options").GetProperty("motion").ValueKind);
        cut.Render(ps => ps.Add(c => c.Motion, new ChartMotion()));
        Assert.Equal("""{"duration":400,"opening":false}""", Parsed(_chart.Invocations["update"][^1].Arguments[0]).GetProperty("options").GetProperty("motion").GetRawText());
        cut.Render(ps => ps.Add(c => c.Motion, new ChartMotion { Duration = TimeSpan.FromMilliseconds(250), Opening = true }));
        Assert.Equal("""{"duration":250,"opening":true}""", Parsed(_chart.Invocations["update"][^1].Arguments[0]).GetProperty("options").GetProperty("motion").GetRawText());
    }

    [Fact] // ADR-0963: a change takes above 0 and at most five seconds
    public void How_long_a_change_takes_has_its_ends()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => new ChartMotion { Duration = TimeSpan.Zero });
        Assert.Throws<ArgumentOutOfRangeException>(() => new ChartMotion { Duration = TimeSpan.FromMilliseconds(5001) });
        Assert.Equal(TimeSpan.FromSeconds(5), new ChartMotion { Duration = TimeSpan.FromSeconds(5) }.Duration);
    }
}
