import { answerBoardSpec, type BoardAi, type BoardSpecAnswer } from '@ex-grid/board';
import { createSnapshot, type Snapshot } from '@ex-grid/data';

/** A draw_board call whose grid has two columns an AI fills in, row by row: the team a complaint goes to, one of three, and what
 * the customer wants in a few words. A pivot counts the teams, and the rows are handed on once confirmed. */
export const askedCall = `{"board": {"version": 1, "title": "Complaints to route",
  "inputs": {"complaints": {"columns": [
      {"name": "id", "type": "text"}, {"name": "product", "type": "text"}, {"name": "comment", "type": "text"}],
    "key": ["id"],
    "entered": [
      {"name": "team", "type": "text", "choices": ["Billing", "Delivery", "Product"],
       "ask": "Which team should handle this complaint?", "reads": ["product", "comment"]},
      {"name": "gist", "type": "text", "ask": "What does the customer want, in five words at most?", "reads": ["comment"]}]}},
  "views": [
    {"id": "list", "title": "Complaints", "grid": {"data": "complaints",
      "columns": [{"column": "id", "header": "No.", "width": 70}, {"column": "product", "header": "Product", "width": 100},
                  {"column": "comment", "header": "Comment", "width": 400},
                  {"column": "team", "header": "Team", "width": 110}, {"column": "gist", "header": "Request", "width": 230}]}},
    {"id": "teams", "title": "By team", "pivot": {"data": "complaints", "layout": {"version": 1,
      "rows": [{"field": "team"}], "values": [{"field": "id", "caption": "Complaints", "aggregation": "count"}]}}}],
  "layout": [{"views": ["list"], "height": 340}, {"views": ["teams"], "height": 180}],
  "outputs": {"routed": {"from": "list", "entered": true, "confirm": "Send to the teams"}}},
 "data": {"complaints": "h-88d2"}}`;

// The table behind the handle, and beside each row what the stand-in below answers for it.
const rows: readonly { readonly product: string; readonly comment: string; readonly team: string | null; readonly gist: string }[] = [
    { product: 'Kettle', comment: 'I was charged twice for the same order.', team: 'Billing', gist: 'Refund the second charge' },
    { product: 'Lamp', comment: 'It arrived a week late and the box was open.', team: 'Delivery', gist: 'Explain a late, open parcel' },
    { product: 'Kettle', comment: 'The handle came off after two days.', team: 'Product', gist: 'Replace a broken handle' },
    { product: 'Radio', comment: 'No sound from the left speaker.', team: 'Product', gist: 'Repair a silent speaker' },
    { product: 'Lamp', comment: 'The invoice still shows my old address.', team: 'Billing', gist: 'Correct the invoice address' },
    { product: 'Radio', comment: 'The driver left it out in the rain.', team: 'Delivery', gist: 'Replace a wet parcel' },
    { product: 'Kettle', comment: 'Please call me back.', team: null, gist: 'Call back' },
    { product: 'Fan', comment: 'The voucher I was promised was not taken off.', team: 'Billing', gist: 'Apply the promised voucher' },
    { product: 'Fan', comment: 'It rattles at full speed.', team: 'Product', gist: 'Fix a rattle' },
    { product: 'Radio', comment: 'Tracking has said out for delivery since Monday.', team: 'Delivery', gist: 'Find a missing parcel' },
    { product: 'Fan', comment: 'You sent a white one, I ordered black.', team: 'Delivery', gist: 'Send the black one' },
    { product: 'Lamp', comment: 'It flickers whenever the fridge starts.', team: 'Product', gist: 'Fix a flicker' },
    { product: 'Kettle', comment: 'My refund has not come after three weeks.', team: 'Billing', gist: 'Pay the late refund' },
    { product: 'Radio', comment: 'The manual is only in German.', team: 'Product', gist: 'Get a manual in English' },
];
const complaints: Snapshot = createSnapshot({
    columns: [
        { name: 'id', kind: 'text', values: rows.map((_, i) => `C-${String(101 + i)}`) },
        { name: 'product', kind: 'text', values: rows.map(row => row.product) },
        { name: 'comment', kind: 'text', values: rows.map(row => row.comment) },
    ],
});

/** What the tool answers the model, for a Board drawn with an AI (`asks`): without one, the call is refused. */
export function answer(call: string): BoardSpecAnswer {
    return answerBoardSpec(call, handle => handle === 'h-88d2' ? complaints : undefined, { asks: true, width: 940 });
}

/** The AI that fills the columns in. An application calls a small model of its own here, through its server, with `prompt` as the
 * message and `schema` as the form of its answer. This page has no model: a stand-in looks each comment up. */
export const ai: BoardAi = {
    batch: 4,
    parallel: 1,
    ask: async ({ prompt, column }) => {
        await new Promise(resolve => { setTimeout(resolve, 700); });
        const asked = prompt.split('\n').filter(line => line.startsWith('{"row":'));
        return {
            answers: asked.map((line, i) => {
                const found = rows.find(row => line.includes(JSON.stringify(row.comment)));
                if (found === undefined) throw new Error('There is no such comment.');
                return { row: i + 1, value: column === 'team' ? found.team : found.gist };
            }),
        };
    },
};
