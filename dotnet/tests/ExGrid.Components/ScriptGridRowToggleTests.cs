using System.Text.Json;
using Bunit;
using ExGrid.Cells;
using ExGrid.Components.Tests.Support;
using ExGrid.Rows;
using Microsoft.JSInterop;
using Xunit;

namespace ExGrid.Components.Tests;

/// <summary>
/// ADR-0710 section 6: Blazor's ExGrid carries the column a row's toggle stands in, and with each row whether it is open and its toggle's name,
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

    [Fact] // ADR-0860 / ADR-0440: how deep a row stands crosses with it where it is not 0, and a depth under 0 is refused by name
    public void ADR0860_how_deep_a_row_stands_crosses_with_it()
    {
        var source = Grouped(TestRows.Window());
        Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => Toggled(ps, source).Add(g => g.RowDepth, source.Groups!.DepthOf));

        var attached = Attached();
        Assert.True(attached.GetProperty("options").GetProperty("rowDepths").GetBoolean());
        var window = attached.GetProperty("state").GetProperty("window");
        Assert.False(window[0].TryGetProperty("d", out _));
        Assert.Equal(1, window[1].GetProperty("d").GetInt32());

        Assert.Contains("ADR-0860", Assert.ThrowsAny<Exception>(() => Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => Toggled(ps, source).Add(g => g.RowDepth, _ => -1)))
            .Message, StringComparison.Ordinal);
        Assert.Contains("ADR-0860", Assert.Throws<InvalidOperationException>(() => Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps
            .Add(g => g.Source, source).Add(g => g.Columns, Columns).Add(g => g.RowDepth, _ => 0))).Message, StringComparison.Ordinal);
    }

    private static ComponentParameterCollectionBuilder<global::ExGrid.Components.ExGrid<TestRow>> Toggled(
        ComponentParameterCollectionBuilder<global::ExGrid.Components.ExGrid<TestRow>> ps, InMemoryGridSource<TestRow> source) => ps
        .Add(g => g.Source, source).Add(g => g.Columns, Columns)
        .Add(g => g.RowToggleColumn, "Book").Add(g => g.RowOpen, source.Groups!.IsOpen).Add(g => g.OnRowToggled, (RowToggled<TestRow> _) => { });

    [Fact] // ADR-0801 / ADR-0440: the name of a toggle crosses with the rows that draw one, and is asked of no other
    public void ADR0801_the_name_of_a_toggle_crosses_with_its_row()
    {
        var source = Grouped(TestRows.Window());
        var asked = new List<TestRow>();
        var groups = source.Groups!;
        string Name(TestRow row)
        {
            asked.Add(row);
            return $"{row.Book}, all desks";
        }
        var cut = Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps
            .Add(g => g.Source, source).Add(g => g.Columns, Columns)
            .Add(g => g.RowToggleColumn, "Book").Add(g => g.RowOpen, groups.IsOpen).Add(g => g.OnRowToggled, (RowToggled<TestRow> _) => { })
            .Add(g => g.RowToggleLabel, Name));

        var window = Attached().GetProperty("state").GetProperty("window");
        Assert.Equal($"{source.Window[0].Book}, all desks", window[0].GetProperty("l").GetString());
        Assert.False(window[1].TryGetProperty("l", out _));
        Assert.All(asked, row => Assert.NotNull(groups.IsOpen(row)));

        // Another function is another judgement: the rows the browser shows are sent again with its names (ADR-0003).
        cut.Render(ps => ps.Add(g => g.RowToggleLabel, row => $"Book {row.Book}"));
        var again = Payload(Assert.IsType<string>(Assert.Single(_grid.Invocations["state"]).Arguments[0]));
        Assert.Equal($"Book {source.Window[0].Book}", again.GetProperty("window")[0].GetProperty("l").GetString());

        // A row it answers null for crosses with no name, and is called by its cell's text.
        cut.Render(ps => ps.Add(g => g.RowToggleLabel, _ => null));
        var unnamed = Payload(Assert.IsType<string>(_grid.Invocations["state"][^1].Arguments[0]));
        Assert.True(unnamed.GetProperty("window")[0].GetProperty("e").GetBoolean());
        Assert.False(unnamed.GetProperty("window")[0].TryGetProperty("l", out _));
    }

    [Fact] // ADR-0801: a name for toggles nothing draws is refused by name
    public void ADR0801_a_name_is_given_beside_the_toggle()
        => Assert.Contains("given beside them", Assert.Throws<InvalidOperationException>(() => Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps
            .Add(g => g.Rows, TestRows.Window()).Add(g => g.Columns, Columns).Add(g => g.RowToggleLabel, row => row.Book))).Message, StringComparison.Ordinal);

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

    [Fact] // ADR-0711: the groups cross with the rows they reach, and the row of one that starts before them with it
    public void ADR0711_the_groups_of_the_rows_sent_cross_with_the_rows_that_head_them()
    {
        var rows = TestRows.Window();
        var source = new HeadedSource(rows) { GroupSpans = new(2, [new(0, 3, new TestRow { Book = "Gone by" }), new(4, 40, new TestRow { Book = "Desk" }), new(11, 12)]) };
        Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps.Add(g => g.Source, source).Add(g => g.Columns, Columns));

        var groups = Attached().GetProperty("state").GetProperty("groupSpans");
        Assert.Equal(2, groups.GetProperty("levels").GetInt32());
        var spans = groups.GetProperty("spans");
        Assert.Equal([(4, 40, true), (11, 12, false)], spans.EnumerateArray().Select(span =>
            (span.GetProperty("at").GetInt32(), span.GetProperty("through").GetInt32(), span.TryGetProperty("row", out _))));
    }

    [Fact] // ADR-0861: a closed row whose last child goes is sent again without its toggle, though it is the same instance
    public async Task ADR0861_a_row_that_lost_its_children_crosses_without_its_toggle()
    {
        var parent = new TestRow { Book = "Desk" };
        var child = new TestRow { Book = "Trade" };
        var source = GridSource.From([parent, child], new GridRowTree<TestRow>(row => ReferenceEquals(row, child) ? "Desk" : null) { OpenLevels = 0 }, row => row.Book);
        source.GatherInterval = TimeSpan.Zero;
        var cut = Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps
            .Add(g => g.Source, source).Add(g => g.Columns, Columns)
            .Add(g => g.RowToggleColumn, "Book").Add(g => g.RowOpen, source.Tree!.IsOpen).Add(g => g.RowDepth, source.Tree.DepthOf)
            .Add(g => g.OnRowToggled, (RowToggled<TestRow> toggle) => source.Tree.SetOpen(toggle.Row, toggle.Open)));
        Assert.False(Attached().GetProperty("state").GetProperty("window")[0].GetProperty("e").GetBoolean());

        await cut.InvokeAsync(() => source.Apply(new GridChangeBatch<TestRow>(removedKeys: ["Trade"])));
        await cut.InvokeAsync(() => { });

        var sent = Payload(Assert.IsType<string>(_grid.Invocations["state"][^1].Arguments[0]));
        Assert.False(Assert.Single(sent.GetProperty("window").EnumerateArray()).TryGetProperty("e", out _));
    }

    [Fact] // ADR-0862: the columns grouped by cross with the panel, one that is not groupable says so, and what is asked reaches the Consumer
    public async Task ADR0862_the_columns_grouped_by_cross_and_an_ask_reaches_OnGroupedByChanged()
    {
        IReadOnlyList<string>? asked = null;
        GridColumn<TestRow>[] columns = [Columns[0], new("Amount", ColumnType.Number, r => r.Amount) { IsGroupable = false }];
        var cut = Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps
            .Add(g => g.Source, Grouped(TestRows.Window())).Add(g => g.Columns, columns)
            .Add(g => g.ShowGroupPanel, true).Add(g => g.GroupedBy, ["Book"]).Add(g => g.OnGroupedByChanged, (IReadOnlyList<string> by) => asked = by));

        var attached = Attached();
        var options = attached.GetProperty("options");
        Assert.True(options.GetProperty("showGroupPanel").GetBoolean());
        Assert.Equal(["Book"], options.GetProperty("groupedBy").EnumerateArray().Select(name => name.GetString()));
        Assert.Contains("\"groupable\":false", Assert.IsType<string>(Assert.Single(_module.Invocations["attach"]).Arguments[2]), StringComparison.Ordinal);

        await cut.InvokeAsync(() => Bridge().Heard("groupedByChanged", Payload("""["Amount","Book"]""")));
        Assert.Equal(["Amount", "Book"], asked);

        Assert.Contains("ADR-0862", Assert.Throws<InvalidOperationException>(() => Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps
            .Add(g => g.Rows, TestRows.Window()).Add(g => g.Columns, Columns).Add(g => g.ShowGroupPanel, true))).Message, StringComparison.Ordinal);
    }

    // A Consumer's own source, whose Window starts past the group rows that head it.
    private sealed class HeadedSource(IReadOnlyList<TestRow> rows) : IGridSource<TestRow>, IGroupSpansSource<TestRow>
    {
        public GridGroupSpans<TestRow>? GroupSpans { get; init; }
        public IReadOnlyList<TestRow> Window => rows;
        public int WindowStart => 10;
        public int? TotalCount => 100;
        public bool IsLoading => false;
        public int RowSequenceVersion => 0;
        public IReadOnlyList<SortSpec> Sorts => [];
        public GridFilter? Filter => null;
        public event Action? StateChanged { add { } remove { } }
        public void OnSortChanged(IReadOnlyList<SortSpec> sorts) { }
        public void OnFilterChanged(GridFilter? filter) { }
        public void OnColumnsChanged(IReadOnlyList<ColumnInfo<TestRow>> columns) { }
        public Task OnRangeNeededAsync(RowRange range) => Task.CompletedTask;
        public Task<IReadOnlyList<TestRow>> GetRowsAsync(RowRange range, CancellationToken cancellationToken) => Task.FromResult<IReadOnlyList<TestRow>>([]);
        public Task<Chrome.DistinctValues> GetDistinctValuesAsync(string column, CancellationToken cancellationToken) => Task.FromResult(Chrome.DistinctValues.Of([]));
    }

    private static JsonElement Payload(string json)
    {
        using var document = JsonDocument.Parse(json);
        return document.RootElement.Clone();
    }
}
