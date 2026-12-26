import { useMemo, useState, type ReactElement } from 'react';
import { FormControlLabel, Paper, Stack, Switch, Typography } from '@mui/material';
import { muiChartChrome } from '@ex-grid/chart-mui';
import { ExChart } from '@ex-grid/chart-react';
import { LocalPivotReportSource, RecordPivotSource, createPivotLayout, setCollapsed, type PivotLayout, type PivotReportSource } from '@ex-grid/pivot-engine';
import { MuiPivot } from '@ex-grid/pivot-mui';
import { salesFields, sampleSales } from './SalesData';
import { usePivotChart } from './usePivotChart';

// Made once, outside the component: a new source is a refresh. The chart reads the same data through a report source
// of its own.
const source = new RecordPivotSource(sampleSales(), salesFields);
const chartReports = (): PivotReportSource => new LocalPivotReportSource(source);

const firstLayout: PivotLayout = createPivotLayout({
    filters: ['Channel'],
    rows: [{ field: 'Region', collapsed: true }, 'Country'],
    columns: ['Year'],
    values: [{ field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' }],
});

// Under a ThemeProvider whose theme was made with createTheme({ cssVariables: true }), with @ex-grid/mui/styles.css,
// @ex-grid/pivot-mui/styles.css and @ex-grid/chart-mui/styles.css loaded.
export default function ReportChartMui(): ReactElement {
    // Held here, so the pivot and the chart have one layout: whatever the user changes in the table, the chart shows.
    const [layout, setLayout] = useState(firstLayout);
    const [stack, setStack] = useState(false);
    const [down, setDown] = useState(false);
    const options = useMemo(() => ({ stack, down }), [stack, down]);
    const { chart, failed } = usePivotChart(chartReports, layout, options);

    // The bar leads to the row it was read from: a closed Region opens in the table and in the chart, a Country's bar
    // closes its Region again.
    const open = (click: { readonly seriesId: string; readonly position: number }): void => {
        const path = chart?.cellOf(click)?.row.rowPath ?? [];
        const [outermost] = path;
        if (outermost !== undefined) setLayout(setCollapsed(layout, outermost.field, outermost.item, path.length > 1));
    };

    return (
        <>
            <Stack direction="row" spacing={1} sx={{ mb: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
                <FormControlLabel label="On top of one another" control={<Switch size="small" checked={stack} onChange={(_, on) => { setStack(on); }} />} />
                <FormControlLabel label="Lying across" control={<Switch size="small" checked={down} onChange={(_, on) => { setDown(on); }} />} />
                <Typography variant="body2" role="status">{failed}</Typography>
            </Stack>
            {chart !== undefined && (
                <Paper className="mui-ex-chart" variant="outlined" sx={{ p: 1, mb: 1.5 }}>
                    <ExChart definition={chart.definition} title={chart.title} width={720} height={360} onPointClick={open} chrome={muiChartChrome} />
                </Paper>
            )}
            <MuiPivot source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={320} />
        </>
    );
}
