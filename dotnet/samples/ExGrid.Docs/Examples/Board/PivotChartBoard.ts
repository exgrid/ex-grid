import { answerBoardSpec, type BoardSpecAnswer } from '@ex-grid/board';
import { createSnapshot, decimalFromText, type Snapshot } from '@ex-grid/data';

/** A draw_board call whose chart names a pivot of the Board: the pivot's own figures, drawn, whatever the user makes of the
 * pivot. */
export const pivotChartCall = `{"board": {"version": 1, "title": "P&L by month and desk",
  "inputs": {"trades": {"columns": [
    {"name": "tradeId", "type": "text"}, {"name": "month", "type": "text"}, {"name": "desk", "type": "text"}, {"name": "trader", "type": "text"},
    {"name": "pnl", "type": "decimal"}]}},
  "views": [
    {"id": "byMonth", "title": "P&L by month and desk", "pivot": {"data": "trades", "layout": {"version": 1,
      "rows": [{"field": "month"}], "columns": [{"field": "desk"}],
      "values": [{"field": "pnl", "caption": "Sum of P&L", "aggregation": "sum", "numberFormat": "#,##0"}]}}},
    {"id": "chart", "title": "The same, drawn", "chart": {"pivot": "byMonth", "stack": true}},
    {"id": "byTrader", "title": "Traders", "grid": {"data": "trades",
      "columns": [{"column": "trader", "header": "Trader"}, {"column": "tradeId", "header": "Trades", "aggregation": "count"},
                  {"column": "pnl", "header": "P&L", "format": "#,##0", "aggregation": "sum"}],
      "groupBy": ["trader"]}}],
  "layout": [{"views": ["byMonth", "chart"], "widths": [6, 5], "height": 280}, {"views": ["byTrader"], "height": 240}],
  "links": [{"from": "byTrader", "to": ["byMonth"], "on": ["trader"]}]},
 "data": {"trades": "h-8d30"}}`;

// The table behind the handle: ninety trades of three desks over four months, each value worked out from the trade's number.
const months = ['2026-09', '2026-10', '2026-11', '2026-12'];
const desks = ['Rates', 'FX', 'Credit'];
const traders = ['Ann', 'Cho', 'Eve', 'Bob', 'Dan', 'Fay'];
const numbers = Array.from({ length: 90 }, (_, i) => i);
const named = (names: readonly string[], of: (i: number) => number) => numbers.map(i => {
    const name = names[of(i)];
    if (name === undefined) throw new RangeError(`There is no name ${String(of(i))}.`);
    return name;
});
const trades: Snapshot = createSnapshot({
    columns: [
        { name: 'tradeId', kind: 'text', values: numbers.map(i => `T-${String(1001 + i)}`) },
        { name: 'month', kind: 'text', values: named(months, i => i * 7 % 4) },
        { name: 'desk', kind: 'text', values: named(desks, i => i % 3) },
        { name: 'trader', kind: 'text', values: named(traders, i => i % 3 + i * 5 % 7 % 2 * 3) },
        { name: 'pnl', kind: 'decimal', values: numbers.map(i => decimalFromText(String(i * 7_919 % 90_001 - 30_000))) },
    ],
});

/** What the tool answers the model: the Board said in words, the pivot's figures and of which pivot the chart is; or one
 * sentence naming the path and the reason. */
export function answer(call: string): BoardSpecAnswer {
    return answerBoardSpec(call, handle => handle === 'h-8d30' ? trades : undefined);
}
