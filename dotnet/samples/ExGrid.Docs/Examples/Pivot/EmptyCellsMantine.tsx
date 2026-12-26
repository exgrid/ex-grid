import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout, numberItemKey, type PivotLayout } from '@ex-grid/pivot-engine';
import { MantinePivot } from '@ex-grid/pivot-mantine';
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

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/pivot-mantine/styles.css loaded: the pivot in Mantine's Paper, its Field List, toolbar, menus and panels
// Mantine's components, its colours the theme's.
export default function EmptyCellsMantine(): ReactElement {
    const [layout, setLayout] = useState(firstLayout);
    return <MantinePivot withBorder source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={560} />;
}
