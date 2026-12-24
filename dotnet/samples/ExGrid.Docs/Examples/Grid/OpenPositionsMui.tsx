import { useMemo, type ReactElement } from 'react';
import { Button, Stack, Typography } from '@mui/material';
import { MuiExGrid } from '@ex-grid/mui';
import {
    captionOf, captionPx, columns, fillColumns, fillsHeaderPx, fillsHeight, fillsOf, fillsRowPx, fillsWidthPx, source, toggled,
} from './PositionFills';
import type { Position } from './Positions';

// What a panel shows. It is a component, so its hooks and its state are its own while the panel stands.
function Fills({ position }: { readonly position: Position }): ReactElement {
    const fills = useMemo(() => fillsOf(position), [position]);
    return (
        <>
            <Typography variant="body2" sx={{ height: captionPx }}>{captionOf(position, fills)}</Typography>
            <MuiExGrid variant="elevation" elevation={0} square rows={fills} columns={fillColumns} ariaLabel={captionOf(position, fills)}
                rowHeight={fillsRowPx} headerHeight={fillsHeaderPx} viewportHeight={fillsHeight(fills)} viewportWidth={fillsWidthPx} showSelectionSummary={false} />
        </>
    );
}

// Three hundred positions, each with a panel under its row for its fills, which is a grid of its own (ADR-0876). The source
// says how tall each panel is and holds which are open; the grid draws the toggle and gives the panel its room.
export default function OpenPositionsMui(): ReactElement {
    return (
        <>
            <Stack direction="row" spacing={1} sx={{ mb: 1.5 }}>
                <Button size="small" onClick={() => { source.rowPanels.openAll(); }}>Open all</Button>
                <Button size="small" onClick={() => { source.rowPanels.closeAll(); }}>Close all</Button>
            </Stack>
            <MuiExGrid source={source} columns={columns} rowToggleColumn="Instrument" rowOpen={source.rowPanels.isOpen} onRowToggled={toggled}
                rowPanel={position => <Fills position={position} />} viewportHeight={400} viewportWidth="stretch" />
        </>
    );
}
