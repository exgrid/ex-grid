import { useSyncExternalStore, type ReactElement } from 'react';
import { Button, Stack, Typography } from '@mui/material';
import { MuiExGrid } from '@ex-grid/mui';
import { orderColumns } from './BlotterOrders';
import { history, onEdit, onPaste, source, store } from './UndoStoreGrid';

// The store owns the orders and their history. The grid reports what was typed, shows what the store holds, and asks the
// store on Ctrl+Z, whether the last change came from the grid or from the button.
export default function UndoStoreMui(): ReactElement {
    const { past, future } = useSyncExternalStore(store.subscribe, store.getState);
    return (
        <>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1.5 }}>
                <Button size="small" disabled={past.length === 0} onClick={() => { store.dispatch({ type: 'undo' }); }}>Undo</Button>
                <Button size="small" disabled={future.length === 0} onClick={() => { store.dispatch({ type: 'redo' }); }}>Redo</Button>
                <Button size="small" variant="outlined" onClick={() => { store.dispatch({ type: 'halved' }); }}>Halve every quantity</Button>
                <Typography variant="body2">Versions before this one: {past.length}</Typography>
            </Stack>
            <MuiExGrid source={source} columns={orderColumns} history={history} onEdit={onEdit} onPaste={onPaste} viewportHeight={300} viewportWidth="stretch" />
        </>
    );
}
