using ExGrid.Finding;
using ExGrid.Undo;
using Xunit;

namespace ExGrid.Tests;

/// <summary>
/// What of the bundled undo stack is C#'s own (ADR-0790): a step that is awaited, a write made after an await, what a
/// thread other than the grid's hands over, and what a Consumer can write wrongly. The rest is shared with the Script Core
/// in <c>tests/cases/source/undo.json</c>.
/// </summary>
public class GridUndoStackTests
{
    private sealed record Trade(string Id, int Qty, int Price);

    private static readonly Trade[] Trades = [new("A", 1, 10), new("B", 2, 20)];

    private readonly GridUndoStack _history = new();

    private InMemoryGridSource<Trade> Source()
    {
        var source = GridSource.From<Trade>(Trades, trade => trade.Id);
        source.OnColumnsChanged(
        [
            new("Id", ColumnType.Text, trade => trade.Id),
            new("Qty", ColumnType.Number, trade => trade.Qty),
            new("Price", ColumnType.Number, trade => trade.Price),
        ]);
        source.History = _history;
        return source;
    }

    private static void Edit(InMemoryGridSource<Trade> source, int at, int qty)
        => source.ReplaceRow(source.Window[at], source.Window[at] with { Qty = qty });

    private static int[] Quantities(InMemoryGridSource<Trade> source) => [.. source.Window.Select(trade => trade.Qty)];

    [Fact] // ADR-0790 section 5: a step that is awaited is out of the stack meanwhile, and a second undo takes the one before it
    public async Task Two_undos_asked_while_the_first_waits_take_two_steps_in_order()
    {
        var source = Source();
        Edit(source, 0, 7);
        var server = new TaskCompletionSource();
        _history.Record(() => server.Task, () => Task.CompletedTask);

        var first = _history.UndoAsync();
        var second = _history.UndoAsync();

        Assert.False(first.IsCompleted);
        Assert.Equal([7, 2], Quantities(source));
        server.SetResult();
        Assert.Equal([GridStepOutcome.Done, GridStepOutcome.Done], await Task.WhenAll(first, second));
        Assert.Equal([1, 2], Quantities(source));
        Assert.True(_history.CanRedo);
        Assert.False(_history.CanUndo);
    }

    [Fact] // ADR-0790 section 5: a server that refuses has the rows it was made with put back, its words answered, and the step dropped
    public async Task A_refused_part_puts_back_what_the_step_had_taken()
    {
        var source = Source();
        var server = new TaskCompletionSource<GridStepOutcome>();
        _history.AsOneStep(() =>
        {
            _history.Record(() => server.Task, () => Task.FromResult(GridStepOutcome.Done));
            Edit(source, 0, 7);
        });

        var asked = _history.UndoAsync();
        Assert.Equal([1, 2], Quantities(source));
        server.SetResult(GridStepOutcome.Refused(message: "Trade A was settled."));

        Assert.Equal(GridStepOutcome.Refused(message: "Trade A was settled."), await asked);
        Assert.Equal([7, 2], Quantities(source));
        Assert.False(_history.CanUndo);
        Assert.False(_history.CanRedo);
    }

    [Fact] // ADR-0790 section 5: one that fails is the caller's failure, and the step stays to be tried again
    public async Task A_failed_step_stays_and_the_next_undo_is_not_stopped_by_it()
    {
        var fails = true;
        _history.Record(async () =>
        {
            await Task.Yield();
            if (fails)
                throw new TimeoutException("No answer.");
        }, () => Task.CompletedTask);

        await Assert.ThrowsAsync<TimeoutException>(_history.UndoAsync);
        Assert.True(_history.CanUndo);
        fails = false;
        Assert.Equal(GridStepOutcome.Done, await _history.UndoAsync());
    }

    [Fact] // ADR-0790 section 5: what a step writes after it awaited is the step's too, and is not recorded
    public async Task What_a_step_writes_after_an_await_is_no_new_step()
    {
        var source = Source();
        var before = source.Window[0];
        Edit(source, 0, 7);
        _history.Clear();
        _history.Record(
            async () =>
            {
                await Task.Yield();
                source.ReplaceRow(source.Window[0], before);
            },
            async () =>
            {
                await Task.Yield();
                Edit(source, 0, 7);
            });

        await _history.UndoAsync();
        Assert.Equal([1, 2], Quantities(source));
        Assert.False(_history.CanUndo);
        Assert.Equal(GridStepOutcome.Done, await _history.RedoAsync());
        Assert.Equal([7, 2], Quantities(source));
    }

    [Fact] // ADR-0790 section 5: what the user writes while an undo is out stands, and empties what could be redone
    public async Task A_write_made_while_a_step_waits_is_a_step_of_its_own()
    {
        var source = Source();
        var server = new TaskCompletionSource();
        _history.Record(() => server.Task, () => Task.CompletedTask);
        var asked = _history.UndoAsync();
        Edit(source, 1, 9);
        server.SetResult();
        await asked;

        Assert.True(_history.CanUndo);
        Assert.False(_history.CanRedo);
        await _history.UndoAsync();
        Assert.Equal([1, 2], Quantities(source));
    }

    [Fact] // ADR-0790 section 5: a handler that awaits between its writes makes one step, and nothing is undone meanwhile
    public async Task An_awaited_write_is_one_step()
    {
        var source = Source();
        var saved = new TaskCompletionSource();
        var writing = _history.AsOneStepAsync(async () =>
        {
            Edit(source, 0, 7);
            await saved.Task;
            Edit(source, 1, 8);
        });
        Assert.False(_history.CanUndo);
        Assert.Equal(GridStepOutcome.Nothing, await _history.UndoAsync());
        saved.SetResult();
        await writing;

        Assert.True(_history.CanUndo);
        await _history.UndoAsync();
        Assert.Equal([1, 2], Quantities(source));
        Assert.False(_history.CanUndo);
    }

    [Fact] // ADR-0790 section 5: a write that fails part of the way leaves what it wrote as a step
    public async Task A_failed_write_leaves_what_it_wrote_as_a_step()
    {
        var source = Source();
        await Assert.ThrowsAsync<TimeoutException>(() => _history.AsOneStepAsync(async () =>
        {
            Edit(source, 0, 7);
            await Task.Yield();
            throw new TimeoutException("Not saved.");
        }));
        Assert.Throws<TimeoutException>(() => _history.AsOneStep(() =>
        {
            Edit(source, 1, 8);
            throw new TimeoutException("Not saved.");
        }));

        await _history.UndoAsync();
        Assert.Equal([7, 2], Quantities(source));
        await _history.UndoAsync();
        Assert.Equal([1, 2], Quantities(source));
    }

    [Fact] // ADR-0790 section 5: a step asked for inside a step would wait for itself, and is refused by name
    public async Task A_step_inside_a_step_is_refused()
    {
        _history.Record(async () =>
        {
            await Task.Yield();
            await _history.UndoAsync();
        }, () => Task.CompletedTask);

        var refusal = await Assert.ThrowsAsync<InvalidOperationException>(_history.UndoAsync);
        Assert.Contains("inside it", refusal.Message);
    }

    [Fact] // ADR-0790: a button hears each move of what can be undone, once, and a step of no write not at all
    public async Task Changed_is_raised_for_each_move()
    {
        var source = Source();
        var heard = new List<(bool, bool)>();
        _history.Changed += () => heard.Add((_history.CanUndo, _history.CanRedo));
        Edit(source, 0, 7);
        _history.AsOneStep(() => { });
        await _history.UndoAsync();
        await _history.RedoAsync();
        _history.Clear();
        _history.Clear();

        Assert.Equal([(true, false), (false, true), (true, false), (false, false)], heard);
    }

    [Theory] // ADR-0790 section 6: a live change of another thread between the plan and the write is planned over, not lost
    [InlineData(1)] // as the step is asked whether it can be taken
    [InlineData(2)] // as it is taken
    public async Task A_live_change_that_arrives_as_the_step_is_planned_is_kept(int arrives)
    {
        var source = Source();
        var asked = 0;
        source.RestoreRow = (now, from, to) =>
        {
            if (++asked == arrives)
            {
                var newer = now with { Price = 99 };
                // On a thread of its own, never the one that waits: the source lets it in while it asks RestoreRow.
                var live = Task.Factory.StartNew(() => source.Apply(new GridChangeBatch<Trade>(changed: [newer])),
                    CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default);
                Assert.True(live.Wait(TimeSpan.FromSeconds(30)), "The live change waits for the step, which waits for it.");
            }
            return now.Qty == from.Qty ? now with { Qty = to.Qty } : null;
        };
        Edit(source, 0, 7);
        source.Apply(new GridChangeBatch<Trade>(changed: [source.Window[0] with { Price = 50 }]));
        source.PublishGathered();

        Assert.Equal(GridStepOutcome.Done, await _history.UndoAsync());
        Assert.Equal(arrives + 1, asked);
        Assert.Equal(new Trade("A", 1, 99), source.Window[0]);
    }

    [Theory] // ADR-0790 section 6: rows another thread adds or takes out between the plan and the write keep their places
    [InlineData(1)]
    [InlineData(2)]
    public async Task Rows_that_come_and_go_as_the_step_is_planned_keep_their_places(int arrives)
    {
        var source = Source();
        var asked = 0;
        source.RestoreRow = (now, from, to) =>
        {
            if (++asked == arrives)
            {
                var live = Task.Factory.StartNew(() => source.Apply(new GridChangeBatch<Trade>(added: [new("C", 3, 30)], removedKeys: ["B"])),
                    CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default);
                Assert.True(live.Wait(TimeSpan.FromSeconds(30)), "The live change waits for the step, which waits for it.");
            }
            return now.Qty == from.Qty ? now with { Qty = to.Qty } : null;
        };
        _history.AsOneStep(() =>
        {
            Edit(source, 0, 7);
            source.InsertRowsAfter([new("X", 9, 90)], source.Window[0]);
        });
        source.Apply(new GridChangeBatch<Trade>(changed: [source.Window[0] with { Price = 50 }]));
        source.PublishGathered();

        Assert.Equal(GridStepOutcome.Done, await _history.UndoAsync());
        Assert.Equal([new Trade("A", 1, 50), new Trade("C", 3, 30)], source.Window);
        Assert.Equal(GridStepOutcome.Done, await _history.RedoAsync());
        Assert.Equal([new Trade("A", 7, 50), new Trade("X", 9, 90), new Trade("C", 3, 30)], source.Window);
    }

    [Fact] // ADR-0790 section 6: a price another thread moves on a deleted row while its return is planned is the one it returns with
    public async Task A_deleted_row_returns_with_the_price_that_arrives_as_the_step_is_planned()
    {
        var source = Source();
        var asked = 0;
        source.TrackUnsaved((mine, start, theirs) =>
        {
            if (++asked == 1)
            {
                var live = Task.Factory.StartNew(() => source.Apply(new GridChangeBatch<Trade>(changed: [new("A", 1, 99)])),
                    CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default);
                Assert.True(live.Wait(TimeSpan.FromSeconds(30)), "The live change waits for the step, which waits for it.");
            }
            return theirs with { Qty = mine.Qty == start.Qty ? theirs.Qty : mine.Qty };
        });
        Edit(source, 0, 7);
        source.DeleteRows([source.Window[0]]);
        source.Apply(new GridChangeBatch<Trade>(changed: [new("A", 1, 50)]));
        source.PublishGathered();
        Assert.Equal([new Trade("B", 2, 20)], source.Window);

        Assert.Equal(GridStepOutcome.Done, await _history.UndoAsync());
        Assert.True(asked > 1, "The step was planned over the price that arrived.");
        Assert.Equal([new Trade("A", 7, 99), new Trade("B", 2, 20)], source.Window);
        Assert.Equal([(new Trade("A", 1, 99), new Trade("A", 7, 99))], source.Unsaved!.Current.Changed.Select(row => (row.Before, row.After)));
    }

    [Fact] // ADR-0790 section 6: a RestoreRow that answers the row it was given is refused by name
    public async Task A_row_put_back_is_a_new_instance()
    {
        var source = Source();
        source.RestoreRow = (now, _, _) => now;
        Edit(source, 0, 7);
        source.Apply(new GridChangeBatch<Trade>(changed: [source.Window[0] with { Price = 50 }]));

        var refusal = await Assert.ThrowsAsync<InvalidOperationException>(_history.UndoAsync);
        Assert.Contains("new instance", refusal.Message);
    }

    [Fact] // ADR-0790: what cannot be is refused by name, with nothing written
    public void Wrong_arguments_are_refused()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => new GridUndoStack(0));
        var source = Source();
        var row = source.Window[0];
        Assert.Throws<ArgumentException>(() => source.ReplaceRows([new(row, row)]));
        Assert.Throws<ArgumentException>(() => source.ReplaceRows([new GridReplacedRow<Trade>(row, null!)]));
        Assert.Throws<ArgumentException>(() => source.ReplaceRows([new(row with { }, row with { Qty = 5 })]));
        Assert.Throws<ArgumentOutOfRangeException>(() => source.ReplaceAll(Trades, (GridChangeBy)9));
        Assert.Throws<InvalidOperationException>(() => GridSource.From<Trade>(Trades).ReplaceAll(Trades, GridChangeBy.User));
        source.ReplaceRows([]);
        Assert.Equal([1, 2], Quantities(source));
        Assert.False(_history.CanUndo);
    }
}
