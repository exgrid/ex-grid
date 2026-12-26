using System.Text.Json;
using Bunit;
using ExGrid.Cells;
using ExGrid.Components.Tests.Support;
using Microsoft.JSInterop;
using Xunit;

namespace ExGrid.Components.Tests;

/// <summary>
/// ADR-0850 section 7: how a column's cells are written, as Blazor's ExGrid declares it to the Script Core, answers a row's
/// choices, and hands the value the browser read to the Consumer. What the editors do is the core's, tested there.
/// </summary>
public class ScriptGridColumnEditorTests : BunitContext
{
    private readonly BunitJSModuleInterop _module;
    private readonly TestRow[] _rows = TestRows.Window();

    public ScriptGridColumnEditorTests()
    {
        _module = JSInterop.SetupModule(invocation => invocation.Identifier == "import");
        _module.Setup<string?>("stamp").SetResult(global::ExGrid.Components.ScriptCoreAsset.Stamp);
        var grid = _module.SetupModule("attach", _ => true);
        grid.SetupVoid("update", _ => true).SetVoidResult();
        grid.SetupVoid("state", _ => true).SetVoidResult();
    }

    private static readonly GridColumn<TestRow> Book = new("Book", ColumnType.Text, r => r.Book, editable: true);
    private static readonly GridColumn<TestRow> Amount = new("Amount", ColumnType.Number, r => r.Amount, editable: true);
    private static readonly GridColumn<TestRow> Active = new("Active", ColumnType.Boolean, r => r.Active, editable: true);

    private IRenderedComponent<global::ExGrid.Components.ExGrid<TestRow>> Grid(GridColumn<TestRow>[] columns, Action<GridEditIntent<TestRow>>? onEdit = null)
        => Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps
            .Add(g => g.Rows, _rows).Add(g => g.Columns, columns).Add(g => g.OnEdit, onEdit ?? (_ => { })));

    private global::ExGrid.Components.ScriptBridge<TestRow> Bridge() => Assert.IsType<DotNetObjectReference<global::ExGrid.Components.ScriptBridge<TestRow>>>(
        Assert.Single(_module.Invocations["attach"]).Arguments[1]).Value;

    private JsonElement Attached() => Json(Assert.IsType<string>(Assert.Single(_module.Invocations["attach"]).Arguments[2]));

    private static JsonElement Json(string text)
    {
        using var document = JsonDocument.Parse(text);
        return document.RootElement.Clone();
    }

    private long IdOf(int index) => Attached().GetProperty("state").GetProperty("window")[index].GetProperty("i").GetInt64();

    [Fact] // ADR-0850: each editor crosses as the Script Core declares one, and a column that declares none carries none
    public void ADR0850_an_editor_crosses_with_its_column()
    {
        Grid([
            Book with { Editor = ColumnEditor<TestRow>.Choice(["Alpha", "Beta"], allowOther: true) },
            Amount with { Editor = ColumnEditor<TestRow>.Number(min: 0m, max: 1000.5m, step: 0.25m) },
            Active with { Editor = ColumnEditor<TestRow>.Checkbox },
            new("AsOf", ColumnType.Date, r => r.AsOf),
            new("Due", ColumnType.Date, r => r.AsOf, editable: true) { Editor = ColumnEditor<TestRow>.Date(min: new(2026, 1, 1), max: new(2026, 12, 31)) },
        ]);

        var columns = Attached().GetProperty("options").GetProperty("columns");
        Assert.Equal("""{"kind":"choice","choices":["Alpha","Beta"],"allowOther":true}""", columns[0].GetProperty("editor").GetRawText());
        Assert.Equal("""{"kind":"number","min":0,"max":1000.5,"step":0.25}""", columns[1].GetProperty("editor").GetRawText());
        Assert.Equal("""{"kind":"checkbox"}""", columns[2].GetProperty("editor").GetRawText());
        Assert.False(columns[3].TryGetProperty("editor", out _));
        Assert.Equal("""{"kind":"date","min":"2026-01-01","max":"2026-12-31"}""", columns[4].GetProperty("editor").GetRawText());
    }

    [Fact] // ED-65: choices a row answers are asked of .NET for the row the edit opens on, now or later
    public async Task ED65_ADR0850_a_rows_choices_are_asked_as_its_edit_opens()
    {
        var answer = new TaskCompletionSource<IReadOnlyList<string>>();
        TestRow? asked = null;
        var cut = Grid([Book with { Editor = ColumnEditor<TestRow>.Choice(row => { asked = row; return new(answer.Task); }) }]);
        Assert.Equal("""{"kind":"choice"}""", Attached().GetProperty("options").GetProperty("columns")[0].GetProperty("editor").GetRawText());

        var choices = cut.InvokeAsync(() => Bridge().Choices(1, IdOf(1), "Book"));
        Assert.False(choices.IsCompleted);
        answer.SetResult(["Beta", "Gamma"]);

        Assert.Equal("""["Beta","Gamma"]""", await choices);
        Assert.Same(_rows[1], asked);
    }

    public static TheoryData<string, bool, object?> Reads() => new()
    {
        { """,{"number":"1300.25"}""", true, 1300.25m },
        { """,{"number":"1e-7"}""", true, 0.0000001m },
        { """,{"number":"79228162514264337593543950336"}""", false, null },
        { """,{"number":"1e-29"}""", false, null },
        { """,{"ticks":"639028224000000000","dateOnly":true}""", true, new DateOnly(2026, 1, 1) },
        { """,{"ticks":"639028224000000001","dateOnly":false}""", true, new DateTime(639028224000000001) },
        { """,{"value":true}""", true, true },
        { """,{"value":"Alpha"}""", true, "Alpha" },
        { """,{"value":null}""", true, null },
        { "", false, null },
    };

    [Theory] // ADR-0850: the value the browser read reaches OnEdit, a number as the decimal it says, or not at all
    [MemberData(nameof(Reads))]
    public async Task ED67_ADR0850_the_value_read_reaches_the_intent(string read, bool isRead, object? value)
    {
        GridEditIntent<TestRow>? heard = null;
        var cut = Grid([Amount with { Editor = ColumnEditor<TestRow>.Number() }], intent => heard = intent);
        var member = read.Length == 0 ? "" : ",\"read\":" + read[1..];

        await cut.InvokeAsync(() => Bridge().Heard("edit", Json(
            $$"""{"answer":1,"row":{{IdOf(0)}},"column":"Amount","value":"x","seenText":"","replacedText":""{{member}}}""")));

        Assert.NotNull(heard);
        Assert.Equal((isRead, value), (heard.IsRead, heard.Read));
    }

    [Fact] // ADR-0850: an editor that could not work is refused as it is declared, by name
    public void ADR0850_an_editor_that_could_not_work_is_refused_by_name()
    {
        Assert.Throws<ArgumentException>(() => ColumnEditor<TestRow>.Choice(["a", "a"]));
        Assert.Throws<ArgumentException>(() => ColumnEditor<TestRow>.Choice([""]));
        Assert.Throws<ArgumentException>(() => ColumnEditor<TestRow>.Number(min: 2, max: 1));
        Assert.Throws<ArgumentOutOfRangeException>(() => ColumnEditor<TestRow>.Number(step: 0));
        Assert.Throws<ArgumentException>(() => ColumnEditor<TestRow>.Date(min: new(2026, 2, 1), max: new(2026, 1, 1)));
        Assert.Contains("'Due'", Assert.Throws<ArgumentException>(() => new GridColumn<TestRow>("Due", ColumnType.Date, r => r.AsOf, editable: true, dateType: DateType.DateTimeOffset)
        {
            Editor = ColumnEditor<TestRow>.Date(),
        }).Message);
        Assert.Contains("'Book'", Assert.Throws<ArgumentException>(() => Book with { Editor = ColumnEditor<TestRow>.Checkbox }).Message);
        Assert.Contains("'Book'", Assert.Throws<ArgumentException>(
            () => new GridColumn<TestRow>("Book", ColumnType.Text, r => r.Book) { Editor = ColumnEditor<TestRow>.Choice(["a"]) }).Message);
    }
}
