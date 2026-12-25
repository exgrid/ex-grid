using System.Globalization;
using ExGrid.Columns;

namespace ExGrid.Docs.Examples.Grid;

/// <summary>One fill of a position: a part of its quantity, bought or sold at one price.</summary>
public sealed record PositionFill(string At, int Quantity, decimal Price, string Counterparty)
{
    private static readonly CultureInfo Invariant = CultureInfo.InvariantCulture;
    private static readonly string[] Counterparties = ["Alder Bank", "Birch Securities", "Cedar Markets", "Elm Brokers", "Juniper Trading"];

    /// <summary>The invented fills of a position: one to six, whose quantities add up to its own.</summary>
    public static IReadOnlyList<PositionFill> Of(Position position)
    {
        var left = Math.Abs(position.Quantity) / 250;
        var count = Math.Min(left, 1 + (position.Id % 6));
        var fills = new PositionFill[count];
        for (var i = 0; i < count; i++)
        {
            // Seven to eleven tenths of an even share, leaving a lot at least for each fill to come; the last takes the rest.
            var share = Math.Max(1, left * (7 + ((position.Id + (i * 3)) % 5)) / (10 * (count - i)));
            var taken = i == count - 1 ? left : Math.Min(share, left - (count - i - 1));
            left -= taken;
            fills[i] = new(
                At: string.Create(Invariant, $"{9 + i:00}:{position.Id * (i + 7) % 60:00}"),
                Quantity: Math.Sign(position.Quantity) * taken * 250,
                Price: position.Cost + ((((position.Id + (i * 5)) % 9) - 4) / 100m),
                Counterparty: Counterparties[i % Counterparties.Length]);
        }
        return fills;
    }

    /// <summary>The columns of the grid in a panel, held once: a new list on every render would paint every row again.</summary>
    public static readonly GridColumn<PositionFill>[] Columns =
    [
        new("At", ColumnType.Text, f => f.At, width: Fixed(70)),
        new("Quantity", ColumnType.Number, f => f.Quantity, width: Fixed(110), format: v => ((int)v).ToString("N0", Invariant)),
        new("Price", ColumnType.Number, f => f.Price, width: Fixed(90), format: v => ((decimal)v).ToString("N2", Invariant)),
        new("Counterparty", ColumnType.Text, f => f.Counterparty, width: Fixed(160)),
    ];

    /// <summary>The columns of the positions themselves.</summary>
    public static readonly GridColumn<Position>[] PositionColumns =
    [
        new("Instrument", ColumnType.Text, p => p.Instrument, width: Fixed(150)),
        new("Desk", ColumnType.Text, p => p.Desk, width: Fixed(100)),
        new("Trader", ColumnType.Text, p => p.Trader, width: Fixed(110)),
        new("Quantity", ColumnType.Number, p => p.Quantity, width: Fixed(110), format: v => ((int)v).ToString("N0", Invariant)),
        new("Pnl", ColumnType.Number, p => p.Pnl, header: "P&L", width: Fixed(130), format: v => ((decimal)v).ToString("N2", Invariant)),
    ];

    /// <summary>The sizes in a panel, which its height is added up from. The grid in it shows no Selection Summary, whose line would be room
    /// of its own under it.</summary>
    public const double RowPx = 24, HeaderPx = 28, WidthPx = 432, CaptionPx = 26;

    /// <summary>The height of the grid in a panel.</summary>
    public static double GridHeightPx(int fills) => HeaderPx + (fills * RowPx) + 2;

    /// <summary>Three hundred positions, each with a panel under its row for its fills (ADR-0876). The source says how tall a panel is, as
    /// the grid measures none: 8 px above and below, the line, and the grid. Which are open is kept by the Row Key.</summary>
    public static InMemoryGridSource<Position> Source()
    {
        var source = GridSource.From<Position>(Position.Sample(), p => p.Id);
        source.RowPanelHeightOf = p => 16 + CaptionPx + GridHeightPx(Of(p).Count);
        source.RowPanels.SetOpenKeys([5_002]);
        return source;
    }

    private static ColumnWidthSpec Fixed(double px) => new(ColumnWidth.Fixed(px));
}
