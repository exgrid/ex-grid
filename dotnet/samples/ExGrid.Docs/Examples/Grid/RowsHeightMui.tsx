import type { ReactElement } from 'react';
import { Button, Stack, Typography } from '@mui/material';
import { GridSource, type GridColumn } from '@ex-grid/core';
import { MuiExGrid } from '@ex-grid/mui';
import { sampleTrades, type Trade } from './Trades';

const columns: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: t => t.book },
    { name: 'Trader', type: 'text', value: t => t.trader },
    { name: 'Instrument', type: 'text', value: t => t.instrument },
    { name: 'Notional', type: 'number', value: t => t.notional, format: v => (v as number).toLocaleString('en-US') },
    { name: 'Price', type: 'number', value: t => t.price, format: v => (v as number).toFixed(3) },
];

const source = GridSource.from(sampleTrades(3), { rowKey: t => t.id });
const show = (count: number): void => { source.replaceAll(sampleTrades(count)); };

export default function RowsHeightMui(): ReactElement {
    return (
        <>
            <Stack direction="row" spacing={1} sx={{ mb: 1.5 }}>
                {[3, 8, 60].map(count => <Button key={count} size="small" variant="outlined" onClick={() => { show(count); }}>{count} trades</Button>)}
            </Stack>
            <MuiExGrid square variant="outlined" source={source} columns={columns} viewportHeight={{ rowsUpTo: 360 }} viewportWidth="stretch" />
            <Typography variant="body2" sx={{ mt: 1.5 }}>What stands under the grid follows its last row.</Typography>
        </>
    );
}
