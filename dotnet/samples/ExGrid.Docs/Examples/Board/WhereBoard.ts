import { answerBoardSpec, type BoardSpecAnswer } from '@ex-grid/board';
import { createSnapshot, decimalFromText, ticksOf, type Snapshot } from '@ex-grid/data';

/** A draw_board call whose grid opens on the rows its `where` keeps, written as the figure above it writes the same. */
export const whereCall = `{"board": {"version": 1, "title": "December, Rates and FX",
  "inputs": {"trades": {"columns": [
    {"name": "tradeId", "type": "text"}, {"name": "day", "type": "date"}, {"name": "desk", "type": "text"}, {"name": "pnl", "type": "decimal"}]}},
  "views": [
    {"id": "pnl", "title": "P&L of December", "figure": {"data": "trades", "column": "pnl", "format": "#,##0.00", "tone": "sign",
      "where": {"day": {"from": "2026-12-01", "to": "2026-12-31"}, "desk": ["Rates", "FX"]}}},
    {"id": "blotter", "title": "Its trades", "grid": {"data": "trades",
      "columns": [{"column": "tradeId", "header": "Trade"}, {"column": "day", "header": "Day"}, {"column": "desk", "header": "Desk"},
                  {"column": "pnl", "header": "P&L", "format": "#,##0.00", "tone": "sign"}],
      "where": {"day": {"from": "2026-12-01", "to": "2026-12-31"}, "desk": ["Rates", "FX"]},
      "sorts": [{"column": "day", "direction": "Ascending"}]}}],
  "layout": [{"views": ["pnl"], "height": 110}, {"views": ["blotter"], "height": 300}]},
 "data": {"trades": "h-12c4"}}`;

// The table behind the handle: sixty trades of three desks, one every second day from 1 October.
const desks = ['Rates', 'FX', 'Credit'];
const numbers = Array.from({ length: 60 }, (_, i) => i);
const day = 864_000_000_000n;
const trades: Snapshot = createSnapshot({
    columns: [
        { name: 'tradeId', kind: 'text', values: numbers.map(i => `T-${String(2001 + i)}`) },
        { name: 'day', kind: 'date', values: numbers.map(i => ticksOf(2026, 10, 1) + BigInt(i * 2) * day) },
        { name: 'desk', kind: 'text', values: numbers.map(i => {
            const desk = desks[i % 3];
            if (desk === undefined) throw new RangeError(`There is no desk ${String(i % 3)}.`);
            return desk;
        }) },
        { name: 'pnl', kind: 'decimal', values: numbers.map(i => decimalFromText(String(i * 7_919 % 90_001 - 42_000 + 0.25))) },
    ],
});

/** What the tool answers the model: the Board said in words, what the grid opens filtered on among them, then its key figures;
 * or one sentence naming the path and the reason. */
export function answer(call: string): BoardSpecAnswer {
    return answerBoardSpec(call, handle => handle === 'h-12c4' ? trades : undefined);
}
