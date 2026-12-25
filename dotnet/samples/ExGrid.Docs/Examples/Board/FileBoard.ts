import { answerBoardSpec, type BoardSpecAnswer, type BoundBoard } from '@ex-grid/board';
import { createSnapshot, decimalFromText, ticksOf, type Snapshot } from '@ex-grid/data';
import { saveXlsxWorkbook } from '@ex-grid/sheet-xlsx';

/** A draw_board call whose sheet is written as an Excel file and drawn nowhere: what an endpoint, a scheduled job or a chat that
 * takes files does with it. */
export const fileCall = `{"board": {"version": 1, "title": "Next year by desk",
  "inputs": {"results": {"columns": [
    {"name": "desk", "type": "text"}, {"name": "day", "type": "date"}, {"name": "pnl", "type": "decimal"}]}},
  "views": [{"id": "plan", "title": "Next year", "sheet": {"data": ["results"], "sheets": [{"name": "Plan",
    "cells": {
      "A1": [["Desk", "P&L this year", "Growth", "Next year"], ["Rates"], ["FX"], ["Credit"], ["Total"]],
      "B2:B4": "=SUMIFS(results[pnl],results[desk],A2)", "C2:C4": 0.05, "D2:D4": "=B2*(1+C2)",
      "B5": "=SUM(B2:B4)", "D5": "=SUM(D2:D4)", "A7": "Made on", "B7": "=TODAY()"},
    "formats": [
      {"range": "A1:D1", "bold": true, "borders": {"bottom": "thin"}}, {"range": "B1:D1", "align": "right"},
      {"range": "B2:B5", "number": "#,##0"}, {"range": "D2:D5", "number": "#,##0"},
      {"range": "C2:C4", "number": "0.0%", "fill": "#FFF3C4"}, {"range": "A5:D5", "bold": true},
      {"range": "B7", "number": "yyyy-mm-dd"}]}]}}],
  "layout": [{"views": ["plan"]}]},
 "data": {"results": "h-12c4"}}`;

// The table behind the handle: sixty days of three desks.
const desks = ['Rates', 'FX', 'Credit'];
const numbers = Array.from({ length: 180 }, (_, i) => i);
const day = 864_000_000_000n;
const results: Snapshot = createSnapshot({
    columns: [
        { name: 'desk', kind: 'text', values: numbers.map(i => {
            const desk = desks[i % 3];
            if (desk === undefined) throw new RangeError(`There is no desk ${String(i % 3)}.`);
            return desk;
        }) },
        { name: 'day', kind: 'date', values: numbers.map(i => ticksOf(2026, 10, 1) + BigInt(Math.floor(i / 3)) * day) },
        { name: 'pnl', kind: 'decimal', values: numbers.map(i => decimalFromText(String(i * 7_919 % 90_001 - 30_000 + 0.25))) },
    ],
});

/** What the tool answers the model: the key figures of the sheet it wrote, or one sentence naming the path and the reason. */
export function answer(call: string): BoardSpecAnswer {
    return answerBoardSpec(call, handle => handle === 'h-12c4' ? results : undefined);
}

/** The first sheet of the Board as an Excel file. No component and no browser is needed: it runs in Node as it does here. It throws
 * an XlsxSaveError where the file cannot hold something, naming the cell. */
export async function write(bound: BoundBoard, now: Date): Promise<Blob> {
    const sheet = bound.views.find(view => view.kind === 'sheet');
    if (sheet === undefined) throw new RangeError('The Board has no sheet.');
    const workbook = sheet.toWorkbook({
        year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate(),
        hour: now.getHours(), minute: now.getMinutes(), second: now.getSeconds(), millisecond: now.getMilliseconds(),
    });
    // The rows a sheet reads hold a date as a number: this writes it as a date.
    return saveXlsxWorkbook(workbook, { linkedTableFormat: sheet.linkedTableFormat });
}
