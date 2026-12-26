import { useMemo, useState, type CSSProperties, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { ExBoard } from '@ex-grid/board-react';
import { ai, answer, askedCall } from './AskedBoard';

// The tone colours are the page's: the Built-in Chrome sets none (ADR-0721).
const tones: CSSProperties & Record<'--ex-tone-positive-color' | '--ex-tone-negative-color', string> = {
    '--ex-tone-positive-color': 'light-dark(#1a7f37, #4ac26b)',
    '--ex-tone-negative-color': 'light-dark(#cf222e, #ff7b72)',
};

export default function AskedBoardBuiltin(): ReactElement {
    const [call, setCall] = useState(askedCall);
    // What the tool answers the model: the Board said in words and its key figures, or one sentence naming the path and the reason.
    const [answered, setAnswered] = useState(() => answer(askedCall));
    // The rows with their team, those the AI answered named in `fromAi`, which the workflow's next step takes.
    const [raised, setRaised] = useState<string | undefined>(undefined);
    // The tables the answer bound, made once per answer: a new object each render would bind the Board afresh.
    const data = useMemo(() => answered.accepted ? Object.fromEntries(answered.bound.data) : undefined, [answered]);
    return (
        <>
            <textarea rows={12} style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }} value={call}
                      onChange={event => { setCall(event.target.value); }} onBlur={() => { setAnswered(answer(call)); }} />
            <p role="status" style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>{answered.text}</p>
            <div style={tones}>
                {answered.accepted && data !== undefined
                    ? <ExBoard board={answered.board} data={data} width={940} temporal={Temporal} ai={ai} onOutput={output => { setRaised(output.toJson()); }} />
                    : null}
            </div>
            <pre role="log" style={{ fontSize: 12, whiteSpace: 'pre-wrap' }}>{raised}</pre>
        </>
    );
}
