import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout, type PivotLayout } from '@ex-grid/pivot-engine';
import { ExPivot } from '@ex-grid/pivot-react';
import { salesFields, sampleSales } from './SalesData';

// Made once, outside the component: a new source is a refresh.
const source = new RecordPivotSource(sampleSales(), salesFields);

const firstLayout: PivotLayout = createPivotLayout({
    // Last month, and the five best days of it: two filters on one field.
    multipleFilters: true,
    rows: [{
        field: 'Date',
        dateFilter: { comparison: 'lastMonth' },
        valueFilter: { value: 0, comparison: 'top', operand: 5, basis: 'items' },
    }],
    values: [{ field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' }],
});

export default function DateFilters(): ReactElement {
    const [layout, setLayout] = useState(firstLayout);
    return <ExPivot source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} today="2026-09-15" viewportHeight={560} />;
}
