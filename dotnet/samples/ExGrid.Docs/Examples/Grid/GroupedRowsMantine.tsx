import { useState, type ReactElement } from 'react';
import { Button, Group } from '@mantine/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { columns, groupBy, groupedBy, kindOf, levels, source, toggled } from './GroupedRowsParts';

// Three hundred positions gathered by the columns on the Group Panel. The source makes the groups and holds which are
// open; the grid draws the panel and the toggles and says what was asked (ADR-0710, ADR-0862).
export default function GroupedRowsMantine(): ReactElement {
    const [by, setBy] = useState(groupedBy);
    const onGroupedByChanged = (names: readonly string[]): void => { groupBy(names); setBy(names); };
    return (
        <>
            <Group gap="sm" mb="sm">
                {levels.map(([label, count]) => (
                    <Button key={label} size="xs" variant="default" onClick={() => { source.groups.openLevels(count); }}>{label}</Button>
                ))}
            </Group>
            <MantineExGrid withBorder source={source} columns={columns} showGroupPanel groupedBy={by} onGroupedByChanged={onGroupedByChanged}
                rowKind={kindOf} rowToggleColumn="Group" rowOpen={source.groups.isOpen}
                rowDepth={source.groups.depthOf} onRowToggled={toggled} pinnedTrailingRowCount={1} viewportHeight={400} viewportWidth="stretch" />
        </>
    );
}
