import type { ReactElement } from 'react';
import { ExGrid } from '@ex-grid/react';
import { useDateEditors } from './DateEditorsDesk';

// A calendar stands under each date as its edit opens, and `onEdit` is handed the date.
export default function DateEditors(): ReactElement {
    const desk = useDateEditors();
    return (
        <>
            <ExGrid source={desk.source} columns={desk.columns} pinnedColumnCount={2} onEdit={desk.onEdit} locale="en-GB"
                temporal={desk.temporal} viewportHeight={380}
                viewportWidth="stretch" />
            <p role="status">{desk.message}</p>
        </>
    );
}
