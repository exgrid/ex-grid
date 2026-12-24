// A Pivot Chart read once from a report source (ADR-0752 section 2), as ExPivot.Chart's PivotChart.ReadAsync reads it.

import type { PivotLayout, PivotReportSource } from '@ex-grid/pivot-engine';
import { PivotChartError, type PivotChart, type PivotChartReadOptions } from './chart-contract';
import { chartOfReport } from './make-chart';

/** The most rows a chart is read from: a worksheet's, as a report's file has it (ADR-0640). */
const maxRows = 1_048_576;

/** The reading both functions of the package make; `refreshData` asks a source that cannot name its changes again. */
export async function askChart(source: PivotReportSource, layout: PivotLayout, options: PivotChartReadOptions, refreshData: boolean): Promise<PivotChart> {
    const { settings = {}, maxLeaves, signal } = options;
    signal?.throwIfAborted();
    const update = await source.window({
        requestId: 'chart', layout, settings, window: { start: 0, count: maxRows }, markChanges: false, refreshData,
        ...(maxLeaves === undefined ? {} : { maxLeaves }),
    }, signal);
    signal?.throwIfAborted();
    if (update.refusal !== undefined) throw new PivotChartError('source', update.refusal.message, update.refusal);
    if (update.metadata.rowCount > update.rows.length) {
        throw new PivotChartError('tooManyRows',
            `The report has ${String(update.metadata.rowCount)} rows, more than the ${String(maxRows)} a chart is read from.`);
    }
    return chartOfReport(update.metadata, update.rows, source.fields, options);
}

/**
 * The chart of the report a layout makes of a report source's data (ADR-0752), for `@ex-grid/chart` to draw.
 *
 * The source is asked for one Window of the whole report, so the chart is one Report Version. A row with no row under it
 * is a position and a column with no column under it a series, once for each Value Field; subtotals and grand totals are
 * left out. An empty cell is no bar, an error value is not drawn and is counted in the chart's notes, and figures are
 * written in their Value Field's number format.
 *
 * Refuses with a {@link PivotChartError} when the source refuses or the report has more than 1,048,576 rows, and rejects
 * with the signal's reason once it is aborted.
 */
export async function readPivotChart(source: PivotReportSource, layout: PivotLayout, options: PivotChartReadOptions = {}): Promise<PivotChart> {
    return askChart(source, layout, options, false);
}
