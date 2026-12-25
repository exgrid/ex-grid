import { useMemo, useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { BoardDiff, boardInput, readBoard, type BoardAi } from '@ex-grid/board';
import { ExBoard } from '@ex-grid/board-react';
import { DemoNav } from '../demo-nav';

const board = readBoard(`{"version": 1, "title": "Complaints to route",
 "inputs": {"complaints": {"columns": [{"name": "id", "type": "text"}, {"name": "comment", "type": "text"}],
   "key": ["id"],
   "entered": [{"name": "team", "type": "text", "choices": ["Billing", "Delivery", "Product"], "ask": "Which team should handle this complaint?", "reads": ["comment"]}]}},
 "views": [
   {"id": "list", "title": "Complaints", "grid": {"data": "complaints",
     "columns": [{"column": "id", "header": "No.", "width": 80}, {"column": "comment", "header": "Comment", "width": 300}, {"column": "team", "header": "Team", "width": 120}]}},
   {"id": "teams", "title": "By team", "pivot": {"data": "complaints", "layout": {"version": 1, "rows": [{"field": "team"}],
     "values": [{"field": "id", "caption": "Complaints", "aggregation": "count"}]}}}],
 "layout": [{"views": ["list"], "height": 330}, {"views": ["teams"], "height": 190}],
 "outputs": {"routed": {"from": "list", "entered": true, "confirm": "Send to the teams"}}}`);
const complaints = boardInput(board, 'complaints');
if (complaints === undefined) throw new Error('The Board declares no input \'complaints\'.');

// Nine complaints, the fourth of which tells no team.
const comments = ['Charged twice', 'Came a week late', 'The handle broke', 'Please call me', 'Wrong address on the bill', 'Left in the rain', 'No sound', 'Refund not paid', 'Never came'];
const data = Object.freeze({ complaints: complaints.fromJson(JSON.stringify(comments.map((comment, i) => ({ id: `C-${String(1 + i)}`, comment })))) });
const teams = new Map<string, string>([['Charged twice', 'Billing'], ['Came a week late', 'Delivery'], ['The handle broke', 'Product'], ['Wrong address on the bill', 'Billing'],
    ['Left in the rain', 'Delivery'], ['No sound', 'Product'], ['Refund not paid', 'Billing'], ['Never came', 'Delivery']]);

/** A Board one of whose columns an AI fills in, row by row (ADR-0893), by a stand-in which answers a batch of four each time the
 * page's button is pressed, so that nothing here waits for a clock. The Board can be drawn anew over what it keeps. */
export function BoardAsked(): ReactElement {
    const [raised, setRaised] = useState<string | undefined>(undefined);
    const [diff, setDiff] = useState<string | undefined>(undefined);
    const [drawn, setDrawn] = useState(0);
    const [waiting] = useState<(() => void)[]>(() => []);
    const [out, setOut] = useState(0);
    const ai = useMemo<BoardAi>(() => ({
        batch: 4,
        parallel: 1,
        ask: ({ prompt }) => new Promise((resolve, reject) => {
            const answers = prompt.split('\n').filter(line => line.startsWith('{"row":')).map((line, i) => {
                const known = [...teams].find(([comment]) => line.includes(JSON.stringify(comment)));
                return { row: i + 1, value: known === undefined ? null : known[1] };
            });
            waiting.push(() => { resolve({ answers }); }, () => { reject(new Error('Too many requests.')); });
            setOut(waiting.length / 2);
        }),
    }), [waiting]);
    const end = (failing: boolean): void => {
        const [answer, fail] = waiting.splice(0, 2);
        setOut(waiting.length / 2);
        (failing ? fail : answer)?.();
    };
    const [laid, setLaid] = useState<BoardDiff | undefined>(undefined);
    return (
        <>
            <DemoNav route="board-asked" />
            <h1>A column an AI fills in</h1>
            <button type="button" id="answer" onClick={() => { end(false); }}>The model answers</button>
            <button type="button" id="fail" onClick={() => { end(true); }}>The model fails</button>
            <button type="button" id="again" onClick={() => { setLaid(diff === undefined ? undefined : BoardDiff.read(diff)); setDrawn(drawn + 1); }}>Draw again</button>
            <span id="out">{out}</span>
            <ExBoard key={drawn} board={board} data={data} width={700} temporal={Temporal} ai={ai} {...laid === undefined ? {} : { diff: laid }}
                onDiff={changed => { setDiff(changed.toJson()); }} onOutput={output => { setRaised(output.toJson()); }} />
            <pre id="raised" role="log" style={{ whiteSpace: 'pre-wrap' }}>{raised}</pre>
        </>
    );
}
