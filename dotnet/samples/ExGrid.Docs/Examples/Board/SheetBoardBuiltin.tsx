import { useMemo, useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import type { BoardDiff, BoundBoard } from '@ex-grid/board';
import { ExBoard } from '@ex-grid/board-react';
import { answer, sheetCall } from './SheetBoard';

const first = answer(sheetCall);
if (!first.accepted) throw new Error(first.text);
const firstBound: BoundBoard = first.bound;

export default function SheetBoardBuiltin(): ReactElement {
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
            <textarea rows={12} style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }} value={call}
                      onChange={event => { setCall(event.target.value); }} />
            <button type="button" onClick={send}>Send the call</button>
            <p role="status" style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>{said.text}</p>
            <ExBoard board={drawn.board} data={data} diff={diff} onDiff={setChanged} width={900} temporal={Temporal} />
        </>
    );
}
