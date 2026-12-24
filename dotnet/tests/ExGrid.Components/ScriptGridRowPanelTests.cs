using System.Text.Json;
using Bunit;
using ExGrid.Components.Tests.Support;
using Microsoft.AspNetCore.Components;
using Microsoft.JSInterop;
using Xunit;

namespace ExGrid.Components.Tests;

/// <summary>
/// ADR-0876: Blazor's ExGrid carries the Row Panels its source has open and draws what fills each from the page's
/// <c>RowPanel</c>. Where a panel stands and how the keyboard reaches it is the core's, tested there.
/// </summary>
public class ScriptGridRowPanelTests : BunitContext
{
    private readonly BunitJSModuleInterop _module;
    private readonly BunitJSModuleInterop _grid;

    public ScriptGridRowPanelTests()
    {
        _module = JSInterop.SetupModule(invocation => invocation.Identifier == "import");
        _module.Setup<string?>("stamp").SetResult(global::ExGrid.Components.ScriptCoreAsset.Stamp);
        _grid = _module.SetupModule("attach", _ => true);
        _grid.SetupVoid("update", _ => true).SetVoidResult();
        _grid.SetupVoid("state", _ => true).SetVoidResult();
        _grid.SetupVoid("slotRendered", _ => true).SetVoidResult();
    }

    private static readonly GridColumn<TestRow>[] Columns = [new("Book", ColumnType.Text, r => r.Book), new("Amount", ColumnType.Number, r => r.Amount)];

    private static InMemoryGridSource<TestRow> SourceOf(IReadOnlyList<TestRow> rows)
    {
        var source = GridSource.From<TestRow>(rows, row => row.Book);
        source.RowPanelHeightOf = _ => 120;
        return source;
    }

    private static RenderFragment<TestRow> Panel(string desk) => row => builder => builder.AddContent(0, $"{row.Book} for {desk}");

    private JsonElement Attached() => Payload(Assert.IsType<string>(Assert.Single(_module.Invocations["attach"]).Arguments[2]));

    private JsonElement LastState() => Payload(Assert.IsType<string>(_grid.Invocations["state"][^1].Arguments[0]));

    private global::ExGrid.Components.ScriptBridge<TestRow> Bridge()
        => Assert.IsType<DotNetObjectReference<global::ExGrid.Components.ScriptBridge<TestRow>>>(Assert.Single(_module.Invocations["attach"]).Arguments[1]).Value;

    [Fact] // ADR-0876 section 2: the runs cross once, as row heights do, and the toggle's state with its row
    public async Task ADR0876_the_panels_open_cross_as_the_source_opens_them()
    {
        var rows = TestRows.Many(9);
        var source = SourceOf(rows);
        var cut = Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps
            .Add(g => g.Source, source).Add(g => g.Columns, Columns).Add(g => g.RowPanel, Panel("London"))
            .Add(g => g.RowToggleColumn, "Book").Add(g => g.RowOpen, source.RowPanels.IsOpen).Add(g => g.OnRowToggled, toggle => source.RowPanels.SetOpen(toggle.Row, toggle.Open)));
        var attached = Attached();
        Assert.True(attached.GetProperty("options").GetProperty("rowPanels").GetBoolean());
        Assert.False(attached.GetProperty("state").TryGetProperty("panels", out _));

        await cut.InvokeAsync(() => source.RowPanels.SetOpen(rows[3], true));
        await cut.InvokeAsync(() => { });
        var opened = LastState();
        Assert.Equal([3, 1, 120], opened.GetProperty("panelHeights").EnumerateArray().Select(number => number.GetDouble()));
        Assert.Equal([false, false, false, true], opened.GetProperty("window").EnumerateArray().Take(4).Select(row => row.GetProperty("e").GetBoolean()));

        await cut.InvokeAsync(source.RowPanels.CloseAll);
        await cut.InvokeAsync(() => { });
        Assert.False(LastState().TryGetProperty("panels", out _));
    }

    [Fact] // ADR-0876 section 4: drawn from the row .NET holds, by the RowPanel the page gives now, which reads the page's state
    public async Task ADR0876_a_panel_is_drawn_from_its_row_and_again_with_the_page()
    {
        var rows = TestRows.Many(3);
        var source = SourceOf(rows);
        source.RowPanels.SetOpen(rows[1], true);
        var cut = Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps.Add(g => g.Source, source).Add(g => g.Columns, Columns).Add(g => g.RowPanel, Panel("London")));
        var id = Attached().GetProperty("state").GetProperty("window")[1].GetProperty("i").GetInt64();
        await cut.InvokeAsync(() => Bridge().MountSlot(1, 1, "rowPanel", $$"""{"row":{{id}},"drawing":1}"""));
        Assert.Equal($"{rows[1].Book} for London", cut.Find(".ex-razor-slot").TextContent);

        cut.Render(ps => ps.Add(g => g.RowPanel, Panel("Tokyo")));
        Assert.Equal($"{rows[1].Book} for Tokyo", cut.Find(".ex-razor-slot").TextContent);
    }

    [Fact] // ADR-0876 section 4 / spine rule 1: an empty room says nothing to the reader
    public void ADR0876_a_panel_open_in_a_grid_given_no_RowPanel_is_refused_by_name()
    {
        var rows = TestRows.Many(3);
        var source = SourceOf(rows);
        source.RowPanels.SetOpen(rows[1], true);
        var refused = Assert.Throws<InvalidOperationException>(() => Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps.Add(g => g.Source, source).Add(g => g.Columns, Columns)));
        Assert.Contains("Row Panel open under row 1", refused.Message, StringComparison.Ordinal);
    }

    private static JsonElement Payload(string json)
    {
        using var document = JsonDocument.Parse(json);
        return document.RootElement.Clone();
    }
}
