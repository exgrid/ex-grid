using ExGrid.Data.Xlsx;
using ExPivot.Engine;

namespace ExPivot.Xlsx;

/// <summary>
/// Writes a Pivot Report to an <c>.xlsx</c> file as the cells it shows (ADR-0640): the report filters said above the
/// report, one row per header tier, each row's labels and values, the header rows and the label columns frozen. The
/// report is asked of a report source as one Window of the whole report, so the file is one Report Version; it is
/// planned whole (its styles and widths) and then written, or refused by name with nothing written.
/// <c>@ex-grid/pivot-xlsx</c>'s <c>writePivotReportXlsx</c> writes the same file, held by the shared cases.
/// </summary>
public static class PivotReportXlsxWriter
{
    /// <summary>
    /// Writes the report <paramref name="layout"/> makes of <paramref name="source"/>'s data to <paramref name="stream"/>.
    /// </summary>
    /// <remarks>
    /// The source is asked for one Window of the whole report, so the file is one Report Version: the source's data as it
    /// stands when written. The report filters come first, one row each, then the header's tiers, then the report's rows:
    /// labels as the text the report shows, values as numbers, Error Values as errors. The header rows and the label
    /// columns are frozen. A Value Field's number format is written as the Excel format code that shows the same, and one
    /// Excel has no code for is listed in the answer's <see cref="PivotXlsxResult.NotCarried"/>, its cells written in
    /// General.
    /// </remarks>
    /// <param name="source">The report source: <see cref="PivotReportSource.From"/> over a Pivot Source, or a server's.</param>
    /// <param name="layout">The Pivot Layout the report is made under.</param>
    /// <param name="stream">The stream the file is written to, left open.</param>
    /// <param name="options">The settings, the sheet's name and the cap on leaves.</param>
    /// <param name="cancellationToken">Cancels the write.</param>
    /// <exception cref="PivotXlsxException">The source refused, the report has more rows or columns than a worksheet, or a
    /// label is text a cell cannot hold; nothing was written.</exception>
    /// <exception cref="ArgumentException">The sheet's name is one Excel would not take; nothing was written.</exception>
    /// <exception cref="OperationCanceledException">The write was cancelled.</exception>
    public static async ValueTask<PivotXlsxResult> WriteAsync(PivotReportSource source, PivotLayout layout, Stream stream,
        PivotXlsxOptions? options = null, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(source);
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(stream);
        options ??= new PivotXlsxOptions();
        var (metadata, rows) = await ReportCells.AskAsync(source, layout, options.Settings, options.MaxLeaves, cancellationToken).ConfigureAwait(false);
        var cells = await ReportCells.PlanAsync(source, metadata, rows, [], cancellationToken).ConfigureAwait(false);
        var writer = XlsxWriter.Create(stream, new XlsxWriteOptions { Styles = cells.Styles.Styles() });
        await using (writer.ConfigureAwait(false))
        {
            var sheet = writer.AddSheet(options.SheetName, new XlsxFrozenPanes(cells.FirstRow, cells.LabelCount), cells.Columns);
            await cells.WriteAsync(sheet, cancellationToken).ConfigureAwait(false);
            // The parts written last are written here, before anything is handed to the stream.
            await writer.CompleteAsync(cancellationToken).ConfigureAwait(false);
        }
        return new PivotXlsxResult(metadata.SourceVersion, metadata.RowCount, cells.ColumnCount, cells.NotCarried);
    }
}
