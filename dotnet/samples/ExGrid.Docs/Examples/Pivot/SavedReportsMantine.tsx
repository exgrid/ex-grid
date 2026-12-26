import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout } from '@ex-grid/pivot-engine';
import type { PivotSavedReport } from '@ex-grid/pivot';
import { MantinePivot } from '@ex-grid/pivot-mantine';
import { salesFields, sampleSales } from './SalesData';

// Made once, outside the component: a new source is a refresh.
const source = new RecordPivotSource(sampleSales(), salesFields);

const byRegion = createPivotLayout({
    rows: ['Region', 'Country'],
    columns: ['Quarter'],
    values: [{ field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' }],
});

const firstReports: readonly PivotSavedReport[] = [
    { name: 'Revenue by region', layout: byRegion },
    {
        name: 'Units by category and year', layout: createPivotLayout({
            rows: ['Category'], columns: ['Year'], values: [{ field: 'Units', aggregation: 'sum', numberFormat: '#,##0' }],
        }),
    },
    {
        name: 'Top 5 countries', layout: createPivotLayout({
            rows: [{ field: 'Country', valueFilter: { value: 0, comparison: 'top', operand: 5, basis: 'items' } }],
            values: [{ field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' }],
        }),
    },
];

// In place of the one of that name, or at the end. writePivotLayoutJson(report.layout) is the text to store beside the name.
function withReport(reports: readonly PivotSavedReport[], report: PivotSavedReport): readonly PivotSavedReport[] {
    return reports.some(each => each.name === report.name)
        ? reports.map(each => (each.name === report.name ? report : each))
        : [...reports, report];
}

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/pivot-mantine/styles.css loaded: Reports, its menu and its panel are Mantine's components.
export default function SavedReportsMantine(): ReactElement {
    const [layout, setLayout] = useState(byRegion);
    // The list is your application's: here in memory, in yours from a server or the user's settings.
    const [reports, setReports] = useState(firstReports);
    return (
        <MantinePivot withBorder source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={560}
            savedReports={reports}
            onSaveReport={report => { setReports(held => withReport(held, report)); }}
            onDeleteReport={({ name }) => { setReports(held => held.filter(each => each.name !== name)); }} />
    );
}
