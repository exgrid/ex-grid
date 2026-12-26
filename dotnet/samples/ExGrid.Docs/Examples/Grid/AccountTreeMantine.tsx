import type { ReactElement } from 'react';
import { Button, Group } from '@mantine/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { columns, edited, levels, source, toggled } from './AccountTreeParts';

// A budget whose lines name the line they are part of. The source shows them as a tree and holds which are open; the grid
// draws the toggle and says when it is pressed (ADR-0861).
export default function AccountTreeMantine(): ReactElement {
    return (
        <>
            <Group gap="sm" mb="sm">
                {levels.map(([label, count]) => (
                    <Button key={label} size="xs" variant="default" onClick={() => { source.tree.openLevels(count); }}>{label}</Button>
                ))}
            </Group>
            <MantineExGrid withBorder source={source} columns={columns} rowToggleColumn="Account" rowOpen={source.tree.isOpen} rowDepth={source.tree.depthOf}
                onRowToggled={toggled} onEdit={edited} viewportHeight={400} viewportWidth="stretch" />
        </>
    );
}
