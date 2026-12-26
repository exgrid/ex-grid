import { answerBoardSpec, answerReadSheet, bindBoard, type BoardDiff, type BoardReading, type BoardSpecAnswer } from '@ex-grid/board';
import { createSnapshot, decimalFromText, type Snapshot } from '@ex-grid/data';

/** A draw_board call whose Board holds a sheet: this year read from the data by Excel's formulas, and next year from
 * growth rates the user types over. */
export const sheetCall = `{"board": {"version": 1, "title": "Next year's plan",
  "inputs": {"results": {"columns": [
    {"name": "desk", "type": "text"}, {"name": "quarter", "type": "text"}, {"name": "pnl", "type": "decimal"}, {"name": "cost", "type": "decimal"}]}},
  "views": [
    {"id": "byDesk", "title": "This year", "pivot": {"data": "results", "layout": {"version": 1, "rows": [{"field": "desk"}, {"field": "quarter"}],
      "values": [{"field": "pnl", "caption": "P&L", "aggregation": "sum", "numberFormat": "#,##0"}]}}},
    {"id": "plan", "title": "Next year, by desk", "sheet": {"data": ["results"], "sheets": [{"name": "Plan",
      "cells": {
        "A1": [["Desk", "P&L", "Cost", "Growth", "Next year"], ["Rates", null, null, 0.05], ["FX", null, null, 0.12], ["Credit", null, null, -0.03], ["Total"]],
        "B2:B4": "=SUMIFS(results[pnl],results[desk],$A2)",
        "C2:C4": "=SUMIFS(results[cost],results[desk],$A2)",
        "E2:E4": "=B2*(1+D2)-C2",
        "B5:C5": "=SUM(B2:B4)",
        "D5": "=(E5+C5)/B5-1",
        "E5": "=SUM(E2:E4)"},
      "formats": [
        {"range": "A1:E1", "bold": true, "borders": {"bottom": "thin"}}, {"range": "B1:E1", "align": "right"},
        {"range": "B2:E5", "number": "#,##0;[Red]-#,##0"}, {"range": "D2:D5", "number": "0.0%"}, {"range": "D2:D4", "fill": "#FFF3C4", "colour": "#1F2937"},
        {"range": "A5:E5", "bold": true, "borders": {"top": "thin"}}],
      "frozen": {"rows": 1}}]}}],
  "layout": [{"views": ["byDesk", "plan"], "widths": [4, 9], "height": 300}],
  "links": [{"from": "byDesk", "to": ["plan"], "on": ["quarter"]}]},
 "data": {"results": "h-2b90"}}`;

// The table behind the handle: a year of three desks by quarter, in thousands here and in whole units in the table.
const desks = [
    { desk: 'Rates', pnl: [985, 1085, 1245, 855], cost: 640 },
    { desk: 'FX', pnl: [445, 395, 475, 145], cost: 300 },
    { desk: 'Credit', pnl: [255, 285, 170, 455], cost: 190 },
];
const rows = desks.flatMap(({ desk, pnl, cost }) => pnl.map((earned, q) => ({ desk, quarter: `Q${q + 1}`, pnl: earned, cost })));
const units = (thousands: number) => decimalFromText(String(thousands * 1_000));
const results: Snapshot = createSnapshot({
    columns: [
        { name: 'desk', kind: 'text', values: rows.map(row => row.desk) },
        { name: 'quarter', kind: 'text', values: rows.map(row => row.quarter) },
        { name: 'pnl', kind: 'decimal', values: rows.map(row => units(row.pnl)) },
        { name: 'cost', kind: 'decimal', values: rows.map(row => units(row.cost)) },
    ],
});

/** What the tool answers the model: the Board said in words, then its key figures, a sheet's formulas each with what it
 * comes to; or one sentence naming the path and the reason. `changed` is what the user has changed on the Board drawn. */
export function answer(call: string, changed?: { readonly diff: BoardDiff; readonly drawn: BoardReading }): BoardSpecAnswer {
    return answerBoardSpec(call, handle => handle === 'h-2b90' ? results : undefined, changed);
}

/** What the read_sheet tool answers the model about `cells`, such as `plan!E3`, on the Board drawn as the user has it. */
export function readCells(cells: string, drawn: BoardReading, diff: BoardDiff): string {
    return answerReadSheet(JSON.stringify({ cells }), bindBoard(drawn, { results }, { diff })).text;
}
