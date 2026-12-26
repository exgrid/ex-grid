using System.Text.Json;
using Bunit;
using ExChart.Engine;
using Xunit;
using ScriptChart = ExChart.Components.ExChart;

namespace ExChart.Components.Tests;

/// <summary>ADR-0961: a map of the world is ten thousand positions, which cross once and not again for the next day's figures.</summary>
public class ScriptChartMapTests : BunitContext
{
    private readonly BunitJSModuleInterop _module;
    private readonly BunitJSModuleInterop _chart;

    public ScriptChartMapTests()
    {
        _module = JSInterop.SetupModule(invocation => invocation.Identifier == "import"
            && invocation.Arguments[0] is string address && address.Contains("ex-chart-core.min.js", StringComparison.Ordinal));
        _module.Setup<string?>("stamp").SetResult(ScriptCoreAsset.Stamp);
        _chart = _module.SetupModule("attachChart", _ => true);
        _chart.SetupVoid("update", _ => true).SetVoidResult();
        _chart.SetupVoid("dispose", _ => true).SetVoidResult();
    }

    private static List<MapOutline> Regions(double east = 10) => [new("West", [[0, 40, east, 40, east, 50, 0, 50]]), new("", [[20, 40, 30, 40, 30, 50, 20, 50], [32, 40, 33, 40, 33, 41]])];

    private static ChartDefinition Map(MapDrawing? map, double value = 1.5) =>
        new(ChartAxis.Categories(["West", "Port"]), [ChartSeries.Of("r", "Rate", SeriesKind.Level, [new ChartPoint(0, value), new ChartPoint(1, 2)])]) { Map = map };

    private static JsonElement Parsed(object? json)
    {
        using var document = JsonDocument.Parse(Assert.IsType<string>(json));
        return document.RootElement.Clone();
    }

    private JsonElement Attached => Parsed(Assert.Single(_module.Invocations["attachChart"]).Arguments[2]);

    private JsonElement Last => Parsed(_chart.Invocations["update"][^1].Arguments[0]);

    private static string OutlinesIn(JsonElement message) => message.GetProperty("definition").GetProperty("map").GetProperty("outlines").GetRawText();

    [Fact] // ADR-0961: a map crosses as its places, where it turns and what it shows
    public void A_map_reaches_the_browser_half_as_what_is_drawn_on_it()
    {
        static string Sent(MapDrawing? map) => Parsed(ChartWire.Definition(Map(map)).Json).GetProperty("map").GetRawText();

        Assert.Equal("null", Sent(null));
        Assert.Equal("""{"outlines":null,"places":[{"name":"Port","longitude":5.5,"latitude":45}],"centre":null,"title":null,"extent":null}""",
            Sent(new MapDrawing { Outlines = Regions(), Places = [new("Port", 5.5, 45)] }));
        Assert.Equal("""{"outlines":[],"places":[],"centre":2,"title":"Rate","extent":{"west":-10,"south":30,"east":20,"north":60}}""",
            Sent(new MapDrawing { Centre = 2, Title = "Rate", Extent = new(-10, 30, 20, 60) }));
    }

    [Fact] // ADR-0961: the outlines cross beside the first chart on them, and again only where they are others
    public void A_map_is_sent_once_for_all_the_charts_on_it()
    {
        var cut = Render<ScriptChart>(ps => ps.Add(c => c.Definition, Map(new MapDrawing { Outlines = Regions() })));
        Assert.Equal("""[["West",[0,40,10,40,10,50,0,50]],["",[20,40,30,40,30,50,20,50],[32,40,33,40,33,41]]]""", Attached.GetProperty("outlines").GetRawText());
        Assert.Equal("null", OutlinesIn(Attached));

        // The next day's figures, on outlines read anew that say the same.
        cut.Render(ps => ps.Add(c => c.Definition, Map(new MapDrawing { Outlines = Regions() }, 1.7)));
        Assert.False(Last.TryGetProperty("outlines", out _));
        Assert.Equal("null", OutlinesIn(Last));

        // No map, and one of places alone, take none of them away.
        cut.Render(ps => ps.Add(c => c.Definition, Map(null)));
        Assert.False(Last.TryGetProperty("outlines", out _));
        cut.Render(ps => ps.Add(c => c.Definition, Map(new MapDrawing { Places = [new("Port", 5, 45)] })));
        Assert.False(Last.TryGetProperty("outlines", out _));
        Assert.Equal("[]", OutlinesIn(Last));
        cut.Render(ps => ps.Add(c => c.Definition, Map(new MapDrawing { Outlines = Regions() })));
        Assert.False(Last.TryGetProperty("outlines", out _));
        Assert.Equal("null", OutlinesIn(Last));

        // One region moved is another map, and the browser holds that one from then on.
        cut.Render(ps => ps.Add(c => c.Definition, Map(new MapDrawing { Outlines = Regions(11) })));
        Assert.Equal(2, Last.GetProperty("outlines").GetArrayLength());
        cut.Render(ps => ps.Add(c => c.Definition, Map(new MapDrawing { Outlines = Regions() })));
        Assert.Equal(2, Last.GetProperty("outlines").GetArrayLength());
    }
}
