import { answerBoardSpec, type BoardDiff, type BoardSpecAnswer } from '@ex-grid/board';
import { createSnapshot, ticksFromText, type Snapshot } from '@ex-grid/data';

/** A draw_board call that draws on its chart, and lets the user: a stop the user named, how far the fund came, and where it turned. */
export const drawnCall = `{"board": {"version": 1, "title": "Fund, 24 December",
  "inputs": {"nav": {"columns": [{"name": "day", "type": "date"}, {"name": "nav", "type": "double"}]}},
  "views": [{"id": "nav", "title": "Net asset value", "chart": {"version": 1,
    "axis": {"values": "dates"},
    "series": [{"id": "nav", "name": "NAV", "kind": "level", "data": "nav", "x": "day", "y": "nav", "fromZero": false, "format": "0.00"}],
    "sketches": [
      {"kind": "level", "from": {"value": 98.5}, "text": "Stop", "tone": "negative"},
      {"kind": "measure", "from": {"at": "2026-10-12", "series": "nav"}, "to": {"at": "2026-11-19", "series": "nav"}},
      {"kind": "note", "from": {"at": "2026-11-20", "series": "nav"}, "text": "Rates decision"}]}}],
  "layout": [{"views": ["nav"], "height": 380}]},
 "data": {"nav": "h-7e40"}}`;

// The table behind the handle: the fund's value on each of sixty weekdays, up until the note's day and down after it.
const days: string[] = [];
const values: number[] = [];
let value = 100_000;
for (let day = 1; days.length < 60; day++) {
    const date = new Date(Date.UTC(2026, 9, day));
    if ([0, 6].includes(date.getUTCDay())) continue;
    const i = days.length;
    days.push(date.toISOString().slice(0, 10));
    values.push(value / 1_000);
    value += (i < 35 ? 150 : -95) + ((i * i * 37) % 401) - 200;
}
const nav: Snapshot = createSnapshot({
    columns: [
        { name: 'day', kind: 'date', values: days.map(day => ticksFromText(day)) },
        { name: 'nav', kind: 'double', values },
    ],
});

/** What the tool answers the model, given what the user has drawn since on the Board of the same call: its figures end with all that is drawn, and before them it says how
 * much of that is the user's; or one sentence naming the path and the reason. */
export function answer(call: string, drawn?: BoardDiff): BoardSpecAnswer {
    return answerBoardSpec(call, handle => handle === 'h-7e40' ? nav : undefined, drawn === undefined ? {} : { diff: drawn });
}
