import { useState, type ReactElement } from 'react';
import { createPivotLayout, textItemKey } from '@ex-grid/pivot-engine';
import { MuiPivot } from '@ex-grid/pivot-mui';
import { salesInPage } from './SqlSalesInPage';

const firstLayout = createPivotLayout({
    rows: ['Region'],
    columns: ['Year'],
    filters: [{ field: 'Channel', hiddenItems: [textItemKey('Direct')] }],
    values: [{ field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' }],
});

// Under a ThemeProvider whose theme was made with createTheme({ cssVariables: true }), with @ex-grid/mui/styles.css
// and @ex-grid/pivot-mui/styles.css loaded: the pivot in MUI's Paper, its Field List, toolbar, menus and panels MUI's
// components, its colours the theme's.
export default function SqlSourceMui(): ReactElement {
    // Over a database this is a SqlPivotSource on the server; here the page answers, and shows what would be sent.
    const [statement, setStatement] = useState('');
    const [source] = useState(() => salesInPage(setStatement));
    const [layout, setLayout] = useState(firstLayout);
    return (
        <>
            <MuiPivot source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={340} />
            <pre style={{ margin: '8px 0 0', height: 260, overflow: 'auto', fontSize: 12 }}>{statement}</pre>
        </>
    );
}
