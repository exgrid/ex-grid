import type { ReactElement } from 'react';
import { MantineExGrid } from '@ex-grid/mantine';
import { cellAppearance, cellMessage, columns, source } from './CornerMarksParts';

// A mark in the corner of each cell somebody asked about. The mark takes no room, and the question shows once the cell is rested on.
export default function CornerMarksMantine(): ReactElement {
    return <MantineExGrid withBorder source={source} columns={columns} cellAppearance={cellAppearance} cellMessage={cellMessage} viewportHeight={300} viewportWidth="stretch" />;
}
