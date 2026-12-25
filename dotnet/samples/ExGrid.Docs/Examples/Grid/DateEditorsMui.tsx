import type { ReactElement } from 'react';
import { Typography } from '@mui/material';
import { MuiExGrid } from '@ex-grid/mui';
import { useDateEditors } from './DateEditorsDesk';

// A calendar stands under each date as its edit opens, and `onEdit` is handed the date.
export default function DateEditorsMui(): ReactElement {
    const desk = useDateEditors();
    return (
        <>
            <MuiExGrid source={desk.source} columns={desk.columns} pinnedColumnCount={2} onEdit={desk.onEdit} locale="en-GB"
                temporal={desk.temporal} viewportHeight={380}
                viewportWidth="stretch" />
            <Typography variant="body2" sx={{ mt: 1.5 }} role="status">{desk.message}</Typography>
        </>
    );
}
