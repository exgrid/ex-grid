import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout, type PivotLayout } from '@ex-grid/pivot-engine';
import { MantinePivot } from '@ex-grid/pivot-mantine';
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

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/pivot-mantine/styles.css loaded: the pivot in Mantine's Paper, its Field List, toolbar, menus and panels
// Mantine's components, its colours the theme's.
export default function OrderSizesMantine(): ReactElement {
    const [layout, setLayout] = useState(firstLayout);
    return <MantinePivot withBorder source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={640} />;
}
