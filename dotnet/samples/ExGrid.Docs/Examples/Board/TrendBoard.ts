import { answerBoardSpec, type BoardSpecAnswer } from '@ex-grid/board';
import { createSnapshot, decimalFromText, ticksOf, type Snapshot } from '@ex-grid/data';

/** A draw_board call whose grids draw a small line, or small columns, beside a number: a long table's by its months, and a wide
 * one's from its columns. */
export const trendCall = `{"board": {"version": 1, "title": "How each one got there",
  "inputs": {
    "trades": {"columns": [{"name": "desk", "type": "text"}, {"name": "trader", "type": "text"}, {"name": "day", "type": "date"},
      {"name": "pnl", "type": "decimal"}, {"name": "notional", "type": "decimal"}]},
    "flows": {"columns": [{"name": "client", "type": "text"}, {"name": "jan", "type": "decimal"}, {"name": "feb", "type": "decimal"},
      {"name": "mar", "type": "decimal"}, {"name": "apr", "type": "decimal"}, {"name": "may", "type": "decimal"}, {"name": "jun", "type": "decimal"}]}},
  "views": [
    {"id": "desks", "title": "Desks, 2026 by month", "grid": {"data": "trades", "groupBy": ["desk"],
      "columns": [{"column": "desk", "header": "Desk", "width": 140}, {"column": "trader", "header": "Trader"}, {"column": "day", "header": "Day", "format": "yyyy-mm-dd"},
        {"column": "pnl", "header": "P&L", "format": "#,##0", "aggregation": "sum", "trend": {"by": "day", "every": "month"}},
        {"column": "notional", "header": "Notional", "format": "#,##0", "aggregation": "sum", "trend": {"by": "day", "every": "month", "as": "columns"}}]}},
    {"id": "clients", "title": "Net flow by client, January to June", "grid": {"data": "flows",
      "columns": [{"column": "client", "header": "Client", "width": 140},
        {"column": "jun", "header": "June", "format": "#,##0", "trend": {"of": ["jan", "feb", "mar", "apr", "may", "jun"], "as": "columns"}}]}}],
  "layout": [{"views": ["desks"], "height": 260}, {"views": ["clients"], "height": 190}]},
 "data": {"trades": "h-7d20", "flows": "h-7d21"}}`;

// The tables behind the handles: a trade a day, and a client's flow in six columns, one of them without its March.
const desks = ['Rates', 'FX', 'Credit'];
const traders = ['Ann', 'Bob', 'Cho', 'Dan', 'Eve', 'Fay'];
const ticksPerDay = 864_000_000_000n;
const numbers = Array.from({ length: 360 }, (_, i) => i);
const named = (names: readonly string[]) => numbers.map(i => {
    const name = names[i % names.length];
    if (name === undefined) throw new RangeError(`There is no name ${String(i)}.`);
    return name;
});
const decimals = (of: (i: number) => number) => numbers.map(i => decimalFromText(String(of(i))));
// Rates climbs, FX falls, and Credit comes back from the middle of the year.
function made(i: number): number {
    if (i % 3 === 0) return i * 120 - 12_000;
    return i % 3 === 1 ? 26_000 - i * 130 : Math.abs(i - 180) * 200 - 15_000;
}
const trades: Snapshot = createSnapshot({
    columns: [
        { name: 'desk', kind: 'text', values: named(desks) },
        { name: 'trader', kind: 'text', values: named(traders) },
        { name: 'day', kind: 'date', values: numbers.map(i => ticksOf(2026, 1, 1) + BigInt(i) * ticksPerDay) },
        { name: 'pnl', kind: 'decimal', values: decimals(i => made(i) + i * 7_919 % 20_001 - 10_000) },
        { name: 'notional', kind: 'decimal', values: decimals(i => (1 + i * 31 % 9) * (100_000 + i % 3 * i * 500)) },
    ],
});
const months: readonly (readonly [string, readonly (number | null)[]])[] = [
    ['jan', [120, -80, 40, -60, 90]], ['feb', [150, -20, 60, -90, 70]], ['mar', [140, 30, null, -40, 20]],
    ['apr', [180, 60, -50, -30, -10]], ['may', [210, 90, 30, 20, -40]], ['jun', [260, 130, 80, 45, -75]],
];
const flows: Snapshot = createSnapshot({
    columns: [
        { name: 'client', kind: 'text', values: ['Alder', 'Birch', 'Cedar', 'Elm', 'Fir'] },
        ...months.map(([name, values]) => ({ name, kind: 'decimal' as const, values: values.map(flow => flow === null ? null : decimalFromText(String(flow * 1_000))) })),
    ],
});
const handles = new Map([['h-7d20', trades], ['h-7d21', flows]]);

/** What the tool answers the model: the Board said in words, each trend with what it is of and at how many places; or one sentence
 * naming the path and the reason. */
export function answer(call: string): BoardSpecAnswer {
    return answerBoardSpec(call, handle => handles.get(handle));
}
