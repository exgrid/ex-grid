import { useState, type ReactElement } from 'react';
import { FormControlLabel, Switch } from '@mui/material';
import { MuiExGrid } from '@ex-grid/mui';
import { full, quiet, source } from './DeskCovers';

export default function QuietColumnsMui(): ReactElement {
    const [hidden, setHidden] = useState(true);
    return (
        <>
            <FormControlLabel sx={{ mb: 1 }} label="Leave the menu out of the five days"
                control={<Switch size="small" checked={hidden} onChange={event => { setHidden(event.target.checked); }} />} />
            <MuiExGrid highlightHoverRow source={source} columns={hidden ? quiet : full} viewportHeight={248} viewportWidth="stretch" />
        </>
    );
}
