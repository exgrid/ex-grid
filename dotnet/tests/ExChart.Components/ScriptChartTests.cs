using System.Globalization;
using System.Text.Json;
using Bunit;
using ExChart.Engine;
using ExChart.Components;
using ExGrid.Components.Tests.Support;
using ExGrid.Testing;
using Microsoft.AspNetCore.Components;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.JSInterop;
using Xunit;
using ScriptChart = ExChart.Components.ExChart;
using ScriptSurface = ExChart.Components.ExSurface;
using ScriptFunction = global::ExGrid.Data.ScriptFunction;

namespace ExChart.Components.Tests;

/// <summary>
/// ADR-0370 section 1: Blazor's ExChart and ExSurface over the Script Core. A definition crosses once for each one the
/// Consumer hands, with the texts its Formats write where they differ from the Script Core's own, and what the chart
/// would ask a .NET function of a value it does not hold is refused by name; a click hands back the Row Key the point
/// was handed in with, and one taken on a definition since replaced is not raised (spine rule 6).
/// </summary>
public class ScriptChartTests : BunitContext
{
    private readonly BunitJSModuleInterop _module;
    private readonly BunitJSModuleInterop _chart;
    private readonly BunitJSModuleInterop _surface;

    public ScriptChartTests()
    {
        _module = JSInterop.SetupModule(invocation => invocation.Identifier == "import"
            && invocation.Arguments[0] is string address && address.Contains("ex-chart-core.min.js", StringComparison.Ordinal));
        _module.Setup<string?>("stamp").SetResult(ScriptCoreAsset.Stamp);
        _chart = _module.SetupModule("attachChart", _ => true);
        _chart.SetupVoid("update", _ => true).SetVoidResult();
        _chart.SetupVoid("dispose", _ => true).SetVoidResult();
        _chart.SetupVoid("dropRange", _ => true).SetVoidResult();
        _chart.SetupVoid("raiseSelection", _ => true).SetVoidResult();
        _surface = _module.SetupModule("attachSurface", _ => true);
        _surface.SetupVoid("update", _ => true).SetVoidResult();
        _surface.SetupVoid("dispose", _ => true).SetVoidResult();
    }

    private static ChartPoint P(double x, double y, object? row = null) => new(x, ChartValue.Of(y)) { Row = row };

    private static ChartDefinition Bonds(params ChartPoint[] points) =>
        new(ChartAxis.Numbers("Years"), [ChartSeries.Of("bonds", "Bonds", SeriesKind.Observation, points)]);

    private static JsonElement Parsed(object? json)
    {
        using var document = JsonDocument.Parse(Assert.IsType<string>(json));
        return document.RootElement.Clone();
    }

    private JsonElement Attached(BunitJSModuleInterop module, string function) => Parsed(Assert.Single(_module.Invocations[function]).Arguments[2]);

    private DotNetObjectReference<ScriptBridge> Bridge(string function)
        => Assert.IsType<DotNetObjectReference<ScriptBridge>>(Assert.Single(_module.Invocations[function]).Arguments[1]);

    [Fact] // ADR-0123 / ADR-0370 s1: the bundled module ExChart.Components imports answers the stamp the components are built with, at the version its address carries
    public void The_script_core_module_is_the_one_the_components_were_built_with()
    {
        const string module = "ex-chart-core.min.js";
        var stamp = ScriptCoreAsset.Stamp;
        var shipped = File.ReadAllText(ShippedFiles.PathOf("ExChart", module));
        Assert.StartsWith($"/*! ex-chart-core.js sha256:{stamp} ", shipped, StringComparison.Ordinal);
        Assert.Contains($"\"{stamp}\"", shipped, StringComparison.Ordinal);
        Assert.Equal(ScriptCoreAsset.Version, ShippedFiles.Version("ExChart", module));
        Assert.Contains($"sourceMappingURL={module}.map", shipped, StringComparison.Ordinal);
        // What it takes of the grid core comes from the Shared Script ExGrid ships, at the address its stamp names, which the
        // module expects (ADR-0411): from its first file alone, so a page with a chart and no grid loads no grid (ADR-1023).
        var shared = System.Text.RegularExpressions.Regex.Match(File.ReadAllText(ShippedFiles.PathOf("ExGrid", "ex-grid-base.min.js")),
            "^/\\*! ex-grid-base\\.js sha256:(?<stamp>[0-9a-f]{64}) ").Groups["stamp"].Value;
        Assert.Matches("^[0-9a-f]{64}$", shared);
        Assert.Contains($"\"{shared}\"", shipped, StringComparison.Ordinal);
        var (chunk, later) = BesideTheModule(shipped);
        Assert.Contains($"from\"../ExGrid/ex-grid-base.min.js?v={shared[..12]}\"", chunk, StringComparison.Ordinal);
        Assert.All([shipped, chunk, later], text => Assert.DoesNotContain("ex-grid-script", text, StringComparison.Ordinal));
    }

    [Fact] // ADR-1024: the module imports what draws every chart, and only names the script with what a page asks for later; both are served under names that say what they hold
    public void The_module_loads_the_later_script_only_when_it_is_asked_for()
    {
        var shipped = File.ReadAllText(ShippedFiles.PathOf("ExChart", "ex-chart-core.min.js"));
        var (chunk, later) = BesideTheModule(shipped);
        // Every import of the later script is one a call makes, the module's and the chunk's alike.
        Assert.All([shipped, chunk], text => Assert.DoesNotMatch("from\"\\./ex-chart-core-later-", text));
        Assert.Matches("import\\(\"\\./ex-chart-core-later-[A-Z0-9]{8}\\.min\\.js\"\\)", chunk);
        // What only a few charts need stands in it: the surface, the drawing tools and what a file is saved with.
        Assert.Contains("ex-chart-surface-box", later, StringComparison.Ordinal);
        Assert.DoesNotContain("ex-chart-surface-box", shipped + chunk, StringComparison.Ordinal);
    }

    /// <summary>The two scripts beside the module, as the module names them: what it and the later script both read, and the later script.</summary>
    private static (string Chunk, string Later) BesideTheModule(string module)
    {
        string Named(string text, string part)
        {
            var name = Assert.Single(System.Text.RegularExpressions.Regex.Matches(text, $"ex-chart-core-{part}-[A-Z0-9]{{8}}\\.min\\.js").Select(match => match.Value).Distinct());
            var file = File.ReadAllText(ShippedFiles.PathOf("ExChart", name));
            Assert.Contains($"sourceMappingURL={name}.map", file, StringComparison.Ordinal);
            return file;
        }
        var chunk = Named(module, "chunk");
        return (chunk, Named(chunk, "later"));
    }

    [Fact] // ADR-0370 s1: the definition crosses with the attach, and again only when the Consumer hands another
    public void The_definition_crosses_once_for_each_one_handed()
    {
        var first = Bonds(P(0, 1), P(1, 2));
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Definition, first));
        var attach = Attached(_module, "attachChart");
        Assert.Equal(1, attach.GetProperty("generation").GetInt32());
        Assert.Equal("observation", attach.GetProperty("definition").GetProperty("series")[0].GetProperty("kind").GetString());

        cut.Render(ps => ps.Add(c => c.Definition, first).Add(c => c.Title, "Bonds"));
        var update = Parsed(Assert.Single(_chart.Invocations["update"]).Arguments[0]);
        Assert.False(update.TryGetProperty("definition", out _));
        Assert.Equal("Bonds", update.GetProperty("options").GetProperty("title").GetString());

        cut.Render(ps => ps.Add(c => c.Definition, Bonds(P(0, 3))).Add(c => c.Title, "Bonds"));
        var replaced = Parsed(_chart.Invocations["update"][^1].Arguments[0]);
        Assert.Equal(2, replaced.GetProperty("generation").GetInt32());

        // The same parameters again cross nothing.
        cut.Render(ps => ps.Add(c => c.Title, "Bonds"));
        Assert.Equal(2, _chart.Invocations["update"].Count);
    }

    [Fact] // ADR-0370 s1: a value a Format writes another way crosses as its text; one written as the Script Core writes it crosses as the number alone
    public void A_Format_crosses_as_the_texts_it_writes_where_they_differ()
    {
        var series = ChartSeries.Of("amount", "Amount", SeriesKind.Level, [new(0, 3.30m), new(1, 5m), new(2, 2.5)]);
        var (json, _) = ChartWire.Definition(new ChartDefinition(ChartAxis.Numbers(), [series]));
        var texts = Parsed(json).GetProperty("series")[0].GetProperty("texts");
        // A decimal keeps the digits it was handed in with, as C#'s own writing does.
        Assert.Equal("""[[3.3,"3.30"]]""", texts.GetRawText());

        var percent = series with { Format = v => Convert.ToDouble(v, CultureInfo.InvariantCulture).ToString("0.0", CultureInfo.InvariantCulture) + "%" };
        var (written, _) = ChartWire.Definition(new ChartDefinition(ChartAxis.Numbers(), [percent]));
        Assert.Equal("""[[3.3,"3.3%"],[5,"5.0%"],[2.5,"2.5%"]]""", Parsed(written).GetProperty("series")[0].GetProperty("texts").GetRawText());
    }

    [Fact] // ADR-0370 s1, spine rule 1: what the chart would ask a .NET function of a value it does not hold is refused by name
    public void What_the_chart_would_ask_a_function_of_is_refused_by_name()
    {
        var axisFormat = new ChartDefinition(ChartAxis.Numbers() with { Format = x => $"{x}y" }, [ChartSeries.Of("a", "A", SeriesKind.Level, [P(0, 1), P(1, 2)])]);
        Assert.Contains("axis has a Format", Assert.Throws<NotSupportedException>(() => ChartWire.Definition(axisFormat)).Message, StringComparison.Ordinal);

        var sampled = new ChartDefinition(ChartAxis.Numbers(), [ChartSeries.Sampled("f", "Fitted", SeriesKind.Level, 0, 1, x => ChartValue.Of(x))]);
        Assert.Contains("'Fitted' is sampled from a .NET function", Assert.Throws<NotSupportedException>(() => ChartWire.Definition(sampled)).Message, StringComparison.Ordinal);

        // 3.3 and 3.30 are one number in the browser, and the Format writes them apart.
        var both = new ChartDefinition(ChartAxis.Numbers(), [ChartSeries.Of("a", "A", SeriesKind.Level, [new(0, 3.3m), new(1, 3.30m)])]);
        Assert.Contains("writes the value 3.3 both as \"3.3\" and as \"3.30\"", Assert.Throws<NotSupportedException>(() => ChartWire.Definition(both)).Message, StringComparison.Ordinal);

        var keys = Bonds(P(0, 1, row: 1), P(1, 2, row: 1.0m));
        Assert.Contains("Row Keys 1 (Int32) and 1.0 (Decimal)", Assert.Throws<NotSupportedException>(() => ChartWire.Definition(keys)).Message, StringComparison.Ordinal);
    }

    [Fact] // ADR-0258 / ADR-0370 s1 / spine rule 6: a click hands back the Row Key the point was handed in with; one taken on a definition since replaced is not raised
    public async Task A_click_hands_back_its_Row_Key_and_one_on_a_replaced_definition_is_not_raised()
    {
        var key = new DateOnly(2026, 10, 1);
        var clicks = new List<ChartPointClick>();
        var cut = Render<ScriptChart>(ps => ps
            .Add(c => c.Definition, Bonds(P(0, 1, row: key), P(1, 2, row: "b")))
            .Add(c => c.OnPointClick, (ChartPointClick c) => clicks.Add(c)));
        var rows = Attached(_module, "attachChart").GetProperty("definition").GetProperty("series")[0].GetProperty("rows");
        // A key that is neither text, a number nor a Boolean crosses as C# writes it into a sentence, invariantly.
        Assert.Equal("""["10/01/2026","b"]""", rows.GetRawText());
        Assert.Equal("pointClick", Attached(_module, "attachChart").GetProperty("options").GetProperty("hears")[0].GetString());

        var bridge = Bridge("attachChart").Value;
        await bridge.Heard("pointClick", Parsed("""{"generation":1,"seriesId":"bonds","position":0,"row":"10/01/2026"}"""));
        Assert.Equal([new ChartPointClick("bonds", 0, key)], clicks);

        cut.Render(ps => ps.Add(c => c.Definition, Bonds(P(0, 1, row: "a"))));
        await bridge.Heard("pointClick", Parsed("""{"generation":1,"seriesId":"bonds","position":1,"row":"b"}"""));
        Assert.Single(clicks);
    }

    [Fact] // ADR-0272 / ADR-0370 s1: the range the user narrowed is raised in the data's terms, an open end absent
    public async Task A_range_is_raised_in_the_datas_terms()
    {
        var ranges = new List<ChartRange?>();
        var cut = Render<ScriptChart>(ps => ps
            .Add(c => c.Definition, Bonds(P(0, 1), P(5, 2)))
            .Add(c => c.Range, new ChartRange(1, null))
            .Add(c => c.OnRangeChanged, (ChartRange? r) => ranges.Add(r)));
        Assert.Equal("""{"from":1}""", Attached(_module, "attachChart").GetProperty("options").GetProperty("range").GetRawText());

        var bridge = Bridge("attachChart").Value;
        await bridge.Heard("rangeChanged", Parsed("""{"generation":1,"raised":1,"range":{"from":2,"to":4}}"""));
        await bridge.Heard("rangeChanged", Parsed("""{"generation":1,"raised":2,"range":null}"""));
        Assert.Equal([new ChartRange(2, 4), null], ranges);

        // ADR-0272, spine rule 6: narrowed on data the Consumer replaced before the release reached .NET, the range is
        // refused, and the browser is told to return the range of that definition to the whole.
        cut.Render(ps => ps.Add(c => c.Definition, Bonds(P(0, 3), P(5, 4))));
        await bridge.Heard("rangeChanged", Parsed("""{"generation":1,"raised":3,"range":{"from":2,"to":4}}"""));
        Assert.Equal(2, ranges.Count);
        Assert.Equal(1, Assert.Single(_chart.Invocations["dropRange"]).Arguments[0]);
    }

    [Fact] // ADR-0933, spine rule 6: what the page made of a range crosses once it has answered, under that range's number, so that one written before undoes nothing done since; and what zooms the chart crosses
    public async Task ADR0933_a_range_is_handed_back_under_the_number_it_was_raised_with()
    {
        IRenderedComponent<ScriptChart>? cut = null;
        cut = Render<ScriptChart>(ps => ps
            .Add(c => c.Definition, Bonds(P(0, 1), P(5, 2)))
            .Add(c => c.Zoom, ChartZoom.Wheel)
            .Add(c => c.OnRangeChanged, (ChartRange? r) => cut!.Render(again => again.Add(c => c.Range, r))));
        var options = Attached(_module, "attachChart").GetProperty("options");
        Assert.Equal((0, "wheel"), (options.GetProperty("rangeHeard").GetInt32(), options.GetProperty("zoom").GetString()));

        await Bridge("attachChart").Value.Heard("rangeChanged", Parsed("""{"generation":1,"raised":1,"range":{"from":0,"to":5}}"""));
        var sent = _chart.Invocations["update"].Select(i => Parsed(i.Arguments[0]).GetProperty("options")).ToArray();
        Assert.All(sent[..^1], o => Assert.Equal(0, o.GetProperty("rangeHeard").GetInt32()));
        Assert.Equal((1, """{"from":0,"to":5}"""), (sent[^1].GetProperty("rangeHeard").GetInt32(), sent[^1].GetProperty("range").GetRawText()));

        cut.Render(ps => ps.Add(c => c.Zoom, ChartZoom.None));
        Assert.Equal("none", Parsed(_chart.Invocations["update"][^1].Arguments[0]).GetProperty("options").GetProperty("zoom").GetString());
        cut.Render(ps => ps.Add(c => c.Zoom, ChartZoom.WithCtrl));
        Assert.Equal("withCtrl", Parsed(_chart.Invocations["update"][^1].Arguments[0]).GetProperty("options").GetProperty("zoom").GetString());
    }

    [Fact] // ADR-0937: the page holds the names gone into; the whole new list is raised, and what the page answers goes back with the definition of what is there
    public async Task ADR0937_what_was_opened_is_raised_whole_and_handed_back()
    {
        static ChartDefinition Bars(IReadOnlyList<int> opens, params string[] names) =>
            new(ChartAxis.Categories(names) with { Opens = opens.ToEquatableList() }, [ChartSeries.Of("pnl", "P&L", SeriesKind.Amount, [.. names.Select((_, i) => P(i, i + 1))])]);
        IReadOnlyList<string>? raised = null;
        var cut = Render<ScriptChart>(ps => ps
            .Add(c => c.Definition, Bars([0], "Americas", "Asia"))
            .Add(c => c.OnOpenedChanged, (IReadOnlyList<string> opened) => raised = opened));
        var first = Attached(_module, "attachChart");
        Assert.Equal("""["openedChanged"]""", first.GetProperty("options").GetProperty("hears").GetRawText());
        Assert.Equal("[]", first.GetProperty("options").GetProperty("opened").GetRawText());
        Assert.Equal("[0]", first.GetProperty("definition").GetProperty("axis").GetProperty("opens").GetRawText());

        await Bridge("attachChart").Value.Heard("openedChanged", Parsed("""["Americas"]"""));
        Assert.Equal(["Americas"], raised);
        cut.Render(ps => ps.Add(c => c.Definition, Bars([], "Rates", "Credit")).Add(c => c.Opened, raised));
        var sent = Parsed(_chart.Invocations["update"][^1].Arguments[0]);
        Assert.Equal("""["Americas"]""", sent.GetProperty("options").GetProperty("opened").GetRawText());
        Assert.Equal("[]", sent.GetProperty("definition").GetProperty("axis").GetProperty("opens").GetRawText());

        // Named on data the page has replaced since, the names mean what they did.
        cut.Render(ps => ps.Add(c => c.Definition, Bars([], "Rates", "Credit", "FX")));
        await Bridge("attachChart").Value.Heard("openedChanged", Parsed("[]"));
        Assert.Empty(raised!);
    }

    [Fact] // ADR-0931: the series the user follows is raised, and null when it is let go; the page's and whether any is followed cross
    public async Task ADR0931_the_followed_series_is_raised_and_the_pages_crosses()
    {
        var raised = new List<string?>();
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Definition, Bonds(P(0, 1), P(1, 2))).Add(c => c.OnFollowedSeriesChanged, (string? series) => raised.Add(series)));
        var options = Attached(_module, "attachChart").GetProperty("options");
        Assert.Equal("""["followedSeriesChanged"]""", options.GetProperty("hears").GetRawText());
        Assert.True(options.GetProperty("followsSeries").GetBoolean());
        Assert.Equal(JsonValueKind.Null, options.GetProperty("followedSeries").ValueKind);

        await Bridge("attachChart").Value.Heard("followedSeriesChanged", Parsed("\"bonds\""));
        await Bridge("attachChart").Value.Heard("followedSeriesChanged", Parsed("null"));
        Assert.Equal(["bonds", null], raised);

        cut.Render(ps => ps.Add(c => c.FollowsSeries, false).Add(c => c.FollowedSeries, "bonds"));
        options = Parsed(_chart.Invocations["update"][^1].Arguments[0]).GetProperty("options");
        Assert.False(options.GetProperty("followsSeries").GetBoolean());
        Assert.Equal("bonds", options.GetProperty("followedSeries").GetString());
    }

    [Fact] // ADR-0932: charts handed one Chart Sync are told one name, which no other has, and one handed none is told none
    public void ADR0932_charts_handed_one_sync_are_told_one_name()
    {
        var (sync, other) = (new ChartSync(), new ChartSync());
        string? Told(ChartSync? handed)
        {
            Render<ScriptChart>(ps => ps.Add(c => c.Definition, Bonds(P(0, 3), P(5, 4))).Add(c => c.Sync, handed));
            return Parsed(_module.Invocations["attachChart"][^1].Arguments[2]).GetProperty("options").GetProperty("sync").GetString();
        }
        var name = Told(sync);
        Assert.False(string.IsNullOrEmpty(name));
        Assert.Equal(name, Told(sync));
        Assert.NotEqual(name, Told(other));
        Assert.Null(Told(null));
    }

    [Fact] // ADR-0935: the points the user selected are raised whole with the Row Keys the points were handed in with, and what the page holds goes back by series
    public async Task ADR0935_the_selection_is_raised_and_handed_back()
    {
        var (first, second) = (new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 2));
        var selections = new List<ChartSelection>();
        IRenderedComponent<ScriptChart>? cut = null;
        cut = Render<ScriptChart>(ps => ps
            .Add(c => c.Definition, Bonds(P(0, 1, row: first), P(5, 2, row: second)))
            .Add(c => c.Selected, new ChartSelection(new[] { new SelectedPoint("bonds", 5, second), new SelectedPoint("curve", 1) }.ToEquatableList()))
            .Add(c => c.OnSelectionChanged, (ChartSelection s) =>
            {
                selections.Add(s);
                // As a page takes it: its render hands the selection back while the handler still runs.
                cut!.Render(again => again.Add(c => c.Selected, s));
            }));
        var options = Attached(_module, "attachChart").GetProperty("options");
        Assert.Equal("selectionChanged", options.GetProperty("hears")[0].GetString());
        Assert.Equal("[{\"id\":\"bonds\",\"positions\":[5],\"rows\":[\"10/02/2026\"]},{\"id\":\"curve\",\"positions\":[1],\"rows\":null}]", options.GetProperty("selected").GetRawText());
        Assert.Equal(0, options.GetProperty("selectionHeard").GetInt32());

        var bridge = Bridge("attachChart").Value;
        await bridge.Heard("selectionChanged", Parsed("""{"generation":1,"raised":1,"selected":[{"id":"bonds","positions":[0,5],"rows":["10/01/2026","10/02/2026"]}]}"""));
        var both = new ChartSelection(new[] { new SelectedPoint("bonds", 0, first), new SelectedPoint("bonds", 5, second) }.ToEquatableList());
        Assert.Equal([both], selections);
        // Spine rule 6: what the page made of it crosses once it has answered, under the number of the selection it answers; before that, none.
        var sent = _chart.Invocations["update"].Select(i => Parsed(i.Arguments[0]).GetProperty("options")).ToArray();
        Assert.All(sent[..^1], o => Assert.Equal((0, JsonValueKind.Null), (o.GetProperty("selectionHeard").GetInt32(), o.GetProperty("selected").ValueKind)));
        Assert.Equal(1, sent[^1].GetProperty("selectionHeard").GetInt32());
        Assert.Equal("[0,5]", sent[^1].GetProperty("selected")[0].GetProperty("positions").GetRawText());

        await bridge.Heard("selectionChanged", Parsed("""{"generation":1,"raised":2,"selected":[]}"""));
        Assert.Equal(ChartSelection.None, selections[^1]);
    }

    // One of every member, and one of each kind with the fewest.
    private static readonly ChartSketches Drawn = new(new Sketch[]
    {
        new("1", SketchKind.Line, new() { At = 739_852.5, Value = 98 }) { To = new() { At = 739_855, Value = 1e-9 }, Text = "Trend “介入”", Tone = ReferenceTone.Negative, Panel = "Rates", Axis = AxisSide.Right },
        new("2", SketchKind.Level, new() { Value = 100 }),
        new("3", SketchKind.Upright, new() { At = 2, Name = "FX" }),
        new("4", SketchKind.Note, new() { At = 2, Name = "FX", Value = -1.5 }) { Text = "Ask Sato" },
    }.ToEquatableList());

    [Fact] // ADR-0942, CH-83: what is drawn is the same JSON a React page keeps, there and back
    public void ADR0942_the_list_is_the_json_the_script_core_writes()
    {
        var json = Drawn.ToJson();
        Assert.Equal(Drawn, ChartSketches.FromJson(json));
        Assert.Equal("""{"id":"2","kind":"level","from":{"value":100}}""", Parsed(json)[1].GetRawText());
        Assert.Equal("""{"id":"3","kind":"upright","from":{"at":2,"name":"FX"}}""", Parsed(json)[2].GetRawText());
        Assert.Equal(["id", "kind", "panel", "axis", "from", "to", "text", "tone"], Parsed(json)[0].EnumerateObject().Select(m => m.Name));
        Assert.Equal(ChartSketches.None, ChartSketches.FromJson("[]"));
        Assert.Throws<ArgumentException>(() => new ChartSketches(new[] { new Sketch("1", SketchKind.Level, new() { Value = double.NaN }) }.ToEquatableList()).ToJson());
    }

    [Theory] // ADR-0942, spine rule 1: a list kept by something else is refused by the place of what is wrong with it, and nothing of it is dropped or guessed
    [InlineData("{}", "array")]
    [InlineData("""[{"id":"1","kind":"level","from":{"value":1}},{"kind":"level","from":{"value":1}}]""", "[1] has no id")]
    [InlineData("""[{"id":"1","kind":"Level","from":{"value":1}}]""", "[0].kind is 'Level', which is none of line, arrow, level")]
    [InlineData("""[{"id":"1","kind":"level"}]""", "[0] has no from")]
    [InlineData("""[{"id":"1","kind":"level","from":{"value":"1"}}]""", "[0].from.value is no number")]
    [InlineData("""[{"id":"1","kind":"level","from":{"value":1},"width":2}]""", "[0] has a member 'width'")]
    [InlineData("""[{"id":"1","kind":"level","from":{"value":1},"tone":null}]""", "[0].tone is no text")]
    public void ADR0942_what_is_no_list_of_sketches_is_refused_by_name(string json, string why)
        => Assert.Contains(why, Assert.Throws<JsonException>(() => ChartSketches.FromJson(json)).Message, StringComparison.Ordinal);

    [Fact] // ADR-0942, CH-83, spine rule 6: what the user drew is raised whole and goes back under its number, and one drawn on a definition since replaced is raised all the same
    public async Task ADR0942_the_sketches_are_raised_and_handed_back()
    {
        var heard = new List<ChartSketches>();
        IRenderedComponent<ExChart>? cut = null;
        cut = Render<ExChart>(p => p.Add(c => c.Definition, Bonds(P(0, 1), P(5, 2))).Add(c => c.Sketches, Drawn)
            .Add(c => c.OnSketchesChanged, (ChartSketches s) =>
            {
                heard.Add(s);
                cut!.Render(again => again.Add(c => c.Sketches, s));
            }));
        var options = Attached(_module, "attachChart").GetProperty("options");
        Assert.Equal((Drawn.ToJson(), 0, "sketchesChanged"),
            (options.GetProperty("sketches").GetRawText(), options.GetProperty("sketchesHeard").GetInt32(), options.GetProperty("hears")[0].GetString()));

        cut.Render(p => p.Add(c => c.Definition, Bonds(P(0, 3))));
        var left = new ChartSketches(Drawn.Items.Skip(1).ToEquatableList());
        await Bridge("attachChart").Value.Heard("sketchesChanged", Parsed($$"""{"raised":1,"sketches":{{left.ToJson()}}}"""));
        Assert.Equal([left], heard);
        var sent = _chart.Invocations["update"].Select(i => Parsed(i.Arguments[0]).GetProperty("options")).ToArray();
        Assert.All(sent[..^1], o => Assert.Equal(0, o.GetProperty("sketchesHeard").GetInt32()));
        Assert.Equal((left.ToJson(), 1), (sent[^1].GetProperty("sketches").GetRawText(), sent[^1].GetProperty("sketchesHeard").GetInt32()));
    }

    [Fact] // ADR-0935, spine rule 6: a selection made on data the page replaced before it learned of it is not raised with the old rows' keys; the browser is asked for it again
    public async Task ADR0935_a_selection_made_on_replaced_data_is_asked_for_again()
    {
        var selections = new List<ChartSelection>();
        var cut = Render<ScriptChart>(ps => ps
            .Add(c => c.Definition, Bonds(P(0, 1, row: "a"), P(5, 2, row: "b")))
            .Add(c => c.OnSelectionChanged, (ChartSelection s) => selections.Add(s)));
        cut.Render(ps => ps.Add(c => c.Definition, Bonds(P(0, 1, row: "a"))));
        var bridge = Bridge("attachChart").Value;
        await bridge.Heard("selectionChanged", Parsed("""{"generation":1,"raised":1,"selected":[{"id":"bonds","positions":[5],"rows":["b"]}]}"""));
        Assert.Empty(selections);
        Assert.Single(_chart.Invocations["raiseSelection"]);
        await bridge.Heard("selectionChanged", Parsed("""{"generation":2,"raised":2,"selected":[{"id":"bonds","positions":[0],"rows":["a"]}]}"""));
        Assert.Equal([new SelectedPoint("bonds", 0, "a")], Assert.Single(selections).Points);
    }

    [Fact] // ADR-0935, spine rule 1: a point that stands nowhere is refused by name, never handed on as a text the browser would compare with nothing
    public void ADR0935_a_selected_point_at_no_position_is_refused() =>
        Assert.Contains("'bonds' stands at NaN", Assert.Throws<ArgumentException>(() => Render<ScriptChart>(ps => ps
            .Add(c => c.Definition, Bonds(P(0, 1)))
            .Add(c => c.Selected, new ChartSelection(new[] { new SelectedPoint("bonds", double.NaN) }.ToEquatableList())))).Message, StringComparison.Ordinal);

    [Fact] // ADR-0123: a module of another version is refused, and the root says so in the built-in words
    public void A_module_of_another_version_is_refused()
    {
        _module.Setup<string?>("stamp").SetResult("another");
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Definition, Bonds(P(0, 1))));
        cut.WaitForAssertion(() => Assert.Equal("alert", cut.Find(".ex-chart-script-notice").GetAttribute("role")));
        Assert.Empty(_module.Invocations["attachChart"]);
    }

    [Theory] // A11Y-20's note of 2026-12-26: the element a chart and a surface are drawn in is Busy and says it is mounting until the script has attached, and a refused script's says neither
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public void A11Y20_the_mount_is_busy_until_the_script_attaches_and_a_refused_one_is_not(bool isSurface, bool isRefused)
    {
        var stamp = _module.Setup<string?>("stamp");
        IRenderedComponent<IComponent> cut = isSurface
            ? Render<ScriptSurface>(ps => ps.Add(c => c.Definition, Vol()))
            : Render<ScriptChart>(ps => ps.Add(c => c.Definition, Bonds(P(0, 1))));

        var mount = cut.Find("[data-ex-mounting='chart']");
        Assert.Equal("true", mount.GetAttribute("aria-busy"));

        stamp.SetResult(isRefused ? new string('0', 64) : ScriptCoreAsset.Stamp);

        cut.WaitForAssertion(() => Assert.Empty(cut.FindAll("[data-ex-mounting]")));
        Assert.Empty(cut.FindAll("[aria-busy]"));
        Assert.Equal(isRefused ? 1 : 0, cut.FindAll(".ex-chart-script-notice").Count);
        Assert.Equal(isRefused ? 0 : 1, _module.Invocations[isSurface ? "attachSurface" : "attachChart"].Count);
    }

    [Theory] // ADR-0123, ERR-10: a script whose load the circuit calls off, as it does one it has waited a minute for, is refused as one that does not load is, never left busy and silent
    [InlineData(false)]
    [InlineData(true)]
    public void ADR0123_a_script_whose_load_the_circuit_calls_off_is_refused_and_said(bool isSurface)
    {
        var stamp = _module.Setup<string?>("stamp");
        IRenderedComponent<IComponent> cut = isSurface
            ? Render<ScriptSurface>(ps => ps.Add(c => c.Definition, Vol()))
            : Render<ScriptChart>(ps => ps.Add(c => c.Definition, Bonds(P(0, 1))));

        stamp.SetException(new TaskCanceledException("The import took longer than the circuit waits."));

        cut.WaitForAssertion(() => Assert.Single(cut.FindAll(".ex-chart-script-notice")));
        Assert.Empty(cut.FindAll("[aria-busy]"));
        Assert.Empty(_module.Invocations[isSurface ? "attachSurface" : "attachChart"]);
    }

    [Fact] // A11Y-20's note of 2026-12-26, ADR-0344: a chart that reads a source is mounting no longer once the script has attached, and Busy still until the answer
    public void A11Y20_a_chart_that_reads_a_source_stays_busy_once_it_has_attached()
    {
        var stamp = _module.Setup<string?>("stamp");
        var source = new Gated(Ticks());
        var cut = FromSpec(source);
        Assert.Equal("true", cut.Find("[data-ex-mounting='chart']").GetAttribute("aria-busy"));

        stamp.SetResult(ScriptCoreAsset.Stamp);
        cut.WaitForAssertion(() => Assert.Empty(cut.FindAll("[data-ex-mounting]")));
        Assert.Equal("true", cut.Find("div").GetAttribute("aria-busy"));

        source.Answer(0);
        cut.WaitForAssertion(() => Assert.Null(cut.Find("div").GetAttribute("aria-busy")));
    }

    [Fact] // ADR-0123, ERR-9: the script is imported by the host's fingerprinted address where it knows one, else by the plain one with the shipped file's version
    public void ERR9_the_script_is_imported_by_an_address_that_moves_with_its_content()
    {
        Render<ScriptSurface>(ps => ps.Add(c => c.Definition, Vol()));
        AddAsset("_content/ExChart/vmw8r6y1tt/ex-chart-core.min.js", "_content/ExChart/ex-chart-core.min.js");
        Render<ScriptSurface>(ps => ps.Add(c => c.Definition, Vol()));

        Assert.Equal(["./_content/ExChart/ex-chart-core.min.js?v=" + global::ExChart.Components.ScriptCoreAsset.Version, "./_content/ExChart/vmw8r6y1tt/ex-chart-core.min.js"],
            JSInterop.Invocations["import"].Select(import => import.Arguments[0]));
    }

    [Fact] // ADR-0370 s1, spine rule 6: events are handed one at a time in the order raised; one .NET cannot read and one whose handler throws fail the component in their turn, and the one after them is handed still
    public async Task The_surfaces_events_are_handed_one_at_a_time_and_a_failed_one_holds_up_none_after_it()
    {
        var holding = new TaskCompletionSource();
        var failures = new List<string>();
        var heard = new List<SurfaceView>();
        var cut = Render<ScriptSurface>(ps => ps.Add(c => c.Definition, Vol()).Add(c => c.OnViewChanged, async (SurfaceView view) =>
        {
            heard.Add(view);
            if (heard.Count == 1)
                await holding.Task;
            // The renderer answers the failure raised last.
            if (Renderer.UnhandledException.IsCompleted)
                failures.Add((await Renderer.UnhandledException).Message);
            if (heard.Count == 2)
                throw new InvalidOperationException("The handler failed.");
        }));
        Task Raise(string kind, string payload) => cut.InvokeAsync(() => Bridge("attachSurface").Value.Heard(kind, Parsed(payload)));

        var first = Raise("viewChanged", """{"generation":1,"yaw":-30,"pitch":28,"zoom":1,"panX":0,"panY":0}""");
        await Raise("noSuchEvent", "null");
        await Raise("viewChanged", """{"generation":1,"yaw":-25,"pitch":28,"zoom":1,"panX":0,"panY":0}""");
        await Raise("viewChanged", """{"generation":1,"yaw":-30,"pitch":28,"zoom":1,"panX":0,"panY":0}""");
        Assert.Single(heard);
        Assert.False(first.IsCompleted);
        Assert.False(Renderer.UnhandledException.IsCompleted);

        holding.SetResult();
        await first;
        Assert.Equal([SurfaceView.Default with { Yaw = -30 }, SurfaceView.Default with { Yaw = -25 }, SurfaceView.Default with { Yaw = -30 }], heard);
        Assert.Equal(["Internal: the Script Core raised an event of the kind 'noSuchEvent'.", "The handler failed."], failures);
    }

    [Fact] // ADR-0370 s1, spine rule 6: an event still waiting for its turn when the surface is disposed is handed to nobody
    public async Task An_event_waiting_as_the_surface_is_disposed_is_handed_to_nobody()
    {
        var holding = new TaskCompletionSource();
        var heard = new List<SurfaceView>();
        var cut = Render<ScriptSurface>(ps => ps.Add(c => c.Definition, Vol()).Add(c => c.OnViewChanged, async (SurfaceView view) =>
        {
            heard.Add(view);
            await holding.Task;
        }));
        Task Raise(string kind, string payload) => cut.InvokeAsync(() => Bridge("attachSurface").Value.Heard(kind, Parsed(payload)));
        var first = Raise("viewChanged", """{"generation":1,"yaw":-30,"pitch":28,"zoom":1,"panX":0,"panY":0}""");
        await Raise("viewChanged", """{"generation":1,"yaw":-25,"pitch":28,"zoom":1,"panX":0,"panY":0}""");

        await DisposeComponentsAsync();
        holding.SetResult();
        await first;

        Assert.Equal([SurfaceView.Default with { Yaw = -30 }], heard);
        Assert.False(Renderer.UnhandledException.IsCompleted);
    }

    [Fact] // ADR-0370 s1: a circuit that is closing calls off the dispose it was sent, and the component lets go quietly
    public async Task A_dispose_the_closing_circuit_calls_off_is_not_raised()
    {
        _surface.SetupVoid("dispose", _ => true).SetCanceled();
        Render<ScriptSurface>(ps => ps.Add(c => c.Definition, Vol()));
        Assert.Single(_module.Invocations["attachSurface"]);
        await DisposeComponentsAsync();
        Assert.Single(_surface.Invocations["dispose"]);
        Assert.False(Renderer.UnhandledException.IsCompleted);
    }

    [Fact] // ADR-0282, ADR-0005: the drawing's SVG text, held by the browser when it is larger than a message, is taken whole
    public async Task The_svg_text_held_by_the_browser_is_taken_whole()
    {
        var cut = Render<ScriptSurface>(ps => ps.Add(c => c.Definition, Vol()));
        var svg = "<svg>" + new string('x', 40_000) + "</svg>";
        var json = JsonSerializer.Serialize(svg);
        _surface.Setup<JsonElement>("svgText").SetResult(Parsed($$"""{"held":1,"bytes":{{json.Length}}}"""));
        _surface.Setup<IJSStreamReference>("take", invocation => Equals(invocation.Arguments[0], 1)).SetResult(FakeJSStream.Of(json));
        Assert.Equal(svg, await cut.InvokeAsync(() => cut.Instance.SvgTextAsync().AsTask()));

        // One that fits crosses as it is.
        _surface.Setup<JsonElement>("svgText").SetResult(Parsed(JsonSerializer.Serialize("<svg/>")));
        Assert.Equal("<svg/>", await cut.InvokeAsync(() => cut.Instance.SvgTextAsync().AsTask()));
    }

    private static SurfaceDefinition Vol() => new(
        SurfaceAxis.Of("Strike", new[] { 0.50m, 1.25m, 2.00m }) with { Scale = AxisScale.Categories },
        SurfaceAxis.Of("Tenor", new[] { "1M", "1Y" }),
        [[10.5, 9.2, 9.9], [10.9, 9.6, 10.2]],
        "Volatility");

    [Fact] // ADR-0948: the contour map crosses with the definition and with the view, and the viewer's turn to it comes back
    public async Task A_contour_map_crosses_with_the_definition_and_the_view()
    {
        var views = new List<SurfaceView>();
        var cut = Render<ScriptSurface>(ps => ps
            .Add(c => c.Definition, Vol() with { Flat = true, Contours = [9.5, 10] })
            .Add(c => c.View, SurfaceView.Default with { Flat = false })
            .Add(c => c.OnViewChanged, (SurfaceView v) => views.Add(v)));
        var attach = Attached(_module, "attachSurface");
        Assert.True(attach.GetProperty("definition").GetProperty("flat").GetBoolean());
        Assert.Equal("[9.5,10]", attach.GetProperty("definition").GetProperty("contours").GetRawText());
        Assert.False(attach.GetProperty("options").GetProperty("view").GetProperty("flat").GetBoolean());

        var bridge = Bridge("attachSurface").Value;
        await bridge.Heard("viewChanged", Parsed("""{"generation":1,"yaw":-35,"pitch":28,"zoom":1,"panX":0,"panY":0,"flat":true}"""));
        await bridge.Heard("viewChanged", Parsed("""{"generation":1,"yaw":-30,"pitch":28,"zoom":1,"panX":0,"panY":0}"""));
        Assert.Equal([SurfaceView.Default with { Flat = true }, SurfaceView.Default with { Yaw = -30 }], views);

        // A view that says nothing of it, and a definition that asks for none, cross as such.
        var plain = Parsed(ChartWire.Surface(Vol()).Json);
        Assert.False(plain.GetProperty("flat").GetBoolean());
        Assert.Equal(JsonValueKind.Null, plain.GetProperty("contours").ValueKind);
        cut.Render(ps => ps.Add(c => c.View, SurfaceView.Default));
        var update = Parsed(_surface.Invocations["update"][^1].Arguments[0]);
        Assert.False(update.GetProperty("options").GetProperty("view").TryGetProperty("flat", out _));
    }

    [Fact] // ADR-0967: what a surface is coloured by crosses in its shape with its writing and its centre, and so do its lines alone, its floor's contours and its sampling
    public void What_a_surface_is_coloured_by_and_how_it_is_drawn_cross_with_the_definition()
    {
        var plain = Parsed(ChartWire.Surface(Vol()).Json);
        Assert.Equal(JsonValueKind.Null, plain.GetProperty("colour").ValueKind);
        Assert.Equal([false, false, false], new[] { "wireframe", "floorContours", "sampled" }.Select(k => plain.GetProperty(k).GetBoolean()));

        var vol = Vol();
        var volumes = vol.Table((x, y) => Equals(y, "1M") && Equals(x, 0.50m) ? null : ChartValue.Of(1000m * (decimal)x));
        var read = Parsed(ChartWire.Surface(vol with
        {
            Colour = new SurfaceColour("Volume", volumes) { Format = v => ((decimal)v).ToString("#,##0", CultureInfo.InvariantCulture), Centre = 1500 },
            Wireframe = true,
            FloorContours = true,
        }).Json);
        var colour = read.GetProperty("colour");
        Assert.Equal("Volume", colour.GetProperty("title").GetString());
        Assert.Equal("[[null,1250,2000],[500,1250,2000]]", colour.GetProperty("values").GetRawText());
        Assert.Equal("""[[1250,"1,250"],[2000,"2,000"]]""", colour.GetProperty("texts").GetRawText());
        Assert.Equal(1500, colour.GetProperty("centre").GetDouble());
        Assert.Equal([true, true], new[] { "wireframe", "floorContours" }.Select(k => read.GetProperty(k).GetBoolean()));

        var coded = Parsed(ChartWire.Surface(vol with { Colour = new SurfaceColour("Volume", volumes) { FormatCode = "#,##0" } }).Json).GetProperty("colour");
        Assert.Equal(("#,##0", JsonValueKind.Null), (coded.GetProperty("formatCode").GetString(), coded.GetProperty("texts").ValueKind));

        // A function's axes hold where it was sampled: they cross as sampled, writing plainly at their ticks.
        var sampled = Parsed(ChartWire.Surface(SurfaceDefinition.Sampled("f", 0, 1, 0, 1, (x, y) => ChartValue.Of(x + y), "x", "y")).Json);
        Assert.True(sampled.GetProperty("sampled").GetBoolean());
        Assert.Equal("plain", sampled.GetProperty("x").GetProperty("writing").GetString());
    }

    [Fact] // ADR-0968: what stands beside a surface crosses with it, each point where the browser's axis holds it
    public void What_stands_beside_a_surface_crosses_with_it()
    {
        var vol = Vol() with { ZScale = AxisScale.Proportional };
        var plain = Parsed(ChartWire.Surface(vol).Json);
        Assert.Equal(JsonValueKind.Null, plain.GetProperty("compared").ValueKind);
        Assert.Equal((false, 0, 0), (plain.GetProperty("difference").GetBoolean(), plain.GetProperty("quotes").GetArrayLength(), plain.GetProperty("levels").GetArrayLength()));

        var coded = new SurfaceDefinition(vol.X, vol.Y, vol.Z, vol.ZTitle) { ZFormatCode = "0.0" };
        var read = Parsed(ChartWire.Surface(coded with
        {
            Compared = new SurfaceCompared("Yesterday", coded.Table((x, y) => Equals(y, "1M") && Equals(x, 0.50m) ? null : 9m)),
            Difference = true,
            Quotes = [new SurfaceQuote(0.50m, "1M", 9.5m, "A"), new SurfaceQuote(1, "1M", 9.25m)],
            Levels = [new SurfaceLevel(10, "Limit", ReferenceTone.Negative)],
        }).Json);
        Assert.Equal("Yesterday", read.GetProperty("compared").GetProperty("title").GetString());
        Assert.Equal("[[null,9,9],[9,9,9]]", read.GetProperty("compared").GetProperty("values").GetRawText());
        Assert.True(read.GetProperty("difference").GetBoolean());
        Assert.Equal("""[{"x":0.5,"y":"1M","z":9.5,"name":"A"},{"x":1,"y":"1M","z":9.25,"name":null}]""", read.GetProperty("quotes").GetRawText());
        Assert.Equal("""[{"value":10,"name":"Limit","tone":"negative"}]""", read.GetProperty("levels").GetRawText());

        // How far the surface lies from them is reckoned in the browser, which cannot call a .NET Format for it.
        var formatted = new SurfaceDefinition(vol.X, vol.Y, vol.Z, vol.ZTitle, v => $"{v}%");
        var refused = Assert.Throws<NotSupportedException>(() => ChartWire.Surface(formatted with { Quotes = [new SurfaceQuote(0.50m, "1M", 9.5m)] }));
        Assert.Contains("how far the surface lies from its quoted points", refused.Message, StringComparison.Ordinal);
        Assert.Contains("ZFormatCode", refused.Message, StringComparison.Ordinal);
    }

    [Fact] // ADR-0274 / ADR-0370 s1: a slice crosses as the value the browser holds, and comes back as the axis' own
    public async Task A_slice_crosses_as_the_browsers_value_and_comes_back_as_the_axis_own()
    {
        var slices = new List<SurfaceSlice>();
        var cut = Render<ScriptSurface>(ps => ps
            .Add(c => c.Definition, Vol())
            .Add(c => c.Slice, SurfaceSlice.AtX(1.25m))
            .Add(c => c.OnSliceChanged, (SurfaceSlice s) => slices.Add(s)));
        var attach = Attached(_module, "attachSurface");
        Assert.Equal("""{"axis":"x","value":1.25}""", attach.GetProperty("options").GetProperty("slice").GetRawText());
        // The decimals' own writing differs from the number's: every value crosses with its text.
        Assert.Equal("""[[0.5,"0.50"],[1.25,"1.25"],[2,"2.00"]]""", attach.GetProperty("definition").GetProperty("x").GetProperty("writing").GetRawText());

        var bridge = Bridge("attachSurface").Value;
        await bridge.Heard("sliceChanged", Parsed("""{"generation":1,"axis":"x","value":2}"""));
        await bridge.Heard("sliceChanged", Parsed("""{"generation":1,"axis":"y","value":"1Y"}"""));
        Assert.Equal([SurfaceSlice.AtX(2m), SurfaceSlice.AtY("1Y")], slices);
        Assert.IsType<decimal>(slices[0].Value);
        _ = cut;
    }

    [Fact] // ADR-0969, spine rule 6: several slices cross and come back whole, as the axis' own values, under the number of the change the page has answered
    public async Task ADR0969_several_slices_are_raised_and_handed_back()
    {
        var heard = new List<SurfaceSlices>();
        IRenderedComponent<ScriptSurface>? cut = null;
        cut = Render<ScriptSurface>(ps => ps.Add(c => c.Definition, Vol()).Add(c => c.Slices, SurfaceSlices.AtX(1.25m))
            .Add(c => c.OnSlicesChanged, (SurfaceSlices s) =>
            {
                heard.Add(s);
                cut!.Render(again => again.Add(c => c.Slices, s));
            }));
        var options = Attached(_module, "attachSurface").GetProperty("options");
        Assert.Equal(("""[{"axis":"x","value":1.25}]""", 0, """["slicesChanged"]"""),
            (options.GetProperty("slices").GetRawText(), options.GetProperty("slicesHeard").GetInt32(), options.GetProperty("hears").GetRawText()));
        Assert.Equal(JsonValueKind.Null, options.GetProperty("slice").ValueKind);

        var bridge = Bridge("attachSurface").Value;
        await bridge.Heard("slicesChanged", Parsed("""{"raised":1,"slices":[{"axis":"x","value":1.25},{"axis":"x","value":2}]}"""));
        Assert.Equal([SurfaceSlices.AtX(1.25m, 2m)], heard);
        var sent = _surface.Invocations["update"].Select(i => Parsed(i.Arguments[0]).GetProperty("options")).ToArray();
        // What is written while the page is still answering says that it has not: the browser keeps its own.
        Assert.All(sent[..^1], o => Assert.Equal(0, o.GetProperty("slicesHeard").GetInt32()));
        Assert.Equal(("""[{"axis":"x","value":1.25},{"axis":"x","value":2}]""", 1), (sent[^1].GetProperty("slices").GetRawText(), sent[^1].GetProperty("slicesHeard").GetInt32()));

        // On a surface the page has replaced since, one it no longer holds is left out, and the rest are raised.
        cut.Render(ps => ps.Add(c => c.Definition, new SurfaceDefinition(SurfaceAxis.Of("Strike", new[] { 1.25m, 3m }), SurfaceAxis.Of("Tenor", new[] { "1M", "1Y" }), [[1.0, 2.0], [3.0, 4.0]])));
        await bridge.Heard("slicesChanged", Parsed("""{"raised":2,"slices":[{"axis":"x","value":0.5},{"axis":"x","value":1.25}]}"""));
        Assert.Equal(SurfaceSlices.AtX(1.25m), heard[^1]);
        await bridge.Heard("slicesChanged", Parsed("""{"raised":3,"slices":[]}"""));
        Assert.Equal(SurfaceSlices.None, heard[^1]);
    }

    [Fact] // ADR-0969: a surface takes one slice or several, never both; and several hold one axis
    public void ADR0969_one_slice_and_several_are_refused_together()
    {
        var refused = Assert.Throws<InvalidOperationException>(() => Render<ScriptSurface>(ps => ps
            .Add(c => c.Definition, Vol()).Add(c => c.Slices, SurfaceSlices.None).Add(c => c.OnSliceChanged, (SurfaceSlice _) => { })));
        Assert.Contains("never both (ADR-0969)", refused.Message, StringComparison.Ordinal);
        Assert.Equal(SurfaceSlices.AtY("1M", "1Y"), new SurfaceSlices([SurfaceSlice.AtY("1M"), SurfaceSlice.AtY("1Y"), SurfaceSlice.AtY("1M")]));
        Assert.Contains("hold one axis fixed", Assert.Throws<ChartRefusedException>(() => new SurfaceSlices([SurfaceSlice.AtX(1m), SurfaceSlice.AtY("1M")])).Message, StringComparison.Ordinal);
    }

    [Fact] // ADR-0969: where a surface is first seen from and the slices first beside it cross with its definition
    public void ADR0969_the_first_side_and_slices_cross_with_the_definition()
    {
        var read = Parsed(ChartWire.Surface(Vol() with { SeenFrom = SurfaceSide.Above, Slices = SurfaceSlices.AtY("1Y") }).Json);
        Assert.Equal(("above", """[{"axis":"y","value":"1Y"}]"""), (read.GetProperty("seenFrom").GetString(), read.GetProperty("slices").GetRawText()));
        var plain = Parsed(ChartWire.Surface(Vol()).Json);
        Assert.Equal((JsonValueKind.Null, "[]"), (plain.GetProperty("seenFrom").ValueKind, plain.GetProperty("slices").GetRawText()));
    }

    [Fact] // ADR-0370 s1, spine rule 1: a Format on an axis placed by value would be asked to write its ticks, and is refused by name
    public void A_Format_the_surface_would_ask_of_a_tick_is_refused()
    {
        var byValue = new SurfaceDefinition(
            SurfaceAxis.Of("Strike", new[] { 0.5, 1.0, 2.0 }, v => v.ToString("0.00", CultureInfo.InvariantCulture)) with { Scale = AxisScale.Proportional },
            SurfaceAxis.Of("Tenor", new[] { "1M", "1Y" }),
            [[1.0, 2.0, 3.0], [4.0, 5.0, 6.0]]);
        Assert.Contains("ticks between its values", Assert.Throws<NotSupportedException>(() => ChartWire.Surface(byValue)).Message, StringComparison.Ordinal);

        // A Format that writes every held value plainly, and a tick between them its own way.
        var agreesAtValues = new SurfaceDefinition(
            SurfaceAxis.Of("Strike", new[] { 1.5, 2.5, 3.5 }, v => v.ToString("0.0", CultureInfo.InvariantCulture)) with { Scale = AxisScale.Proportional },
            SurfaceAxis.Of("Tenor", new[] { "1M", "1Y" }),
            [[1.0, 2.0, 3.0], [4.0, 5.0, 6.0]]);
        Assert.Contains("ticks between its values", Assert.Throws<NotSupportedException>(() => ChartWire.Surface(agreesAtValues)).Message, StringComparison.Ordinal);

        // A sampled surface's axis writes plainly at its values and its ticks alike, and crosses as such.
        var sampled = SurfaceDefinition.Sampled("f", 0, 1, 0, 1, (x, y) => ChartValue.Of(x + y), "x", "y", xScale: AxisScale.Proportional);
        var (json, _) = ChartWire.Surface(sampled);
        Assert.Equal("plain", Parsed(json).GetProperty("x").GetProperty("writing").GetString());
    }

    [Fact] // ADR-0311 / ADR-0370 s1: a mesh's slice reads values between its nodes, so a Format on its values is refused whatever it writes at them
    public void A_Format_on_a_meshs_values_is_refused()
    {
        SurfaceNode[] nodes = [new(0, 0, 1.5), new(1, 0, 2.25), new(0, 1, 3.0)];
        var mesh = SurfaceDefinition.FromTriangles(nodes, [new SurfaceTriangle(0, 1, 2)], "x", "y", "z", zFormat: v => Convert.ToDouble(v, CultureInfo.InvariantCulture).ToString("0.##", CultureInfo.InvariantCulture));
        Assert.Contains("between its nodes", Assert.Throws<NotSupportedException>(() => ChartWire.Surface(mesh)).Message, StringComparison.Ordinal);
    }

    [Fact] // ADR-0420: a surface's number codes cross as themselves, in place of the Formats a mesh refuses; a date code's axis crosses as the texts it writes
    public void A_surfaces_codes_cross_in_place_of_its_Formats()
    {
        SurfaceNode[] nodes = [new(0, 0, 0.015), new(1, 0, 0.0225), new(0, 1, 0.03)];
        var mesh = SurfaceDefinition.FromTriangles(nodes, [new SurfaceTriangle(0, 1, 2)], "Strike", "Tenor", "Rate", xFormatCode: "0.00") with { ZFormatCode = "0.00%" };
        var parsed = Parsed(ChartWire.Surface(mesh).Json);
        Assert.Equal("0.00", parsed.GetProperty("xFormatCode").GetString());
        Assert.Equal(JsonValueKind.Null, parsed.GetProperty("yFormatCode").ValueKind);
        Assert.Equal("0.00%", parsed.GetProperty("zFormatCode").GetString());
        Assert.Equal(JsonValueKind.Null, parsed.GetProperty("zTexts").ValueKind);

        var dated = new SurfaceDefinition(
            SurfaceAxis.Of("Expiry", new[] { new DateOnly(2026, 12, 18), new DateOnly(2027, 3, 19) }) with { FormatCode = "mmm yy" },
            SurfaceAxis.Of("Delta", new[] { 0.25, 0.5 }) with { FormatCode = "0%" },
            [[1.0, 2.0], [3.0, 4.0]]);
        var grid = Parsed(ChartWire.Surface(dated).Json);
        Assert.Equal("""["Dec 26","Mar 27"]""", grid.GetProperty("x").GetProperty("values").GetRawText());
        Assert.Equal(JsonValueKind.Null, grid.GetProperty("x").GetProperty("formatCode").ValueKind);
        Assert.Equal("0%", grid.GetProperty("y").GetProperty("formatCode").GetString());
        Assert.Equal(JsonValueKind.Null, grid.GetProperty("y").GetProperty("writing").ValueKind);
    }

    [Fact] // ADR-0370 s1: two axis values that would be one value in the browser are refused, as a slice at either could not say which
    public void Axis_values_that_cross_alike_are_refused()
    {
        var mixed = new SurfaceDefinition(
            new SurfaceAxis("Strike", [1, 1.0m, 2]),
            SurfaceAxis.Of("Tenor", new[] { "1M", "1Y" }),
            [[1.0, 2.0, 3.0], [4.0, 5.0, 6.0]]);
        Assert.Contains("holds 1 (Int32) and 1.0 (Decimal)", Assert.Throws<NotSupportedException>(() => ChartWire.Surface(mixed)).Message, StringComparison.Ordinal);
    }

    [Fact] // ADR-0300 / ADR-0370 s1: a Price Range's values cross as numbers, so a candle's change, which the chart computes, is never written by a held value's text
    public void A_price_ranges_values_cross_without_texts()
    {
        var candles = ChartSeries.Candles("ix", "Index", [new PriceBar(20000, 3.30m, 3.50m, 3.10m, 3.30m, 100m), new PriceBar(20001, 3.30m, 6.70m, 3.30m, 6.60m, 120m)]);
        var (json, _) = ChartWire.Definition(new ChartDefinition(ChartAxis.Dates(), [candles]));
        Assert.Equal(JsonValueKind.Null, Parsed(json).GetProperty("series")[0].GetProperty("texts").ValueKind);
    }

    [Fact] // ADR-0750 / ADR-0420, spine rule 1: a stack crosses by its name; a Format on one of its series would be asked to write the total, a value the browser computes, and is refused by name
    public void A_stack_crosses_by_name_and_a_Format_on_its_series_is_refused()
    {
        var carry = ChartSeries.Of("carry", "Carry", SeriesKind.Amount, [P(0, 1)]) with { Stack = "P&L" };
        var trading = ChartSeries.Of("trading", "Trading", SeriesKind.Amount, [P(0, 2)]) with { Stack = "P&L" };
        var axis = ChartAxis.Categories(["Rates"]);
        var limit = ChartSeries.Of("limit", "Limit", SeriesKind.Level, [P(0, 9)]);
        var series = Parsed(ChartWire.Definition(new ChartDefinition(axis, [carry, trading, limit])).Json).GetProperty("series");
        Assert.Equal("amount", series[0].GetProperty("kind").GetString());
        Assert.Equal("P&L", series[1].GetProperty("stack").GetString());
        Assert.Equal(JsonValueKind.Null, series[2].GetProperty("stack").ValueKind);
        // ADR-0901: whether it is drawn as its share crosses with it.
        var shares = Parsed(ChartWire.Definition(new ChartDefinition(axis, [carry with { Share = true }, trading with { Share = true }, limit with { Axis = AxisSide.Right }])).Json).GetProperty("series");
        Assert.Equal([true, true, false], shares.EnumerateArray().Select(s => s.GetProperty("share").GetBoolean()));
        Assert.All(series.EnumerateArray(), s => Assert.False(s.GetProperty("share").GetBoolean()));
        // ADR-0955: and so does whether its bars run the other way, its values as they are.
        var sides = Parsed(ChartWire.Definition(new ChartDefinition(axis, [carry with { Stack = null }, trading with { Stack = null, Mirrored = true }])).Json).GetProperty("series");
        Assert.Equal([false, true], sides.EnumerateArray().Select(s => s.GetProperty("mirrored").GetBoolean()));
        Assert.Equal(series[1].GetProperty("y").ToString(), sides[1].GetProperty("y").ToString());

        var formatted = trading with { Format = v => $"{v} USD" };
        var refused = Assert.Throws<NotSupportedException>(() => ChartWire.Definition(new ChartDefinition(axis, [carry, formatted]))).Message;
        Assert.Contains("'Trading' has a Format", refused, StringComparison.Ordinal);
        Assert.Contains("the total of the stack 'P&L'", refused, StringComparison.Ordinal);

        // ADR-0900: a Stack of Levels has a total as well.
        var levels = new[] { carry with { Kind = SeriesKind.Level }, formatted with { Kind = SeriesKind.Level } };
        Assert.Contains("the total of the stack 'P&L'", Assert.Throws<NotSupportedException>(() => ChartWire.Definition(new ChartDefinition(axis, levels))).Message, StringComparison.Ordinal);
        // Alone, it has no total, and its own values cross as the texts the Format writes.
        var alone = ChartWire.Definition(new ChartDefinition(axis, [formatted])).Json;
        Assert.Equal("[[2,\"2 USD\"]]", Parsed(alone).GetProperty("series")[0].GetProperty("texts").GetRawText());
    }

    [Fact] // ADR-0753: whether the axis runs down crosses with it
    public void An_axis_that_runs_down_crosses_as_one()
    {
        var amounts = ChartSeries.Of("pnl", "P&L", SeriesKind.Amount, [P(0, 1), P(1, -2)]);
        var across = ChartAxis.Categories(["Rates", "Credit"], "Desk");
        bool Down(ChartAxis axis) => Parsed(ChartWire.Definition(new ChartDefinition(axis, [amounts])).Json).GetProperty("axis").GetProperty("down").GetBoolean();
        Assert.True(Down(across with { Down = true }));
        Assert.False(Down(across));
    }

    [Fact] // ADR-0755: the groups each label stands in cross with it, and none as none
    public void The_groups_of_an_axis_cross_with_its_labels()
    {
        var amounts = ChartSeries.Of("pnl", "P&L", SeriesKind.Amount, [P(0, 1), P(1, -2)]);
        var axis = ChartAxis.Categories(["Credit", "Asia"], "Region / Desk");
        string Groups(ChartAxis of) => Parsed(ChartWire.Definition(new ChartDefinition(of, [amounts])).Json).GetProperty("axis").GetProperty("groups").GetRawText();
        Assert.Equal("""[["Americas","New York"],[]]""", Groups(axis with { Groups = [["Americas", "New York"], []] }));
        Assert.Equal("[]", Groups(axis));
    }

    [Fact] // ADR-0751 / ADR-0420, spine rule 1: a walk crosses with what each point is; its Format would be asked to write where it stands, a value the browser computes, and is refused by name
    public void A_walk_crosses_with_its_totals_and_its_Format_is_refused()
    {
        var npv = ChartSeries.Of("npv", "NPV", SeriesKind.Change,
            [P(0, 100) with { Part = WalkPart.Total }, P(1, 5), new ChartPoint(2, null) { Part = WalkPart.Sum }]);
        var flows = ChartSeries.Of("flows", "Flows", SeriesKind.Change, [P(0, 1), P(1, 2)]);
        var axis = ChartAxis.Categories(["Opening", "Delta", "Closing"]);
        var series = Parsed(ChartWire.Definition(new ChartDefinition(axis, [npv, flows])).Json).GetProperty("series");
        Assert.Equal("change", series[0].GetProperty("kind").GetString());
        Assert.Equal("[\"total\",\"change\",\"sum\"]", series[0].GetProperty("parts").GetRawText());
        Assert.Equal(JsonValueKind.Null, series[1].GetProperty("parts").ValueKind);

        var refused = Assert.Throws<NotSupportedException>(() => ChartWire.Definition(new ChartDefinition(axis, [npv with { Format = v => $"{v} USD" }]))).Message;
        Assert.Contains("'NPV' has a Format", refused, StringComparison.Ordinal);
        Assert.Contains("where the walk stands", refused, StringComparison.Ordinal);
    }

    [Fact] // ADR-0812: a Forecast Part crosses with its meaning, and one with no end as the number JSON cannot hold
    public void A_forecast_part_crosses_with_its_meaning()
    {
        var plan = ChartSeries.Of("a", "A", SeriesKind.Level, [P(0, 1), P(1, 2), P(2, 3)]) with
        {
            Forecasts = [new ForecastPart(0, "Estimate") { To = 0 }, new ForecastPart(2, "Forecast")],
        };
        var forecasts = Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Numbers(), [plan])).Json).GetProperty("series")[0].GetProperty("forecasts");
        Assert.Equal("""[{"from":0,"to":0,"meaning":"Estimate"},{"from":2,"to":"Infinity","meaning":"Forecast"}]""", forecasts.GetRawText());
    }

    [Fact] // ADR-0813: the labels beside a series' points cross as the words a Chart Spec names them by
    public void Point_labels_cross_as_their_words()
    {
        var line = ChartSeries.Of("v", "VaR", SeriesKind.Level, [P(0, 1), P(1, 2)]);
        var series = Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Numbers(),
            [line with { PointLabels = new([LabelAt.Last, LabelAt.Highest]) { Text = [LabelText.Series, LabelText.Value] } }, line with { Id = "w" }])).Json).GetProperty("series");
        Assert.Equal("""{"at":["last","highest"],"text":["series","value"]}""", series[0].GetProperty("pointLabels").GetRawText());
        Assert.Equal(JsonValueKind.Null, series[1].GetProperty("pointLabels").ValueKind);
    }

    [Fact] // ADR-0817: the browser half is told what each Stack writes past its end, and that a chart writes nothing there
    public void What_a_chart_asks_of_its_Stacks_reaches_the_browser_half()
    {
        var chart = new ChartDefinition(ChartAxis.Numbers(), [ChartSeries.Of("a", "Cash", SeriesKind.Amount, [P(0, 1), P(1, 2)]) with { Stack = "P&L" }]);
        Assert.Equal(JsonValueKind.Null, Parsed(ChartWire.Definition(chart).Json).GetProperty("stackLabels").ValueKind);
        Assert.Equal("""{"at":["all"],"text":["value"]}""", Parsed(ChartWire.Definition(chart with { StackLabels = new([LabelAt.All]) }).Json).GetProperty("stackLabels").GetRawText());
    }

    [Fact] // ADR-0941: the browser half is told how high each panel stands, and nothing of a chart that says none
    public void How_high_the_panels_stand_reaches_the_browser_half()
    {
        var chart = new ChartDefinition(ChartAxis.Numbers(), [ChartSeries.Of("a", "Rate", SeriesKind.Level, [P(0, 1), P(1, 2)]) with { Panel = "Rate" }]);
        Assert.Equal("{}", Parsed(ChartWire.Definition(chart).Json).GetProperty("panelHeights").GetRawText());
        var said = chart with { PanelHeights = new Dictionary<string, double> { ["Rate"] = 0.5 } };
        Assert.Equal("""{"Rate":0.5}""", Parsed(ChartWire.Definition(said).Json).GetProperty("panelHeights").GetRawText());
    }

    [Fact] // ADR-0964: the browser half is told how the chart itself places its values, and nothing of a chart that does not say
    public void The_declared_scale_of_its_values_reaches_the_browser_half()
    {
        var chart = new ChartDefinition(ChartAxis.Numbers(), [ChartSeries.Of("a", "Price", SeriesKind.Level, [P(0, 1), P(1, 200)])]);
        Assert.Equal(JsonValueKind.Null, Parsed(ChartWire.Definition(chart).Json).GetProperty("yScale").ValueKind);
        var said = chart with { YScale = AxisScale.Logarithmic };
        Assert.Equal("logarithmic", Parsed(ChartWire.Definition(said).Json).GetProperty("yScale").GetString());
        Assert.Equal("{}", Parsed(ChartWire.Definition(said).Json).GetProperty("panelScales").GetRawText());
        var apart = said with { PanelScales = new Dictionary<string, AxisScale> { [""] = AxisScale.Proportional } };
        Assert.Equal("""{"":"proportional"}""", Parsed(ChartWire.Definition(apart).Json).GetProperty("panelScales").GetRawText());
    }

    [Fact] // ADR-0945: the browser half is told what an axis leaves out, its ends to the digit, or that the chart finds them
    public void What_an_axis_leaves_out_reaches_the_browser_half()
    {
        var chart = new ChartDefinition(ChartAxis.Numbers(), [ChartSeries.Of("a", "Rate", SeriesKind.Level, [P(0, 1), P(1, 2)]) with { Panel = "Rate" }]);
        string Breaks(params AxisBreak[] breaks) => Parsed(ChartWire.Definition(chart with { AxisBreaks = breaks }).Json).GetProperty("axisBreaks").GetRawText();
        Assert.Equal("[]", Breaks());
        Assert.Equal("""[{"axis":"left","panel":"Rate","from":null,"to":null}]""", Breaks(new AxisBreak { Panel = "Rate" }));
        Assert.Equal("""[{"axis":"left","panel":"Rate","from":0.1,"to":60}]""", Breaks(new AxisBreak { Panel = "Rate", From = 0.1m, To = 60 }));
    }

    [Fact] // ADR-0903: the browser half is told how wide the axis' bins are, and that any other axis has none
    public void The_width_of_the_bins_reaches_the_browser_half()
    {
        var bins = Bins.Of(new ChartValue?[] { -2.5m, 0.1m, 0.4m, 1.1m }, width: 0.5);
        JsonElement Width(ChartAxis axis) => Parsed(ChartWire.Definition(new ChartDefinition(axis,
            [ChartSeries.Of("a", "Days", SeriesKind.Amount, bins.Count([-2.5m, 0.1m, 0.4m, 1.1m]))])).Json).GetProperty("axis").GetProperty("binWidth");
        Assert.Equal(0.5, Width(ChartAxis.Numbers("P&L") with { BinWidth = bins.Width }).GetDouble());
        Assert.Equal(JsonValueKind.Null, Width(ChartAxis.Numbers("P&L")).ValueKind);
    }

    [Fact] // ADR-0902: the browser half is told that a chart is drawn round, and that any other is not
    public void The_circle_a_chart_is_drawn_as_reaches_the_browser_half()
    {
        var chart = new ChartDefinition(ChartAxis.Categories(["Q1", "Q2"]), [ChartSeries.Of("a", "Swaps", SeriesKind.Amount, [P(0, 1), P(1, 2)]) with { Stack = "Exposure", Share = true }]);
        Assert.Equal(JsonValueKind.Null, Parsed(ChartWire.Definition(chart).Json).GetProperty("round").ValueKind);
        Assert.Equal("donut", Parsed(ChartWire.Definition(chart with { Round = RoundShape.Donut }).Json).GetProperty("round").GetString());
    }

    [Fact] // ADR-0906: the browser half is told that a chart is read by colour, what its colours part at and what they are, and that any other is read by height
    public void How_a_chart_is_read_by_colour_reaches_the_browser_half()
    {
        var chart = new ChartDefinition(ChartAxis.Numbers("Day"), [ChartSeries.Of("a", "Rates", SeriesKind.Amount, [P(0, 1), P(1, -2)])]);
        JsonElement Sent(HeatMap? heat) => Parsed(ChartWire.Definition(chart with { HeatMap = heat }).Json).GetProperty("heatMap");
        Assert.Equal(JsonValueKind.Null, Sent(null).ValueKind);
        Assert.Equal("""{"centre":0,"title":"P&L"}""", Sent(new HeatMap { Centre = 0, Title = "P&L" }).GetRawText().Replace("\\u0026", "&", StringComparison.Ordinal));
        Assert.Equal("""{"centre":null,"title":null}""", Sent(new HeatMap()).GetRawText());
    }

    [Fact] // ADR-0909: what a bar is read against crosses by position, and with it how a .NET format writes it and how far the bar is from it
    public void What_a_bar_is_read_against_reaches_the_browser_half()
    {
        JsonElement Sent(ChartSeries s) => Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Categories(["Rates", "FX"]), [s])).Json).GetProperty("series")[0];
        var bar = ChartSeries.Of("e", "Exposure", SeriesKind.Amount, [new ChartPoint(0, 5.4m), new ChartPoint(1, 2m)]);
        var read = Sent(bar with { Target = new SeriesTarget("Limit", [new TargetValue(1, null), new TargetValue(0, 5m)]), Format = v => $"{v} m" });
        Assert.Equal("""{"name":"Limit","values":[[1,null],[0,5]]}""", read.GetProperty("target").GetRawText());
        string?[] texts = [.. read.GetProperty("texts").EnumerateArray().Select(t => t[1].GetString())];
        Assert.Contains("5 m", texts);
        Assert.Contains("0.4 m", texts);
        Assert.Equal(JsonValueKind.Null, Sent(bar).GetProperty("target").ValueKind);
    }

    [Fact] // ADR-0944: a Level crosses with until when its values hold
    public void A_held_level_reaches_the_browser_half_as_one()
    {
        JsonElement Sent(ChartSeries s) => Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Numbers(), [s])).Json).GetProperty("series")[0];
        var rate = new ChartSeries { Id = "r", Name = "Rate", Kind = SeriesKind.Level, Points = [new(0, 4.5m), new(5, 4.25m)] };
        Assert.Equal("preceding", Sent(rate with { Held = StepSide.Preceding }).GetProperty("held").GetString());
        Assert.Equal(JsonValueKind.Null, Sent(rate).GetProperty("held").ValueKind);
    }

    [Fact] // ADR-0943: a Price Range in boxes crosses as its runs and the size of a box
    public void Prices_in_boxes_reach_the_browser_half_as_runs_of_them()
    {
        JsonElement Sent(ChartSeries s) => Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Dates() with { Packed = true }, [s])).Json).GetProperty("series")[0];
        var day = ChartAxis.PositionOf(new DateOnly(2026, 10, 1));
        var prices = ChartSeries.Candles("i", "Index", [new PriceBar(day, 1m, 1.3m, 0.9m, 1.2m), new PriceBar(day + 1, 1.2m, 1.5m, 1.1m, 1.5m)]);
        var bricks = Sent(PriceForm.Renko(prices, 0.1m).Series);
        Assert.Equal("""{"size":0.1,"as":"bricks"}""", bricks.GetProperty("inBoxes").GetRawText());
        Assert.Equal($"[[{day + 1},1.2,1.5,1.2,1.5,null]]", bricks.GetProperty("bars").GetRawText());
        Assert.Equal(JsonValueKind.Null, Sent(prices).GetProperty("inBoxes").ValueKind);
    }

    [Fact] // ADR-0908: Spans cross as their two values and their ends' names, and with them how a .NET format writes each and how far it is between them
    public void Spans_reach_the_browser_half_as_their_two_values()
    {
        JsonElement Sent(ChartSeries s) => Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Categories(["Rates", "FX"]), [s])).Json).GetProperty("series")[0];
        var pair = Sent(ChartSeries.Between("e", "Exposure", [new ChartSpan(0, 5.1m, 3.2m), new ChartSpan(1, null, 2m)], new SpanEnds("2025", "2026")) with { Format = v => $"{v} m" });
        Assert.Equal("span", pair.GetProperty("kind").GetString());
        Assert.Equal("[[0,5.1,3.2],[1,null,2]]", pair.GetProperty("spans").GetRawText());
        Assert.Equal("""["2025","2026"]""", pair.GetProperty("ends").GetRawText());
        Assert.Equal(0, pair.GetProperty("x").GetArrayLength());
        Assert.Contains(pair.GetProperty("texts").EnumerateArray(), t => t[1].GetString() == "-1.9 m");
        var range = Sent(ChartSeries.Between("d", "Day range", [new ChartSpan(0, 1m, 2m)]));
        Assert.Equal(JsonValueKind.Null, range.GetProperty("ends").ValueKind);
        var bar = Sent(ChartSeries.Of("a", "A", SeriesKind.Amount, [P(0, 1)]));
        Assert.Equal(JsonValueKind.Null, bar.GetProperty("spans").ValueKind);
    }

    [Fact] // ADR-0949: Profiles cross as their values, a name and a Row Key, and with what is said of the columns they stand on
    public void Profiles_reach_the_browser_half_as_their_rows_and_their_columns()
    {
        var chart = new ChartDefinition(ChartAxis.Categories(["delta", "rating"]), [ChartSeries.Rows("t", "Trades", [new([120.5m, 0m], "Swap", "t1"), new([null, 1m])])])
        {
            Profiles = new ProfileDrawing { As = ProfileShape.Matrix, Columns = [new() { FormatCode = "0.0" }, new() { Names = ["A", "BBB"], Reversed = true }] },
        };
        var sent = Parsed(ChartWire.Definition(chart).Json);
        var series = sent.GetProperty("series")[0];
        Assert.Equal("profile", series.GetProperty("kind").GetString());
        Assert.Equal("""[[[120.5,0],"Swap","t1"],[[null,1],null,null]]""", series.GetProperty("profiles").GetRawText());
        Assert.Equal(0, series.GetProperty("x").GetArrayLength());
        Assert.Equal("""{"as":"matrix","columns":[{"formatCode":"0.0","names":null,"reversed":false},{"formatCode":null,"names":["A","BBB"],"reversed":true}]}""", sent.GetProperty("profiles").GetRawText());
        var line = Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Categories(["x"]), [ChartSeries.Of("a", "A", SeriesKind.Amount, [P(0, 1)])])).Json);
        Assert.Equal(JsonValueKind.Null, line.GetProperty("profiles").ValueKind);
        Assert.Equal(JsonValueKind.Null, line.GetProperty("series")[0].GetProperty("profiles").ValueKind);
    }

    [Fact] // ADR-0951: Flows cross as the names they run between, a value and a Row Key, and with what their values are
    public void Flows_reach_the_browser_half_as_the_names_they_run_between()
    {
        var chart = new ChartDefinition(ChartAxis.Categories(["Fees", "Revenue", "Costs"]), [ChartSeries.Between("f", "Income", [new("Fees", "Revenue", 60.5m, "t1"), new("Revenue", "Costs", null)])])
        {
            Flows = new FlowDrawing { Title = "USD m" },
        };
        var sent = Parsed(ChartWire.Definition(chart).Json);
        var series = sent.GetProperty("series")[0];
        Assert.Equal("flow", series.GetProperty("kind").GetString());
        Assert.Equal("""[["Fees","Revenue",60.5,"t1"],["Revenue","Costs",null,null]]""", series.GetProperty("flows").GetRawText());
        Assert.Equal(0, series.GetProperty("x").GetArrayLength());
        Assert.Equal("""{"as":"sankey","title":"USD m"}""", sent.GetProperty("flows").GetRawText());
        // ADR-0953: and the form, which says that a loop is meant
        var ring = new ChartDefinition(ChartAxis.Categories(["A", "B"]), [ChartSeries.Between("f", "Lent", [new("A", "B", 1), new("B", "A", 2)])]) { Flows = new FlowDrawing { As = FlowShape.Chord } };
        Assert.Equal("""{"as":"chord","title":"Value"}""", Parsed(ChartWire.Definition(ring).Json).GetProperty("flows").GetRawText());
        var line = Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Categories(["x"]), [ChartSeries.Of("a", "A", SeriesKind.Amount, [P(0, 1)])])).Json);
        Assert.Equal(JsonValueKind.Null, line.GetProperty("flows").ValueKind);
        Assert.Equal(JsonValueKind.Null, line.GetProperty("series")[0].GetProperty("flows").ValueKind);
    }

    [Fact] // ADR-0960: names around a middle cross as whether their shapes are filled and the ends their scale is given
    public void A_polar_chart_reaches_the_browser_half_as_its_fill_and_the_ends_of_its_scale()
    {
        static string Polar(SeriesKind kind, PolarDrawing? drawing) =>
            Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Categories(["Return", "Risk"]), [ChartSeries.Of("g", "Global", kind, [P(0, 4.5), P(1, 2.5)])]) { Polar = drawing }).Json).GetProperty("polar").GetRawText();

        Assert.Equal("""{"fill":true,"from":1,"to":5}""", Polar(SeriesKind.Level, new PolarDrawing { Fill = true, From = 1, To = 5 }));
        Assert.Equal("""{"fill":false,"from":null,"to":null}""", Polar(SeriesKind.Amount, new PolarDrawing()));
        Assert.Equal("null", Polar(SeriesKind.Amount, null));
    }

    [Fact] // ADR-0959: a gauge crosses as the form it is drawn in and the ends its scale is given
    public void A_gauge_reaches_the_browser_half_as_its_form_and_the_ends_of_its_scale()
    {
        static string Gauge(ChartSeries series, GaugeDrawing? drawing) =>
            Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Categories(["VIX"]), [series]) { Gauge = drawing }).Json).GetProperty("gauge").GetRawText();

        Assert.Equal("""{"as":"rings","from":10,"to":40}""", Gauge(ChartSeries.Of("v", "VIX", SeriesKind.Level, [P(0, 22.4)]), new GaugeDrawing { As = GaugeShape.Rings, From = 10, To = 40 }));
        Assert.Equal("""{"as":"dials","from":null,"to":null}""", Gauge(ChartSeries.Of("v", "VIX", SeriesKind.Amount, [P(0, 22.4)]), new GaugeDrawing()));
        Assert.Equal("null", Gauge(ChartSeries.Of("v", "VIX", SeriesKind.Amount, [P(0, 22.4)]), null));
    }

    [Fact] // ADR-0952: Stages cross as the points they are, with the form they are drawn in and what their values are
    public void Stages_reach_the_browser_half_as_their_points_and_their_form()
    {
        var chart = new ChartDefinition(new ChartAxis { Values = AxisValues.Labels, Labels = ["Asked", "Traded"], Down = true }, [ChartSeries.Through("r", "RFQs", [P(0, 12), P(1, 5)])])
        {
            Stages = new StageDrawing { As = StageShape.Pyramid, Title = "Requests" },
        };
        var sent = Parsed(ChartWire.Definition(chart).Json);
        var series = sent.GetProperty("series")[0];
        Assert.Equal("stage", series.GetProperty("kind").GetString());
        Assert.Equal("[0,1]", series.GetProperty("x").GetRawText());
        Assert.Equal("[12,5]", series.GetProperty("y").GetRawText());
        Assert.Equal("""{"as":"pyramid","title":"Requests"}""", sent.GetProperty("stages").GetRawText());
        // A chart that has stages and says nothing of them draws a funnel.
        Assert.Equal("""{"as":"funnel","title":"Value"}""", Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Categories(["x"]), [ChartSeries.Through("r", "RFQs", [P(0, 1)])])).Json).GetProperty("stages").GetRawText());
        Assert.Equal(JsonValueKind.Null, Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Categories(["x"]), [ChartSeries.Of("a", "A", SeriesKind.Amount, [P(0, 1)])])).Json).GetProperty("stages").ValueKind);
    }

    [Fact] // ADR-0962: tasks cross as a row, from when to when, and what is said of them, and with what waits for what
    public void Tasks_reach_the_browser_half_with_what_waits_for_what()
    {
        var axis = new ChartAxis { Values = AxisValues.Dates };
        var first = ChartAxis.PositionOf(new DateOnly(2026, 10, 5));
        var chart = new ChartDefinition(axis, [ChartSeries.Planned("p", "Plan",
        [
            new("Design", first, first + 4) { Done = 0.5, Label = "Mori", Group = "Prepare", Row = 1 }, new("Sign-off", first + 5, null) { Milestone = true, Done = 1, Row = 2 },
            new("Build", first + 6, null),
        ])]) { Tasks = new TaskDrawing { Links = [new(1, 2), new(2, "Build")], Among = ["p"] } };
        var sent = Parsed(ChartWire.Definition(chart).Json);
        var series = sent.GetProperty("series")[0];
        Assert.Equal("task", series.GetProperty("kind").GetString());
        Assert.Equal($"""[["Design",{first},{first + 4},false,0.5,"Mori","Prepare",1],["Sign-off",{first + 5},null,true,1,null,null,2],["Build",{first + 6},null,false,null,null,null,null]]""", series.GetProperty("tasks").GetRawText());
        Assert.Equal(0, series.GetProperty("x").GetArrayLength());
        Assert.Equal("""{"links":[[1,2],[2,"Build"]],"among":["p"]}""", sent.GetProperty("tasks").GetRawText());
        // One that says nothing of what waits for what has no links, and they are of every series.
        Assert.Equal("""{"links":[],"among":null}""", Parsed(ChartWire.Definition(new ChartDefinition(axis, [ChartSeries.Planned("p", "Plan", [new("Design", first, first)])])).Json).GetProperty("tasks").GetRawText());
        var line = Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Categories(["x"]), [ChartSeries.Of("a", "A", SeriesKind.Amount, [P(0, 1)])])).Json);
        Assert.Equal(JsonValueKind.Null, line.GetProperty("tasks").ValueKind);
        Assert.Equal(JsonValueKind.Null, line.GetProperty("series")[0].GetProperty("tasks").ValueKind);
    }

    [Fact] // ADR-0954: Nodes cross as a name, a second line, a value and a Row Key, and with the Edges that join them
    public void Nodes_reach_the_browser_half_with_the_edges_that_join_them()
    {
        var chart = new ChartDefinition(new ChartAxis { Values = AxisValues.Labels, Labels = [] }, [ChartSeries.Joined("s", "Staff", [new("Mori", "Head", 120.5m, 1), new("Sato", null, null, 2)])])
        {
            Nodes = new NodeDrawing { Title = "Limit", Edges = [new(1, 2, "60%")], Across = true },
        };
        var sent = Parsed(ChartWire.Definition(chart).Json);
        var series = sent.GetProperty("series")[0];
        Assert.Equal("node", series.GetProperty("kind").GetString());
        Assert.Equal("""[["Mori","Head",120.5,1],["Sato",null,null,2]]""", series.GetProperty("nodes").GetRawText());
        Assert.Equal(0, series.GetProperty("x").GetArrayLength());
        Assert.Equal("""{"as":"tree","title":"Limit","edges":[[1,2,"60%"]],"directed":false,"across":true}""", sent.GetProperty("nodes").GetRawText());
        // A Node that has no Row Key is joined by its name, and which way a tree runs is the browser half's to choose.
        var net = new ChartDefinition(new ChartAxis { Values = AxisValues.Labels, Labels = [] }, [ChartSeries.Joined("s", "Banks", [new("A"), new("B")])]) { Nodes = new NodeDrawing { As = NodeShape.Network, Directed = true, Edges = [new("A", "B")] } };
        Assert.Equal("""{"as":"network","title":"Value","edges":[["A","B",null]],"directed":true,"across":null}""", Parsed(ChartWire.Definition(net).Json).GetProperty("nodes").GetRawText());
        var line = Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Categories(["x"]), [ChartSeries.Of("a", "A", SeriesKind.Amount, [P(0, 1)])])).Json);
        Assert.Equal(JsonValueKind.Null, line.GetProperty("nodes").ValueKind);
        Assert.Equal(JsonValueKind.Null, line.GetProperty("series")[0].GetProperty("nodes").ValueKind);
    }

    [Fact] // ADR-0950: Parts cross as their names under the series, a value and a Row Key, in a member of their own beside a Change's parts, and with how they are drawn
    public void Parts_reach_the_browser_half_as_their_names_and_their_values()
    {
        var chart = new ChartDefinition(ChartAxis.Categories(["Desk", "Product"]), [ChartSeries.Branch("r", "Rates", [new(["Swap"], 120.5m, "t1"), new(["Bond"], null)])])
        {
            Parts = new PartDrawing { As = PartShape.Sunburst, Title = "Exposure" },
        };
        var sent = Parsed(ChartWire.Definition(chart).Json);
        var series = sent.GetProperty("series")[0];
        Assert.Equal("part", series.GetProperty("kind").GetString());
        Assert.Equal("""[[["Swap"],120.5,"t1"],[["Bond"],null,null]]""", series.GetProperty("tree").GetRawText());
        Assert.Equal(JsonValueKind.Null, series.GetProperty("parts").ValueKind);
        Assert.Equal(0, series.GetProperty("x").GetArrayLength());
        Assert.Equal("""{"as":"sunburst","title":"Exposure"}""", sent.GetProperty("parts").GetRawText());
        var line = Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Categories(["x"]), [ChartSeries.Of("a", "A", SeriesKind.Amount, [P(0, 1)])])).Json);
        Assert.Equal(JsonValueKind.Null, line.GetProperty("parts").ValueKind);
        Assert.Equal(JsonValueKind.Null, line.GetProperty("series")[0].GetProperty("tree").ValueKind);
    }

    [Fact] // ADR-0907: a Distribution crosses as its boxes and what they say, its medians made again in the browser half, and its figures' writing with it
    public void A_distribution_reaches_the_browser_half_as_its_boxes()
    {
        var pnl = Distribution.Of([new DistributionGroup(0, [1m, 2m, 3m, 4m, 40m, null]), new DistributionGroup(1, [null])]);
        var sent = Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Categories(["Rates", "FX"]),
            [ChartSeries.Boxes("p", "P&L", pnl) with { Format = v => $"{v} m" }])).Json).GetProperty("series")[0];
        Assert.Equal("distribution", sent.GetProperty("kind").GetString());
        Assert.Equal("""{"whiskers":"the last value within 1.5 times the box's length","quartiles":"QUARTILE.INC","missing":2,"density":"","widths":"each","boxes":[[0,1,2,3,4,4,10,5,[40],[],[]],[1,null,null,null,null,null,null,null,[],[],[]]]}""",
            sent.GetProperty("distribution").GetRawText().Replace("\\u0027", "'", StringComparison.Ordinal));
        Assert.Equal(0, sent.GetProperty("x").GetArrayLength());
        Assert.Contains(sent.GetProperty("texts").EnumerateArray(), t => t[1].GetString() == "40 m");
        var bar = Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Numbers(), [ChartSeries.Of("a", "A", SeriesKind.Amount, [P(0, 1)])])).Json).GetProperty("series")[0];
        Assert.Equal(JsonValueKind.Null, bar.GetProperty("distribution").ValueKind);
    }

    [Fact] // ADR-0947: a box's outline and its values cross with it, and how the outline was estimated
    public void An_outline_and_the_values_of_a_box_reach_the_browser_half()
    {
        var pnl = new Distribution("the lowest and the highest value",
            [new(0, 1, 2, 3, 4, 5) { Outline = [new(1, 0.1), new(5, 0.2)], Values = [3, 1m, 5] }]) { Density = "a Gaussian kernel of bandwidth 1", Widths = OutlineWidths.Shared };
        var sent = Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Categories(["Rates"]), [ChartSeries.Boxes("p", "P&L", pnl)])).Json).GetProperty("series")[0].GetProperty("distribution");
        Assert.Equal("""{"whiskers":"the lowest and the highest value","quartiles":"","missing":0,"density":"a Gaussian kernel of bandwidth 1","widths":"shared","boxes":[[0,1,2,3,4,5,null,null,[],[[1,0.1],[5,0.2]],[3,1,5]]]}""",
            sent.GetRawText());
    }

    [Fact] // ADR-0815: an Event Mark crosses member for member, each it does not give as null
    public void Event_marks_cross_member_for_member()
    {
        var line = ChartSeries.Of("v", "VaR", SeriesKind.Level, [P(0, 1), P(1, 2)]);
        var marks = Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Numbers(), [line])
        {
            EventMarks = [new(1, "Rate cut") { Text = "By 25 basis points.", Series = "v", Tone = ReferenceTone.Positive }, new(0.5, "Audit") { Text = " " }],
        }).Json).GetProperty("eventMarks");
        Assert.Equal(
            """
            [{"at":1,"name":"Rate cut","text":"By 25 basis points.","series":"v","tone":"positive"},
            {"at":0.5,"name":"Audit","text":null,"series":null,"tone":null}]
            """.Replace("\r", "", StringComparison.Ordinal).Replace("\n", "", StringComparison.Ordinal), marks.GetRawText());
    }

    [Fact] // ADR-0814: a Reference Line crosses member for member, each end it does not give as null
    public void Reference_lines_cross_member_for_member()
    {
        var line = ChartSeries.Of("v", "VaR", SeriesKind.Level, [P(0, 1), P(1, 2)]);
        var lines = Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Numbers(), [line])
        {
            ReferenceLines =
            [
                new("Limit") { At = 3.30m, Tone = ReferenceTone.Negative, Reach = false },
                ReferenceLine.Mean(line),
                new("Holiday") { From = 0, Axis = ReferenceAxis.Positions },
            ],
        }).Json).GetProperty("referenceLines");
        Assert.Equal(
            """
            [{"name":"Limit","at":3.3,"from":null,"to":null,"axis":"left","panel":null,"tone":"negative","reach":false,"method":null},
            {"name":"Average","at":1.5,"from":null,"to":null,"axis":"left","panel":"","tone":null,"reach":true,"method":"the mean of the 2 values of VaR"},
            {"name":"Holiday","at":null,"from":0,"to":null,"axis":"positions","panel":null,"tone":null,"reach":true,"method":null}]
            """.Replace("\r", "", StringComparison.Ordinal).Replace("\n", "", StringComparison.Ordinal), lines.GetRawText());
    }

    [Fact] // ADR-0420: a format code crosses as itself, for the Script Core's reader to write every value by, so a candle's change is written by it too
    public void A_format_code_crosses_as_itself_in_place_of_texts()
    {
        var candles = ChartSeries.Candles("ix", "Index", [new PriceBar(20000, 3.30m, 3.50m, 3.10m, 3.30m, 100m)]) with { FormatCode = "#,##0.00" };
        var (json, _) = ChartWire.Definition(new ChartDefinition(ChartAxis.Dates() with { FormatCode = "dd/mm/yyyy" }, [candles]));
        var parsed = Parsed(json);
        Assert.Equal("dd/mm/yyyy", parsed.GetProperty("axis").GetProperty("formatCode").GetString());
        var series = parsed.GetProperty("series")[0];
        Assert.Equal("#,##0.00", series.GetProperty("formatCode").GetString());
        Assert.Equal(JsonValueKind.Null, series.GetProperty("texts").ValueKind);

        var plain = ChartWire.Definition(new ChartDefinition(ChartAxis.Numbers(), [ChartSeries.Of("a", "A", SeriesKind.Level, [P(0, 1)])])).Json;
        Assert.Equal(JsonValueKind.Null, Parsed(plain).GetProperty("axis").GetProperty("formatCode").ValueKind);
    }

    [Fact] // ADR-0420 s4: a series sampled from the family's own curve crosses as what it was made from; one whose function was replaced is refused
    public void A_family_curve_crosses_as_what_it_was_made_from()
    {
        var spline = Engine.Interpolation.Interpolate.NaturalCubicSpline([0, 1, 2], [0, 1, 0]);
        var fitted = Engine.Fitting.Fit.LeastSquares([1, 2, 3, 4], [2, 4, 7, 15], Engine.Fitting.FitSpace.LogY);
        var (json, _) = ChartWire.Definition(new ChartDefinition(ChartAxis.Numbers(), [spline.Series("s", "Spline"), fitted.Series("f", "Fit")]));
        var series = Parsed(json).GetProperty("series");
        Assert.Equal("""{"from":0,"to":2,"madeFrom":{"kind":"naturalCubicSpline","xs":[0,1,2],"ys":[0,1,0]}}""", series[0].GetProperty("sampler").GetRawText());
        var fit = series[1].GetProperty("sampler").GetProperty("madeFrom");
        Assert.Equal("fit", fit.GetProperty("kind").GetString());
        Assert.Equal("logY", fit.GetProperty("space").GetString());
        Assert.Equal(fitted.Coefficients, fit.GetProperty("coefficients").EnumerateArray().Select(c => c.GetDouble()));

        // The curve's function replaced, or the sampler's: the function is the Consumer's.
        var replaced = (spline with { Evaluate = x => x }).Series("r", "Replaced");
        Assert.Contains("'Replaced' is sampled from a .NET function", Assert.Throws<NotSupportedException>(
            () => ChartWire.Definition(new ChartDefinition(ChartAxis.Numbers(), [replaced]))).Message, StringComparison.Ordinal);
        var linear = Engine.Interpolation.Interpolate.Linear([0, 1, 2], [0, 1, 0]);
        var straight = Parsed(ChartWire.Definition(new ChartDefinition(ChartAxis.Numbers(), [linear.Series("l", "Linear")])).Json).GetProperty("series")[0];
        Assert.Equal("linear", straight.GetProperty("sampler").GetProperty("madeFrom").GetProperty("kind").GetString());
        var renamed = (linear with { Method = "mine" }).Series("n", "Renamed");
        Assert.Throws<NotSupportedException>(() => ChartWire.Definition(new ChartDefinition(ChartAxis.Numbers(), [renamed])));
        var wrapped = fitted.Series("w", "Wrapped") with { Sampler = new SeriesSampler(1, 4, x => fitted.ValueAt(x)) };
        Assert.Throws<NotSupportedException>(() => ChartWire.Definition(new ChartDefinition(ChartAxis.Numbers(), [wrapped])));
        var formatted = spline.Series("p", "Formatted") with { Format = v => $"{v}" };
        Assert.Contains("write the values it samples", Assert.Throws<NotSupportedException>(
            () => ChartWire.Definition(new ChartDefinition(ChartAxis.Numbers(), [formatted]))).Message, StringComparison.Ordinal);
    }

    [Fact] // ADR-0420 s3: the Consumer's own script crosses as its module and export wherever it stands
    public void A_script_function_crosses_by_name()
    {
        var tenor = ScriptFunction.Of("./js/chart-formats.js", "tenor");
        var smile = ScriptFunction.Of("./js/curves.js", "smile");
        var definition = new ChartDefinition(ChartAxis.Numbers() with { FormatScript = tenor },
        [
            ChartSeries.Of("a", "A", SeriesKind.Level, [P(0, 1), P(1, 2)]) with { FormatScript = smile },
            ChartSeries.Sampled("s", "Smile", SeriesKind.Level, 0, 1, smile),
        ]);
        var parsed = Parsed(ChartWire.Definition(definition).Json);
        Assert.Equal("""{"module":"./js/chart-formats.js","export":"tenor"}""", parsed.GetProperty("axis").GetProperty("formatScript").GetRawText());
        Assert.Equal(JsonValueKind.Null, parsed.GetProperty("series")[0].GetProperty("texts").ValueKind);
        Assert.Equal("""{"kind":"script","module":"./js/curves.js","export":"smile"}""",
            parsed.GetProperty("series")[1].GetProperty("sampler").GetProperty("madeFrom").GetRawText());

        var surface = new SurfaceDefinition(SurfaceAxis.Of("x", [1.0, 2.0]) with { FormatScript = tenor }, SurfaceAxis.Of("y", [1.0, 2.0]),
            [[ChartValue.Of(1.0), ChartValue.Of(2.0)], [ChartValue.Of(3.0), ChartValue.Of(4.0)]], "z") { ZFormatScript = smile };
        var wired = Parsed(ChartWire.Surface(surface).Json);
        Assert.Equal("tenor", wired.GetProperty("x").GetProperty("formatScript").GetProperty("export").GetString());
        Assert.Equal("smile", wired.GetProperty("zFormatScript").GetProperty("export").GetString());

    }

    // ---- Read through Chart Sources (ADR-0322, ADR-0344) ----

    private const string TicksSpec = """
        { "version": 1, "axis": { "values": "numbers", "title": "Second" },
          "series": [ { "id": "p", "name": "Price", "kind": "level", "data": "ticks", "x": "t", "y": "price", "fromZero": false } ] }
        """;

    // Ten thousand ticks, one spike at 7,000 that every thinning keeps.
    private static ChartData Ticks() => ChartData.Of(
        ("t", Enumerable.Range(0, 10_000).Select(i => (object?)(double)i).ToArray()),
        ("price", Enumerable.Range(0, 10_000).Select(i => (object?)(i == 7_000 ? 500m : 100m + i % 7)).ToArray()));

    /// <summary>A source whose answers the test releases, each thinned as the reference thins.</summary>
    private sealed class Gated(ChartData data) : IChartSource
    {
        public List<(ChartSourceQuery Query, TaskCompletionSource<ChartSourceAnswer> Answer)> Asks { get; } = [];

        public ValueTask<ChartSourceAnswer> ThinAsync(ChartSourceQuery query, CancellationToken cancellationToken = default)
        {
            var answer = new TaskCompletionSource<ChartSourceAnswer>(TaskCreationOptions.RunContinuationsAsynchronously);
            Asks.Add((query, answer));
            Interlocked.Exchange(ref _asked, new(TaskCreationOptions.RunContinuationsAsynchronously)).SetResult();
            return new ValueTask<ChartSourceAnswer>(answer.Task);
        }

        private TaskCompletionSource _asked = new(TaskCreationOptions.RunContinuationsAsynchronously);

        /// <summary>Waits until it has been asked <paramref name="count"/> times: an ask that follows an answer renders nothing.</summary>
        public async Task Asked(int count)
        {
            for (var next = Volatile.Read(ref _asked).Task; Asks.Count < count; next = Volatile.Read(ref _asked).Task)
                await next.WaitAsync(Xunit.TestContext.Current.CancellationToken);
        }

        public void Answer(int ask, long version = 1) => Asks[ask].Answer.SetResult(ChartSource.Thin(data, Asks[ask].Query, version));
    }

    private IRenderedComponent<ScriptChart> FromSpec(Gated source) => Render<ScriptChart>(ps => ps
        .Add(c => c.Spec, TicksSpec)
        .Add(c => c.Sources, h => h == "ticks" ? source : null)
        .Add(c => c.Width, 600));

    // The definitions that crossed after the attach, with their generations.
    private List<JsonElement> DefinitionsSent() => _chart.Invocations["update"]
        .Select(i => Parsed(i.Arguments[0])).Where(u => u.TryGetProperty("definition", out _)).ToList();

    [Fact] // ADR-0344 / ADR-0370 s1: a spec is read through its source in .NET, at the chart's pixels; nothing is drawn and the root is Busy until the answer, which crosses as a definition with what each pixel held
    public void A_spec_is_read_through_its_source_and_crosses_as_a_definition()
    {
        var source = new Gated(Ticks());
        var cut = FromSpec(source);
        var (query, _) = Assert.Single(source.Asks);
        Assert.Equal(1200, query.Pixels);
        Assert.Equal("true", cut.Find("div").GetAttribute("aria-busy"));
        Assert.Equal(0, Attached(_module, "attachChart").GetProperty("definition").GetProperty("series").GetArrayLength());

        source.Answer(0);
        cut.WaitForAssertion(() => Assert.Single(DefinitionsSent()));
        var series = DefinitionsSent()[0].GetProperty("definition").GetProperty("series")[0];
        Assert.Equal("p", series.GetProperty("id").GetString());
        Assert.NotEqual(0, series.GetProperty("thinned").GetArrayLength()); // the chart offers no CSV of points it does not hold
        Assert.Null(cut.Find("div").GetAttribute("aria-busy"));
    }

    [Fact] // ADR-1022: a chart as wide as its parent crosses as that word, asks its source at one count of pixels whatever the browser says of the parent, and says a refusal as wide
    public void ADR1022_a_chart_as_wide_as_its_parent_says_so_and_asks_its_source_at_one_width()
    {
        var source = new Gated(Ticks());
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Spec, TicksSpec).Add(c => c.Sources, h => h == "ticks" ? source : null).Add(c => c.Width, global::ExGrid.ViewportSize.Stretch));
        Assert.Equal("stretch", Attached(_module, "attachChart").GetProperty("options").GetProperty("width").GetString());
        Assert.Equal(3840, Assert.Single(source.Asks).Query.Pixels);

        cut.Render(ps => ps.Add(c => c.Sources, _ => null));
        cut.WaitForAssertion(() => Assert.Equal("width:100%;min-height:400px", cut.Find(".ex-chart-source-refusal").ParentElement!.GetAttribute("style")));

        cut.Render(ps => ps.Add(c => c.Width, 640));
        Assert.Equal("width:640px;min-height:400px", cut.Find(".ex-chart-source-refusal").ParentElement!.GetAttribute("style"));
    }

    [Fact] // ADR-1022: a parent with no width to give is heard only by a chart as wide as its parent, and is named in the host's log
    public async Task ADR1022_a_parent_with_no_width_to_give_is_named_in_the_log()
    {
        var log = new Warnings();
        Services.AddLogging(logging => logging.AddProvider(log));
        var definition = new ChartDefinition(ChartAxis.Numbers(), []);
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Definition, definition).Add(c => c.Width, global::ExGrid.ViewportSize.Stretch));
        Assert.Equal("""["parentWithoutWidth"]""", Attached(_module, "attachChart").GetProperty("options").GetProperty("hears").GetRawText());
        await Bridge("attachChart").Value.Heard("parentWithoutWidth", Parsed("null"));
        Assert.StartsWith("ExChart: Width is Stretch, but the chart's parent is only as wide as its contents", Assert.Single(log.Written), StringComparison.Ordinal);

        cut.Render(ps => ps.Add(c => c.Width, 640));
        Assert.Equal("[]", Parsed(_chart.Invocations["update"][^1].Arguments[0]).GetProperty("options").GetProperty("hears").GetRawText());
    }

    private sealed class Warnings : ILoggerProvider, ILogger
    {
        public List<string> Written { get; } = [];

        public ILogger CreateLogger(string categoryName) => categoryName == typeof(ScriptChart).FullName ? this : NullLogger.Instance;

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => logLevel >= LogLevel.Warning;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            if (IsEnabled(logLevel))
                Written.Add(formatter(state, exception));
        }

        public void Dispose()
        {
        }
    }

    [Fact] // ADR-1021: a chart has no rows to be as wide as
    public void ADR1021_a_chart_as_wide_as_its_rows_is_refused_by_name() =>
        Assert.Contains("ExGrid's ViewportHeight alone takes it (ADR-1021)", Assert.ThrowsAny<InvalidOperationException>(() =>
            Render<ScriptChart>(ps => ps.Add(c => c.Definition, new ChartDefinition(ChartAxis.Numbers(), [])).Add(c => c.Width, global::ExGrid.ViewportSize.Rows))).Message, StringComparison.Ordinal);

    [Fact] // ADR-0344, spine rule 6: a range narrowed by the parameter or by the user is asked again; what crossed stays until the newest answer, and an overtaken one is dropped
    public async Task A_narrowed_range_is_asked_again_and_an_overtaken_answer_is_dropped()
    {
        var source = new Gated(Ticks());
        var cut = FromSpec(source);
        source.Answer(0);
        await cut.WaitForStateAsync(() => DefinitionsSent().Count == 1);
        // Heard although the Consumer does not, so the user's range is asked for.
        Assert.Contains("rangeChanged", Attached(_module, "attachChart").GetProperty("options").GetProperty("hears").EnumerateArray().Select(e => e.GetString()));

        var updates = _chart.Invocations["update"].Count;
        cut.Render(ps => ps.Add(c => c.Range, new ChartRange(1000, 2000)));
        // The range crosses with the points read over it, never before them.
        Assert.Equal(updates, _chart.Invocations["update"].Count);
        // Handled without waiting on the source: the ask it makes is not awaited, so no later event waits on it. Narrowed
        // on the definition read from the first answer, the second the chart held after the one it opened on.
        await Bridge("attachChart").Value.Heard("rangeChanged", Parsed("""{"generation":2,"raised":1,"range":{"from":3000,"to":4000}}"""));
        Assert.Equal(3, source.Asks.Count);
        Assert.Equal((3000.0, 4000.0), (source.Asks[2].Query.From!.Value, source.Asks[2].Query.To!.Value));
        Assert.Single(DefinitionsSent());

        source.Answer(2);
        await cut.WaitForStateAsync(() => DefinitionsSent().Count == 2);
        source.Answer(1);
        Assert.Equal(2, DefinitionsSent().Count);
        Assert.Null(cut.Find("div").GetAttribute("aria-busy"));
    }

    [Fact] // ADR-0933: a range zoomed on to while the last one was being read is asked for, being of the same chart, and one narrowed on another spec is refused
    public async Task ADR0933_a_range_zoomed_on_while_the_last_was_read_is_asked_for()
    {
        var source = new Gated(Ticks());
        var cut = FromSpec(source);
        source.Answer(0);
        await cut.WaitForStateAsync(() => DefinitionsSent().Count == 1);
        await Bridge("attachChart").Value.Heard("rangeChanged", Parsed("""{"generation":2,"raised":1,"range":{"from":3000,"to":4000}}"""));
        source.Answer(1);
        await cut.WaitForStateAsync(() => DefinitionsSent().Count == 2);
        // Raised before the third definition had reached the browser.
        await Bridge("attachChart").Value.Heard("rangeChanged", Parsed("""{"generation":2,"raised":2,"range":{"from":3200,"to":3800}}"""));
        Assert.Empty(_chart.Invocations["dropRange"]);
        Assert.Equal((3200.0, 3800.0), (source.Asks[2].Query.From!.Value, source.Asks[2].Query.To!.Value));

        cut.Render(ps => ps.Add(c => c.Spec, TicksSpec.Replace("\"p\"", "\"q\"", StringComparison.Ordinal)));
        await Bridge("attachChart").Value.Heard("rangeChanged", Parsed("""{"generation":3,"raised":3,"range":{"from":3300,"to":3700}}"""));
        Assert.Single(_chart.Invocations["dropRange"]);
    }

    // The days of 2026, one value each, and a spec that opens at its last three months.
    private static ChartData Year() => ChartData.Of(
        ("day", Enumerable.Range(0, 365).Select(i => (object?)new DateOnly(2026, 1, 1).AddDays(i)).ToArray()),
        ("nav", Enumerable.Range(0, 365).Select(i => (object?)(double)i).ToArray()));

    private const string YearSpec = """
        { "version": 1, "axis": { "values": "dates", "periods": ["1 month", "3 months", "all"], "shows": "3 months" },
          "series": [ { "id": "p", "name": "NAV", "kind": "level", "data": "days", "x": "day", "y": "nav" } ] }
        """;

    private static double At(int month, int day) => new DateOnly(2026, month, day).DayNumber;

    private JsonElement OptionsSent() => Parsed(_chart.Invocations["update"][^1].Arguments[0]).GetProperty("options");

    [Fact] // ADR-0934: a spec whose axis has a Navigator is read whole beside its range, and both cross
    public async Task ADR0934_a_spec_with_a_navigator_is_read_whole_beside_its_range()
    {
        var source = new Gated(Year());
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Spec, YearSpec.Replace("\"values\": \"dates\"", "\"values\": \"dates\", \"navigator\": true", StringComparison.Ordinal))
            .Add(c => c.Sources, h => h == "days" ? source : null).Add(c => c.Width, 600));
        source.Answer(0);
        await source.Asked(2);
        source.Answer(1);
        await cut.WaitForStateAsync(() => DefinitionsSent().Count == 1);
        // What it opens at was counted in the whole, which is not asked for again.
        var opened = DefinitionsSent()[0].GetProperty("definition");
        Assert.True(opened.GetProperty("axis").GetProperty("navigator").GetBoolean());
        Assert.Equal((92, 365), (Points(opened), Points(opened.GetProperty("whole"))));

        await Bridge("attachChart").Value.Heard("rangeChanged", Parsed($$"""{"range":{"from":{{At(3, 1)}},"to":{{At(3, 31)}}},"generation":2,"raised":1}"""));
        Assert.Equal((4, At(3, 1), null), (source.Asks.Count, source.Asks[2].Query.From, source.Asks[3].Query.From));
        source.Answer(2);
        source.Answer(3);
        await cut.WaitForStateAsync(() => DefinitionsSent().Count == 2);
        var narrowed = DefinitionsSent()[1].GetProperty("definition");
        Assert.Equal((31, 365), (Points(narrowed), Points(narrowed.GetProperty("whole"))));

        static int Points(JsonElement definition) => definition.GetProperty("series")[0].GetProperty("x").GetArrayLength();
    }

    [Fact] // ADR-0939: a spec opens at the period its axis shows, read whole and then from where the period begins, and stands there until the user or the Consumer says a range
    public async Task ADR0939_a_spec_opens_at_the_period_its_axis_shows()
    {
        var source = new Gated(Year());
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Spec, YearSpec).Add(c => c.Sources, h => h == "days" ? source : null).Add(c => c.Width, 600));
        source.Answer(0);
        await source.Asked(2);
        // Nothing is drawn of the whole on the way.
        Assert.Empty(DefinitionsSent());
        Assert.Equal((null, At(10, 1)), (source.Asks[0].Query.From, source.Asks[1].Query.From));
        source.Answer(1);
        await cut.WaitForStateAsync(() => DefinitionsSent().Count == 1);
        Assert.Equal("""{"period":"3 months"}""", OptionsSent().GetProperty("range").GetRawText());

        // A period the chart counted is asked for from there, once; and the range it opened at still crosses as it did, so the browser keeps the user's.
        await Bridge("attachChart").Value.Heard("rangeChanged", Parsed($$"""{"range":{"from":{{At(12, 1)}},"period":"1 month"},"generation":2,"raised":1}"""));
        Assert.Equal((3, At(12, 1)), (source.Asks.Count, source.Asks[2].Query.From));
        source.Answer(2);
        await cut.WaitForStateAsync(() => DefinitionsSent().Count == 2);
        Assert.Equal("""{"period":"3 months"}""", OptionsSent().GetProperty("range").GetRawText());

        // Returned to the whole it is not opened again, and a wider chart asks for the whole at its new pixels.
        await Bridge("attachChart").Value.Heard("rangeChanged", Parsed("""{"generation":3,"raised":2,"range":null}"""));
        source.Answer(3);
        await cut.WaitForStateAsync(() => DefinitionsSent().Count == 3);
        cut.Render(ps => ps.Add(c => c.Width, 900));
        Assert.Equal((5, null, null), (source.Asks.Count, source.Asks[3].Query.From, source.Asks[4].Query.From));
    }

    [Fact] // ADR-0939: a range the Consumer hands stands over the period the spec opens at, and a period it hands is counted by the source's own data
    public async Task ADR0939_a_range_handed_stands_over_the_period_a_spec_opens_at()
    {
        var source = new Gated(Year());
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Spec, YearSpec).Add(c => c.Sources, h => h == "days" ? source : null).Add(c => c.Width, 600)
            .Add(c => c.Range, ChartRange.Last(ChartPeriod.Months(1))));
        source.Answer(0);
        await source.Asked(2);
        Assert.Equal((null, At(12, 1)), (source.Asks[0].Query.From, source.Asks[1].Query.From));
        source.Answer(1);
        await cut.WaitForStateAsync(() => DefinitionsSent().Count == 1);
        Assert.Equal("""{"period":"1 month"}""", OptionsSent().GetProperty("range").GetRawText());

        // Handed null after a range, the chart is of the whole.
        cut.Render(ps => ps.Add(c => c.Range, (ChartRange?)null));
        Assert.Equal((3, null), (source.Asks.Count, source.Asks[2].Query.From));
        source.Answer(2);
        await cut.WaitForStateAsync(() => DefinitionsSent().Count == 2);
        Assert.Equal(JsonValueKind.Null, OptionsSent().GetProperty("range").ValueKind);
    }

    [Fact] // ADR-0322, spine rule 1: an answer from data older than the chart drew is said in its place, and the drawing is hidden under it
    public void An_answer_from_older_data_is_said_in_the_charts_place()
    {
        var source = new Gated(Ticks());
        var cut = FromSpec(source);
        source.Answer(0, version: 5);
        cut.WaitForAssertion(() => Assert.Single(DefinitionsSent()));

        cut.Render(ps => ps.Add(c => c.Range, new ChartRange(6000, 8000)));
        source.Answer(1, version: 4);
        cut.WaitForAssertion(() => Assert.Contains("version 4 of 'ticks', older than version 5", cut.Find(".ex-chart-source-refusal").TextContent, StringComparison.Ordinal));
        // The drawing beside it is hidden.
        Assert.Single(cut.FindAll("div[hidden]"));
        Assert.Single(DefinitionsSent());
    }

    [Fact] // ADR-0344, spine rule 1: a spec refused as it is read is said in the chart's place, in the chart's box, from the first render
    public void A_spec_refused_at_once_is_said_in_the_charts_place()
    {
        var cut = Render<ScriptChart>(ps => ps
            .Add(c => c.Spec, TicksSpec.Replace("\"ticks\"", "\"quotes\"", StringComparison.Ordinal))
            .Add(c => c.Sources, _ => null)
            .Add(c => c.Width, 600)
            .Add(c => c.Height, 300));
        var refusal = cut.Find(".ex-chart-source-refusal");
        Assert.StartsWith("series[0].data \"quotes\" is not known", refusal.TextContent, StringComparison.Ordinal);
        Assert.Equal("width:600px;min-height:300px", refusal.ParentElement!.GetAttribute("style"));
    }

    [Fact] // ADR-0254, ADR-0344: a chart made wider asks its source again for its new pixels
    public void A_wider_chart_asks_its_source_again()
    {
        var source = new Gated(Ticks());
        var cut = FromSpec(source);
        source.Answer(0);
        cut.Render(ps => ps.Add(c => c.Width, 900));
        Assert.Equal(1800, source.Asks[^1].Query.Pixels);
    }

    [Fact] // ADR-0344, spine rule 6: a Definition handed while an ask is out is drawn, and the ask's failure is dropped
    public void An_ask_left_out_by_a_definition_is_dropped()
    {
        var source = new Gated(Ticks());
        var cut = FromSpec(source);
        cut.Render(ps => ps.Add(c => c.Spec, (string?)null).Add(c => c.Sources, null).Add(c => c.Definition, Bonds(P(0, 1))));
        Assert.Null(cut.Find("div").GetAttribute("aria-busy"));

        source.Asks[0].Answer.SetException(new TaskCanceledException("timed out"));
        Assert.Empty(cut.FindAll(".ex-chart-source-refusal"));
        Assert.Equal("bonds", DefinitionsSent()[^1].GetProperty("definition").GetProperty("series")[0].GetProperty("id").GetString());
    }
}
