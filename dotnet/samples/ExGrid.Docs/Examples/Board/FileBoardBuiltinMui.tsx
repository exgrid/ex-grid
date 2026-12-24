import { useEffect, useState, type ReactElement } from 'react';
import type { BoundBoard } from '@ex-grid/board';
import { XlsxSaveError } from '@ex-grid/sheet-xlsx';
import { Alert, Button, Link, Stack, TextField, Typography } from '@mui/material';
import { answer, fileCall, write } from './FileBoard';

// Under a ThemeProvider whose theme is made with createTheme({ cssVariables: true }).
export default function FileBoardMui(): ReactElement {
    const [call, setCall] = useState(fileCall);
    // What the tool answers the model: the key figures of the sheet it wrote, or one sentence naming the path and the reason.
    const [answered, setAnswered] = useState(() => answer(fileCall));
    const [said, setSaid] = useState('');
    const [file, setFile] = useState<string | undefined>(undefined);
    // The download link's address is the browser's to free once it is replaced.
    useEffect(() => () => { if (file !== undefined) URL.revokeObjectURL(file); }, [file]);

    const ask = (): void => { setAnswered(answer(call)); setFile(undefined); setSaid(''); };

    // Nothing is drawn. A browser application hands the Blob to a link; a server would write it to a response.
    const save = async (bound: BoundBoard): Promise<void> => {
        try {
            const written = await write(bound, new Date());
            setFile(URL.createObjectURL(written));
            setSaid(`Wrote ${written.size.toLocaleString('en-US')} bytes.`);
        } catch (refused) {
            // Nothing was written: the file cannot hold something, named by its cell.
            if (!(refused instanceof XlsxSaveError)) throw refused;
            setFile(undefined);
            setSaid(refused.message);
        }
    };

    return (
        <>
            <TextField label="draw_board call" multiline rows={17} fullWidth slotProps={{ htmlInput: { style: { fontFamily: 'monospace', fontSize: 12 } } }} value={call}
                       onChange={event => { setCall(event.target.value); }} onBlur={ask} />
            <Alert role="status" severity={answered.accepted ? 'info' : 'warning'} sx={{ my: 1, whiteSpace: 'pre-wrap' }}>{answered.text}</Alert>
            {answered.accepted && (
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                    <Button size="small" variant="contained" onClick={() => { void save(answered.bound); }}>Write the .xlsx</Button>
                    {file !== undefined && <Link variant="body2" href={file} download="next-year.xlsx">Download next-year.xlsx</Link>}
                    <Typography variant="body2">{said}</Typography>
                </Stack>
            )}
        </>
    );
}
