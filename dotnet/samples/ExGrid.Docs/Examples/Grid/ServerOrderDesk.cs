using ExGrid.Cells;
using ExGrid.Undo;

namespace ExGrid.Docs.Examples.Grid;

/// <summary>A desk over orders a server holds, with an undo for each write the server took.</summary>
public sealed class ServerOrderDesk : IDisposable
{
    private readonly OrderServer _server = new();

    public ServerOrderDesk() => Source = GridSource.Fetch<BlotterOrder>(_server.PageAsync, rowKey: order => order.Id);

    public GridUndoStack History { get; } = new();

    public FetchingGridSource<BlotterOrder> Source { get; }

    /// <summary>Why the last step was refused, or null where it was taken.</summary>
    public string? Refused { get; private set; }

    /// <summary>The order typed in last, or null.</summary>
    public int? TypedIn { get; private set; }

    // The typed text stands in the cell until this ends, which is when the row that holds it has been read.
    public async Task OnEditAsync(GridEditIntent<BlotterOrder> edit)
    {
        TypedIn = edit.Row.Id;
        var answer = await _server.WriteAsync(edit.Row.Id, edit.Column, OrderServer.TextIn(edit.Row, edit.Column), edit.Value);
        if (answer.Refused is { } refused)
        {
            edit.Refuse(refused);
            return;
        }
        Record(answer.Number);
        await Source.ReadAgainAsync([edit.Row.Id]);
    }

    /// <summary>Halves every quantity on the server: one write, and so one step. The orders the source holds are named, so that
    /// none of them is marked as somebody else's change.</summary>
    public async Task HalveAsync()
    {
        var answer = await _server.HalveAsync();
        Record(answer.Number);
        await Source.ReadAgainAsync(Source.Window.Select(order => (object)order.Id));
    }

    /// <summary>Somebody else writes in the order typed in last, and the page learns of it: from SignalR, say.</summary>
    public void WriteElsewhere()
    {
        if (TypedIn is not { } id)
            return;
        _server.WriteElsewhere(id);
        Source.NotifyChanged();
    }

    public void Dispose() => Source.Dispose();

    // The server holds what a write changed, and the step only its number: a write to 100,000 orders is as small as one to one.
    private void Record(int write) => History.Record(
        undo: () => StepAsync(GridStepDirection.Undo, write),
        redo: () => StepAsync(GridStepDirection.Redo, write));

    // The server compares and decides. Then the rows are read again, with where the cells it put back stand under the Sort
    // and the Filter in force, which only the server knows: the grid selects them and brings the first into view.
    private async Task<GridStepOutcome> StepAsync(GridStepDirection direction, int write)
    {
        Refused = await _server.StepAsync(direction, write);
        if (Refused is not null)
            return GridStepOutcome.Refused(message: Refused);
        await Source.ReadRestoredAsync(direction, (query, cancellation) => _server.PageAfterAsync(write, query, cancellation));
        return GridStepOutcome.Done;
    }
}
