import type { CSSProperties, ReactElement } from 'react';
import { ExGrid } from '@ex-grid/react';
import { columns, source } from './PositionsByDeskParts';

// A line between the rows, which the built-in look leaves out until it has a colour: in a column that shows its repeats once it
// stands only where a run ends.
const ruled: CSSProperties & Record<`--ex-${string}`, string> = { '--ex-row-rule-color': 'light-dark(#e3e8ef, #2b3a4a)' };

// Positions by desk, trader and instrument, each name shown once for the rows that hold it (ADR-0878). Every row still has its own.
export default function PositionsByDesk(): ReactElement {
    return (
        <div style={ruled}>
            <ExGrid source={source} columns={columns} pinnedColumnCount={1} viewportHeight={400} viewportWidth="stretch" />
        </div>
    );
}
