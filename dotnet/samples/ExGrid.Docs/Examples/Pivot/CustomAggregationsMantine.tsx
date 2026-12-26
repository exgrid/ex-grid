import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout, type PivotCustomAggregation } from '@ex-grid/pivot-engine';
import type { PivotOfferedAggregation } from '@ex-grid/pivot';
import { MantinePivot } from '@ex-grid/pivot-mantine';
import { salesFields, sampleSales } from './SalesData';

// Made once, outside the component: a new source is a refresh.
const source = new RecordPivotSource(sampleSales(), salesFields);

// Total revenue over total units: right at every total, where an average of prices would count a small order as a large one.
const averagePrice: PivotCustomAggregation = { name: 'Average price', expression: { divide: [{ sum: 'Revenue' }, { sum: 'Units' }] } };

// What Value Field Settings… offers after Excel's own. A name alone, 'max', is of the Value Field's own field.
const customAggregations: readonly PivotOfferedAggregation[] = [
    { ...averagePrice, fields: ['Revenue'], numberFormat: '#,##0.00' },
    { name: 'Margin', expression: { divide: [{ subtract: [{ sum: 'Revenue' }, { sum: 'Cost' }] }, { sum: 'Revenue' }] }, fields: ['Revenue'], numberFormat: '0.0%' },
    { name: 'Range', expression: { subtract: ['max', 'min'] } },
];

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/pivot-mantine/styles.css loaded: Value Field Settings… is Mantine's components.
export default function CustomAggregationsMantine(): ReactElement {
    const [layout, setLayout] = useState(() => createPivotLayout({
        rows: ['Region', 'Category'],
        values: [
            { field: 'Units', aggregation: 'sum', numberFormat: '#,##0' },
            { field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' },
            { field: 'Revenue', customAggregation: averagePrice, numberFormat: '#,##0.00' },
        ],
    }));
    return (
        <MantinePivot withBorder source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={640}
            customAggregations={customAggregations} />
    );
}
