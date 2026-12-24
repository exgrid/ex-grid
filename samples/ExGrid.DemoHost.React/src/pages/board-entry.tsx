import { useState, type CSSProperties, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { boardInput, readBoard } from '@ex-grid/board';
import { ExBoard } from '@ex-grid/board-react';
import { DemoNav } from '../demo-nav';

const board = readBoard(`{"version": 1, "title": "This week's breaks",
 "inputs": {"breaks": {"columns": [{"name": "breakId", "type": "text"}, {"name": "desk", "type": "text"}, {"name": "raised", "type": "date"}, {"name": "amount", "type": "decimal"}],
   "key": ["breakId"],
   "entered": [{"name": "decision", "type": "text", "choices": ["Approve", "Reject", "Hold"]}, {"name": "agreed", "type": "decimal", "startsAs": "amount"},
               {"name": "due", "type": "date"}, {"name": "note", "type": "text"}],
   "computed": [{"name": "change", "formula": "=[@agreed]-[@amount]"}]}},
 "views": [
   {"id": "blotter", "title": "Breaks to decide", "grid": {"data": "breaks",
     "columns": [{"column": "breakId", "header": "Break", "pinned": true, "width": 80}, {"column": "desk", "header": "Desk"}, {"column": "amount", "header": "Amount", "format": "#,##0.00"},
                 {"column": "decision", "header": "Decision", "width": 120}, {"column": "agreed", "header": "Agreed", "format": "#,##0.00", "width": 120},
                 {"column": "change", "header": "Change", "format": "#,##0.00", "tone": "sign"}, {"column": "due", "header": "Due", "width": 130}, {"column": "note", "header": "Note", "width": 200}]}},
   {"id": "decided", "title": "By decision", "pivot": {"data": "breaks", "layout": {"version": 1, "rows": [{"field": "decision"}],
     "values": [{"field": "breakId", "caption": "Breaks", "aggregation": "count"}, {"field": "agreed", "caption": "Total agreed", "aggregation": "sum", "numberFormat": "#,##0.00"}]}}},
   {"id": "total", "title": "Agreed in all", "figure": {"data": "breaks", "column": "agreed", "aggregation": "sum", "format": "#,##0.00"}}],
 "layout": [{"views": ["blotter"], "height": 330}, {"views": ["decided", "total"], "widths": [2, 1], "height": 190}],
 "outputs": {"decisions": {"from": "blotter", "entered": true, "confirm": "Send decisions"}}}`);
const breaks = boardInput(board, 'breaks');
if (breaks === undefined) throw new Error('The Board declares no input \'breaks\'.');

// Twenty-four breaks, every value computed from the break's number, so every load, and the Blazor hosts' page, is the same.
const desks = ['Rates', 'FX', 'Credit'] as const;
const data = Object.freeze({
    breaks: breaks.fromJson(JSON.stringify(Array.from({ length: 24 }, (_, i) => ({
        breakId: `B-${String(1 + i)}`, desk: desks[i % 3], raised: `2026-12-${String(14 + i % 5)}`, amount: `${String((i * 7919) % 9001 - 3000)}.50`,
    })))),
});

// The host's colours for a tone, which is none until a page says so (ADR-0721).
const tones: CSSProperties & Record<'--ex-tone-positive-color' | '--ex-tone-negative-color', string> = {
    '--ex-tone-positive-color': 'light-dark(#1b7f3b, #56d364)', '--ex-tone-negative-color': 'light-dark(#c62828, #f85149)',
};

/** A Board whose user fills in columns the data does not have (ADR-0806): a decision out of three, an amount which starts as the
 * data's, a date and a note, which the pivot and the total under the grid follow, and which a press hands on. */
export function BoardEntry(): ReactElement {
    const [raised, setRaised] = useState<string | undefined>(undefined);
    return (
        <>
            <DemoNav route="board-entry" />
            <h1>Columns to fill in</h1>
            <div style={tones}>
                <ExBoard board={board} data={data} width={1100} temporal={Temporal} onOutput={output => { setRaised(output.toJson()); }} />
            </div>
            <pre id="raised" role="log" style={{ whiteSpace: 'pre-wrap' }}>{raised}</pre>
        </>
    );
}
