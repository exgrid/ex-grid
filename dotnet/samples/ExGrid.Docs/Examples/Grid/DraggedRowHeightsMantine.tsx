import type { ReactElement } from 'react';
import { MantineExGrid } from '@ex-grid/mantine';
import { columns, keepHeight, rowNumber, source } from './DraggedRowHeightsParts';

// A row's height by its heading's lower edge (ADR-0871): the grid tells it, and the page keeps it and has the source name it.
export default function DraggedRowHeightsMantine(): ReactElement {
    return (
        <MantineExGrid withBorder source={source} columns={columns} rowHeadings={rowNumber} viewportHeight={360} viewportWidth="stretch"
            onRowHeightChanged={change => { void keepHeight(change); }} />
    );
}
