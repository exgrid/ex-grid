import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout, type PivotLayout } from '@ex-grid/pivot-engine';
import { MuiPivot } from '@ex-grid/pivot-mui';
import { salesFields, sampleSales } from './SalesData';

// Made once, outside the component: a new source is a refresh.
const source = new RecordPivotSource(sampleSales(), salesFields);

// The days that had a sale, each counted once however many sales it had, and the middle sale beside the average one.
const firstLayout: PivotLayout = createPivotLayout({
    rows: ['Region'],
    values: [
        { field: 'Date', aggregation: 'count', caption: 'Order lines', numberFormat: '#,##0' },
        { field: 'Date', aggregation: 'distinctCount', caption: 'Days with a sale', numberFormat: '#,##0' },
        { field: 'Revenue', aggregation: 'average', numberFormat: '#,##0.00' },
        { field: 'Revenue', aggregation: 'median', numberFormat: '#,##0.00' },
    ],
});

// Under a ThemeProvider whose theme was made with createTheme({ cssVariables: true }), with @ex-grid/mui/styles.css
// and @ex-grid/pivot-mui/styles.css loaded: the pivot in MUI's Paper, its Field List, toolbar, menus and panels MUI's
// components, its colours the theme's.
export default function DistinctAndMedianMui(): ReactElement {
    const [layout, setLayout] = useState(firstLayout);
    const [showFieldList, setShowFieldList] = useState(false);
    return <MuiPivot source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }}
        showFieldList={showFieldList} onShowFieldListChanged={({ shown }) => { setShowFieldList(shown); }} viewportHeight={260} />;
}
