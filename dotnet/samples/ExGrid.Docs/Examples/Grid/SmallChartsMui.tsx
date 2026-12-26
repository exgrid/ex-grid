import { useState, type ReactElement } from 'react';
import { FormControlLabel, Switch } from '@mui/material';
import { MuiExGrid } from '@ex-grid/mui';
import { columns, oneScale, ownScale, source } from './SmallChartsParts';

// A small chart beside each number: which numbers it is of, and on what scale, is this page's.
export default function SmallChartsMui(): ReactElement {
    const [one, setOne] = useState(false);
    return (
        <>
            <FormControlLabel label="One scale for every desk" sx={{ mb: 1 }}
                control={<Switch checked={one} onChange={event => { setOne(event.target.checked); }} />} />
            <MuiExGrid source={source} columns={columns} cellAppearance={one ? oneScale : ownScale} viewportHeight={270} viewportWidth="stretch" />
        </>
    );
}
