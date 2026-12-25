import { useMemo, useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { ExBoard } from '@ex-grid/board-react';
import { answer, pivotChartCall } from './PivotChartBoard';

export default function PivotChartBoardBuiltin(): ReactElement {
    const [call, setCall] = useState(pivotChartCall);
    // What the tool answers the model: the Board said in words and its key figures, or one sentence naming the path and the reason.
    const [answered, setAnswered] = useState(() => answer(pivotChartCall));
    // The tables the answer bound, made once per answer: a new object each render would bind the Board afresh.
    const data = useMemo(() => answered.accepted ? Object.fromEntries(answered.bound.data) : undefined, [answered]);
    return (
        <>
            <textarea rows={12} style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }} value={call}
                      onChange={event => { setCall(event.target.value); }} onBlur={() => { setAnswered(answer(call)); }} />
            <p role="status" style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>{answered.text}</p>
            <div>
                {answered.accepted && data !== undefined
                    ? <ExBoard board={answered.board} data={data} width={840} temporal={Temporal} />
                    : null}
            </div>
        </>
    );
}
