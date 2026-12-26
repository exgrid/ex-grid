using System.Text.Json;
using Bunit;
using ExGrid.Components.Tests.Support;
using ExGrid.Rows;
using Microsoft.JSInterop;
using Xunit;

namespace ExGrid.Components.Tests;

/// <summary>
/// ADR-0858, ADR-0350 section 7: Blazor's ExGrid hears rows added and deleted as the Script Core raises them, and answers what
/// its Consumer said it did by position, since the browser holds only a slice of the rows.
/// </summary>
public class ScriptGridRowEditTests : BunitContext
{
    private readonly BunitJSModuleInterop _module;
    private readonly TestRow[] _rows = [.. TestRows.Many(10)];
    private readonly InMemoryGridSource<TestRow> _source;

    public ScriptGridRowEditTests()
    {
        _source = GridSource.From(_rows);
        _module = JSInterop.SetupModule(invocation => invocation.Identifier == "import");
        _module.Setup<string?>("stamp").SetResult(global::ExGrid.Components.ScriptCoreAsset.Stamp);
        var grid = _module.SetupModule("attach", _ => true);
        grid.SetupVoid("update", _ => true).SetVoidResult();
        grid.SetupVoid("state", _ => true).SetVoidResult();
    }

    private IRenderedComponent<global::ExGrid.Components.ExGrid<TestRow>> Grid(
        Action<GridInsertRowsIntent<TestRow>>? onInsert = null, Action<GridDeleteRowsIntent>? onDelete = null) =>
        Render<global::ExGrid.Components.ExGrid<TestRow>>(ps =>
        {
            ps.Add(g => g.Source, _source).Add(g => g.Columns, TestRows.Columns());
            if (onInsert is not null)
                ps.Add(g => g.OnInsertRows, onInsert);
            if (onDelete is not null)
                ps.Add(g => g.OnDeleteRows, onDelete);
        });

    private global::ExGrid.Components.ScriptBridge<TestRow> Bridge() =>
        Assert.IsType<DotNetObjectReference<global::ExGrid.Components.ScriptBridge<TestRow>>>(
            Assert.Single(_module.Invocations["attach"]).Arguments[1]).Value;

    private static JsonElement Json(string text)
    {
        using var document = JsonDocument.Parse(text);
        return document.RootElement.Clone();
    }

    private static readonly JsonElement Insert = Json("""{ "side": "below", "beside": null, "position": 3, "count": 2, "rowSequenceVersion": 0 }""");
    private static readonly JsonElement Delete = Json("""{ "ranges": [{ "start": 1, "count": 2 }, { "start": 6, "count": 1 }], "rowSequenceVersion": 0 }""");

    private string?[] Hears()
    {
        var options = Json(Assert.IsType<string>(Assert.Single(_module.Invocations["attach"]).Arguments[2])).GetProperty("options");
        return options.TryGetProperty("hears", out var hears) ? [.. hears.EnumerateArray().Select(kind => kind.GetString())] : [];
    }

    [Fact] // ED-80, ED-81 / ADR-0858
    public async Task ADR0858_rows_added_are_answered_with_where_the_first_stands()
    {
        var heard = new List<GridInsertRowsIntent<TestRow>>();
        var cut = Grid(onInsert: intent =>
        {
            heard.Add(intent);
            TestRow[] added = [.. TestRows.Many(12).Skip(10)];
            _source.InsertRowsAfter(added, _source.Window[2]);
            intent.Added(added);
        });
        Assert.Equal([true, false], new[] { "insertRows", "deleteRows" }.Select(Hears().Contains));

        var answer = await cut.InvokeAsync(() => Bridge().Heard("insertRows", Insert));

        Assert.Equal("""{"position":3,"count":2,"hidden":false}""", answer);
        var intent = Assert.Single(heard);
        Assert.Equal((RowSide.Below, null, 3, 2, 0), (intent.Side, intent.Beside, intent.Position, intent.Count, intent.RowSequenceVersion));
    }

    [Fact] // ED-81 / ADR-0858: a row the source does not show is answered as hidden, with no place
    public async Task ADR0858_a_row_added_and_not_shown_has_no_place()
    {
        var cut = Grid(onInsert: intent => intent.Added([TestRows.Many(1)[0]]));

        Assert.Equal("""{"position":null,"count":1,"hidden":true}""", await cut.InvokeAsync(() => Bridge().Heard("insertRows", Insert)));
    }

    [Fact] // ED-82 / ADR-0858
    public async Task ADR0858_rows_deleted_are_answered_with_their_count_and_nothing_where_none_went()
    {
        var goes = false;
        var cut = Grid(onDelete: intent =>
        {
            Assert.Equal([new RowRange(1, 2), new RowRange(6, 1)], intent.Ranges);
            if (!goes)
                return;
            _source.DeleteRows(_source.OwnRowsAt(intent.Ranges, intent.RowSequenceVersion));
            intent.Deleted();
        });

        Assert.Null(await cut.InvokeAsync(() => Bridge().Heard("deleteRows", Delete)));
        goes = true;
        Assert.Equal("""{"count":3}""", await cut.InvokeAsync(() => Bridge().Heard("deleteRows", Delete)));
        Assert.Equal(new[] { 0, 3, 4, 5, 7, 8, 9 }.Select(i => _rows[i]), _source.Window);
    }
}
