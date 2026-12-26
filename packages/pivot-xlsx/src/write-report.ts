// A Pivot Report written to .xlsx as the cells it shows (ADR-0640), as ExPivot.Xlsx's PivotReportXlsxWriter writes it,
// cell for cell: the report filters said above the report, one row per header tier, each row's labels and values, the
// header rows and the label columns frozen. The report is asked of a report source as one Window of the whole report,
// so the file is one Report Version; it is planned whole (its styles and widths) and then written, or refused by name
// with nothing written.

import { createXlsxWriter } from '@ex-grid/data-xlsx';
import type { PivotLayout, PivotReportSource } from '@ex-grid/pivot-engine';
import { askReport, planReport } from './report-cells';
import type { PivotXlsxOptions, PivotXlsxResult } from './write-contract';

/**
 * Writes the report a layout makes of a report source's data to an `.xlsx` file, as the cells it shows (ADR-0640).
 *
 * The source is asked for one Window of the whole report, so the file is one Report Version: the source's data as it
 * stands when written. The report filters come first, one row each, then the header's tiers, then the report's rows:
 * labels as the text the report shows, values as numbers, Error Values as errors. The header rows and the label columns
 * are frozen. A Value Field's number format is written as the Excel format code that shows the same, and one Excel has
 * no code for is listed in the answer's `notCarried`, its cells written in General.
 *
 * Refuses with a {@link PivotXlsxError}, and writes nothing, when the source refuses, when the report has more rows or
 * columns than a worksheet, or when a label is text a cell cannot hold. Rejects with the signal's reason once it is
 * aborted, and with a `TypeError` for a sheet name Excel would not take.
 */
export async function writePivotReportXlsx(source: PivotReportSource, layout: PivotLayout, options: PivotXlsxOptions = {}): Promise<PivotXlsxResult> {
    const { sheetName = 'Pivot Report', signal } = options;
    const report = await askReport(source, layout, options);
    const { metadata } = report;
    const plan = await planReport(source, report, [], signal);
    const writer = createXlsxWriter({ styles: plan.styles.styles() });
    try {
        await plan.write(writer.addSheet(sheetName, plan.columns, 'visible', { rows: plan.firstRow, columns: plan.labelCount }));
        const file = await writer.complete();
        return Object.freeze({
            file, sourceVersion: metadata.sourceVersion, rowCount: metadata.rowCount, columnCount: plan.columnCount,
            notCarried: Object.freeze(plan.notCarried),
        });
    } catch (error) {
        await writer.abandon();
        throw error;
    }
}
