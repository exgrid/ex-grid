import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout, type PivotLayout } from '@ex-grid/pivot-engine';
import { ExPivot } from '@ex-grid/pivot-react';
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

export default function MonthByMonth(): ReactElement {
    const [layout, setLayout] = useState(firstLayout);
    return <ExPivot source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={640} />;
}
