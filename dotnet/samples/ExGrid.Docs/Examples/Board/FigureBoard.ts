import { answerBoardSpec, type BoardSpecAnswer } from '@ex-grid/board';
import { createSnapshot, decimalFromText, ticksFromText, type Snapshot } from '@ex-grid/data';

/** A draw_board call whose Board answers with figures: a total beside its budget and the quarter before, a margin, and a
 * cost, whose rise is a loss. */
export const figureCall = `{"board": {"version": 1, "title": "Fourth quarter",
  "inputs": {"results": {"columns": [
    {"name": "desk", "type": "text"}, {"name": "month", "type": "date"}, {"name": "pnl", "type": "decimal"},
    {"name": "budget", "type": "decimal"}, {"name": "revenue", "type": "decimal"}, {"name": "cost", "type": "decimal"}]}},
  "views": [
    {"id": "pnl", "title": "P&L", "figure": {"data": "results", "column": "pnl", "format": "#,##0", "tone": "sign",
      "where": {"month": {"from": "2026-10-01", "to": "2026-12-31"}},
      "compare": [{"label": "Budget", "column": "budget", "tone": "sign"},
                  {"label": "Q3", "where": {"month": {"from": "2026-07-01", "to": "2026-09-30"}}, "tone": "sign"}],
      "trend": {"by": "month", "every": "month", "where": {"month": null}}}},
    {"id": "margin", "title": "Margin", "figure": {"data": "results", "column": "pnl", "per": {"column": "revenue"}, "format": "0.0%",
      "where": {"month": {"from": "2026-10-01", "to": "2026-12-31"}},
      "compare": {"label": "Q3", "where": {"month": {"from": "2026-07-01", "to": "2026-09-30"}}, "tone": "sign"},
      "trend": {"by": "month", "every": "month", "where": {"month": null}}}},
    {"id": "cost", "title": "Cost", "figure": {"data": "results", "column": "cost", "format": "#,##0",
      "where": {"month": {"from": "2026-10-01", "to": "2026-12-31"}},
      "compare": {"label": "Q3", "where": {"month": {"from": "2026-07-01", "to": "2026-09-30"}}, "tone": "reversed"}}},
    {"id": "byDesk", "title": "The year by desk", "pivot": {"data": "results", "layout": {"version": 1, "rows": [{"field": "desk"}],
      "values": [{"field": "pnl", "caption": "P&L", "aggregation": "sum", "numberFormat": "#,##0"},
                 {"field": "budget", "caption": "Budgeted", "aggregation": "sum", "numberFormat": "#,##0"},
                 {"field": "cost", "caption": "Costs", "aggregation": "sum", "numberFormat": "#,##0"}]}}}],
  "layout": [{"views": ["pnl", "margin", "cost"]}, {"views": ["byDesk"], "height": 200}],
  "links": [{"from": "byDesk", "to": ["pnl", "margin", "cost"], "on": ["desk"]}]},
 "data": {"results": "h-5c21"}}`;

// The table behind the handle: a year of three desks by month, in thousands here and in whole units in the table.
const desks = [
    { desk: 'Rates', pnl: [310, 280, 395, 420, 365, 300, 410, 455, 380, 240, 325, 290], budget: 360, cost: 210 },
    { desk: 'FX', pnl: [150, 175, 120, 90, 140, 165, 185, 130, 160, 95, -60, 110], budget: 140, cost: 95 },
    { desk: 'Credit', pnl: [90, 60, 105, 130, 85, 70, -45, 95, 120, 140, 155, 160], budget: 90, cost: 60 },
];
const rows = desks.flatMap(({ desk, pnl, budget, cost }) => pnl.map((earned, m) => {
    // Costs creep up a little each month.
    const spent = cost + m * 3;
    return { desk, month: `2026-${String(m + 1).padStart(2, '0')}-01`, pnl: earned, budget, revenue: earned + spent, cost: spent };
}));
const units = (thousands: number) => decimalFromText(String(thousands * 1_000));
const results: Snapshot = createSnapshot({
    columns: [
        { name: 'desk', kind: 'text', values: rows.map(row => row.desk) },
        { name: 'month', kind: 'date', values: rows.map(row => ticksFromText(row.month)) },
        { name: 'pnl', kind: 'decimal', values: rows.map(row => units(row.pnl)) },
        { name: 'budget', kind: 'decimal', values: rows.map(row => units(row.budget)) },
        { name: 'revenue', kind: 'decimal', values: rows.map(row => units(row.revenue)) },
        { name: 'cost', kind: 'decimal', values: rows.map(row => units(row.cost)) },
    ],
});

/** What the tool answers the model: the Board said in words, then its key figures as the views show them; or one sentence
 * naming the path and the reason. */
export function answer(call: string): BoardSpecAnswer {
    return answerBoardSpec(call, handle => handle === 'h-5c21' ? results : undefined);
}
