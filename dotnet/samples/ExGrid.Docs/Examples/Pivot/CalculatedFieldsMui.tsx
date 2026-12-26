import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout } from '@ex-grid/pivot-engine';
import { MuiPivot } from '@ex-grid/pivot-mui';
import { salesFields, sampleSales } from './SalesData';

// Made once, outside the component: a new source is a refresh.
const source = new RecordPivotSource(sampleSales(), salesFields);

// Under a ThemeProvider whose theme was made with createTheme({ cssVariables: true }), with @ex-grid/mui/styles.css
// and @ex-grid/pivot-mui/styles.css loaded: Calculated Field… is MUI's components.
export default function CalculatedFieldsMui(): ReactElement {
    // Each field in a formula is its sum over the cell's own records, so a total's margin is the whole profit over the whole revenue.
    const [layout, setLayout] = useState(() => createPivotLayout({
        rows: ['Region', 'Category'],
        values: [
            { field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' },
            { field: 'Margin', aggregation: 'sum', numberFormat: '0.0%' },
        ],
        calculatedFields: [{ name: 'Margin', formula: '=(Revenue-Cost)/Revenue' }],
    }));
    return <MuiPivot source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={640} />;
}
