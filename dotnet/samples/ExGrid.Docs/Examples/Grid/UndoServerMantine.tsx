import type { ReactElement } from 'react';
import { Button, Group, Text } from '@mantine/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { orderColumns } from './BlotterOrders';
import { cellChangedAt, history, source, useUndoServerDesk } from './UndoServerDesk';

// 100,000 orders on a server, and an undo for each write it took. The grid holds the rows around the ones on screen.
export default function UndoServerMantine(): ReactElement {
    const { canUndo, canRedo, refused, typedIn, onEdit, halve, writeElsewhere } = useUndoServerDesk();
    return (
        <>
            <Group gap="xs" mb="sm">
                <Button size="xs" variant="default" disabled={!canUndo} onClick={() => { void history.undo(); }}>Undo</Button>
                <Button size="xs" variant="default" disabled={!canRedo} onClick={() => { void history.redo(); }}>Redo</Button>
                <Button size="xs" onClick={() => { void halve(); }}>Halve every quantity</Button>
                <Button size="xs" variant="light" disabled={typedIn === undefined} onClick={writeElsewhere}>Somebody else edits that order</Button>
                <Text size="sm">{refused}</Text>
            </Group>
            <MantineExGrid withBorder source={source} columns={orderColumns} history={history} onEdit={onEdit} cellChangedAt={cellChangedAt}
                viewportHeight={300} viewportWidth="stretch" />
        </>
    );
}
