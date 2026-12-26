import { useState, type ReactElement } from 'react';
import { Button, Stack, Typography } from '@mui/material';
import { SnapshotError } from '@ex-grid/data';
import { readXlsxSnapshot, type XlsxSchema } from '@ex-grid/data-xlsx';
import { createPivotLayout, SnapshotPivotSource } from '@ex-grid/pivot-engine';
import { MuiPivot } from '@ex-grid/pivot-mui';
import { writeSalesXlsx } from './SalesXlsx';

// The workbook this application knows, declared: nothing is guessed. A column the Schema does not declare is skipped; a
// declared one missing from the table is refused by name.
const workbook: XlsxSchema = {
    table: 'Sales', // the Excel Table's name, on whichever sheet it stands
    recordKey: 'Order',
    columns: [
        { name: 'Order', kind: 'integer' },
        { name: 'Region', kind: 'text' },
        { name: 'Country', kind: 'text' },
        { name: 'Category', kind: 'text' },
        { name: 'Channel', kind: 'text' },
        { name: 'Date', kind: 'date', header: 'Order date' },
        { name: 'Units', kind: 'integer' },
        { name: 'Revenue', kind: 'decimal' },
    ],
};

const firstLayout = createPivotLayout({
    rows: ['Region', 'Country'],
    columns: ['Channel'],
    values: [{ field: 'Revenue', aggregation: 'sum', numberFormat: '#,##0' }],
});

// Under a ThemeProvider whose theme was made with createTheme({ cssVariables: true }), with @ex-grid/mui/styles.css
// and @ex-grid/pivot-mui/styles.css loaded: the pivot in MUI's Paper, its Field List, toolbar, menus and panels MUI's
// components, its colours the theme's.
export default function FromXlsxMui(): ReactElement {
    const [source, setSource] = useState<SnapshotPivotSource>();
    const [layout, setLayout] = useState(firstLayout);
    const [reading, setReading] = useState(false);
    const [status, setStatus] = useState('');

    const read = async (malformed: boolean): Promise<void> => {
        setReading(true);
        setStatus('Reading…');
        // Paint the status and the disabled buttons before the file is made.
        await new Promise(resolve => { setTimeout(resolve, 0); });
        try {
            // A file the user brings is an <input type="file">'s File, which reads the same way.
            const snapshot = await readXlsxSnapshot(workbook, await writeSalesXlsx(5_000, malformed));
            // One field per column, captioned and typed by it.
            setSource(new SnapshotPivotSource(snapshot));
            setStatus(`${snapshot.rowCount.toLocaleString('en-US')} rows read.`);
        } catch (refused) {
            if (!(refused instanceof SnapshotError)) throw refused;
            // The whole file is refused, naming the row, the column and the cell: a report over the rows that could be
            // read would be quietly short.
            setSource(undefined);
            setStatus(refused.message);
        } finally {
            setReading(false);
        }
    };

    return (
        <>
            <Stack direction="row" spacing={1} sx={{ mb: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
                <Button size="small" variant="outlined" disabled={reading} onClick={() => { void read(false); }}>Read 5,000 sales from an .xlsx</Button>
                <Button size="small" variant="outlined" disabled={reading} onClick={() => { void read(true); }}>Read a file with a bad row</Button>
                <Typography variant="body2">{status}</Typography>
            </Stack>
            {source !== undefined && (
                <MuiPivot source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={320} />
            )}
        </>
    );
}
