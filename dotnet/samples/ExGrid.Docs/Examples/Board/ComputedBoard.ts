import { answerBoardSpec, type BoardSpecAnswer } from '@ex-grid/board';
import { createSnapshot, decimalFromText, ticksFromText, type Snapshot } from '@ex-grid/data';

/** A draw_board call whose input computes two columns its table does not hold: a variance against budget, and a margin. */
export const computedCall = `{"board": {"version": 1, "title": "Third quarter against budget",
  "inputs": {"results": {
    "columns": [{"name": "desk", "type": "text"}, {"name": "month", "type": "date"}, {"name": "pnl", "type": "decimal"},
                {"name": "budget", "type": "decimal"}, {"name": "revenue", "type": "decimal"}],
    "computed": [{"name": "variance", "formula": "=[@pnl]-[@budget]"},
                 {"name": "margin", "formula": "=[@pnl]/[@revenue]"}]}},
  "views": [
    {"id": "total", "title": "Against budget", "figure": {"data": "results", "column": "variance", "format": "#,##0", "tone": "sign",
      "trend": {"by": "month", "every": "month"}}},
    {"id": "margin", "title": "Margin", "figure": {"data": "results", "column": "pnl", "per": {"column": "revenue"}, "format": "0.0%",
      "compare": {"label": "Best month", "column": "margin", "aggregation": "max"}}},
    {"id": "rows", "title": "By desk and month", "grid": {"data": "results", "groupBy": ["desk"], "openLevels": 1, "columns": [
      {"column": "desk", "header": "Desk"}, {"column": "month", "header": "Month", "format": "mmm yyyy"},
      {"column": "pnl", "header": "P&L", "format": "#,##0", "aggregation": "sum"},
      {"column": "revenue", "header": "Revenue", "format": "#,##0", "aggregation": "sum"},
      {"column": "variance", "header": "Variance", "format": "#,##0", "tone": "sign", "aggregation": "sum"},
      {"column": "margin", "header": "Margin", "format": "0.0%", "aggregation": "ratioOfSums"}]}},
    {"id": "byDesk", "title": "By desk", "pivot": {"data": "results", "layout": {"version": 1, "rows": [{"field": "desk"}],
      "values": [{"field": "variance", "caption": "Total variance", "aggregation": "sum", "numberFormat": "#,##0"},
                 {"field": "margin", "caption": "Best margin", "aggregation": "max", "numberFormat": "0.0%"}]}}},
    {"id": "months", "title": "Variance by month", "chart": {"version": 1, "axis": {"values": "dates"},
      "series": [{"id": "variance", "name": "Variance", "kind": "observation", "data": "results", "x": "month", "y": "variance", "label": "desk"}]}}],
  "layout": [{"views": ["total", "margin"]}, {"views": ["rows"], "height": 420}, {"views": ["byDesk", "months"], "height": 280}],
  "links": [{"from": "byDesk", "to": ["total", "margin", "rows", "months"], "on": ["desk"]}]},
 "data": {"results": "h-2b70"}}`;

// The table behind the handle: a quarter of three desks by month. Credit agreed its budget in August, and FX booked no
// revenue then, so one row has no variance and one no margin.
const rows = [
    { desk: 'Rates', month: '2026-07-01', pnl: '512340.25', budget: '400000', revenue: '1480000' },
    { desk: 'FX', month: '2026-07-01', pnl: '-84120.50', budget: '100000', revenue: '620500' },
    { desk: 'Credit', month: '2026-07-01', pnl: '121900.00', budget: null, revenue: '410000' },
    { desk: 'Rates', month: '2026-08-01', pnl: '738000.75', budget: '400000', revenue: '1905000' },
    { desk: 'FX', month: '2026-08-01', pnl: '-236000.00', budget: '100000', revenue: '0' },
    { desk: 'Credit', month: '2026-08-01', pnl: '330450.10', budget: '150000', revenue: '760000' },
    { desk: 'Rates', month: '2026-09-01', pnl: '295500.50', budget: '400000', revenue: '1120000' },
    { desk: 'FX', month: '2026-09-01', pnl: '164250.00', budget: '100000', revenue: '540000' },
    { desk: 'Credit', month: '2026-09-01', pnl: '88200.00', budget: '150000', revenue: '395000' },
];
const results: Snapshot = createSnapshot({
    columns: [
        { name: 'desk', kind: 'text', values: rows.map(row => row.desk) },
        { name: 'month', kind: 'date', values: rows.map(row => ticksFromText(row.month)) },
        { name: 'pnl', kind: 'decimal', values: rows.map(row => decimalFromText(row.pnl)) },
        { name: 'budget', kind: 'decimal', values: rows.map(row => row.budget === null ? null : decimalFromText(row.budget)) },
        { name: 'revenue', kind: 'decimal', values: rows.map(row => decimalFromText(row.revenue)) },
    ],
});

/** What the tool answers the model: the Board said in words, with what it computes and the rows with no answer, then its key
 * figures; or one sentence naming the path and the reason. */
export function answer(call: string): BoardSpecAnswer {
    return answerBoardSpec(call, handle => handle === 'h-2b70' ? results : undefined);
}
