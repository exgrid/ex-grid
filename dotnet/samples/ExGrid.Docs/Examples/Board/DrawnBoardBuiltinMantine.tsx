import { useMemo, useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import type { BoardDiff } from '@ex-grid/board';
import { ExBoard, type ExBoardChrome } from '@ex-grid/board-react';
import { mantineChrome } from '@ex-grid/mantine';
import { Alert, Paper, Textarea } from '@mantine/core';
import { answer, drawnCall } from './DrawnBoard';

// ExBoard has no Wrapper: a grid view takes ExGrid's Mantine Chrome, made once, outside the component.
const chrome: ExBoardChrome = { grid: mantineChrome };

// Under a MantineProvider: the Board in an element of the Wrapper's class, which maps the views' colours onto the theme.
export default function DrawnBoardMantine(): ReactElement {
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
            <Textarea label="draw_board call" autosize minRows={12} maxRows={12} styles={{ input: { fontFamily: 'monospace', fontSize: 12 } }} value={call}
                      onChange={event => { setCall(event.currentTarget.value); }} onBlur={read} />
            <Paper className="mantine-ex-grid">
                {answered.accepted && data !== undefined
                    ? <ExBoard board={answered.board} data={data} onDiff={tell} width={840} temporal={Temporal} chrome={chrome} />
                    : null}
            </Paper>
            <Alert role="status" color={answered.accepted ? 'blue' : 'yellow'} my="xs" styles={{ message: { whiteSpace: 'pre-wrap' } }}>{told}</Alert>
        </>
    );
}
