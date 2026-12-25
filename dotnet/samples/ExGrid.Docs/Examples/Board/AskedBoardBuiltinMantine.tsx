import { useMemo, useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { ExBoard, type ExBoardChrome } from '@ex-grid/board-react';
import { mantineChartChrome } from '@ex-grid/chart-mantine';
import { mantineChrome } from '@ex-grid/mantine';
import { mantinePivotChrome } from '@ex-grid/pivot-mantine';
import { Alert, Paper, Textarea } from '@mantine/core';
import { ai, answer, askedCall } from './AskedBoard';

// ExBoard has no Wrapper: each kind of view takes its product's Mantine Chrome, made once, outside the component.
const chrome: ExBoardChrome = { grid: mantineChrome, pivot: mantinePivotChrome, chart: mantineChartChrome };

// Under a MantineProvider: the Board in an element of the Wrappers' classes, which map the views' colours, a tone's
// among them, onto the theme.
export default function AskedBoardMantine(): ReactElement {
    const [call, setCall] = useState(askedCall);
    // What the tool answers the model: the Board said in words and its key figures, or one sentence naming the path and the reason.
    const [answered, setAnswered] = useState(() => answer(askedCall));
    // The rows with their team, those the AI answered named in `fromAi`, which the workflow's next step takes.
    const [raised, setRaised] = useState<string | undefined>(undefined);
    // The tables the answer bound, made once per answer: a new object each render would bind the Board afresh.
    const data = useMemo(() => answered.accepted ? Object.fromEntries(answered.bound.data) : undefined, [answered]);
    return (
        <>
            <Textarea label="draw_board call" autosize minRows={12} maxRows={12} styles={{ input: { fontFamily: 'monospace', fontSize: 12 } }} value={call}
                      onChange={event => { setCall(event.currentTarget.value); }} onBlur={() => { setAnswered(answer(call)); }} />
            <Alert role="status" color={answered.accepted ? 'blue' : 'yellow'} my="xs" styles={{ message: { whiteSpace: 'pre-wrap' } }}>{answered.text}</Alert>
            <Paper className="mantine-ex-grid mantine-ex-pivot mantine-ex-chart">
                {answered.accepted && data !== undefined
                    ? <ExBoard board={answered.board} data={data} width={940} temporal={Temporal} ai={ai} onOutput={output => { setRaised(output.toJson()); }} chrome={chrome} />
                    : null}
            </Paper>
            <pre role="log" style={{ fontSize: 12, whiteSpace: 'pre-wrap' }}>{raised}</pre>
        </>
    );
}
