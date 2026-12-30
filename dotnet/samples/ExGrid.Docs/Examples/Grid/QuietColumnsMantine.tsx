import { useState, type ReactElement } from 'react';
import { Switch } from '@mantine/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { full, quiet, source } from './DeskCovers';

export default function QuietColumnsMantine(): ReactElement {
    const [hidden, setHidden] = useState(true);
    return (
        <>
            <Switch mb="sm" size="xs" label="Leave the menu out of the five days" checked={hidden}
                onChange={event => { setHidden(event.currentTarget.checked); }} />
            <MantineExGrid withBorder highlightOnHover source={source} columns={hidden ? quiet : full} viewportHeight={248} viewportWidth="stretch" />
        </>
    );
}
