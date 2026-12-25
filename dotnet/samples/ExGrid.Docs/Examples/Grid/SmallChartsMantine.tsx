import { useState, type ReactElement } from 'react';
import { Switch } from '@mantine/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { columns, oneScale, ownScale, source } from './SmallChartsParts';

// A small chart beside each number: which numbers it is of, and on what scale, is this page's.
export default function SmallChartsMantine(): ReactElement {
    const [one, setOne] = useState(false);
    return (
        <>
            <Switch label="One scale for every desk" mb="sm" checked={one} onChange={event => { setOne(event.currentTarget.checked); }} />
            <MantineExGrid withBorder source={source} columns={columns} cellAppearance={one ? oneScale : ownScale} viewportHeight={270} viewportWidth="stretch" />
        </>
    );
}
