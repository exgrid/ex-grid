import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout } from '@ex-grid/pivot-engine';
import { ExPivot } from '@ex-grid/pivot-react';
import { salesFields, sampleSales } from './SalesData';

// Made once, outside the component: a new source is a refresh.
const source = new RecordPivotSource(sampleSales(), salesFields);

export default function CalculatedFields(): ReactElement {
    // Each field in a formula is its sum over the cell's own records, so a total's margin is the whole profit over the whole revenue.
    const [layout, setLayout] = useState(() => createPivotLayout({
        rows: ['Region', 'Category'],
        values: [
            { field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' },
            { field: 'Margin', aggregation: 'sum', numberFormat: '0.0%' },
        ],
        calculatedFields: [{ name: 'Margin', formula: '=(Revenue-Cost)/Revenue' }],
    }));
    return <ExPivot source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={640} />;
}
