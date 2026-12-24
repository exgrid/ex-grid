import { useMemo, useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { ExBoard, type ExBoardChrome } from '@ex-grid/board-react';
import { muiChartChrome } from '@ex-grid/chart-mui';
import { muiChrome } from '@ex-grid/mui';
import { muiPivotChrome } from '@ex-grid/pivot-mui';
import { Alert, Paper, TextField } from '@mui/material';
import { answer, figureCall } from './FigureBoard';

// ExBoard has no Wrapper: each kind of view takes its product's MUI Chrome, made once, outside the component.
const chrome: ExBoardChrome = { grid: muiChrome, pivot: muiPivotChrome, chart: muiChartChrome };

// Under a ThemeProvider whose theme is made with createTheme({ cssVariables: true }): the Board in an element of the
// Wrappers' classes, which map the views' colours, a tone's among them, onto the theme. A figure has no control to dress,
// and takes the theme's text and colours as it stands.
export default function FigureBoardMui(): ReactElement {
    const [call, setCall] = useState(figureCall);
    // What the tool answers the model: the Board said in words and its key figures, or one sentence naming the path and the reason.
    const [answered, setAnswered] = useState(() => answer(figureCall));
    // The tables the answer bound, made once per answer: a new object each render would bind the Board afresh.
    const data = useMemo(() => answered.accepted ? Object.fromEntries(answered.bound.data) : undefined, [answered]);
    return (
        <>
            <TextField label="draw_board call" multiline rows={12} fullWidth slotProps={{ htmlInput: { style: { fontFamily: 'monospace', fontSize: 12 } } }} value={call}
                       onChange={event => { setCall(event.target.value); }} onBlur={() => { setAnswered(answer(call)); }} />
            <Alert role="status" severity={answered.accepted ? 'info' : 'warning'} sx={{ my: 1, whiteSpace: 'pre-wrap' }}>{answered.text}</Alert>
            <Paper variant="outlined" className="mui-ex-grid mui-ex-pivot mui-ex-chart">
                {answered.accepted && data !== undefined
                    ? <ExBoard board={answered.board} data={data} width={900} temporal={Temporal} chrome={chrome} />
                    : null}
            </Paper>
        </>
    );
}
