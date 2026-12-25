import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout } from '@ex-grid/pivot-engine';
import type { PivotFieldFolder } from '@ex-grid/pivot';
import { MantinePivot } from '@ex-grid/pivot-mantine';
import { greeks, months, positionFields, results, samplePositions, tenors } from './PositionsData';

// Made once, outside the component: a new source is a refresh.
const source = new RecordPivotSource(samplePositions(), positionFields);

// 113 fields: the figures in folders, a folder in "Risk" for each greek and in "P&L" for each result. Desk, Trader and the
// other fields no folder names stand after the folders.
const fieldFolders: readonly PivotFieldFolder[] = [
    { name: 'Risk', open: true, folders: greeks.map(greek => ({ name: greek, fields: tenors.map(tenor => `${greek} ${tenor}`) })) },
    { name: 'P&L', folders: results.map(result => ({ name: result, fields: months.map(month => `${result} ${month}`) })) },
];

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/pivot-mantine/styles.css loaded: the Field List is Mantine's components.
export default function FieldFoldersMantine(): ReactElement {
    const [layout, setLayout] = useState(() => createPivotLayout({
        rows: ['Desk', 'Trader'],
        values: ['Vega 1Y', 'Vega 5Y', 'Realized Dec'].map(field => ({ field, numberFormat: '#,##0' })),
    }));
    return (
        <MantinePivot withBorder source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={640}
            fieldFolders={fieldFolders} />
    );
}
