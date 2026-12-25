import { answerBoardSpec, type BoardSpecAnswer } from '@ex-grid/board';
import { createSnapshot, decimalFromText, type Snapshot } from '@ex-grid/data';

/** A draw_board call whose grid gathers its trades by desk and trader, each group and the grand total with its figures; a
 * selected group narrows a pivot, and the selected trades are handed on. */
export const groupCall = `{"board": {"version": 1, "title": "Trades of the week",
  "inputs": {"trades": {"columns": [
    {"name": "tradeId", "type": "text"}, {"name": "desk", "type": "text"}, {"name": "trader", "type": "text"}, {"name": "product", "type": "text"},
    {"name": "pnl", "type": "decimal"}, {"name": "days", "type": "integer"}]}},
  "views": [
    {"id": "byDesk", "title": "Trades by desk and trader", "grid": {"data": "trades",
      "columns": [{"column": "desk", "header": "Desk"}, {"column": "trader", "header": "Trader"},
                  {"column": "tradeId", "header": "Trades", "aggregation": "count"},
                  {"column": "pnl", "header": "P&L", "format": "#,##0.00", "tone": "sign", "aggregation": "sum"},
                  {"column": "days", "header": "Days", "format": "0.0", "aggregation": "average"}],
      "groupBy": ["desk", "trader"], "openLevels": 1,
      "sorts": [{"column": "pnl", "direction": "Descending"}]}},
    {"id": "byProduct", "title": "P&L by product, of the rows selected", "pivot": {"data": "trades", "layout": {"version": 1,
      "rows": [{"field": "product"}], "values": [{"field": "pnl", "caption": "Sum of P&L", "aggregation": "sum", "numberFormat": "#,##0.00"}]}}}],
  "layout": [{"views": ["byDesk"], "height": 300}, {"views": ["byProduct"], "height": 180}],
  "links": [{"from": "byDesk", "to": ["byProduct"], "on": ["desk", "trader"]}],
  "outputs": {"review": {"from": "byDesk", "on": ["tradeId"], "confirm": "Send to review"}}},
 "data": {"trades": "h-8d30"}}`;

// The table behind the handle: forty-eight trades of three desks, each value worked out from the trade's number.
const desks = ['Rates', 'FX', 'Credit'];
const traders = ['Ann', 'Cho', 'Eve', 'Bob', 'Dan', 'Fay'];
const products = ['Swap', 'Bond', 'Future', 'Option'];
const numbers = Array.from({ length: 48 }, (_, i) => i);
const named = (names: readonly string[], of: (i: number) => number) => numbers.map(i => {
    const name = names[of(i)];
    if (name === undefined) throw new RangeError(`There is no name ${String(of(i))}.`);
    return name;
});
const trades: Snapshot = createSnapshot({
    columns: [
        { name: 'tradeId', kind: 'text', values: numbers.map(i => `T-${String(1001 + i)}`) },
        { name: 'desk', kind: 'text', values: named(desks, i => i % 3) },
        { name: 'trader', kind: 'text', values: named(traders, i => i % 3 + i * 5 % 7 % 2 * 3) },
        { name: 'product', kind: 'text', values: named(products, i => i * 11 % 13 % 4) },
        { name: 'pnl', kind: 'decimal', values: numbers.map(i => decimalFromText(String(i * 7_919 % 90_001 - 42_000 + 0.25))) },
        { name: 'days', kind: 'integer', values: numbers.map(i => 1 + i * 7 % 30) },
    ],
});

/** What the tool answers the model: the Board said in words, then its key figures, those of the desks and of the total among
 * them; or one sentence naming the path and the reason. */
export function answer(call: string): BoardSpecAnswer {
    return answerBoardSpec(call, handle => handle === 'h-8d30' ? trades : undefined);
}
