namespace ExGrid.Docs.Examples.Snapshot;

using System.Globalization;
using ExGrid.Data;
using ExGrid.Data.Arrow;

/// <summary>A file to open, and the line that wrote it.</summary>
public sealed record DataFile(string Name, string WrittenBy);

/// <summary>The grid of the file opened last, or the reason it was refused.</summary>
public sealed record OpenedFile(string Status, InMemoryGridSource<SnapshotLine>? Source = null, GridColumn<SnapshotLine>[]? Columns = null);

/// <summary>The data files this page opens. They are this site's own; an application's come from its server, or from the user.</summary>
public static class DataFiles
{
    public static readonly DataFile[] All =
    [
        new("trades.feather", "pandas: frame.to_feather('trades.feather'), packed with LZ4"),
        new("trades.arrow", "Polars: frame.write_ipc('trades.arrow', compression='zstd')"),
        new("trades.parquet", "pandas: frame.to_parquet('trades.parquet'), packed with Snappy"),
        new("trades.csv.gz", "pandas: frame.to_csv('trades.csv.gz', index=False), packed with gzip"),
        new("trades-report.txt", "Excel: Save As, Unicode Text, from a report with its title above the table"),
        new("trades.ndjson", "Polars: frame.write_ndjson('trades.ndjson'), an object on each line"),
        new("trades.json", "Python: json.dump(frame.to_dict(as_series=False), file, default=str), a list for each column"),
    ];

    /// <summary>What a file's name ends in, which file inputs filter by too.</summary>
    public const string Accepted = ".feather,.arrow,.arrows,.parquet,.csv,.tsv,.txt,.ndjson,.jsonl,.json,.gz";

    /// <summary>JSON names its columns and not their kinds, so an application declares them.</summary>
    private static readonly JsonTableSchema Trades = new(
    [
        new("Trade", SnapshotKind.Integer),
        new("Desk", SnapshotKind.Text),
        new("Instrument", SnapshotKind.Text),
        new("Traded", SnapshotKind.Date),
        new("Notional", SnapshotKind.Decimal),
        new("Price", SnapshotKind.Decimal),
        new("Confirmed", SnapshotKind.Boolean),
    ]);

    public static readonly OpenedFile None = new("Open one of the files above, or one of yours. It stays in your browser.");

    /// <summary>What was read, and what about it a user should confirm.</summary>
    private sealed record ReadFile(Snapshot Snapshot, IReadOnlyList<string> Notes);

    /// <summary>Reads a file whole into a Snapshot, by what its name ends in, or refuses it whole.</summary>
    private static async Task<ReadFile> ReadAsync(string name, byte[] bytes)
    {
        // A file packed with gzip has two endings, and is unpacked by what reads it.
        var plain = name.EndsWith(".gz", StringComparison.OrdinalIgnoreCase) ? name[..^3] : name;
        return Path.GetExtension(plain).ToLowerInvariant() switch
        {
            // Packed with LZ4 or ZSTD or not packed: the file says so itself.
            ".feather" or ".arrow" or ".arrows" => new ReadFile(await SnapshotArrow.ReadAsync(bytes), []),
            // It says its columns and their types itself too.
            ".parquet" => new ReadFile(await SnapshotParquet.ReadAsync(bytes), []),
            ".csv" or ".tsv" or ".txt" => await ReadCsvAsync(bytes),
            ".ndjson" or ".jsonl" => new ReadFile(await (Trades with { Layout = JsonTableLayout.Lines }).ReadAsync(new MemoryStream(bytes)), []),
            ".json" => new ReadFile(await (Trades with { Layout = JsonTableLayout.Columns }).ReadAsync(new MemoryStream(bytes)), []),
            var ending => throw new SnapshotException($"This page opens {Accepted}, and not {ending}."),
        };
    }

    /// <summary>Reads a CSV nobody has described, under the Schema suggested for it. An application shows the notes
    /// first, and reads the file once its user has confirmed them.</summary>
    private static async Task<ReadFile> ReadCsvAsync(byte[] bytes)
    {
        var suggestion = await CsvSchema.SuggestAsync(new MemoryStream(bytes));
        var notes = suggestion.Marks.Select(m => m.Note)
            .Concat(suggestion.Columns.SelectMany(c => c.Marks.Select(m => $"{c.Column.Name}: {m.Note}")));
        return new ReadFile(await suggestion.Schema.ReadAsync(new MemoryStream(bytes)), [.. notes]);
    }

    /// <summary>Opens a file into a grid, or says why it cannot be read.</summary>
    public static async Task<OpenedFile> OpenAsync(string name, byte[] bytes)
    {
        try
        {
            var (snapshot, notes) = await ReadAsync(name, bytes);
            return new OpenedFile(
                string.Create(CultureInfo.InvariantCulture, $"{name}: {snapshot.RowCount:N0} rows, {snapshot.Columns.Count} columns, {string.Join(' ', [$"{bytes.Length:N0} bytes.", .. notes])}"),
                GridSource.From(SnapshotGrid.Rows(snapshot)), SnapshotGrid.Columns(snapshot));
        }
        catch (SnapshotException refused)
        {
            // Whole or nothing: what could not be read, and why, in place of part of a table.
            return new OpenedFile($"{name}: {refused.Message}");
        }
    }
}
