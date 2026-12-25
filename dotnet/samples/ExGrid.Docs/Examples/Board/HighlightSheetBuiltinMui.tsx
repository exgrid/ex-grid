import { useMemo, useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { ExBoard, type ExBoardChrome } from '@ex-grid/board-react';
import { muiSheetChrome } from '@ex-grid/sheet-mui';
import { Alert, Paper, TextField } from '@mui/material';
import { answer, limitsCall } from './HighlightSheet';

// ExBoard has no Wrapper: a sheet view takes ExSheet's MUI Chrome, made once, outside the component.
const chrome: ExBoardChrome = { sheet: muiSheetChrome };

// Under a ThemeProvider whose theme is made with createTheme({ cssVariables: true }): the Board in an element of the
// Wrapper's class, which maps the views' colours onto the theme.
export default function HighlightSheetMui(): ReactElement {
    const [call, setCall] = useState(limitsCall);
    // What the tool answers the model: the Board said in words and its key figures, or one sentence naming the path and the reason.
    const [answered, setAnswered] = useState(() => answer(limitsCall));
    // The tables the answer bound, made once per answer: a new object each render would bind the Board afresh.
    const data = useMemo(() => answered.accepted ? Object.fromEntries(answered.bound.data) : undefined, [answered]);
    return (
        <>
            <TextField label="draw_board call" multiline rows={12} fullWidth slotProps={{ htmlInput: { style: { fontFamily: 'monospace', fontSize: 12 } } }} value={call}
                       onChange={event => { setCall(event.target.value); }} onBlur={() => { setAnswered(answer(call)); }} />
            <Alert role="status" severity={answered.accepted ? 'info' : 'warning'} sx={{ my: 1, whiteSpace: 'pre-wrap' }}>{answered.text}</Alert>
            <Paper variant="outlined" className="mui-ex-grid">
                {answered.accepted && data !== undefined
                    ? <ExBoard board={answered.board} data={data} width={840} temporal={Temporal} chrome={chrome} />
                    : null}
            </Paper>
        </>
    );
}
