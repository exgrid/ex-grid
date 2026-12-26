import type { ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { Button, Stack, Typography } from '@mui/material';
import { MuiExGrid } from '@ex-grid/mui';
import { accepted, files } from './DataFiles';
import { useDataFile } from './useDataFile';

export default function OpenDataFileMui(): ReactElement {
    const { opened, open } = useDataFile();
    const { grid, status } = opened;
    return (
        <>
            <Stack direction="row" spacing={1} useFlexGap sx={{ mb: 1, flexWrap: 'wrap' }}>
                {files.map(file => <Button key={file.name} size="small" variant="outlined" title={file.writtenBy} onClick={() => { void open(file); }}>{file.name}</Button>)}
                <Button component="label" size="small" variant="contained">
                    Your own
                    <input type="file" hidden accept={accepted} onChange={event => { for (const file of event.target.files ?? []) void open(file); }} />
                </Button>
            </Stack>
            <Typography role="status" variant="body2" sx={{ mb: 1 }}>{status}</Typography>
            {grid !== undefined && (
                <MuiExGrid source={grid.source} columns={grid.columns} temporal={Temporal} viewportHeight={280} viewportWidth="stretch" />
            )}
        </>
    );
}
