import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout, type PivotLayout } from '@ex-grid/pivot-engine';
import { MantinePivot } from '@ex-grid/pivot-mantine';
import { salesFields, sampleSales } from './SalesData';

// Made once, outside the component: a new source is a refresh.
const source = new RecordPivotSource(sampleSales(), salesFields);

// The same revenue five times: as it is, against the month before, added up through the year, and ranked in it.
const firstLayout: PivotLayout = createPivotLayout({
    rows: ['Year', 'Month'],
    values: [
        { field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' },
        { field: 'Revenue', caption: 'Change', showValuesAs: 'differenceFrom', baseField: 'Month', baseItem: 'previous', numberFormat: '#,##0' },
        { field: 'Revenue', caption: 'Change %', showValuesAs: 'percentDifferenceFrom', baseField: 'Month', baseItem: 'previous', numberFormat: '0.0%' },
        { field: 'Revenue', caption: 'Year to date', showValuesAs: 'runningTotalIn', baseField: 'Month', numberFormat: '#,##0' },
        { field: 'Revenue', caption: 'Rank', showValuesAs: 'rankLargestToSmallest', baseField: 'Month' },
    ],
});

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/pivot-mantine/styles.css loaded: the pivot in Mantine's Paper, its Field List, toolbar, menus and panels
// Mantine's components, its colours the theme's.
export default function MonthByMonthMantine(): ReactElement {
    const [layout, setLayout] = useState(firstLayout);
    return <MantinePivot withBorder source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={640} />;
}
