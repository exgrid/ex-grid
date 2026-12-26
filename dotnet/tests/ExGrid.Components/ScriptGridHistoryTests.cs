using System.Text.Json;
using Bunit;
using ExGrid.Chrome;
using ExGrid.Clipboard;
using ExGrid.Rows;
using ExGrid.Undo;
using Microsoft.JSInterop;
using Xunit;

namespace ExGrid.Components.Tests;

/// <summary>
/// ADR-0790: Blazor's ExGrid asks its <c>History</c> for each undo and redo the browser hands it, answers what became of
/// the step, sends the cells a step put back once, and runs each gesture's handler as one step. What the browser does with
/// them, the keys, the Selection and the words, is the Script Core's, tested there and in layer 3.
/// </summary>
public class ScriptGridHistoryTests : BunitContext
{
    private sealed record Line(int Id, string Book, decimal Amount);

    private static readonly Line[] Lines = [new(1, "Alpha", 100.5m), new(2, "Beta", -7m), new(3, "Gamma", 0m)];

    private readonly BunitJSModuleInterop _module;
    private readonly BunitJSModuleInterop _grid;
    private readonly GridUndoStack _history = new();
    private readonly InMemoryGridSource<Line> _source = GridSource.From<Line>(Lines, row => row.Id);

    private static readonly GridColumn<Line>[] Columns =
    [
        new("Id", ColumnType.Number, r => r.Id),
        new("Book", ColumnType.Text, r => r.Book, header: "Trading book", editable: true),
        new("Amount", ColumnType.Number, r => r.Amount, editable: true),
    ];

    public ScriptGridHistoryTests()
    {
        _module = JSInterop.SetupModule(invocation => invocation.Identifier == "import");
        _module.Setup<string?>("stamp").SetResult(global::ExGrid.Components.ScriptCoreAsset.Stamp);
        _grid = _module.SetupModule("attach", _ => true);
        _grid.SetupVoid("update", _ => true).SetVoidResult();
        _grid.SetupVoid("state", _ => true).SetVoidResult();
        _source.History = _history;
    }

    private IRenderedComponent<global::ExGrid.Components.ExGrid<Line>> Grid(
        Action<ComponentParameterCollectionBuilder<global::ExGrid.Components.ExGrid<Line>>>? extra = null, IGridHistory? history = null)
        => Render<global::ExGrid.Components.ExGrid<Line>>(ps =>
        {
            ps.Add(g => g.Source, _source).Add(g => g.Columns, Columns).Add(g => g.History, history ?? _history);
            extra?.Invoke(ps);
        });

    private global::ExGrid.Components.ScriptBridge<Line> Bridge() => Assert.IsType<DotNetObjectReference<global::ExGrid.Components.ScriptBridge<Line>>>(
        Assert.Single(_module.Invocations["attach"]).Arguments[1]).Value;

    private static JsonElement Parsed(object? json)
    {
        using var document = JsonDocument.Parse(Assert.IsType<string>(json));
        return document.RootElement.Clone();
    }

    private static JsonElement Payload(string json) => Parsed(json);

    private JsonElement Attached => Parsed(Assert.Single(_module.Invocations["attach"]).Arguments[2]);

    private JsonElement[] States => [.. _grid.Invocations["state"].Select(sent => Parsed(sent.Arguments[0]))];

    private void Write(int at, string book) => _source.ReplaceRow(_source.Window[at], _source.Window[at] with { Book = book });

    // What a source says it changed is sent in the turn of the component's context after the one it said it in, so what was
    // sent, or was not, is read once that turn has passed.
    private static Task Sent(IRenderedComponent<global::ExGrid.Components.ExGrid<Line>> cut) => cut.InvokeAsync(() => { });

    private Task<string?> Step(IRenderedComponent<global::ExGrid.Components.ExGrid<Line>> cut, string direction = "undo")
        => cut.InvokeAsync(() => Bridge().Heard("step", Payload($"\"{direction}\"")));

    [Fact] // ADR-0790: the browser is told there is a history, and each step is asked of it and answered by what became of it
    public async Task ADR0790_a_step_is_asked_of_the_history_and_answered()
    {
        var cut = Grid();
        Assert.True(Attached.GetProperty("options").GetProperty("history").GetBoolean());

        Assert.Equal("""{"kind":"nothing"}""", await Step(cut));
        var before = _source.Window[1].Book;
        await cut.InvokeAsync(() => Write(1, "Rates"));
        Assert.Equal("""{"kind":"done"}""", await Step(cut));
        Assert.Equal(before, _source.Window[1].Book);
        Assert.Equal("""{"kind":"done"}""", await Step(cut, "redo"));
        Assert.Equal("Rates", _source.Window[1].Book);
        Assert.Equal("""{"kind":"nothing"}""", await Step(cut, "redo"));
    }

    [Fact] // ADR-0790 section 3: the cells a step put back cross once, with the Window they stand in, whoever asked for it
    public async Task ADR0790_the_cells_put_back_cross_once()
    {
        var cut = Grid();
        await cut.InvokeAsync(() =>
        {
            _source.ReplaceRows([new(_source.Window[1], _source.Window[1] with { Book = "x" }), new(_source.Window[2], _source.Window[2] with { Book = "y" })]);
        });
        await Sent(cut);
        Assert.DoesNotContain(States, state => state.TryGetProperty("restored", out _));

        await cut.InvokeAsync(_history.UndoAsync);
        await Sent(cut);

        var said = Assert.Single(States, state => state.TryGetProperty("restored", out _)).GetProperty("restored");
        Assert.Equal("""{"direction":"undo","runs":[{"start":1,"count":2,"columns":["Book"]}],"hidden":false}""", said.GetRawText());
        await cut.InvokeAsync(() => _source.Apply(new GridChangeBatch<Line>(changed: [_source.Window[0] with { Amount = 5 }])));
        await cut.InvokeAsync(_source.PublishGathered);
        await Sent(cut);
        Assert.Equal(5m, States[^1].GetProperty("window")[0].GetProperty("c")[2].GetDecimal());
        Assert.Single(States, state => state.TryGetProperty("restored", out _));
    }

    [Fact] // ADR-0790 section 8: what a server says it put back crosses as it was said, rows .NET does not hold included
    public async Task ADR0790_the_cells_a_server_put_back_cross_as_it_placed_them()
    {
        GridPage<Line> Page(GridQuery query) => new([.. Lines.Take(query.Range.Count)], 0, 90_000) { OrderToken = "a" };
        using var source = GridSource.Fetch<Line>((query, _) => new(Page(query)), rowKey: row => row.Id);
        var cut = Render<global::ExGrid.Components.ExGrid<Line>>(ps => ps.Add(g => g.Source, source).Add(g => g.Columns, Columns).Add(g => g.History, _history));
        _history.Record(() => Undo(), () => Task.FromResult(GridStepOutcome.Done));
        async Task<GridStepOutcome> Undo()
        {
            await source.ReadRestoredAsync(GridStepDirection.Undo, (query, _) => new(new GridRestoredPage<Line>(Page(query),
                new GridRestoredCells([new GridRestoredRun(80_000, 2, ["Amount", "Book"]), new GridRestoredRun(7, 1)], hidden: true))));
            return GridStepOutcome.Done;
        }

        Assert.Equal("""{"kind":"done"}""", await Step(cut));

        var said = Assert.Single(States, state => state.TryGetProperty("restored", out _)).GetProperty("restored");
        Assert.Equal("""{"direction":"undo","runs":[{"start":80000,"count":2,"columns":["Amount","Book"]},{"start":7,"count":1}],"hidden":true}""", said.GetRawText());
    }

    [Fact] // ADR-0790 section 3: what was put back before the source was given to the grid is an earlier step's, and is not said
    public async Task ADR0790_an_earlier_step_is_not_said()
    {
        _source.OnColumnsChanged([.. Columns.Select(column => column.Info)]);
        Write(1, "Rates");
        await _history.UndoAsync();
        Assert.NotNull(_source.Restored);

        Grid();

        Assert.False(Attached.GetProperty("state").TryGetProperty("restored", out _));
    }

    [Fact] // ADR-0790 section 6: a refused step is said by the header and the row's number, and raised with the row itself
    public async Task ADR0790_a_refused_step_names_its_cell()
    {
        var refusals = new List<GridRefusal<Line>>();
        _source.RestoreRow = (now, from, to) => now.Book == from.Book ? now with { Book = to.Book } : null;
        var cut = Grid(ps => ps.Add(g => g.OnRefused, (GridRefusal<Line> refusal) => refusals.Add(refusal)));
        await cut.InvokeAsync(() => Write(2, "Rates"));
        var live = _source.Window[2] with { Book = "Delta" };
        await cut.InvokeAsync(() => _source.Apply(new GridChangeBatch<Line>(changed: [live])));

        Assert.Equal("""{"kind":"refused","message":"Nothing was undone: Trading book in row 3 has changed since."}""", await Step(cut));
        Assert.Equal(new GridRefusal<Line>.History(HistoryRefusalReason.StepRefused, GridStepDirection.Undo, live, "Book", null), Assert.Single(refusals));
    }

    [Fact] // ADR-0790 section 6: a history's own words are said as they are, and a Consumer's words replace the grid's
    public async Task ADR0790_the_words_are_the_historys_or_the_consumers()
    {
        var cut = Grid(ps => ps.Add(g => g.CommandLabel, (string id) => id == HistoryLabelIds.UndoRefused ? "取り消せません。" : null));
        _history.Record(() => Task.FromResult(GridStepOutcome.Refused()), () => Task.FromResult(GridStepOutcome.Done));
        _history.Record(() => Task.FromResult(GridStepOutcome.Refused(message: "Trade 7 was settled.")), () => Task.FromResult(GridStepOutcome.Done));

        Assert.Equal("Trade 7 was settled.", Parsed(await Step(cut)).GetProperty("message").GetString());
        Assert.Equal("取り消せません。", Parsed(await Step(cut)).GetProperty("message").GetString());
        Assert.Equal("取り消せません。", Attached.GetProperty("options").GetProperty("commandLabels").GetProperty("undo-refused").GetString());
    }

    [Fact] // ADR-0790 section 2: what a handler writes, before and after it awaits, is one step
    public async Task ADR0790_a_handler_is_one_step()
    {
        var saved = new TaskCompletionSource();
        var cut = Grid(ps => ps.Add(g => g.OnClear, async (GridClearIntent _) =>
        {
            Write(0, "");
            await saved.Task;
            Write(1, "");
        }));
        var books = _source.Window.Select(row => row.Book).ToArray();
        var cleared = cut.InvokeAsync(() => Bridge().Heard("clear", Payload(
            """{"targets":[{"topRow":0,"leftColumn":1,"rowCount":2,"columnCount":1}],"rowSequenceVersion":0}""")));
        saved.SetResult();
        await cleared;

        Assert.Equal("""{"kind":"done"}""", await Step(cut));
        Assert.Equal(books, _source.Window.Select(row => row.Book));
        Assert.False(_history.CanUndo);
    }

    [Fact] // ADR-0790, ADR-0858: rows added by the grid's gesture are one step, and where they stood crosses once they are gone
    public async Task ADR0790_rows_added_and_deleted_are_one_step_each()
    {
        var cut = Grid(ps => ps
            .Add(g => g.OnInsertRows, (GridInsertRowsIntent<Line> intent) =>
            {
                Line row = new(9, "", 0);
                _source.InsertRowsBefore([row], intent.Beside);
                _source.ReplaceRow(row, row with { Book = "New" });
                intent.Added([_source.Window[1]]);
            })
            .Add(g => g.OnDeleteRows, (GridDeleteRowsIntent intent) =>
            {
                foreach (var row in _source.OwnRowsAt(intent.Ranges, intent.RowSequenceVersion))
                    _source.DeleteRows([row]);
                intent.Deleted();
            }));
        var beside = Attached.GetProperty("state").GetProperty("window")[1].GetProperty("i").GetInt64();
        await cut.InvokeAsync(() => Bridge().Heard("insertRows", Payload(
            $$"""{"side":"above","beside":{{beside}},"position":1,"count":1,"rowSequenceVersion":0}""")));
        Assert.Equal([1, 9, 2, 3], _source.Window.Select(row => row.Id));

        Assert.Equal("""{"kind":"done"}""", await Step(cut));
        await Sent(cut);
        Assert.Equal(Lines, _source.Window);
        Assert.False(_history.CanUndo);
        Assert.Equal("""{"direction":"undo","runs":[],"hidden":false,"wentFrom":1}""", States[^1].GetProperty("restored").GetRawText());

        await cut.InvokeAsync(() => Bridge().Heard("deleteRows", Payload(
            $$"""{"ranges":[{"start":0,"count":2}],"rowSequenceVersion":{{_source.RowSequenceVersion}}}""")));
        Assert.Equal([3], _source.Window.Select(row => row.Id));
        Assert.Equal("""{"kind":"done"}""", await Step(cut));
        await Sent(cut);
        Assert.Equal(Lines, _source.Window);
        Assert.Equal("""{"direction":"undo","runs":[{"start":0,"count":2,"columns":["Id","Book","Amount"]}],"hidden":false}""", States[^1].GetProperty("restored").GetRawText());
    }

    /// <summary>A Consumer's own history, over a store: what the grid needs of it is this much.</summary>
    private sealed class StoreHistory(Func<Func<Task>, Task>? step = null) : IGridHistory
    {
        public bool CanUndo => true;

        public bool CanRedo => false;

        public Task<GridStepOutcome> UndoAsync() => Task.FromResult(GridStepOutcome.Done);

        public Task<GridStepOutcome> RedoAsync() => throw new InvalidOperationException("Not asked: there is nothing to redo.");

        Task IGridHistory.AsOneStepAsync(Func<Task> write) => step is null ? write() : step(write);
    }

    [Fact] // ADR-0790 section 2: a store's own history is asked as the bundled one is
    public async Task ADR0790_a_stores_history_is_asked()
    {
        var cut = Grid(history: new StoreHistory());
        Assert.Equal("""{"kind":"done"}""", await Step(cut));
        Assert.Equal("""{"kind":"nothing"}""", await Step(cut, "redo"));
    }

    [Fact] // ADR-0790 section 2: a history that does not run a write it was handed is refused by name, rather than the write lost
    public async Task ADR0790_a_history_runs_the_write_it_is_handed()
    {
        var cut = Grid(ps => ps.Add(g => g.OnEdit, (Cells.GridEditIntent<Line> _) => { }), new StoreHistory(_ => Task.CompletedTask));
        var row = Attached.GetProperty("state").GetProperty("window")[0].GetProperty("i").GetInt64();
        var edit = Payload($$"""{"answer":1,"row":{{row}},"column":"Book","value":"x","seenText":"Alpha","replacedText":"Alpha"}""");
        var refusal = await Assert.ThrowsAsync<InvalidOperationException>(() => cut.InvokeAsync(() => Bridge().Heard("edit", edit)));
        Assert.Contains("did not run a write", refusal.Message);
    }

    [Fact] // ADR-0790 section 2: one key has one owner
    public void ADR0790_history_is_not_given_beside_the_events()
    {
        var refusal = Assert.Throws<InvalidOperationException>(() => Grid(ps => ps.Add(g => g.OnUndo, () => { })));
        Assert.Contains("one owner", refusal.Message);
    }
}
