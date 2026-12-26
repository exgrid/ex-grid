import { useMemo, useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import type { BoardDiff } from '@ex-grid/board';
import { ExBoard } from '@ex-grid/board-react';
import { answer, drawnCall } from './DrawnBoard';

export default function DrawnBoardBuiltin(): ReactElement {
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
            <textarea rows={12} style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }} value={call}
                      onChange={event => { setCall(event.target.value); }} onBlur={read} />
            <div>
                {answered.accepted && data !== undefined
                    ? <ExBoard board={answered.board} data={data} onDiff={tell} width={840} temporal={Temporal} />
                    : null}
            </div>
            <p role="status" style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>{told}</p>
        </>
    );
}
