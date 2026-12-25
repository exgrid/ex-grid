import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout, type PivotLayout } from '@ex-grid/pivot-engine';
import { ExPivot } from '@ex-grid/pivot-react';
import { salesFields, sampleSales } from './SalesData';

// Made once, outside the component: a new source is a refresh.
const source = new RecordPivotSource(sampleSales(), salesFields);

const firstLayout: PivotLayout = createPivotLayout({
    // Pressed, a button is an Item the report shows. Direct sales are left out to start with.
    filters: [
        { field: 'Region', slicer: 'buttons' },
        { field: 'Channel', slicer: 'buttons', hiddenItems: [{ kind: 'text', value: 'Direct' }] },
    ],
    rows: ['Category', 'Product'],
    columns: [{ field: 'Year', slicer: 'buttons' }],
    values: [{ field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' }],
});

export default function Slicers(): ReactElement {
    const [layout, setLayout] = useState(firstLayout);
    return <ExPivot source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={400} />;
}
