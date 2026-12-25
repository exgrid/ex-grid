using System.Globalization;
using ExGrid.Cells;
using ExGrid.Columns;
using ExGrid.Validation;

namespace ExGrid.Docs.Examples.Grid;

/// <summary>An order on a desk, as the undo Examples show it: the desk writes the trader and the quantity, a market the
/// price. <see cref="Value"/> is worked out, never kept.</summary>
public sealed record BlotterOrder(int Id, string Instrument, string Trader, int Quantity, decimal Price)
{
    private static readonly CultureInfo Invariant = CultureInfo.InvariantCulture;

    /// <summary>What the order is worth at the price now.</summary>
    public decimal Value => Quantity * Price;

    /// <summary>The columns of both Examples: Trader and Quantity take typing.</summary>
    public static readonly GridColumn<BlotterOrder>[] Columns =
    [
        new("Id", ColumnType.Number, o => o.Id, width: Fixed(70), align: CellAlign.Left),
        new("Instrument", ColumnType.Text, o => o.Instrument, width: Fixed(120)),
        new("Trader", ColumnType.Text, o => o.Trader, width: Fixed(120), editable: true),
        new("Quantity", ColumnType.Number, o => o.Quantity, width: Fixed(110), editable: true,
            validate: (_, text) => Whole(text) is null ? EditVerdict.Reject($"'{text}' is not a whole number") : EditVerdict.Accept,
            format: v => ((int)v).ToString("N0", Invariant)),
        new("Price", ColumnType.Number, o => o.Price, width: Fixed(100), format: v => ((decimal)v).ToString("N2", Invariant)),
        new("Value", ColumnType.Number, o => o.Value, width: Fixed(140), format: v => ((decimal)v).ToString("N0", Invariant)),
    ];

    /// <summary><paramref name="count"/> invented orders, the same on every call.</summary>
    public static BlotterOrder[] Sample(int count = 200)
        => [.. Position.Sample(count).Select(p => new BlotterOrder(p.Id, p.Instrument, p.Trader, Math.Abs(p.Quantity), p.Price))];

    /// <summary>A whole number as a desk types it, or null for anything else.</summary>
    public static int? Whole(string text) => int.TryParse(text, NumberStyles.Number, Invariant, out var whole) ? whole : null;

    /// <summary>The order with what was typed into one of its cells: a new instance, which is what repaints the row.</summary>
    public BlotterOrder Typed(string column, string text) => column switch
    {
        "Trader" => this with { Trader = text },
        "Quantity" when Whole(text) is { } quantity => this with { Quantity = quantity },
        _ => throw new ArgumentException($"'{text}' cannot be written in {column}.", nameof(text)),
    };

    private static ColumnWidthSpec Fixed(double px) => new(ColumnWidth.Fixed(px));
}
