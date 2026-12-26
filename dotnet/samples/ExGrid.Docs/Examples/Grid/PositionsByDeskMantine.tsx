import type { ReactElement } from 'react';
import { MantineExGrid } from '@ex-grid/mantine';
import { columns, source } from './PositionsByDeskParts';

// Positions by desk, trader and instrument, each name shown once for the rows that hold it (ADR-0878). Every row still has its own.
export default function PositionsByDeskMantine(): ReactElement {
    return <MantineExGrid withBorder source={source} columns={columns} pinnedColumnCount={1} viewportHeight={400} viewportWidth="stretch" />;
}
