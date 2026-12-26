import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout, type PivotLayout } from '@ex-grid/pivot-engine';
import { ExPivot } from '@ex-grid/pivot-react';
import { salesFields, sampleSales } from './SalesData';

// Made once, outside the component: a new source is a refresh.
const source = new RecordPivotSource(sampleSales(), salesFields);

const firstLayout: PivotLayout = createPivotLayout({
    // Ranges of 2,000 from 0 to 10,000; what lies above is one Item, >10000.
    groups: [{ kind: 'range', field: 'Revenue', width: 2_000, start: 0, end: 10_000 }],
    rows: ['Revenue'],
    values: [
        { field: 'Revenue', aggregation: 'count', caption: 'Orders' },
        { field: 'Revenue', aggregation: 'sum', caption: 'Total revenue', numberFormat: '#,##0' },
    ],
});

export default function OrderSizes(): ReactElement {
    const [layout, setLayout] = useState(firstLayout);
    return <ExPivot source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={640} />;
}
