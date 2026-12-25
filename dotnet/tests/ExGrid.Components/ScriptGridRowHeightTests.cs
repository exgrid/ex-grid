using System.Text.Json;
using Bunit;
using ExGrid.Cells;
using ExGrid.Components.Tests.Support;
using Microsoft.JSInterop;
using Xunit;

namespace ExGrid.Components.Tests;

/// <summary>
/// ADR-0870: Blazor's ExGrid carries the heights its source names for the result's rows. They are the whole result's, so
/// they cross once, and each state says which ones it was read under. Where the rows then stand is the core's, tested there.
/// </summary>
public class ScriptGridRowHeightTests : BunitContext
{
    private readonly BunitJSModuleInterop _module;
    private readonly BunitJSModuleInterop _grid;

    public ScriptGridRowHeightTests()
    {
        _module = JSInterop.SetupModule(invocation => invocation.Identifier == "import");
        _module.Setup<string?>("stamp").SetResult(global::ExGrid.Components.ScriptCoreAsset.Stamp);
        _grid = _module.SetupModule("attach", _ => true);
        _grid.SetupVoid("update", _ => true).SetVoidResult();
        _grid.SetupVoid("state", _ => true).SetVoidResult();
    }

    private static readonly GridColumn<TestRow>[] Columns = [new("Book", ColumnType.Text, r => r.Book), new("Amount", ColumnType.Number, r => r.Amount)];

    private JsonElement Attached() => Payload(Assert.IsType<string>(Assert.Single(_module.Invocations["attach"]).Arguments[2])).GetProperty("state");

    private JsonElement LastState() => Payload(Assert.IsType<string>(_grid.Invocations["state"][^1].Arguments[0]));

    [Fact] // ADR-0870: the runs cross as three numbers each, and a state after them names their version alone
    public async Task ADR0870_the_heights_cross_once_and_each_state_names_the_ones_it_was_read_under()
    {
        var tall = 60.0;
        var rows = TestRows.Many(9);
        var source = GridSource.From<TestRow>(rows);
        source.RowHeightOf = row => ReferenceEquals(row, rows[2]) || ReferenceEquals(row, rows[3]) ? tall : ReferenceEquals(row, rows[5]) ? 33.5 : null;
        var cut = Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps.Add(g => g.Source, source).Add(g => g.Columns, Columns));

        var attached = Attached();
        var version = attached.GetProperty("heights").GetInt32();
        Assert.Equal([2, 2, 60, 1, 1, 33.5], attached.GetProperty("rowHeights").EnumerateArray().Select(number => number.GetDouble()));

        // The same order, read again: another Window, and the same heights.
        await cut.InvokeAsync(() => source.OnSortChanged([new SortSpec("Book", SortDirection.Ascending)]));
        await cut.InvokeAsync(() => { });
        var same = LastState();
        Assert.Equal(version, same.GetProperty("heights").GetInt32());
        Assert.False(same.TryGetProperty("rowHeights", out _));

        tall = 80;
        await cut.InvokeAsync(source.RowHeightsChanged);
        await cut.InvokeAsync(() => { });
        var moved = LastState();
        Assert.NotEqual(version, moved.GetProperty("heights").GetInt32());
        Assert.Equal([2, 2, 80, 1, 1, 33.5], moved.GetProperty("rowHeights").EnumerateArray().Select(number => number.GetDouble()));
    }

    [Fact] // ADR-0870: a source that names none says nothing of heights
    public void ADR0870_a_source_without_heights_sends_none()
    {
        Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps.Add(g => g.Rows, TestRows.Window()).Add(g => g.Columns, Columns));
        Assert.False(Attached().TryGetProperty("heights", out _));
    }

    [Theory] // ADR-0871: the height asked for reaches OnRowHeightChanged with its rows; none crosses for the height a row needs
    [InlineData(""","heightPx":55.5""", 55.5)]
    [InlineData("", null)]
    public async Task ADR0871_a_height_the_user_set_reaches_OnRowHeightChanged(string heightPx, double? expected)
    {
        var heard = new List<RowHeightChange>();
        var cut = Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps
            .Add(g => g.Rows, TestRows.Many(9)).Add(g => g.Columns, Columns).Add(g => g.OnRowHeightChanged, (RowHeightChange change) => heard.Add(change)));

        var hears = Payload(Assert.IsType<string>(Assert.Single(_module.Invocations["attach"]).Arguments[2])).GetProperty("options").GetProperty("hears");
        Assert.Contains("rowHeightChanged", hears.EnumerateArray().Select(name => name.GetString()));

        var bridge = Assert.IsType<DotNetObjectReference<global::ExGrid.Components.ScriptBridge<TestRow>>>(Assert.Single(_module.Invocations["attach"]).Arguments[1]).Value;
        await cut.InvokeAsync(() => bridge.Heard("rowHeightChanged", Payload(
            $$"""{"rows":[{"start":1,"count":3},{"start":6,"count":1}]{{heightPx}},"rowSequenceVersion":4}""")));

        var change = Assert.Single(heard);
        Assert.Equal([new RowRange(1, 3), new RowRange(6, 1)], change.Rows);
        Assert.Equal((expected, 4), (change.HeightPx, change.RowSequenceVersion));
    }

    private static JsonElement Payload(string json)
    {
        using var document = JsonDocument.Parse(json);
        return document.RootElement.Clone();
    }
}
