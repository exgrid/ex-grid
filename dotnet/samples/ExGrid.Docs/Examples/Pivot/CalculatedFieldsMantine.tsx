import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout } from '@ex-grid/pivot-engine';
import { MantinePivot } from '@ex-grid/pivot-mantine';
import { salesFields, sampleSales } from './SalesData';

// Made once, outside the component: a new source is a refresh.
const source = new RecordPivotSource(sampleSales(), salesFields);

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/pivot-mantine/styles.css loaded: Calculated Field… is Mantine's components.
export default function CalculatedFieldsMantine(): ReactElement {
    // Each field in a formula is its sum over the cell's own records, so a total's margin is the whole profit over the whole revenue.
    const [layout, setLayout] = useState(() => createPivotLayout({
        rows: ['Region', 'Category'],
        values: [
            { field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' },
            { field: 'Margin', aggregation: 'sum', numberFormat: '0.0%' },
        ],
        calculatedFields: [{ name: 'Margin', formula: '=(Revenue-Cost)/Revenue' }],
    }));
    return <MantinePivot withBorder source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={640} />;
}
