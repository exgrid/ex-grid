import { useState, type ReactElement } from 'react';
import { RecordPivotSource, createPivotLayout } from '@ex-grid/pivot-engine';
import type { PivotFieldFolder } from '@ex-grid/pivot';
import { ExPivot } from '@ex-grid/pivot-react';
import { greeks, months, positionFields, results, samplePositions, tenors } from './PositionsData';

// Made once, outside the component: a new source is a refresh.
const source = new RecordPivotSource(samplePositions(), positionFields);

// 113 fields: the figures in folders, a folder in "Risk" for each greek and in "P&L" for each result. Desk, Trader and the
// other fields no folder names stand after the folders.
const fieldFolders: readonly PivotFieldFolder[] = [
    { name: 'Risk', open: true, folders: greeks.map(greek => ({ name: greek, fields: tenors.map(tenor => `${greek} ${tenor}`) })) },
    { name: 'P&L', folders: results.map(result => ({ name: result, fields: months.map(month => `${result} ${month}`) })) },
];

export default function FieldFolders(): ReactElement {
    const [layout, setLayout] = useState(() => createPivotLayout({
        rows: ['Desk', 'Trader'],
        values: ['Vega 1Y', 'Vega 5Y', 'Realized Dec'].map(field => ({ field, numberFormat: '#,##0' })),
    }));
    return (
        <ExPivot source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={640}
            fieldFolders={fieldFolders} />
    );
}
