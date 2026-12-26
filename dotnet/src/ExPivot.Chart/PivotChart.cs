using System.Globalization;
using ExChart.Engine;
using ExPivot.Engine;

namespace ExPivot.Chart;

/// <summary>
/// The chart of a Pivot Report (ADR-0752): a <see cref="ChartDefinition"/> ExChart draws, made from the report itself, so
/// it shows the table's rows, in the table's order, under its filters and with its figures.
/// <c>@ex-grid/pivot-chart</c>'s <c>readPivotChart</c> makes the same chart, held by the shared cases.
/// </summary>
public sealed class PivotChart
{
    // The most rows a chart is read from: a worksheet's, as a report's file has it (ADR-0640).
    private const int MaxRows = 1_048_576;

    private readonly Func<string, double, PivotChartCell?> _cellOf;

    internal PivotChart(ChartDefinition definition, string title, PivotReportMetadata metadata, Func<string, double, PivotChartCell?> cellOf)
    {
        Definition = definition;
        Title = title;
        Metadata = metadata;
        _cellOf = cellOf;
    }

    /// <summary>The chart, for ExChart to draw.</summary>
    public ChartDefinition Definition { get; }

    /// <summary>The captions of the Value Fields drawn, <c>Sum of P&amp;L</c>: what the figures are, for the chart's title.</summary>
    public string Title { get; }

    /// <summary>The report it was made from: its layout as it was laid out, its Report Version and its Source Version.</summary>
    public PivotReportMetadata Metadata { get; }

    /// <summary>The cell a click on the chart stands for, by the click's series and position, or null for a series or a
    /// position the report did not give the chart.</summary>
    /// <param name="seriesId">The series clicked.</param>
    /// <param name="position">The position clicked.</param>
    public PivotChartCell? CellOf(string seriesId, double position) => _cellOf(seriesId, position);

    /// <summary>
    /// The chart of the report <paramref name="layout"/> makes of <paramref name="source"/>'s data.
    /// </summary>
    /// <remarks>
    /// The source is asked for one Window of the whole report, so the chart is one Report Version. A row with no row under
    /// it is a position and a column with no column under it a series, once for each Value Field; subtotals and grand totals
    /// are left out. An empty cell is no bar, an error value is not drawn and is counted in the chart's notes, and figures
    /// are written in their Value Field's number format.
    /// </remarks>
    /// <param name="source">The report source: <see cref="PivotReportSource.From"/> over a Pivot Source, or a server's.</param>
    /// <param name="layout">The Pivot Layout the report is made under.</param>
    /// <param name="options">How it is drawn, and the report's settings.</param>
    /// <param name="cancellationToken">Cancels the reading.</param>
    /// <exception cref="PivotChartException">The source refused, or the report has more than 1,048,576 rows.</exception>
    /// <exception cref="OperationCanceledException">The reading was cancelled.</exception>
    public static ValueTask<PivotChart> ReadAsync(PivotReportSource source, PivotLayout layout, PivotChartOptions? options = null,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(source);
        ArgumentNullException.ThrowIfNull(layout);
        return AskAsync(source, layout, options ?? new PivotChartOptions(), refreshData: false, cancellationToken);
    }

    // The reading both ways to a chart make; refreshData asks a source that cannot name its changes again.
    internal static async ValueTask<PivotChart> AskAsync(PivotReportSource source, PivotLayout layout, PivotChartOptions options, bool refreshData,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var settings = options.Settings ?? PivotReportSettings.From(new PivotOptions());
        var asked = new PivotReportRequest("chart", layout, settings, new PivotReportWindow(0, MaxRows)) { MarkChanges = false, RefreshData = refreshData };
        if (options.MaxLeaves is { } maxLeaves)
            asked = asked with { MaxLeaves = maxLeaves };
        var update = await source.WindowAsync(asked, cancellationToken).ConfigureAwait(false);
        cancellationToken.ThrowIfCancellationRequested();
        if (update.Refusal is { } refusal)
            throw new PivotChartException(PivotChartRefusal.Source, refusal.Message, refusal);
        var metadata = update.Metadata ?? throw new InvalidOperationException("Internal: a Window not refused has its metadata.");
        var rows = update.Rows ?? throw new InvalidOperationException("Internal: a Window asked with no baseline has its rows.");
        if (metadata.RowCount > rows.Count)
        {
            throw new PivotChartException(PivotChartRefusal.TooManyRows, string.Create(CultureInfo.InvariantCulture,
                $"The report has {metadata.RowCount} rows, more than the {MaxRows} a chart is read from."));
        }
        return new PivotChartMaking(metadata, rows, metadata.Layout.FieldsOf(source.Fields), options).Make();
    }
}
