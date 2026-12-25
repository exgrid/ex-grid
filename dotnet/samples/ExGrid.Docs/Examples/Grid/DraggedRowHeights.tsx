import type { ReactElement } from 'react';
import { ExGrid } from '@ex-grid/react';
import { columns, keepHeight, rowNumber, source } from './DraggedRowHeightsParts';

// A row's height by its heading's lower edge (ADR-0871): the grid tells it, and the page keeps it and has the source name it.
export default function DraggedRowHeights(): ReactElement {
    return (
        <ExGrid source={source} columns={columns} rowHeadings={rowNumber} viewportHeight={360} viewportWidth="stretch"
            onRowHeightChanged={change => { void keepHeight(change); }} />
    );
}
