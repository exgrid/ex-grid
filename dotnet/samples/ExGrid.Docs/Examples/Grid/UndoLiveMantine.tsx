import { useState, type ReactElement } from 'react';
import { Button, Group, Switch } from '@mantine/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { orderColumns } from './BlotterOrders';
import { addOrder, cellChangedAt, history, onEdit, source, useUndoLiveDesk } from './UndoLiveDesk';

// Prices move while the desk types. Ctrl+Z takes back what was typed, and the order added by the button, in the order they
// were done; it leaves the prices alone.
export default function UndoLiveMantine(): ReactElement {
    const [live, setLive] = useState(true);
    const { canUndo, canRedo } = useUndoLiveDesk(live);
    return (
        <>
            <Group gap="xs" mb="sm">
                <Button size="xs" variant="default" disabled={!canUndo} onClick={() => { void history.undo(); }}>Undo</Button>
                <Button size="xs" variant="default" disabled={!canRedo} onClick={() => { void history.redo(); }}>Redo</Button>
                <Button size="xs" onClick={addOrder}>Add an order</Button>
                <Switch size="sm" label="Live prices" checked={live} onChange={event => { setLive(event.currentTarget.checked); }} />
            </Group>
            <MantineExGrid withBorder source={source} columns={orderColumns} history={history} onEdit={onEdit} cellChangedAt={cellChangedAt}
                viewportHeight={300} viewportWidth="stretch" />
        </>
    );
}
