import { useState, type ReactElement } from 'react';
import { Button, Checkbox, Group } from '@mantine/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { columns, groupByInstrument, kindOf, levels, source, toggled } from './GroupedRowsParts';

// Three hundred positions gathered by desk and instrument. The source makes the groups and holds which are open; the
// grid draws the toggle and says when it is pressed (ADR-0710).
export default function GroupedRowsMantine(): ReactElement {
    const [byInstrument, setByInstrument] = useState(source.groups.by.length === 2);
    return (
        <>
            <Group gap="sm" mb="sm">
                <Checkbox size="sm" label="Group by instrument within a desk" checked={byInstrument}
                    onChange={event => { setByInstrument(event.currentTarget.checked); groupByInstrument(event.currentTarget.checked); }} />
                {levels.map(([label, count]) => (
                    <Button key={label} size="xs" variant="default" onClick={() => { source.groups.openLevels(count); }}>{label}</Button>
                ))}
            </Group>
            <MantineExGrid withBorder source={source} columns={columns} rowKind={kindOf} rowToggleColumn="Group" rowOpen={source.groups.isOpen}
                rowDepth={source.groups.depthOf} onRowToggled={toggled} pinnedTrailingRowCount={1} viewportHeight={400} viewportWidth="stretch" />
        </>
    );
}
