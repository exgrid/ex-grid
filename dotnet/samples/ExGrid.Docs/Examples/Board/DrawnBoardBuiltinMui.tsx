import { useMemo, useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import type { BoardDiff } from '@ex-grid/board';
import { ExBoard, type ExBoardChrome } from '@ex-grid/board-react';
import { muiChrome } from '@ex-grid/mui';
import { Alert, Paper, TextField } from '@mui/material';
import { answer, drawnCall } from './DrawnBoard';

// ExBoard has no Wrapper: a grid view takes ExGrid's MUI Chrome, made once, outside the component.
const chrome: ExBoardChrome = { grid: muiChrome };

// Under a ThemeProvider whose theme is made with createTheme({ cssVariables: true }): the Board in an element of the
// Wrapper's class, which maps the views' colours onto the theme.
export default function DrawnBoardMui(): ReactElement {
    const [call, setCall] = useState(drawnCall);
    const [answered, setAnswered] = useState(() => answer(drawnCall));
    // What the model is told when it draws the Board again, with what the user has drawn on it by then.
    const [told, setTold] = useState(answered.text);
    // The tables the answer bound, made once per answer: a new object each render would bind the Board afresh.
    const data = useMemo(() => answered.accepted ? Object.fromEntries(answered.bound.data) : undefined, [answered]);
    const read = () => {
        const next = answer(call);
        setAnswered(next);
        setTold(next.text);
    };
    const tell = (diff: BoardDiff) => { setTold(answer(call, diff).text); };
    return (
        <>
            <TextField label="draw_board call" multiline rows={12} fullWidth slotProps={{ htmlInput: { style: { fontFamily: 'monospace', fontSize: 12 } } }} value={call}
                       onChange={event => { setCall(event.target.value); }} onBlur={read} />
            <Paper variant="outlined" className="mui-ex-grid">
                {answered.accepted && data !== undefined
                    ? <ExBoard board={answered.board} data={data} onDiff={tell} width={840} temporal={Temporal} chrome={chrome} />
                    : null}
            </Paper>
            <Alert role="status" severity={answered.accepted ? 'info' : 'warning'} sx={{ my: 1, whiteSpace: 'pre-wrap' }}>{told}</Alert>
        </>
    );
}
