import { answerBoardSpec, type BoardSpecAnswer } from '@ex-grid/board';
import { createSnapshot, decimalFromText, type Snapshot } from '@ex-grid/data';

/** A draw_board call that leaves a sheet's columns too narrow and its last rows under the edge, and a chart no room for its names. */
export const sightCall = `{"board": {"version": 1, "title": "Next year by desk",
  "inputs": {"results": {"columns": [{"name": "desk", "type": "text"}, {"name": "pnl", "type": "decimal"}]}},
  "views": [
    {"id": "plan", "title": "Next year", "sheet": {"data": ["results"], "sheets": [{"name": "Plan",
      "widths": {"A": 9, "B:C": 6},
      "cells": {
        "A1": [["Desk", "This year", "Next year"]], "A2": "=results[desk]",
        "B2:B13": "=SUMIFS(results[pnl],results[desk],A2)", "C2:C13": "=B2*1.05",
        "A14": "Total", "B14": "=SUM(B2:B13)", "C14": "=SUM(C2:C13)"},
      "formats": [{"range": "B2:C14", "number": "#,##0"}, {"range": "A14:C14", "bold": true}]}]}},
    {"id": "chart", "title": "This year", "chart": {"version": 1, "axis": {"values": "labels"},
      "series": [{"id": "pnl", "name": "P&L", "kind": "level", "data": "results", "x": "desk", "y": "pnl"}]}}],
  "layout": [{"views": ["plan", "chart"], "height": 300}]},
 "data": {"results": "h-12c4"}}`;

// The table behind the handle: this year's result of twelve desks.
const desks = ['Rates', 'FX', 'Credit', 'Equities', 'Commodities', 'Money market', 'Emerging markets', 'Structured', 'Repo', 'Options', 'Treasury', 'Arbitrage'];
const results: Snapshot = createSnapshot({
    columns: [
        { name: 'desk', kind: 'text', values: desks },
        { name: 'pnl', kind: 'decimal', values: desks.map((_, i) => decimalFromText(String(i * 791_903 % 2_000_003 + 40_000.25))) },
    ],
});

/** The width the page draws the Board at, in pixels, told to the answer too. */
export const boardWidth = 840;

/** What the tool answers the model: the Board said in words, what of it is cut or out of sight at that width, then its key figures; or
 * one sentence naming the path and the reason. */
export function answer(call: string): BoardSpecAnswer {
    return answerBoardSpec(call, handle => handle === 'h-12c4' ? results : undefined, { width: boardWidth });
}
