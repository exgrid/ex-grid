import type { ReactElement } from 'react';
import { MuiExGrid } from '@ex-grid/mui';
import { cellAppearance, cellMessage, columns, source } from './CornerMarksParts';

// A mark in the corner of each cell somebody asked about. The mark takes no room, and the question shows once the cell is rested on.
export default function CornerMarksMui(): ReactElement {
    return <MuiExGrid source={source} columns={columns} cellAppearance={cellAppearance} cellMessage={cellMessage} viewportHeight={300} viewportWidth="stretch" />;
}
