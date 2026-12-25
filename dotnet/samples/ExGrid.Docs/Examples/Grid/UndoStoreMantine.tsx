import { useSyncExternalStore, type ReactElement } from 'react';
import { Button, Group, Text } from '@mantine/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { orderColumns } from './BlotterOrders';
import { history, onEdit, onPaste, source, store } from './UndoStoreGrid';

// The store owns the orders and their history. The grid reports what was typed, shows what the store holds, and asks the
// store on Ctrl+Z, whether the last change came from the grid or from the button.
export default function UndoStoreMantine(): ReactElement {
    const { past, future } = useSyncExternalStore(store.subscribe, store.getState);
    return (
        <>
            <Group gap="xs" mb="sm">
                <Button size="xs" variant="default" disabled={past.length === 0} onClick={() => { store.dispatch({ type: 'undo' }); }}>Undo</Button>
                <Button size="xs" variant="default" disabled={future.length === 0} onClick={() => { store.dispatch({ type: 'redo' }); }}>Redo</Button>
                <Button size="xs" onClick={() => { store.dispatch({ type: 'halved' }); }}>Halve every quantity</Button>
                <Text size="sm">Versions before this one: {past.length}</Text>
            </Group>
            <MantineExGrid withBorder source={source} columns={orderColumns} history={history} onEdit={onEdit} onPaste={onPaste} viewportHeight={300} viewportWidth="stretch" />
        </>
    );
}
