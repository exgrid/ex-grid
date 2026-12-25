using ExGrid.Cells;
using ExGrid.Clipboard;
using ExGrid.Selection;
using ExGrid.Undo;

namespace ExGrid.Docs.Examples.Grid;

/// <summary>Joins the grid to the store, which owns the orders and their history: this is all a grid needs of one.</summary>
public sealed class OrderStoreGrid : IGridHistory
{
    private readonly OrderStore _store;

    public OrderStoreGrid(OrderStore store)
    {
        _store = store;
        Source = GridSource.From(store.State.Present, order => order.Id);
        // Whose the change is goes with the orders: the user's own reaches the grid at once and unmarked, and an undo shows
        // the cells it put back. The source is given no history: it would be a second one beside the store's.
        store.Changed += () => Source.ReplaceAll(store.State.Present, store.State.By);
    }

    public InMemoryGridSource<BlotterOrder> Source { get; }

    public bool CanUndo => !_store.State.Past.IsEmpty;

    public bool CanRedo => !_store.State.Future.IsEmpty;

    public Task<GridStepOutcome> UndoAsync() => Step(new OrderAction.Undo());

    public Task<GridStepOutcome> RedoAsync() => Step(new OrderAction.Redo());

    public void OnEdit(GridEditIntent<BlotterOrder> edit)
        => _store.Dispatch(new OrderAction.Typed([new(edit.Row.Id, edit.Column, edit.Value)]));

    // Ctrl+V, Ctrl+D, Ctrl+R and Ctrl+Enter: every cell in one action, so the store makes one version of it.
    public void OnPaste(GridPasteIntent paste)
    {
        TypedCell[] cells =
        [
            .. (from range in paste.Plan.Targets
                from row in Enumerable.Range(range.TopRow, range.RowCount)
                from column in Enumerable.Range(range.LeftColumn, range.ColumnCount)
                select new CellPosition(row, column)).Distinct()
                .Select(cell => new TypedCell(Source.Window[cell.Row].Id, BlotterOrder.Columns[cell.Column].Name, paste.ValueFor(cell))),
        ];
        if (cells.Any(cell => cell.Column == "Quantity" && BlotterOrder.Whole(cell.Text) is null))
            paste.Refuse();
        else
            _store.Dispatch(new OrderAction.Typed(cells));
    }

    private Task<GridStepOutcome> Step(OrderAction action)
    {
        _store.Dispatch(action);
        return Task.FromResult(GridStepOutcome.Done);
    }
}
