import type { ReactElement } from 'react';
import { Text } from '@mantine/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { useDateEditors } from './DateEditorsDesk';

// A calendar stands under each date as its edit opens, and `onEdit` is handed the date.
export default function DateEditorsMantine(): ReactElement {
    const desk = useDateEditors();
    return (
        <>
            <MantineExGrid withBorder source={desk.source} columns={desk.columns} pinnedColumnCount={2} onEdit={desk.onEdit} locale="en-GB"
                temporal={desk.temporal} viewportHeight={380} viewportWidth="stretch" />
            <Text size="sm" mt="sm" role="status">{desk.message}</Text>
        </>
    );
}
