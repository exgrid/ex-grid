import type { ReactElement } from 'react';
import { Paper, Text } from '@mantine/core';
import { mantineChartChrome } from '@ex-grid/chart-mantine';
import { ExChart } from '@ex-grid/chart-react';
import { LocalPivotReportSource, RecordPivotSource, createPivotLayout, type PivotReportSource } from '@ex-grid/pivot-engine';
import type { PivotChartOptions } from '@ex-grid/pivot-chart';
import { salesFields, sampleSales } from './SalesData';
import { usePivotChart } from './usePivotChart';

const source = new RecordPivotSource(sampleSales(), salesFields);
const chartReports = (): PivotReportSource => new LocalPivotReportSource(source);

// The days of 2026: what the filter hides is said under the chart.
const layout = createPivotLayout({
    filters: [{ field: 'Year', hiddenItems: [{ kind: 'number', value: '2025' }] }],
    rows: ['Date'],
    values: [
        { field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' },
        { field: 'Revenue', aggregation: 'average', numberFormat: '#,##0' },
    ],
});

// Each day at its own date rather than side by side as names, and the averages as a line: an average is no amount to be
// measured from zero. The function is asked by the Value Field, so it holds wherever the user moves it.
const options: PivotChartOptions = {
    across: 'values',
    valueField: ({ aggregation }) => aggregation === 'average' ? { kind: 'level', fromZero: false } : undefined,
};

// Under a MantineProvider, with @mantine/core/styles.css and @ex-grid/chart-mantine/styles.css loaded.
export default function ReportChartInTimeMantine(): ReactElement {
    const { chart, failed } = usePivotChart(chartReports, layout, options);
    return (
        <Paper className="mantine-ex-chart" withBorder p="xs">
            {chart !== undefined && <ExChart definition={chart.definition} title={chart.title} width={720} height={360} chrome={mantineChartChrome} />}
            {failed !== undefined && <Text size="sm" role="status">{failed}</Text>}
        </Paper>
    );
}
