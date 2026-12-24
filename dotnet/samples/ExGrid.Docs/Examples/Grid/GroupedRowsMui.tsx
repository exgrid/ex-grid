import { useState, type ReactElement } from 'react';
import { Button, Checkbox, FormControlLabel, Stack } from '@mui/material';
import { MuiExGrid } from '@ex-grid/mui';
import { columns, groupByInstrument, kindOf, levels, source, toggled } from './GroupedRowsParts';

// Three hundred positions gathered by desk and instrument. The source makes the groups and holds which are open; the
// grid draws the toggle and says when it is pressed (ADR-0710).
export default function GroupedRowsMui(): ReactElement {
    const [byInstrument, setByInstrument] = useState(source.groups.by.length === 2);
    return (
        <>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1.5 }}>
                <FormControlLabel label="Group by instrument within a desk" control={<Checkbox size="small" checked={byInstrument}
                    onChange={event => { setByInstrument(event.target.checked); groupByInstrument(event.target.checked); }} />} />
                {levels.map(([label, count]) => (
                    <Button key={label} size="small" onClick={() => { source.groups.openLevels(count); }}>{label}</Button>
                ))}
            </Stack>
            <MuiExGrid source={source} columns={columns} rowKind={kindOf} rowToggleColumn="Group" rowOpen={source.groups.isOpen}
                rowDepth={source.groups.depthOf} onRowToggled={toggled} pinnedTrailingRowCount={1} viewportHeight={400} viewportWidth="stretch" />
        </>
    );
}
