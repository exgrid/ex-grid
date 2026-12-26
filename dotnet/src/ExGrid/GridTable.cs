using System.Globalization;
using ExGrid.Columns;
using ExGrid.Data;
using ExGrid.Rows;

namespace ExGrid;

/// <summary>
/// The Export Table of a grid (ADR-1004): the whole result, in the grid's order and under its columns, for
/// <see cref="ExportCsv"/> or <c>ExGrid.Data.Xlsx</c>'s <c>ExportXlsx</c> to write a file from. A function the application calls
/// over its own source: the grid holds a Window and writes no file.
/// </summary>
public static class GridTable
{
    /// <summary>
    /// The Export Table of <paramref name="rows"/> under a grid's columns. They are written in the order given, so hand it the
    /// list the grid is handed, which already leaves out what the user hid. An Action Column and a Mark Column, which hold no
    /// value, are left out; a Template Column is its value. Each header is the grid's, and the shown text the column's Format.
    /// </summary>
    /// <param name="rows">Every row of the file, in its order: a server that holds the result hands it here.</param>
    /// <param name="columns">The grid's columns.</param>
    /// <param name="headerGroups">The grid's Header Groups, written as lines above the headers; none when left out.</param>
    /// <param name="rowKind">The grid's Row Kinds: an <c>.xlsx</c> writes a group's and a total's row in bold. Every row is a
    /// Detail when left out.</param>
    /// <exception cref="ArgumentException">No column holds a value, two share a name, or a Header Group names a column there
    /// is not, or columns that do not stand side by side.</exception>
    public static ExportTable<TRow> Of<TRow>(IReadOnlyList<TRow> rows, IReadOnlyList<GridColumn<TRow>> columns,
        IReadOnlyList<HeaderGroup>? headerGroups = null, Func<TRow, RowKind>? rowKind = null)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(columns);
        var names = columns.Select(column => column.Name).ToList();
        if (names.Distinct(StringComparer.Ordinal).Count() != names.Count)
            throw new ArgumentException($"Two columns are named '{names.GroupBy(name => name, StringComparer.Ordinal).First(group => group.Count() > 1).Key}'.", nameof(columns));
        var written = columns.Where(column => !column.IsMarkColumn && column.Actions.Count == 0).ToList();
        return new ExportTable<TRow>([.. written.Select(column => new ExportColumn<TRow>(column.Name, column.Value, column.Header, column.Info.TextOf))], rows)
        {
            HeaderTiers = Tiers(headerGroups ?? [], names, [.. written.Select(column => column.Name)]),
            Emphasised = rowKind is null ? null : row => rowKind(row) != RowKind.Detail,
        };
    }

    /// <summary>
    /// The Export Table of a source's whole result, under the Sort and the Filter in force: every row, and never only the ones
    /// the grid has in hand. A source that holds the result whole answers from it; one that fetches is asked for the rows from
    /// the first to the last in one request, so they are one answer. The collapsed groups of a grouped source stay collapsed,
    /// because its result is the rows it shows.
    /// </summary>
    /// <remarks>An answer in flight is waited for, so a Filter the user has just set is the file's too.</remarks>
    /// <param name="source">The grid's source.</param>
    /// <param name="columns">The grid's columns.</param>
    /// <param name="headerGroups">The grid's Header Groups, as <see cref="Of"/> takes them.</param>
    /// <param name="rowKind">The grid's Row Kinds, as <see cref="Of"/> takes them.</param>
    /// <param name="cancellationToken">Cancels the read.</param>
    /// <exception cref="ExportException">The source's last answer failed, or it answered another number of rows than its result
    /// has: a file that looks whole and is not is never written.</exception>
    /// <exception cref="OperationCanceledException">The read was cancelled.</exception>
    public static async ValueTask<ExportTable<TRow>> ReadAsync<TRow>(IGridSource<TRow> source, IReadOnlyList<GridColumn<TRow>> columns,
        IReadOnlyList<HeaderGroup>? headerGroups = null, Func<TRow, RowKind>? rowKind = null, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(source);
        // Columns the grid would refuse are refused before the rows are asked for.
        _ = Of([], columns, headerGroups, rowKind);
        await SettledAsync(source, cancellationToken);
        if (source.AnswerFailed)
            throw new ExportException(ExportRefusal.Source, "The source's last answer failed, so there is no result to write.");
        var window = source.Window;
        // A total left out says that the Window is the whole result (ADR-0001).
        var total = source.TotalCount ?? window.Count;
        if (source.WindowStart == 0 && window.Count == total)
            return Of(window, columns, headerGroups, rowKind);
        // One row past the last is asked for as well, so a result that grew meanwhile is not taken for whole.
        var rows = await source.GetRowsAsync(new RowRange(0, total + 1), cancellationToken);
        cancellationToken.ThrowIfCancellationRequested();
        if (rows.Count != total)
        {
            throw new ExportException(ExportRefusal.Source, string.Create(CultureInfo.InvariantCulture,
                $"The source answered {(rows.Count > total ? "more than" : string.Create(CultureInfo.InvariantCulture, $"{rows.Count} of"))} the {total} rows its result had when it was asked."));
        }
        return Of(rows, columns, headerGroups, rowKind);
    }

    // Waits until no answer is in flight; a question asked as the last answer landed is waited for as well.
    private static async Task SettledAsync<TRow>(IGridSource<TRow> source, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        while (source.IsLoading)
        {
            var settled = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            void Changed()
            {
                if (!source.IsLoading)
                    settled.TrySetResult();
            }
            source.StateChanged += Changed;
            try
            {
                // One that landed before the source was heard.
                Changed();
                await settled.Task.WaitAsync(cancellationToken);
            }
            finally
            {
                source.StateChanged -= Changed;
            }
        }
    }

    // The lines above the headers, the highest tier first: each group's label over those of its columns the file holds.
    private static ExportHeader[][] Tiers(IReadOnlyList<HeaderGroup> groups, List<string> names, List<string> written)
    {
        foreach (var group in groups)
        {
            var places = group.Columns.Select(name => names.IndexOf(name) is var at and >= 0 ? at
                : throw new ArgumentException($"Header Group '{group.Label}' names the member column '{name}', which no column carries (ADR-0032).", nameof(groups))).ToList();
            if (places.Max() - places.Min() + 1 != places.Count)
                throw new ArgumentException($"Header Group '{group.Label}' members are not adjacent in the current column order (ADR-0032).", nameof(groups));
        }
        var highest = groups.Count == 0 ? 0 : groups.Max(group => group.Tier);
        return [.. Enumerable.Range(0, highest).Select(fromTop => groups
            .Where(group => group.Tier == highest - fromTop && group.Label != "")
            .Select(group => (group.Label, At: group.Columns.Select(name => written.IndexOf(name)).Where(at => at >= 0).ToList()))
            .Where(group => group.At.Count > 0)
            .OrderBy(group => group.At.Min())
            .Select(group => new ExportHeader(group.Label, group.At.Min(), group.At.Count))
            .ToArray())];
    }
}
