using System.Globalization;
using System.Text;
using System.Text.Json;
using Bunit;
using ExGrid.Columns;
using ExGrid.Components.Tests.Support;
using Microsoft.JSInterop;
using Xunit;

namespace ExGrid.Components.Tests;

/// <summary>
/// ADR-0980: the rows .NET answers the browser with cross a part at a time, so no answer is ever longer than a message may be,
/// and a copy is sent the values of its own columns alone.
/// </summary>
public class ScriptGridRowsInPartsTests : BunitContext
{
    private readonly BunitJSModuleInterop _module;

    public ScriptGridRowsInPartsTests()
    {
        _module = JSInterop.SetupModule(invocation => invocation.Identifier == "import");
        _module.Setup<string?>("stamp").SetResult(global::ExGrid.Components.ScriptCoreAsset.Stamp);
        var grid = _module.SetupModule("attach", _ => true);
        grid.SetupVoid("update", _ => true).SetVoidResult();
        grid.SetupVoid("state", _ => true).SetVoidResult();
        grid.SetupVoid("dispose").SetVoidResult();
    }

    private static readonly GridColumn<TestRow> Book = new("Book", ColumnType.Text, r => r.Book);

    private static readonly GridColumn<TestRow> Amount = new("Amount", ColumnType.Number, r => r.Book == "Blank" ? null : r.Amount,
        format: value => ((decimal)value).ToString("0.00", CultureInfo.InvariantCulture));

    private static readonly GridColumn<TestRow>[] Columns = [Book, new("Active", ColumnType.Boolean, r => r.Active), Amount];

    private global::ExGrid.Components.ScriptBridge<TestRow> Bridge()
        => Assert.IsType<DotNetObjectReference<global::ExGrid.Components.ScriptBridge<TestRow>>>(Assert.Single(_module.Invocations["attach"]).Arguments[1]).Value;

    private static JsonElement Read(string part) => JsonDocument.Parse(part).RootElement;

    private (IRenderedComponent<global::ExGrid.Components.ExGrid<TestRow>> Cut, TestSource Source) Grid(IReadOnlyList<TestRow> rows, GridColumn<TestRow>[]? columns = null)
    {
        var source = new TestSource { CopyRows = range => [.. rows.Skip(range.Start).Take(range.Count)] };
        source.Push([.. rows.Take(3)], totalCount: rows.Count);
        var cut = Render<global::ExGrid.Components.ExGrid<TestRow>>(ps => ps.Add(g => g.Source, source).Add(g => g.Columns, columns ?? Columns));
        return (cut, source);
    }

    // Every part of one answer, as the browser asks for them.
    private async Task<List<string>> AllParts(IRenderedComponent<global::ExGrid.Components.ExGrid<TestRow>> cut, int count, int[]? columns)
    {
        var parts = new List<string>();
        var came = 0;
        do
        {
            var part = "";
            await cut.InvokeAsync(async () => part = parts.Count == 0 ? await Bridge().Rows(1, 5, 0, count, columns, 1) : await Bridge().MoreRows(5));
            parts.Add(part);
            var read = Read(part);
            // Two values and a text a row of a copy; a whole row is one element.
            came += columns is null ? read.GetProperty("rows").GetArrayLength() : read.GetProperty("cells").GetArrayLength() / 3;
            Assert.Equal(count, read.GetProperty("of").GetInt32());
        }
        while (came < count);
        Assert.Equal(count, came);
        return parts;
    }

    [Fact] // ADR-0980 CP-45: a copy's values, row after row, each formatted value followed by its text, and nothing else of a row
    public async Task ADR0980_a_copy_is_sent_the_values_of_its_columns_alone()
    {
        var (cut, source) = Grid([new() { Book = "Rates", Amount = 1.5m }, new() { Book = "Blank" }]);
        var part = "";
        await cut.InvokeAsync(async () => part = await Bridge().Rows(1, 5, 0, 2, [2, 0], 1));
        Assert.Equal("""{"cv":1,"of":2,"cells":[1.5,"1.50","Rates",null,null,"Blank"]}""", part);
        Assert.Equal([new RowRange(0, 2)], source.CopyRequested);
    }

    [Fact] // ADR-0980 CP-45: no part grows past about a megabyte however many rows there are, and the source is asked once
    public async Task ADR0980_an_answer_too_long_for_one_message_crosses_in_parts()
    {
        var rows = Enumerable.Range(0, 60_000).Select(i => new TestRow { Book = FormattableString.Invariant($"A book with a name of some length, number {i}"), Amount = i }).ToArray();
        var (cut, source) = Grid(rows);
        var parts = await AllParts(cut, rows.Length, [0, 2]);
        Assert.InRange(parts.Count, 4, 60_000);
        Assert.All(parts, part => Assert.InRange(Encoding.UTF8.GetByteCount(part), 1, (1 << 20) + 200));
        Assert.Single(source.CopyRequested);
        var last = Read(parts[^1]).GetProperty("cells").EnumerateArray().ToArray();
        Assert.Equal("59999.00", last[^1].GetString());
        // Every row has come, so .NET holds none of them, and another question for more is no answer made up.
        await Assert.ThrowsAsync<OperationCanceledException>(() => cut.InvokeAsync(() => Bridge().MoreRows(5)));
    }

    [Fact] // ADR-0980: a part ends as well once writing it has taken its time, where the browser's own thread writes it
    public async Task ADR0980_a_part_ends_once_it_has_taken_its_time()
    {
        var slow = new GridColumn<TestRow>("Slow", ColumnType.Text, r =>
        {
            Thread.Sleep(45);
            return r.Book;
        });
        var (cut, _) = Grid([new() { Book = "a" }, new() { Book = "b" }], [Book, slow]);
        var part = "";
        await cut.InvokeAsync(async () => part = await Bridge().Rows(1, 5, 0, 2, [1], 1));
        Assert.Equal("""{"cv":1,"of":2,"cells":["a"]}""", part);
        await cut.InvokeAsync(async () => part = await Bridge().MoreRows(5));
        Assert.Equal("""{"cv":1,"of":2,"cells":["b"]}""", part);
    }

    [Fact] // ADR-0980: whole rows, for a chart or a write, cross in parts too, each a message that carries rows, in their order
    public async Task ADR0980_whole_rows_cross_in_parts_too()
    {
        var rows = Enumerable.Range(0, 40_000).Select(i => new TestRow { Book = FormattableString.Invariant($"A book with a name of some length, number {i}"), Amount = i }).ToArray();
        var (cut, _) = Grid(rows);
        var parts = (await AllParts(cut, rows.Length, null)).ConvertAll(Read);
        Assert.InRange(parts.Count, 2, 40_000);
        var first = parts[0].GetProperty("seq").GetInt64();
        Assert.Equal(Enumerable.Range(0, parts.Count).Select(i => first + i), parts.Select(part => part.GetProperty("seq").GetInt64()));
        Assert.Equal("59999.00".Replace("5", "3", StringComparison.Ordinal), parts[^1].GetProperty("rows").EnumerateArray().Last().GetProperty("t")[2].GetString());
    }

    [Fact] // ADR-0980 CP-40: called off between two parts, the rest is let go; called off while the source answers, nothing is held
    public async Task ADR0980_a_question_called_off_holds_no_rows()
    {
        var rows = Enumerable.Range(0, 60_000).Select(i => new TestRow { Book = FormattableString.Invariant($"A book with a name of some length, number {i}"), Amount = i }).ToArray();
        var (cut, source) = Grid(rows);
        await cut.InvokeAsync(() => Bridge().Rows(1, 5, 0, rows.Length, [0], 1));
        await cut.InvokeAsync(() => Bridge().Cancel(5));
        await Assert.ThrowsAsync<OperationCanceledException>(() => cut.InvokeAsync(() => Bridge().MoreRows(5)));

        // A source that hears no cancel answers all the same.
        source.CopyRows = asked =>
        {
            _ = Bridge().Cancel(6);
            Assert.Equal(rows.Length, asked.Count);
            return rows;
        };
        await Assert.ThrowsAsync<OperationCanceledException>(() => cut.InvokeAsync(() => Bridge().Rows(1, 6, 0, rows.Length, [0], 1)));
        await Assert.ThrowsAsync<OperationCanceledException>(() => cut.InvokeAsync(() => Bridge().MoreRows(6)));
    }

    [Fact] // ADR-0980, spine 6: places among columns replaced since name others, so no value is read by them; what crosses later is read by the columns asked of
    public async Task ADR0980_a_copy_of_columns_replaced_meanwhile_is_sent_no_rows()
    {
        var rows = Enumerable.Range(0, 60_000).Select(i => new TestRow { Book = FormattableString.Invariant($"A book with a name of some length, number {i}"), Amount = i }).ToArray();
        var (cut, _) = Grid(rows);
        await cut.InvokeAsync(() => Bridge().Rows(1, 5, 0, rows.Length, [0], 1));
        cut.Render(ps => ps.Add(g => g.Columns, [Amount, Book]));

        var part = "";
        await cut.InvokeAsync(async () => part = await Bridge().MoreRows(5));
        Assert.Equal(1, Read(part).GetProperty("cv").GetInt32());
        Assert.StartsWith("A book", Read(part).GetProperty("cells")[0].GetString(), StringComparison.Ordinal);

        await cut.InvokeAsync(async () => part = await Bridge().Rows(1, 6, 0, rows.Length, [0], 1));
        Assert.Equal("""{"cv":2,"of":0,"cells":[]}""", part);
    }
}
