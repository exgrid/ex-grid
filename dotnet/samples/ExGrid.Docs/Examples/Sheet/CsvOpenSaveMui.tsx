import type { ReactElement } from 'react';
import { Box, Button, Link, Stack, Typography } from '@mui/material';
import { MuiExSheet } from '@ex-grid/sheet-mui';
import { csvFiles } from './CsvFiles';
import { culture, useCsvSheet } from './useCsvSheet';

// Under a ThemeProvider whose theme is made with createTheme({ cssVariables: true }), with @ex-grid/mui/styles.css and
// @ex-grid/sheet-mui/styles.css loaded.
export default function CsvOpenSaveMui(): ReactElement {
    const { sheet, document, setDocument, said, kept, saved, open, save } = useCsvSheet();
    return (
        <>
            <Stack direction="row" spacing={1} useFlexGap sx={{ mb: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                {csvFiles.map(file => <Button key={file.name} size="small" variant="outlined" onClick={() => { void open(file); }}>Open {file.name}</Button>)}
                <Button component="label" size="small" variant="outlined">
                    Your own
                    <input type="file" hidden accept=".csv,.tsv,.txt" onChange={event => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        if (file !== undefined) void open(file);
                    }} />
                </Button>
                <Button size="small" variant="contained" onClick={() => { void save(); }}>Save as .csv</Button>
                <Typography role="status" variant="body2">{said}</Typography>
            </Stack>
            {kept.length > 0 && (
                <Box component="ul" sx={{ mt: 0, mb: 1, pl: 3 }}>{kept.map(line => <Typography key={line} component="li" variant="body2">{line}</Typography>)}</Box>
            )}
            <MuiExSheet ref={sheet} document={document} onWorkbookChanged={setDocument} locale={culture} viewportHeight={220} viewportWidth="stretch" />
            {saved !== undefined && (
                <>
                    <Typography variant="body2" sx={{ my: 1 }}><Link href={saved.link} download={saved.name}>Download {saved.name}</Link> It begins:</Typography>
                    <Box component="pre" sx={{ m: 0, overflow: 'auto', fontSize: 12 }}>{saved.firstLines}</Box>
                </>
            )}
        </>
    );
}
