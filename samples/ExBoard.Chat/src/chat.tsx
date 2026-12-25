// The page half of the chat: what the user types goes to the server, which talks to the model; what comes back is the
// model's turn, said as its steps, and the draw_board call the tool accepted, which the page binds to its own tables
// and draws. Nothing here holds a key, and the model's call names its data by handle, so no rows travel through it.
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { BoardDiff, answerBoardSpec, type BoundBoard } from '@ex-grid/board';
import { ExBoard } from '@ex-grid/board-react';
import { recordedTurns } from '../server/recorded';
import { tables } from './tables';
import type { ChatRequest, ChatResponse, ChatStep } from './wire';

const replay = __EXBOARD_CHAT_REPLAY__;

/** The width the Board is laid out at: the page's own choice, as any host's. */
const boardWidth = 1000;

type Entry =
    | { readonly kind: 'user'; readonly text: string }
    | { readonly kind: 'step'; readonly step: ChatStep; readonly answer?: Extract<ChatStep, { kind: 'result' }> }
    | { readonly kind: 'error'; readonly text: string };

/** What the page drew last: the call, its Board bound to the tables, and what the user has changed on it since. */
interface Drawn {
    readonly call: string;
    readonly bound: BoundBoard;
}

/** Each call paired with the answer that follows it, so the log shows one line per call. */
function entriesOf(steps: readonly ChatStep[]): Entry[] {
    const entries: Entry[] = [];
    for (let at = 0; at < steps.length; at++) {
        const step = steps[at];
        if (step === undefined) throw new Error('Internal: a step out of range.');
        const next = steps[at + 1];
        if (step.kind === 'call' && next?.kind === 'result') {
            entries.push({ kind: 'step', step, answer: next });
            at++;
        } else {
            entries.push({ kind: 'step', step });
        }
    }
    return entries;
}

/** The handle a describe_data call names, said after the tool's name; nothing when the call names none it could read. */
function handleOf(input: string): string {
    const call: unknown = JSON.parse(input);
    if (typeof call !== 'object' || call === null || !('data' in call) || typeof call.data !== 'string') return '';
    return ` ${call.data}`;
}

function Step({ step, answer }: { readonly step: ChatStep; readonly answer: Extract<ChatStep, { kind: 'result' }> | undefined }): ReactElement {
    if (step.kind === 'text') return <div className="chat-text">{step.text}</div>;
    if (step.kind === 'result') return <div className="chat-text">{step.text}</div>;
    const refused = answer !== undefined && !answer.accepted;
    const said = answer === undefined ? '' : refused ? ' → refused' : step.name === 'draw_board' ? ' → drawn' : step.name === 'read_sheet' ? ' → read' : ' → described';
    // A describe_data call is short enough to name its handle; a Board is shown when opened.
    const handle = step.name === 'describe_data' ? handleOf(step.input) : '';
    return (
        <details className={`chat-call${refused ? ' chat-call-refused' : ''}`}>
            <summary>{step.name}{handle}{said}</summary>
            <pre>{step.input}</pre>
            {answer === undefined ? null : <pre>{answer.text}</pre>}
        </details>
    );
}

export function Chat(): ReactElement {
    const [text, setText] = useState(replay ? recordedTurns[0]?.request ?? '' : ''); // oxlint-disable-line ex-grid/no-stand-in-default -- an empty box when nothing is recorded
    const [entries, setEntries] = useState<Entry[]>([]);
    const [messages, setMessages] = useState<readonly unknown[]>([]);
    const [model, setModel] = useState<string | undefined>(undefined);
    const [waiting, setWaiting] = useState(false);
    const [drawn, setDrawn] = useState<Drawn | undefined>(undefined);
    // What the user has changed on the Board drawn, as the Board last raised it (ADR-0722).
    const changed = useRef<BoardDiff>(BoardDiff.empty);
    // Made once per Board drawn: a new object each render would bind the Board afresh.
    const data = useMemo(() => drawn === undefined ? undefined : Object.fromEntries(drawn.bound.data), [drawn]);
    const diff = useMemo(() => drawn?.bound.diff, [drawn]);
    // The log keeps its latest message in sight, as a chat does.
    const log = useRef<HTMLDivElement>(null);
    useEffect(() => {
        log.current?.scrollTo({ top: log.current.scrollHeight });
    }, [entries, waiting]);

    const send = async (): Promise<void> => {
        const asked = text.trim();
        if (asked === '' || waiting) return;
        setText('');
        setWaiting(true);
        setEntries(before => [...before, { kind: 'user', text: asked }]);
        const request: ChatRequest = {
            messages: [...messages, { role: 'user', content: asked }],
            ...(drawn === undefined ? {} : { drawn: { call: drawn.call, diff: changed.current.toJson() } }),
        };
        try {
            const response = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request) });
            const answered = await response.json() as ChatResponse | { readonly error: string };
            if (!('steps' in answered)) {
                setEntries(before => [...before, { kind: 'error', text: answered.error }]);
                return;
            }
            setModel(answered.model);
            setMessages(answered.messages);
            // The replay puts its next recorded request in the box, for the user to send or change.
            if (replay) setText(recordedTurns[answered.messages.filter(message => typeof (message as { content?: unknown }).content === 'string').length]?.request ?? ''); // oxlint-disable-line ex-grid/no-stand-in-default -- an empty box once the recording has ended
            const added: Entry[] = entriesOf(answered.steps);
            if (answered.drawn !== undefined) {
                // The page binds the accepted call to its own tables, as the server did to answer it.
                const again = drawn === undefined ? {} : { diff: changed.current, drawn: drawn.bound.board };
                const bound = answerBoardSpec(answered.drawn, tables, again);
                if (bound.accepted) {
                    changed.current = bound.bound.diff;
                    setDrawn({ call: answered.drawn, bound: bound.bound });
                } else {
                    added.push({ kind: 'error', text: `The page could not draw the Board the server accepted: ${bound.text}` });
                }
            }
            if (answered.error !== undefined) added.push({ kind: 'error', text: answered.error });
            setEntries(before => [...before, ...added]);
        } catch (error) {
            setEntries(before => [...before, { kind: 'error', text: error instanceof Error ? error.message : String(error) }]);
        } finally {
            setWaiting(false);
        }
    };

    return (
        <div className="chat-app">
            <section className="chat-side">
                <header className="chat-head">
                    <h1>ExBoard chat</h1>
                    {replay
                        ? <span className="chat-mode chat-mode-replay">Replay of a recorded conversation</span>
                        : <span className="chat-mode chat-mode-live">Live{model === undefined ? '' : `: ${model}`}</span>}
                    <p className="chat-mode-note">
                        {replay
                            ? 'No model is asked. Each call and reply is the one Claude Haiku wrote for this conversation, played as written; each tool answers afresh.'
                            : 'Each message asks the model; the server answers its tool calls over the tables it holds.'}
                    </p>
                </header>
                <div className="chat-log" role="log" ref={log}>
                    {entries.map((entry, at) => entry.kind === 'user'
                        ? <div key={at} className="chat-user">{entry.text}</div>
                        : entry.kind === 'error'
                            ? <div key={at} className="chat-error" role="alert">{entry.text}</div>
                            : <Step key={at} step={entry.step} answer={entry.answer} />)}
                    {waiting ? <div className="chat-waiting">{replay ? 'Replaying…' : 'Asking the model…'}</div> : null}
                </div>
                <form className="chat-input" onSubmit={event => { event.preventDefault(); void send(); }}>
                    <textarea rows={4} value={text} aria-label="Message" placeholder="Ask for a view of the trades"
                              onChange={event => { setText(event.target.value); }}
                              onKeyDown={event => {
                                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                                      event.preventDefault();
                                      void send();
                                  }
                              }} />
                    <button type="submit" disabled={waiting || text.trim() === ''}>Send</button>
                </form>
            </section>
            <main className="chat-board">
                {drawn === undefined || data === undefined
                    ? <p className="chat-board-empty">The Board the model draws appears here.</p>
                    // A chart is drawn at the width it is told; grids and pivots stretch to their box, so the box is that width too.
                    : <div style={{ width: boardWidth }}>
                        <ExBoard board={drawn.bound.board} data={data} diff={diff} onDiff={next => { changed.current = next; }}
                                 width={boardWidth} temporal={Temporal} />
                    </div>}
            </main>
        </div>
    );
}
