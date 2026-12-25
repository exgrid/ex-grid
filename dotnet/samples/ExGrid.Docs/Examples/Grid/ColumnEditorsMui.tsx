import type { ReactElement } from 'react';
import { Typography } from '@mui/material';
import { MuiExGrid } from '@ex-grid/mui';
import { useColumnEditors } from './ColumnEditorsDesk';

// Each editable column says how its cells are written, so `onEdit` is handed the value and parses nothing.
export default function ColumnEditorsMui(): ReactElement {
    const ticket = useColumnEditors();
    return (
        <>
            <MuiExGrid source={ticket.source} columns={ticket.columns} pinnedColumnCount={2} onEdit={ticket.onEdit} viewportHeight={300}
                viewportWidth="stretch" />
            <Typography variant="body2" sx={{ mt: 1.5 }} role="status">{ticket.message}</Typography>
        </>
    );
}
