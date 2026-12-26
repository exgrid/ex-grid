import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout, numberItemKey, type PivotLayout } from '@ex-grid/pivot-engine';
import { ExPivot } from '@ex-grid/pivot-react';
import { salesFields, sampleSales } from './SalesData';

// Made once, outside the component: a new source is a refresh.
const source = new RecordPivotSource(sampleSales(), salesFields);

const firstLayout: PivotLayout = createPivotLayout({
    // All twelve months of 2026, though the data ends in September, and a dash where there is no sale.
    emptyCells: '-',
    filters: [{ field: 'Year', hiddenItems: [numberItemKey(2025)] }],
    rows: [{ field: 'Month', showItemsWithNoData: true }],
    columns: ['Region'],
    values: [{ field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' }],
});

export default function EmptyCells(): ReactElement {
    const [layout, setLayout] = useState(firstLayout);
    return <ExPivot source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={560} />;
}
