import { useMemo, useState, type CSSProperties, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import type { BoardDiff, BoundBoard } from '@ex-grid/board';
import { ExBoard } from '@ex-grid/board-react';
import { answer, byValueCall, nextCall } from './BoardToolCall';

// The tone colours are the page's: the Built-in Chrome sets none (ADR-0721).
const tones: CSSProperties & Record<'--ex-tone-positive-color' | '--ex-tone-negative-color', string> = {
    '--ex-tone-positive-color': 'light-dark(#1a7f37, #4ac26b)',
    '--ex-tone-negative-color': 'light-dark(#cf222e, #ff7b72)',
};

const first = answer(byValueCall);
if (!first.accepted) throw new Error(first.text);
const firstBound: BoundBoard = first.bound;

export default function BoardRedrawBuiltin(): ReactElement {
    // The Board drawn now: the first call's, then each accepted call's after it.
    const [drawn, setDrawn] = useState(firstBound);
    const [said, setSaid] = useState(first.text);
    const [call, setCall] = useState(nextCall);
    // What the user has changed on the Board drawn, as the Board last raised it.
    const [changed, setChanged] = useState<BoardDiff>(() => firstBound.diff);
    // The Diff the answer bound and the tables, made once per answer: a new object each render would bind the Board afresh.
    const diff = useMemo(() => drawn.diff, [drawn]);
    const data = useMemo(() => Object.fromEntries(drawn.data), [drawn]);
    const send = () => {
        // The Board is sent again whole, with what the user changed on the Board drawn (ADR-0722).
        const answered = answer(call, { diff: changed, drawn: drawn.board });
        setSaid(answered.text);
        if (!answered.accepted) return;
        setDrawn(answered.bound);
        setChanged(answered.bound.diff);
    };
    return (
        <>
            <textarea rows={10} style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }} value={call}
                      onChange={event => { setCall(event.target.value); }} />
            <button type="button" onClick={send}>Send the call again</button>
            <p role="status" style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>{said}</p>
            <div style={tones}>
                <ExBoard board={drawn.board} data={data} diff={diff} onDiff={setChanged} width={900} temporal={Temporal} />
            </div>
        </>
    );
}
