import { answerBoardSpec, type BoardSpecAnswer } from '@ex-grid/board';
import { createSnapshot, decimalFromText, ticksFromText, type Snapshot } from '@ex-grid/data';

/** A draw_board call whose grid has columns the user fills in: a decision, the amount agreed and a note, kept beside the data
 * by each break's id; a pivot follows, and every row filled in is handed on. */
export const entryCall = `{"board": {"version": 1, "title": "Breaks to settle",
  "inputs": {"breaks": {"columns": [
      {"name": "breakId", "type": "text"}, {"name": "desk", "type": "text"},
      {"name": "raised", "type": "date"}, {"name": "amount", "type": "decimal"}],
    "key": ["breakId"],
    "entered": [
      {"name": "decision", "type": "text", "choices": ["Approve", "Reject", "Ask"]},
      {"name": "agreed", "type": "decimal", "startsAs": "amount"},
      {"name": "note", "type": "text"}],
    "computed": [{"name": "change", "formula": "=[@agreed]-[@amount]"}]}},
  "views": [
    {"id": "blotter", "title": "Breaks", "grid": {"data": "breaks",
      "columns": [{"column": "breakId", "header": "Break", "width": 80}, {"column": "desk", "header": "Desk", "width": 80},
                  {"column": "raised", "header": "Raised", "width": 130, "format": "yyyy-mm-dd"},
                  {"column": "amount", "header": "Amount", "width": 110, "format": "#,##0.00", "tone": "sign"},
                  {"column": "decision", "header": "Decision", "width": 130},
                  {"column": "agreed", "header": "Agreed", "width": 110, "format": "#,##0.00", "tone": "sign"},
                  {"column": "change", "header": "Change", "width": 100, "format": "#,##0.00"},
                  {"column": "note", "header": "Note", "width": 200}]}},
    {"id": "decided", "title": "By decision", "pivot": {"data": "breaks", "layout": {"version": 1,
      "rows": [{"field": "decision"}],
      "values": [{"field": "breakId", "caption": "Breaks", "aggregation": "count"},
                 {"field": "agreed", "caption": "Total agreed", "aggregation": "sum", "numberFormat": "#,##0.00"}]}}}],
  "layout": [{"views": ["blotter"], "height": 300}, {"views": ["decided"], "height": 190}],
  "outputs": {"decisions": {"from": "blotter", "entered": true, "confirm": "Send decisions"}}},
 "data": {"breaks": "h-41c7"}}`;

// The table behind the handle: ten breaks, each value worked out from the break's number.
const desks = ['Rates', 'FX', 'Credit'];
const numbers = Array.from({ length: 10 }, (_, i) => i);
const named = (names: readonly string[], of: (i: number) => number) => numbers.map(i => {
    const name = names[of(i)];
    if (name === undefined) throw new RangeError(`There is no name ${String(of(i))}.`);
    return name;
});
const breaks: Snapshot = createSnapshot({
    columns: [
        { name: 'breakId', kind: 'text', values: numbers.map(i => `B-${String(101 + i)}`) },
        { name: 'desk', kind: 'text', values: named(desks, i => i % 3) },
        { name: 'raised', kind: 'date', values: numbers.map(i => ticksFromText(`2026-12-${String(1 + i).padStart(2, '0')}`)) },
        { name: 'amount', kind: 'decimal', values: numbers.map(i => decimalFromText(String(i * 7_919 % 9_001 - 4_200 + 0.5))) },
    ],
});

/** What the tool answers the model: the Board said in words, the columns the user fills in among them, then its key figures;
 * or one sentence naming the path and the reason. */
export function answer(call: string): BoardSpecAnswer {
    return answerBoardSpec(call, handle => handle === 'h-41c7' ? breaks : undefined);
}
