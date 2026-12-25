import type { ReactElement } from 'react';
import { ExGrid } from '@ex-grid/react';
import { useColumnEditors } from './ColumnEditorsDesk';

// Each editable column says how its cells are written, so `onEdit` is handed the value and parses nothing.
export default function ColumnEditors(): ReactElement {
    const ticket = useColumnEditors();
    return (
        <>
            <ExGrid source={ticket.source} columns={ticket.columns} pinnedColumnCount={2} onEdit={ticket.onEdit} viewportHeight={300}
                viewportWidth="stretch" />
            <p role="status">{ticket.message}</p>
        </>
    );
}
