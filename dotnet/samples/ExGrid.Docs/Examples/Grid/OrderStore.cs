using System.Collections.Immutable;

namespace ExGrid.Docs.Examples.Grid;

/// <summary>What the store holds: the orders now, their versions before and after, and whose the last change was.</summary>
public sealed record OrderState(
    ImmutableStack<IReadOnlyList<BlotterOrder>> Past, IReadOnlyList<BlotterOrder> Present, ImmutableStack<IReadOnlyList<BlotterOrder>> Future, GridChangeBy By);

/// <summary>A cell the user typed or pasted into.</summary>
public readonly record struct TypedCell(int Id, string Column, string Text);

/// <summary>What can be asked of the store.</summary>
public abstract record OrderAction
{
    /// <summary>The user wrote in these cells.</summary>
    public sealed record Typed(IReadOnlyCollection<TypedCell> Cells) : OrderAction;

    /// <summary>Every quantity is halved.</summary>
    public sealed record Halved : OrderAction;

    /// <summary>The version before.</summary>
    public sealed record Undo : OrderAction;

    /// <summary>The version undone.</summary>
    public sealed record Redo : OrderAction;
}

/// <summary>A store as Fluxor makes one, a state replaced by each action, written out here so the Example needs no
/// library.</summary>
public sealed class OrderStore
{
    public OrderState State { get; private set; } = new([], BlotterOrder.Sample(), [], GridChangeBy.User);

    public event Action? Changed;

    public void Dispatch(OrderAction action)
    {
        State = Reduce(State, action);
        Changed?.Invoke();
    }

    // One action is one version, however many orders it changes. An order it leaves alone stays the same instance.
    private static OrderState Reduce(OrderState state, OrderAction action) => action switch
    {
        OrderAction.Typed typed => Written(state, Write(state.Present, typed.Cells.ToLookup(cell => cell.Id))),
        OrderAction.Halved => Written(state, [.. state.Present.Select(order => order with { Quantity = order.Quantity / 2 })]),
        OrderAction.Undo when !state.Past.IsEmpty => new(state.Past.Pop(out var before), before, state.Future.Push(state.Present), GridChangeBy.Undo),
        OrderAction.Redo when !state.Future.IsEmpty => new(state.Past.Push(state.Present), state.Future.Peek(), state.Future.Pop(), GridChangeBy.Redo),
        _ => state,
    };

    private static OrderState Written(OrderState state, IReadOnlyList<BlotterOrder> present)
        => new(state.Past.Push(state.Present), present, [], GridChangeBy.User);

    private static BlotterOrder[] Write(IReadOnlyList<BlotterOrder> orders, ILookup<int, TypedCell> cells)
        => [.. orders.Select(order => cells[order.Id].Aggregate(order, (now, cell) => now.Typed(cell.Column, cell.Text)))];
}
