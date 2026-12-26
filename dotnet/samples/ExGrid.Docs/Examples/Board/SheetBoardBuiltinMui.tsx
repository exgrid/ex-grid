import { useMemo, useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import type { BoardDiff, BoundBoard } from '@ex-grid/board';
import { ExBoard, type ExBoardChrome } from '@ex-grid/board-react';
import { muiChrome } from '@ex-grid/mui';
import { muiPivotChrome } from '@ex-grid/pivot-mui';
import { muiSheetChrome } from '@ex-grid/sheet-mui';
import { Alert, Button, Paper, Stack, TextField } from '@mui/material';
import { answer, readCells, sheetCall } from './SheetBoard';

// ExBoard has no Wrapper: each kind of view takes its product's MUI Chrome, made once, outside the component.
const chrome: ExBoardChrome = { grid: muiChrome, pivot: muiPivotChrome, sheet: muiSheetChrome };

const first = answer(sheetCall);
if (!first.accepted) throw new Error(first.text);
const firstBound: BoundBoard = first.bound;

// Under a ThemeProvider whose theme is made with createTheme({ cssVariables: true }): the Board in an element of the
// Wrappers' classes, which map the views' colours onto the theme.
export default function SheetBoardMui(): ReactElement {
    // The Board drawn now: the first call's, then each accepted call's after it.
    const [drawn, setDrawn] = useState(firstBound);
    const [said, setSaid] = useState({ text: first.text, accepted: true });
    const [call, setCall] = useState(sheetCall);
    // The cells asked about, and what read_sheet answers of them.
    const [cells, setCells] = useState('plan!E3');
    const [read, setRead] = useState('');
    // What the user has changed on the Board drawn, as the Board last raised it.
    const [changed, setChanged] = useState<BoardDiff>(() => firstBound.diff);
    // The Diff the answer bound and the tables, made once per answer: a new object each render would bind the Board afresh.
    const diff = useMemo(() => drawn.diff, [drawn]);
    const data = useMemo(() => Object.fromEntries(drawn.data), [drawn]);
    const send = () => {
        // The Board is sent again whole, with what the user changed on the Board drawn: what the user
        // typed into a sheet is laid over the new one, and a cell both changed is refused by its address (ADR-0804).
        const answered = answer(call, { diff: changed, drawn: drawn.board });
        setSaid(answered);
        if (!answered.accepted) return;
        setDrawn(answered.bound);
        setChanged(answered.bound.diff);
    };
    return (
        <>
            <TextField label="draw_board call" multiline rows={12} fullWidth slotProps={{ htmlInput: { style: { fontFamily: 'monospace', fontSize: 12 } } }} value={call}
                       onChange={event => { setCall(event.target.value); }} />
            <Button variant="contained" sx={{ my: 1 }} onClick={send}>Send the call</Button>
            <Alert role="status" severity={said.accepted ? 'info' : 'warning'} sx={{ my: 1, whiteSpace: 'pre-wrap' }}>{said.text}</Alert>
            <Paper variant="outlined" className="mui-ex-grid mui-ex-pivot mui-ex-sheet">
                <ExBoard board={drawn.board} data={data} diff={diff} onDiff={setChanged} reviewChanges width={900} temporal={Temporal} chrome={chrome} />
            </Paper>
            <Stack direction="row" spacing={1} sx={{ my: 1 }}>
                <TextField size="small" label="Cells" value={cells} onChange={event => { setCells(event.target.value); }} />
                <Button variant="outlined" onClick={() => { setRead(readCells(cells, drawn.board, changed)); }}>Read the cells</Button>
            </Stack>
            {read === '' ? null : <Alert severity="info" icon={false} sx={{ whiteSpace: 'pre-wrap' }}>{read}</Alert>}
        </>
    );
}
