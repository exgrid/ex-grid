using ExGrid.Cells;
using ExGrid.Undo;

namespace ExGrid.Docs.Examples.Grid;

/// <summary>A desk's orders under live prices, with one undo stack for what is typed in the grid and what the page
/// does beside it.</summary>
public sealed class LiveOrderDesk
{
    private readonly Random _random = new(20261224);
    private int _nextId = 9_001;

    public LiveOrderDesk()
    {
        // The source records in the stack what the user writes through ReplaceRow. Live prices, handed over by Apply, are
        // never recorded.
        Source = GridSource.From(BlotterOrder.Sample(), order => order.Id);
        Source.History = History;
        Source.RestoreRow = RestoreRow;
    }

    public GridUndoStack History { get; } = new();

    public InMemoryGridSource<BlotterOrder> Source { get; }

    public void OnEdit(GridEditIntent<BlotterOrder> edit) => Source.ReplaceRow(edit.Row, edit.Row.Typed(edit.Column, edit.Value));

    /// <summary>Adds an order at the end, which the grid had no part in, and records how to take it back: one Ctrl+Z order
    /// for both.</summary>
    public void AddOrder()
    {
        var added = new BlotterOrder(_nextId++, "UST 10Y", "You", 1_000, 98.40m);
        Source.Apply(new GridChangeBatch<BlotterOrder>(added: [added]), GridChangeBy.User);
        History.Record(
            undo: () => Source.Apply(new GridChangeBatch<BlotterOrder>(removedKeys: [added.Id]), GridChangeBy.Undo),
            redo: () => Source.Apply(new GridChangeBatch<BlotterOrder>(added: [added]), GridChangeBy.Redo));
    }

    /// <summary>Moves the price of a third of the orders shown, as a feed sends them: whole rows, by key.</summary>
    public void Tick()
        => Source.Apply(new GridChangeBatch<BlotterOrder>(changed:
        [
            .. Source.Window.Where(_ => _random.Next(3) == 0)
                .Select(order => order with { Price = Math.Round(order.Price * (995 + _random.Next(11)) / 1000, 2) }),
        ]));

    // Asked where a price has moved an order since the step: the order as it is now, with only what the step wrote taken
    // back. Null where that no longer stands, somebody else having written there since: the step is refused.
    private static BlotterOrder? RestoreRow(BlotterOrder now, BlotterOrder from, BlotterOrder to)
    {
        var (trader, quantity) = (from.Trader != to.Trader, from.Quantity != to.Quantity);
        if ((trader && now.Trader != from.Trader) || (quantity && now.Quantity != from.Quantity))
            return null;
        return now with { Trader = trader ? to.Trader : now.Trader, Quantity = quantity ? to.Quantity : now.Quantity };
    }
}
