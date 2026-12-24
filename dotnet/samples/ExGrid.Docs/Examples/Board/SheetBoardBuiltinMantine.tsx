import { useMemo, useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import type { BoardDiff, BoundBoard } from '@ex-grid/board';
import { ExBoard, type ExBoardChrome } from '@ex-grid/board-react';
import { mantineChrome } from '@ex-grid/mantine';
import { mantinePivotChrome } from '@ex-grid/pivot-mantine';
import { mantineSheetChrome } from '@ex-grid/sheet-mantine';
import { Alert, Button, Paper, Textarea } from '@mantine/core';
import { answer, sheetCall } from './SheetBoard';

// ExBoard has no Wrapper: each kind of view takes its product's Mantine Chrome, made once, outside the component.
const chrome: ExBoardChrome = { grid: mantineChrome, pivot: mantinePivotChrome, sheet: mantineSheetChrome };

const first = answer(sheetCall);
if (!first.accepted) throw new Error(first.text);
const firstBound: BoundBoard = first.bound;

// Under a MantineProvider: the Board in an element of the Wrappers' classes, which map the views' colours onto the theme.
export default function SheetBoardMantine(): ReactElement {
    // The Board drawn now: the first call's, then each accepted call's after it.
    const [drawn, setDrawn] = useState(firstBound);
    const [said, setSaid] = useState({ text: first.text, accepted: true });
    const [call, setCall] = useState(sheetCall);
    // What the user has changed on the Board drawn, as the Board last raised it.
    const [changed, setChanged] = useState<BoardDiff>(() => firstBound.diff);
    // The Diff the answer bound and the tables, made once per answer: a new object each render would bind the Board afresh.
    const diff = useMemo(() => drawn.diff, [drawn]);
    const data = useMemo(() => Object.fromEntries(drawn.data), [drawn]);
    const send = () => {
        // The Board is sent again whole, with what the user changed on the Board drawn: a sheet the user typed into is
        // kept as it stands, and a call that writes it anew is refused, naming what it would lose (ADR-0800).
        const answered = answer(call, { diff: changed, drawn: drawn.board });
        setSaid(answered);
        if (!answered.accepted) return;
        setDrawn(answered.bound);
        setChanged(answered.bound.diff);
    };
    return (
        <>
            <Textarea label="draw_board call" autosize minRows={12} maxRows={12} styles={{ input: { fontFamily: 'monospace', fontSize: 12 } }} value={call}
                      onChange={event => { setCall(event.currentTarget.value); }} />
            <Button my="xs" onClick={send}>Send the call</Button>
            <Alert role="status" color={said.accepted ? 'blue' : 'yellow'} my="xs" styles={{ message: { whiteSpace: 'pre-wrap' } }}>{said.text}</Alert>
            <Paper className="mantine-ex-grid mantine-ex-pivot mantine-ex-sheet">
                <ExBoard board={drawn.board} data={data} diff={diff} onDiff={setChanged} width={900} temporal={Temporal} chrome={chrome} />
            </Paper>
        </>
    );
}
