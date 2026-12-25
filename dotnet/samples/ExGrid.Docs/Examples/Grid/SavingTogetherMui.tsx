import type { ReactElement } from 'react';
import { GridSource } from '@ex-grid/core';
import { Button, Stack, Typography } from '@mui/material';
import { MuiExGrid } from '@ex-grid/mui';
import { columns, sampleOrders, useOrderBook } from './OrderBook';
import { useSaving } from './SavedOrders';

export default function SavingTogetherMui(): ReactElement {
    const book = useOrderBook(() => GridSource.from(sampleOrders(), { rowKey: order => order.id, trackUnsaved: true }));
    const { grid, current, said, saving, save, discard } = useSaving(book.source);
    return (
        <>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 1.5 }}>
                <Button size="small" variant="contained" loading={saving} onClick={() => { void save(); }}>Save</Button>
                <Button size="small" variant="outlined" disabled={saving || current.count === 0} onClick={discard}>Discard</Button>
                <Typography variant="body2" role="status">{said}</Typography>
            </Stack>
            <MuiExGrid ref={grid} source={book.source} columns={columns} cellState={book.source.unsaved.cellState} pinnedColumnCount={1}
                viewportHeight={320} viewportWidth="stretch" onEdit={book.onEdit} onInsertRows={book.onInsertRows} onDeleteRows={book.onDeleteRows} />
        </>
    );
}
