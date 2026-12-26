import type { ReactElement } from 'react';
import { Button, Stack } from '@mui/material';
import { MuiExGrid } from '@ex-grid/mui';
import { columns, edited, levels, source, toggled } from './AccountTreeParts';

// A budget whose lines name the line they are part of. The source shows them as a tree and holds which are open; the grid
// draws the toggle and says when it is pressed (ADR-0861).
export default function AccountTreeMui(): ReactElement {
    return (
        <>
            <Stack direction="row" spacing={1} sx={{ mb: 1.5 }}>
                {levels.map(([label, count]) => (
                    <Button key={label} size="small" onClick={() => { source.tree.openLevels(count); }}>{label}</Button>
                ))}
            </Stack>
            <MuiExGrid source={source} columns={columns} rowToggleColumn="Account" rowOpen={source.tree.isOpen} rowDepth={source.tree.depthOf}
                onRowToggled={toggled} onEdit={edited} viewportHeight={400} viewportWidth="stretch" />
        </>
    );
}
