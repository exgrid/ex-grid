import { useMemo, useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { ExBoard, type ExBoardChrome } from '@ex-grid/board-react';
import { mantineSheetChrome } from '@ex-grid/sheet-mantine';
import { Alert, Paper, Textarea } from '@mantine/core';
import { answer, limitsCall } from './HighlightSheet';

// ExBoard has no Wrapper: a sheet view takes ExSheet's Mantine Chrome, made once, outside the component.
const chrome: ExBoardChrome = { sheet: mantineSheetChrome };

// Under a MantineProvider: the Board in an element of the Wrapper's class, which maps the views' colours onto the theme.
export default function HighlightSheetMantine(): ReactElement {
    const [call, setCall] = useState(limitsCall);
    // What the tool answers the model: the Board said in words and its key figures, or one sentence naming the path and the reason.
    const [answered, setAnswered] = useState(() => answer(limitsCall));
    // The tables the answer bound, made once per answer: a new object each render would bind the Board afresh.
    const data = useMemo(() => answered.accepted ? Object.fromEntries(answered.bound.data) : undefined, [answered]);
    return (
        <>
            <Textarea label="draw_board call" autosize minRows={12} maxRows={12} styles={{ input: { fontFamily: 'monospace', fontSize: 12 } }} value={call}
                      onChange={event => { setCall(event.currentTarget.value); }} onBlur={() => { setAnswered(answer(call)); }} />
            <Alert role="status" color={answered.accepted ? 'blue' : 'yellow'} my="xs" styles={{ message: { whiteSpace: 'pre-wrap' } }}>{answered.text}</Alert>
            <Paper className="mantine-ex-grid">
                {answered.accepted && data !== undefined
                    ? <ExBoard board={answered.board} data={data} width={840} temporal={Temporal} chrome={chrome} />
                    : null}
            </Paper>
        </>
    );
}
