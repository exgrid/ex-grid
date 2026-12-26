import { useState, type ReactElement } from 'react';
import { Button, Stack } from '@mui/material';
import { MuiExGrid } from '@ex-grid/mui';
import { columns, groupBy, groupedBy, kindOf, levels, source, toggled } from './GroupedRowsParts';

// Three hundred positions gathered by the columns on the Group Panel. The source makes the groups and holds which are
// open; the grid draws the panel and the toggles and says what was asked (ADR-0710, ADR-0862).
export default function GroupedRowsMui(): ReactElement {
    const [by, setBy] = useState(groupedBy);
    const onGroupedByChanged = (names: readonly string[]): void => { groupBy(names); setBy(names); };
    return (
        <>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1.5 }}>
                {levels.map(([label, count]) => (
                    <Button key={label} size="small" onClick={() => { source.groups.openLevels(count); }}>{label}</Button>
                ))}
            </Stack>
            <MuiExGrid source={source} columns={columns} showGroupPanel groupedBy={by} onGroupedByChanged={onGroupedByChanged}
                rowKind={kindOf} rowToggleColumn="Group" rowOpen={source.groups.isOpen}
                rowDepth={source.groups.depthOf} onRowToggled={toggled} pinnedTrailingRowCount={1} viewportHeight={400} viewportWidth="stretch" />
        </>
    );
}
