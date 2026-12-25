import type { ReactElement } from 'react';
import { Button, Stack, Typography } from '@mui/material';
import { MuiExGrid } from '@ex-grid/mui';
import { orderColumns } from './BlotterOrders';
import { cellChangedAt, history, source, useUndoServerDesk } from './UndoServerDesk';

// 100,000 orders on a server, and an undo for each write it took. The grid holds the rows around the ones on screen.
export default function UndoServerMui(): ReactElement {
    const { canUndo, canRedo, refused, typedIn, onEdit, halve, writeElsewhere } = useUndoServerDesk();
    return (
        <>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1.5 }}>
                <Button size="small" disabled={!canUndo} onClick={() => { void history.undo(); }}>Undo</Button>
                <Button size="small" disabled={!canRedo} onClick={() => { void history.redo(); }}>Redo</Button>
                <Button size="small" variant="outlined" onClick={() => { void halve(); }}>Halve every quantity</Button>
                <Button size="small" disabled={typedIn === undefined} onClick={writeElsewhere}>Somebody else edits that order</Button>
                <Typography variant="body2">{refused}</Typography>
            </Stack>
            <MuiExGrid source={source} columns={orderColumns} history={history} onEdit={onEdit} cellChangedAt={cellChangedAt}
                viewportHeight={300} viewportWidth="stretch" />
        </>
    );
}
