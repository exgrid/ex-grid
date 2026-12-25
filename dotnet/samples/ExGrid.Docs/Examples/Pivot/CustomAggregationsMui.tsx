import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout, type PivotCustomAggregation } from '@ex-grid/pivot-engine';
import type { PivotOfferedAggregation } from '@ex-grid/pivot';
import { MuiPivot } from '@ex-grid/pivot-mui';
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

// Under a ThemeProvider whose theme was made with createTheme({ cssVariables: true }), with @ex-grid/mui/styles.css
// and @ex-grid/pivot-mui/styles.css loaded: Value Field Settings… is MUI's components.
export default function CustomAggregationsMui(): ReactElement {
    const [layout, setLayout] = useState(() => createPivotLayout({
        rows: ['Region', 'Category'],
        values: [
            { field: 'Units', aggregation: 'sum', numberFormat: '#,##0' },
            { field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' },
            { field: 'Revenue', customAggregation: averagePrice, numberFormat: '#,##0.00' },
        ],
    }));
    return (
        <MuiPivot source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={640}
            customAggregations={customAggregations} />
    );
}
