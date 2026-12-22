using System.Text.Json;
using Bunit;
using ExGrid.Cells;
using ExGrid.Components.Tests.Support;
using ExGrid.Rows;
using Microsoft.JSInterop;
using Xunit;

namespace ExGrid.Components.Tests;

/// <summary>
/// ADR-0710 section 6: Blazor's ExGrid carries the column a row's toggle stands in, and with each row whether it is open,
/// and hands what the core notifies to <c>OnRowToggled</c>. What the toggle does is the core's, tested there.
/// </summary>
public class ScriptGridRowToggleTests : BunitContext
{
    private readonly BunitJSModuleInterop _module;
    private readonly BunitJSModuleInterop _grid;

    public ScriptGridRowToggleTests()
    {
        _module = JSInterop.SetupModule(invocation => invocation.Identifier == "import");
        _module.Setup<string?>("stamp").SetResult(global::ExGrid.Components.ScriptCoreAsset.Stamp);
        _grid = _module.SetupModule("attach", _ => true);
        _grid.SetupVoid("update", _ => true).SetVoidResult();
        _grid.SetupVoid("state", _ => true).SetVoidResult();
    }

    private static readonly GridColumn<TestRow>[] Columns = [new("Book", ColumnType.Text, r => r.Book), new("Amount", ColumnType.Number, r => r.Amount)];

    private static InMemoryGridSource<TestRow> Grouped(IReadOnlyList<TestRow> rows) => GridSource.From(
        rows, new GridRowGrouping<TestRow>([Columns[0]], group => new TestRow { Book = $"{group.Value}", Amount = group.Rows.Count }));

    private global::ExGrid.Components.ScriptBridge<TestRow> Bridge() => Assert.IsType<DotNetObjectReference<global::ExGrid.Components.ScriptBridge<TestRow>>>(
        Assert.Single(_module.Invocations["attach"]).Arguments[1]).Value;

    private JsonElement Attached() => Payload(Assert.IsType<string>(Assert.Single(_module.Invocations["attach"]).Arguments[2]));

    [Fact] // ADR-0710 / ADR-0440: a group row crosses with whether it is open, and a row of the data with nothing
    public void ADR0710_whether_a_row_is_open_crosses_with_it()
    {
        var source = Grouped(TestRows.Window());
        Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps
            .Add(g => g.Source, source).Add(g => g.Columns, Columns)
            .Add(g => g.RowToggleColumn, "Book").Add(g => g.RowOpen, source.Groups!.IsOpen).Add(g => g.OnRowToggled, (RowToggled<TestRow> _) => { }));

        var attached = Attached();
        Assert.Equal("Book", attached.GetProperty("options").GetProperty("rowToggleColumn").GetString());
        var window = attached.GetProperty("state").GetProperty("window");
        Assert.True(window[0].GetProperty("e").GetBoolean());
        Assert.False(window[1].TryGetProperty("e", out _));
    }

    [Fact] // ADR-0710: the toggle reaches the Consumer with the Consumer's own row, and the source closes that group
    public async Task ADR0710_the_toggle_the_core_notifies_reaches_OnRowToggled_and_the_groups()
    {
        var source = Grouped(TestRows.Window());
        var all = source.Window.Count;
        var cut = Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps
            .Add(g => g.Source, source).Add(g => g.Columns, Columns)
            .Add(g => g.RowToggleColumn, "Book").Add(g => g.RowOpen, source.Groups!.IsOpen)
            .Add(g => g.OnRowToggled, (RowToggled<TestRow> toggle) => source.Groups!.SetOpen(toggle.Row, toggle.Open)));
        var id = Attached().GetProperty("state").GetProperty("window")[0].GetProperty("i").GetInt64();

        await cut.InvokeAsync(() => Bridge().Heard("rowToggled", Payload($$"""{"row":{{id}},"open":false}""")));

        Assert.False(source.Groups!.IsOpen(source.Window[0]));
        Assert.True(source.Window.Count < all);
    }

    [Fact] // ADR-0710 / ADR-0142: a toggle refused names its reason, and no row where the Window holds none
    public async Task ADR0710_a_refused_toggle_reaches_OnRefused()
    {
        var refused = new List<GridRefusal<TestRow>>();
        var cut = Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps
            .Add(g => g.Rows, TestRows.Window()).Add(g => g.Columns, Columns).Add(g => g.OnRefused, (GridRefusal<TestRow> refusal) => refused.Add(refusal)));

        await cut.InvokeAsync(() => Bridge().Heard("refused", Payload("""{"kind":"rowToggle","reason":"rowLeftTheWindow","row":null,"column":"Book"}""")));

        Assert.Equal([new GridRefusal<TestRow>.RowToggle(ActionRefusalReason.RowLeftTheWindow, null, "Book")], refused);
    }

    [Fact] // ADR-0710: a toggle nobody hears, or that no row answers for, is refused by name
    public void ADR0710_the_three_parameters_are_given_together()
        => Assert.Contains("given together", Assert.Throws<InvalidOperationException>(() => Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps
            .Add(g => g.Rows, TestRows.Window()).Add(g => g.Columns, Columns).Add(g => g.RowToggleColumn, "Book"))).Message, StringComparison.Ordinal);

    private static JsonElement Payload(string json)
    {
        using var document = JsonDocument.Parse(json);
        return document.RootElement.Clone();
    }
}
