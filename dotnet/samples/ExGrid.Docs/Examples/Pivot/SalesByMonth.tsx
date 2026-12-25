import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout, type PivotLayout } from '@ex-grid/pivot-engine';
import { ExPivot } from '@ex-grid/pivot-react';
import { salesFields, sampleSales } from './SalesData';

// Made once, outside the component: a new source is a refresh.
const source = new RecordPivotSource(sampleSales(), salesFields);

const firstLayout: PivotLayout = createPivotLayout({
    groups: [
        // A plain date by month, in the field's own place, and by year, a field of its own beside it.
        { kind: 'date', field: 'Date', unit: 'month' },
        { kind: 'date', field: 'Date', unit: 'year', name: 'Years (Date)' },
    ],
    rows: ['Date'],
    columns: ['Years (Date)'],
    values: [{ field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' }],
});

export default function SalesByMonth(): ReactElement {
    const [layout, setLayout] = useState(firstLayout);
    return <ExPivot source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={640} />;
}
