import { useMemo, useState, type ReactElement } from 'react';
import { ExChart } from '@ex-grid/chart-react';
import { LocalPivotReportSource, RecordPivotSource, createPivotLayout, setCollapsed, type PivotLayout, type PivotReportSource } from '@ex-grid/pivot-engine';
import { ExPivot } from '@ex-grid/pivot-react';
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

export default function ReportChart(): ReactElement {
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
            <div style={{ display: 'flex', gap: 16, marginBottom: 12, flexWrap: 'wrap' }}>
                <label><input type="checkbox" checked={stack} onChange={({ target }) => { setStack(target.checked); }} /> On top of one another</label>
                <label><input type="checkbox" checked={down} onChange={({ target }) => { setDown(target.checked); }} /> Lying across</label>
                <span role="status">{failed}</span>
            </div>
            {chart !== undefined && <ExChart definition={chart.definition} title={chart.title} width={720} height={360} onPointClick={open} />}
            <ExPivot source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={320} />
        </>
    );
}
