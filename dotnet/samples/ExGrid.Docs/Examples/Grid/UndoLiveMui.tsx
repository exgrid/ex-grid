import { useState, type ReactElement } from 'react';
import { Button, FormControlLabel, Stack, Switch } from '@mui/material';
import { MuiExGrid } from '@ex-grid/mui';
import { orderColumns } from './BlotterOrders';
import { addOrder, cellChangedAt, history, onEdit, source, useUndoLiveDesk } from './UndoLiveDesk';

// Prices move while the desk types. Ctrl+Z takes back what was typed, and the order added by the button, in the order they
// were done; it leaves the prices alone.
export default function UndoLiveMui(): ReactElement {
    const [live, setLive] = useState(true);
    const { canUndo, canRedo } = useUndoLiveDesk(live);
    return (
        <>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1.5 }}>
                <Button size="small" disabled={!canUndo} onClick={() => { void history.undo(); }}>Undo</Button>
                <Button size="small" disabled={!canRedo} onClick={() => { void history.redo(); }}>Redo</Button>
                <Button size="small" variant="outlined" onClick={addOrder}>Add an order</Button>
                <FormControlLabel control={<Switch size="small" checked={live} onChange={event => { setLive(event.target.checked); }} />} label="Live prices" />
            </Stack>
            <MuiExGrid source={source} columns={orderColumns} history={history} onEdit={onEdit} cellChangedAt={cellChangedAt}
                viewportHeight={300} viewportWidth="stretch" />
        </>
    );
}
