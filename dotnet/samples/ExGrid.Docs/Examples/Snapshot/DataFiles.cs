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
    ];

    /// <summary>What a file's name ends in, which file inputs filter by too.</summary>
    public const string Accepted = ".feather,.arrow,.arrows";

    public static readonly OpenedFile None = new("Open one of the files above, or one of yours. It stays in your browser.");

    /// <summary>Reads a file whole into a Snapshot, by what its name ends in, or refuses it whole.</summary>
    public static ValueTask<Snapshot> ReadAsync(string name, byte[] bytes) => Path.GetExtension(name).ToLowerInvariant() switch
    {
        // Packed with LZ4 or ZSTD or not packed: the file says so itself.
        ".feather" or ".arrow" or ".arrows" => SnapshotArrow.ReadAsync(bytes),
        var ending => throw new SnapshotException($"This page opens {Accepted}, and not {ending}."),
    };

    /// <summary>Opens a file into a grid, or says why it cannot be read.</summary>
    public static async Task<OpenedFile> OpenAsync(string name, byte[] bytes)
    {
        try
        {
            var snapshot = await ReadAsync(name, bytes);
            return new OpenedFile(
                string.Create(CultureInfo.InvariantCulture, $"{name}: {snapshot.RowCount:N0} rows, {snapshot.Columns.Count} columns, {bytes.Length:N0} bytes."),
                GridSource.From(SnapshotGrid.Rows(snapshot)), SnapshotGrid.Columns(snapshot));
        }
        catch (SnapshotException refused)
        {
            // Whole or nothing: what could not be read, and why, in place of part of a table.
            return new OpenedFile($"{name}: {refused.Message}");
        }
    }
}
