import { useState, type ReactElement } from 'react';
import { createPivotLayout, textItemKey } from '@ex-grid/pivot-engine';
import { ExPivot } from '@ex-grid/pivot-react';
import { salesInPage } from './SqlSalesInPage';

const firstLayout = createPivotLayout({
    rows: ['Region'],
    columns: ['Year'],
    filters: [{ field: 'Channel', hiddenItems: [textItemKey('Direct')] }],
    values: [{ field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' }],
});

export default function SqlSource(): ReactElement {
    // Over a database this is a SqlPivotSource on the server; here the page answers, and shows what would be sent.
    const [statement, setStatement] = useState('');
    const [source] = useState(() => salesInPage(setStatement));
    const [layout, setLayout] = useState(firstLayout);
    return (
        <>
            <ExPivot source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={340} />
            <pre style={{ margin: '8px 0 0', height: 260, overflow: 'auto', fontSize: 12 }}>{statement}</pre>
        </>
    );
}
