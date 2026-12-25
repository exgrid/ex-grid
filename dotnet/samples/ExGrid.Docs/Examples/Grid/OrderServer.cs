using System.Globalization;
using ExGrid.Undo;

namespace ExGrid.Docs.Examples.Grid;

/// <summary>What the server answers a write: its number in the server's log, or why it was not taken.</summary>
public readonly record struct WriteAnswer(int Number, string? Refused = null);

/// <summary>
/// An order server, simulated in the browser: 100,000 orders, a log of the writes it took, and a round trip before each
/// answer. A real one keeps both in its database, and asks it for a page and for a row's place in the result.
/// </summary>
public sealed class OrderServer
{
    /// <summary>One cell a write changed: what it held, and what it was given.</summary>
    private readonly record struct WrittenCell(int Id, string Column, string From, string To);

    private sealed record Result(GridQuery Query, int Version, IReadOnlyList<BlotterOrder> Rows, string OrderToken);

    private static readonly ColumnInfo<BlotterOrder>[] Schema = [.. BlotterOrder.Columns.Select(column => column.Info)];

    private readonly BlotterOrder[] _orders = BlotterOrder.Sample(100_000);
    private readonly Dictionary<int, int> _places;
    private readonly List<WrittenCell[]> _log = [];
    private int _version;
    private Result? _last;

    public OrderServer() => _places = _orders.Select((order, at) => (order.Id, at)).ToDictionary();

    /// <summary>One page of the orders the query selects, and a token that changes when their order does.</summary>
    public async ValueTask<GridPage<BlotterOrder>> PageAsync(GridQuery query, CancellationToken cancellation)
    {
        await RoundTrip(cancellation);
        var (_, _, rows, orderToken) = Select(query);
        var start = Math.Min(query.Range.Start, rows.Count);
        return new GridPage<BlotterOrder>([.. rows.Skip(start).Take(query.Range.Count)], start, rows.Count) { OrderToken = orderToken };
    }

    /// <summary>The same page, and where the cells of one write stand in the result it is a page of.</summary>
    public async ValueTask<GridRestoredPage<BlotterOrder>> PageAfterAsync(int write, GridQuery query, CancellationToken cancellation)
    {
        var page = await PageAsync(query, cancellation);
        var cells = _log[write].ToDictionary(cell => cell.Id, cell => cell.Column);
        var rows = Select(query).Rows;
        var runs = new List<GridRestoredRun>();
        var shown = 0;
        for (var at = 0; at < rows.Count; at++)
        {
            var start = at;
            string? column = null;
            // Neighbours in one run, so that a write to every order is answered with one and not with 100,000.
            for (; at < rows.Count && cells.TryGetValue(rows[at].Id, out var written); at++)
                column = written;
            if (column is null)
                continue;
            runs.Add(new GridRestoredRun(start, at - start, [column]));
            shown += at - start;
        }
        return new(page, new GridRestoredCells(runs, hidden: shown < cells.Count));
    }

    /// <summary>Takes what the user typed over <paramref name="from"/>, the text they saw.</summary>
    public async Task<WriteAnswer> WriteAsync(int id, string column, string from, string text)
    {
        await RoundTrip();
        return Take([new(id, column, from, TextIn(Order(id).Typed(column, text), column))]);
    }

    /// <summary>Halves every quantity, in one write.</summary>
    public async Task<WriteAnswer> HalveAsync()
    {
        await RoundTrip();
        return Take([.. _orders.Select(order => new WrittenCell(order.Id, "Quantity", TextIn(order, "Quantity"),
            (order.Quantity / 2).ToString(CultureInfo.InvariantCulture)))]);
    }

    /// <summary>Takes a write back, or makes it again: all of it, or nothing where somebody has written in one of its cells
    /// since. Answers why it was refused, or null.</summary>
    public async Task<string?> StepAsync(GridStepDirection direction, int write)
    {
        await RoundTrip();
        var cells = direction == GridStepDirection.Redo ? _log[write] : [.. _log[write].Select(cell => cell with { From = cell.To, To = cell.From })];
        if (Refusal(cells) is { } refused)
            return refused;
        Put(cells);
        return null;
    }

    /// <summary>Somebody else adds one to the quantity of an order.</summary>
    public void WriteElsewhere(int id)
    {
        var order = Order(id);
        Put([new(id, "Quantity", TextIn(order, "Quantity"), TextIn(order with { Quantity = order.Quantity + 1 }, "Quantity"))]);
    }

    /// <summary>What a cell holds, as text.</summary>
    public static string TextIn(BlotterOrder order, string column)
        => column == "Trader" ? order.Trader : order.Quantity.ToString(CultureInfo.InvariantCulture);

    private static Task RoundTrip(CancellationToken cancellation = default) => Task.Delay(200, cancellation);

    private BlotterOrder Order(int id) => _orders[_places[id]];

    private WriteAnswer Take(WrittenCell[] cells)
    {
        if (Refusal(cells) is { } refused)
            return new(-1, refused);
        Put(cells);
        _log.Add(cells);
        return new(_log.Count - 1);
    }

    // Every cell has to hold what the writer took it to hold. Only the server can compare that.
    private string? Refusal(WrittenCell[] cells)
    {
        foreach (var cell in cells)
        {
            if (TextIn(Order(cell.Id), cell.Column) != cell.From)
                return $"{cell.Column} of order {cell.Id} has been changed by somebody else since.";
        }
        return null;
    }

    private void Put(WrittenCell[] cells)
    {
        foreach (var cell in cells)
            _orders[_places[cell.Id]] = Order(cell.Id).Typed(cell.Column, cell.To);
        _version++;
    }

    // The last result is kept, so that scrolling through one query does not sort the orders again.
    private Result Select(GridQuery query)
    {
        var last = _last is { } held && ReferenceEquals(held.Query.Filter, query.Filter) && held.Query.Sorts.SequenceEqual(query.Sorts) ? held : null;
        if (last is not null && last.Version == _version)
            return last;
        var rows = GridQueryEngine.Apply(_orders, Schema, query.Filter, query.Sorts);
        var stands = last is not null && rows.Select(order => order.Id).SequenceEqual(last.Rows.Select(order => order.Id));
        return _last = new(query, _version, rows, stands ? last!.OrderToken : $"order-{_version}");
    }
}
