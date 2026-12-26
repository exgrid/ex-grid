import type { ReactElement } from 'react';
import { Text } from '@mantine/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { useColumnEditors } from './ColumnEditorsDesk';

// Each editable column says how its cells are written, so `onEdit` is handed the value and parses nothing.
export default function ColumnEditorsMantine(): ReactElement {
    const ticket = useColumnEditors();
    return (
        <>
            <MantineExGrid withBorder source={ticket.source} columns={ticket.columns} pinnedColumnCount={2} onEdit={ticket.onEdit}
                viewportHeight={300} viewportWidth="stretch" />
            <Text size="sm" mt="sm" role="status">{ticket.message}</Text>
        </>
    );
}
