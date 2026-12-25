import { answerBoardSpec, type BoardSpecAnswer } from '@ex-grid/board';
import { createSnapshot, decimalFromText, type Snapshot } from '@ex-grid/data';

/** A draw_board call whose grid says what stands out by value: looks where a condition holds, and paints of a column's numbers
 * against one another. */
export const highlightCall = `{"board": {"version": 1, "title": "Positions against their limits",
  "inputs": {"positions": {"columns": [
      {"name": "desk", "type": "text"}, {"name": "trader", "type": "text"}, {"name": "status", "type": "text"},
      {"name": "exposure", "type": "decimal"}, {"name": "limit", "type": "decimal"}, {"name": "pnl", "type": "decimal"}],
    "computed": [{"name": "headroom", "formula": "=[@limit]-[@exposure]"}]}},
  "views": [{"id": "positions", "title": "Positions", "grid": {"data": "positions",
    "columns": [{"column": "desk", "header": "Desk"}, {"column": "trader", "header": "Trader"}, {"column": "status", "header": "Status"},
      {"column": "exposure", "header": "Exposure", "format": "#,##0", "width": 150}, {"column": "limit", "header": "Limit", "format": "#,##0"},
      {"column": "pnl", "header": "P&L", "format": "#,##0", "width": 120}],
    "highlight": [
      {"when": {"headroom": {"to": 0}}, "columns": ["desk", "trader", "limit"], "look": "bad"},
      {"when": {"status": ["Unconfirmed"]}, "columns": ["status"], "look": "warning"},
      {"columns": ["exposure"], "paint": "bar"},
      {"columns": ["pnl"], "paint": "highGood"}]}}],
  "layout": [{"views": ["positions"], "height": 380}]},
 "data": {"positions": "h-51c7"}}`;

// The table behind the handle: twenty-four positions, each value worked out from the position's number.
const desks = ['Rates', 'FX', 'Credit'];
const traders = ['Ann', 'Bob', 'Cho', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal'];
const numbers = Array.from({ length: 24 }, (_, i) => i);
const named = (names: readonly string[]) => numbers.map(i => {
    const name = names[i % names.length];
    if (name === undefined) throw new RangeError(`There is no name ${String(i)}.`);
    return name;
});
const decimals = (of: (i: number) => number) => numbers.map(i => decimalFromText(String(of(i))));
const positions: Snapshot = createSnapshot({
    columns: [
        { name: 'desk', kind: 'text', values: named(desks) },
        { name: 'trader', kind: 'text', values: named(traders) },
        { name: 'status', kind: 'text', values: numbers.map(i => i % 7 === 2 ? 'Unconfirmed' : 'Confirmed') },
        { name: 'exposure', kind: 'decimal', values: decimals(i => (i * 37 % 24 + 1) * 40_000) },
        { name: 'limit', kind: 'decimal', values: decimals(i => 600_000 + i % 3 * 100_000) },
        { name: 'pnl', kind: 'decimal', values: decimals(i => i * 7_919 % 90_001 - 40_000) },
    ],
});

/** What the tool answers the model: the Board said in words, each look with how many rows it falls on; or one sentence naming the
 * path and the reason. */
export function answer(call: string): BoardSpecAnswer {
    return answerBoardSpec(call, handle => handle === 'h-51c7' ? positions : undefined);
}
