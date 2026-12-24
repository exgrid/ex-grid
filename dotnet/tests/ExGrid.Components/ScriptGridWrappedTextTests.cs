using System.Text.Json;
using Bunit;
using ExGrid.Cells;
using ExGrid.Columns;
using ExGrid.Components.Tests.Support;
using Microsoft.JSInterop;
using Xunit;

namespace ExGrid.Components.Tests;

/// <summary>
/// ADR-0872: Blazor's ExGrid tells its source what the browser laid its wrapped columns out by, and the heights the source
/// then names cross in the state as any do (ADR-0870).
/// </summary>
public class ScriptGridWrappedTextTests : BunitContext
{
    private readonly BunitJSModuleInterop _module;
    private readonly BunitJSModuleInterop _grid;

    public ScriptGridWrappedTextTests()
    {
        _module = JSInterop.SetupModule(invocation => invocation.Identifier == "import");
        _module.Setup<string?>("stamp").SetResult(global::ExGrid.Components.ScriptCoreAsset.Stamp);
        _grid = _module.SetupModule("attach", _ => true);
        _grid.SetupVoid("update", _ => true).SetVoidResult();
        _grid.SetupVoid("state", _ => true).SetVoidResult();
        _grid.SetupVoid("dispose").SetVoidResult();
    }

    // What the bridge sends (bridge.test.ts holds it to this shape): ten pixels a character, but 'i', which is two.
    private const string Terms = """
        {"rowHeightPx":28,"linePitchPx":17,"linesInRow":1,"columns":[{"column":"Book","roomPx":100},{"column":"Note","roomPx":100,"maxLines":2}],
         "text":{"wideWidthPx":10,"digitWidthPx":10,"narrowWidthPx":10,"fullWidthPx":10,"otherWidthPx":10,"cellHorizontalPaddingPx":8},
         "boldText":{"wideWidthPx":20,"digitWidthPx":20,"narrowWidthPx":20,"fullWidthPx":20,"otherWidthPx":20,"cellHorizontalPaddingPx":8},
         "glyphs":[[105,2,3]]}
        """;

    private static readonly GridColumn<TestRow> Book = new("Book", ColumnType.Text, r => r.Book, width: new(ColumnWidth.Fixed(117))) { Wrap = new() };

    private static readonly GridColumn<TestRow> Note = new("Note", ColumnType.Text, _ => "one two three four five six", width: new(ColumnWidth.Fixed(117))) { Wrap = new(maxLines: 2) };

    private static readonly GridColumn<TestRow>[] Columns = [Book, Note, new("Amount", ColumnType.Number, r => r.Amount)];

    private JsonElement Attached() => Payload(Assert.IsType<string>(Assert.Single(_module.Invocations["attach"]).Arguments[2]));

    private JsonElement LastState() => Payload(Assert.IsType<string>(_grid.Invocations["state"][^1].Arguments[0]));

    private global::ExGrid.Components.ScriptBridge<TestRow> Bridge()
        => Assert.IsType<DotNetObjectReference<global::ExGrid.Components.ScriptBridge<TestRow>>>(Assert.Single(_module.Invocations["attach"]).Arguments[1]).Value;

    private static double[] Runs(JsonElement state) => [.. state.GetProperty("rowHeights").EnumerateArray().Select(number => number.GetDouble())];

    [Fact] // ADR-0872: the browser breaks the lines, so a column says that it wraps, and the source whether its rows can grow
    public void ADR0872_a_column_that_wraps_and_a_source_that_fits_its_rows_say_so()
    {
        Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps.Add(g => g.Rows, TestRows.Window()).Add(g => g.Columns, Columns));

        var columns = Attached().GetProperty("options").GetProperty("columns").EnumerateArray().ToArray();
        Assert.Equal("{}", columns[0].GetProperty("wrap").GetRawText());
        Assert.Equal(2, columns[1].GetProperty("wrap").GetProperty("maxLines").GetInt32());
        Assert.False(columns[2].TryGetProperty("wrap", out _));
        Assert.True(Attached().GetProperty("source").GetProperty("fitsRows").GetBoolean());
    }

    [Fact] // ADR-0872: counted by the widths the browser measured, each glyph's own among them, at the weight each cell paints
    public async Task ADR0872_the_rows_heights_are_counted_by_what_the_browser_laid_out()
    {
        TestRow[] rows = [new() { Book = "iiiii iiiii iiiii" }, new() { Book = "a b c d e f g h i j k l m" }, new() { Book = "bold it", Active = true }];
        var cut = Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps.Add(g => g.Rows, rows).Add(g => g.Columns, [Book, Columns[2]])
            .Add(g => g.CellAppearance, (row, _) => new CellAppearance { Bold = row.Active }));

        await cut.InvokeAsync(() => Bridge().SetRowFit(1, Payload(Terms.Replace(""",{"column":"Note","roomPx":100,"maxLines":2}""", "", StringComparison.Ordinal))));
        await cut.InvokeAsync(() => { });

        // Seventeen narrow letters fit one line; thirteen letters and their spaces take three, and bold ones two.
        Assert.Equal([1, 1, 62, 0, 1, 45], Runs(LastState()));

        await cut.InvokeAsync(() => Bridge().SetRowFit(1, Payload("null")));
        await cut.InvokeAsync(() => { });
        Assert.False(LastState().TryGetProperty("heights", out _));
    }

    [Fact] // ADR-0872 / ADR-0003: what a row's text is read by changed in .NET alone, so .NET counts again without being asked
    public async Task ADR0872_a_column_that_reads_another_text_is_counted_again()
    {
        var rows = TestRows.Window();
        var cut = Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps.Add(g => g.Rows, rows).Add(g => g.Columns, Columns));
        await cut.InvokeAsync(() => Bridge().SetRowFit(1, Payload(Terms)));
        await cut.InvokeAsync(() => { });
        Assert.Equal([0, 3, 45], Runs(LastState()));

        var other = new GridColumn<TestRow>("Note", ColumnType.Text, _ => "short", width: new(ColumnWidth.Fixed(117))) { Wrap = new(maxLines: 2) };
        cut.Render(ps => ps.Add(g => g.Columns, [Book, other, Columns[2]]));
        await cut.InvokeAsync(() => { });
        var update = Payload(Assert.IsType<string>(_grid.Invocations["update"][^1].Arguments[0]));
        Assert.Empty(Runs(update.GetProperty("state")));
    }

    [Fact] // ADR-0872 / ADR-0142: a source outlives the grid, and is shown next by one that may wrap nothing
    public async Task ADR0872_a_source_let_go_fits_its_rows_to_nothing()
    {
        var source = GridSource.From<TestRow>(TestRows.Window());
        var cut = Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps.Add(g => g.Source, source).Add(g => g.Columns, Columns));
        await cut.InvokeAsync(() => Bridge().SetRowFit(1, Payload(Terms)));
        Assert.NotNull(source.RowHeights);

        var next = GridSource.From<TestRow>(TestRows.Window());
        cut.Render(ps => ps.Add(g => g.Source, next));
        Assert.Null(source.RowHeights);

        // What the browser said of the source before is not the next one's.
        await cut.InvokeAsync(() => Bridge().SetRowFit(1, Payload(Terms)));
        Assert.Null(next.RowHeights);
        await cut.InvokeAsync(() => Bridge().SetRowFit(2, Payload(Terms)));
        Assert.NotNull(next.RowHeights);

        await DisposeComponentsAsync();
        Assert.Null(next.RowHeights);
    }

    private static JsonElement Payload(string json)
    {
        using var document = JsonDocument.Parse(json);
        return document.RootElement.Clone();
    }
}
