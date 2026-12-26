using ExGrid.Columns;
using ExGrid.Docs.Examples.Data;

namespace ExGrid.Docs.Examples.Grid;

/// <summary>A trade with the note its trader typed against it.</summary>
public sealed record NotedTrade(Trade Trade, string Note);

/// <summary>The trades the export Example shows, and the number format each column takes in a workbook.</summary>
public static class ExportedTrades
{
    // What people typed. Nothing says a note is not a formula: the first is the attack, the next three are honest
    // notes that begin the same way, and the last needs quoting in a CSV.
    private static readonly string[] Notes =
    [
        "=HYPERLINK(\"https://example.com/confirm\",\"Click to confirm\")",
        "+44 20 7946 0000, ask for the desk",
        "-5 bp against mid, agreed by phone",
        "@Novak to confirm",
        "Amended, \"as agreed\"",
    ];

    /// <summary>2,000 invented trades, the first five with a note.</summary>
    public static NotedTrade[] Rows() =>
        [.. Trade.Sample(2_000).Select((trade, at) => new NotedTrade(trade, at < Notes.Length ? Notes[at] : ""))];

    /// <summary>The grid's columns, which are the file's too.</summary>
    public static readonly GridColumn<NotedTrade>[] Columns =
    [
        new("Id", ColumnType.Number, t => t.Trade.Id, width: Fixed(80)),
        new("Instrument", ColumnType.Text, t => t.Trade.Instrument, width: Fixed(130)),
        new("Notional", ColumnType.Number, t => t.Trade.Notional, width: Fixed(120), format: v => ((decimal)v).ToString("N0")),
        new("Price", ColumnType.Number, t => t.Trade.Price, width: Fixed(100), format: v => ((decimal)v).ToString("N3")),
        new("TradeDate", ColumnType.Date, t => t.Trade.TradeDate, header: "Trade date", width: Fixed(130), dateType: DateType.DateOnly),
        new("Confirmed", ColumnType.Boolean, t => t.Trade.Confirmed, width: Fixed(120)),
        new("Note", ColumnType.Text, t => t.Note, width: Fixed(250)),
    ];

    private static ColumnWidthSpec Fixed(double px) => new(ColumnWidth.Fixed(px));

    /// <summary>Excel's format code for each column that shows its digits a set way in the grid. The grid's own
    /// <c>format</c> is a function, which no spreadsheet can run.</summary>
    public static readonly IReadOnlyDictionary<string, string> NumberFormats = new Dictionary<string, string>
    {
        ["Notional"] = "#,##0",
        ["Price"] = "0.000",
    };
}
