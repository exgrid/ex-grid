import type { CSSProperties, ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { boardInput, readBoard } from '@ex-grid/board';
import { ExBoard } from '@ex-grid/board-react';
import { DemoNav } from '../demo-nav';

// The Board of the Blazor hosts' /board-computed.
const board = readBoard(`{"version": 1, "title": "Third quarter against budget",
 "inputs": {"results": {
   "columns": [{"name": "desk", "type": "text"}, {"name": "month", "type": "date"}, {"name": "pnl", "type": "decimal"},
               {"name": "budget", "type": "decimal"}, {"name": "revenue", "type": "decimal"}],
   "computed": [{"name": "variance", "formula": "=[@pnl]-[@budget]"}, {"name": "margin", "formula": "=[@pnl]/[@revenue]"}]}},
 "views": [
   {"id": "total", "title": "Variance", "figure": {"data": "results", "column": "variance", "format": "#,##0.00", "tone": "sign",
     "trend": {"by": "month", "every": "month"}}},
   {"id": "best", "title": "Best margin of a month", "figure": {"data": "results", "column": "margin", "aggregation": "max", "format": "0.0%"}},
   {"id": "rows", "title": "By month and desk", "grid": {"data": "results", "columns": [
     {"column": "month", "header": "Month", "format": "mmm yyyy"}, {"column": "desk", "header": "Desk"},
     {"column": "pnl", "header": "P&L", "format": "#,##0.00"}, {"column": "budget", "header": "Budget", "format": "#,##0.00"},
     {"column": "variance", "header": "Variance", "format": "#,##0.00", "tone": "sign", "aggregation": "sum"},
     {"column": "margin", "header": "Margin", "format": "0.0%", "aggregation": "ratioOfSums"}]}},
   {"id": "byDesk", "title": "By desk", "pivot": {"data": "results", "layout": {"version": 1, "rows": [{"field": "desk"}],
     "values": [{"field": "variance", "caption": "Total variance", "aggregation": "sum", "numberFormat": "#,##0.00"},
                {"field": "margin", "caption": "Average margin", "aggregation": "average", "numberFormat": "0.0%"}]}}},
   {"id": "months", "title": "Variance and margin by month", "chart": {"version": 1, "axis": {"values": "dates"}, "series": [
     {"id": "variance", "name": "Variance", "kind": "observation", "data": "results", "x": "month", "y": "variance", "label": "desk", "panel": "Variance"},
     {"id": "margin", "name": "Margin", "kind": "observation", "data": "results", "x": "month", "y": "margin", "label": "desk", "panel": "Margin"}]}}],
 "layout": [{"views": ["total", "best"]}, {"views": ["rows"], "height": 315}, {"views": ["byDesk", "months"], "widths": [5, 6], "height": 320}],
 "links": [{"from": "byDesk", "to": ["total", "best", "rows", "months"], "on": ["desk"]}]}`);
const results = boardInput(board, 'results');
if (results === undefined) throw new Error('The Board declares no input \'results\'.');
// Credit agreed its budget in August, and FX booked no revenue then: a variance and a margin with no answer.
const data = Object.freeze({
    results: results.fromJson(`[
        {"desk": "Rates", "month": "2026-07-01", "pnl": "512340.25", "budget": 400000, "revenue": 1480000},
        {"desk": "FX", "month": "2026-07-01", "pnl": "-84120.50", "budget": 100000, "revenue": 620500},
        {"desk": "Credit", "month": "2026-07-01", "pnl": "121900.00", "budget": null, "revenue": 410000},
        {"desk": "Rates", "month": "2026-08-01", "pnl": "738000.75", "budget": 400000, "revenue": 1905000},
        {"desk": "FX", "month": "2026-08-01", "pnl": "-236000.00", "budget": 100000, "revenue": 0},
        {"desk": "Credit", "month": "2026-08-01", "pnl": "330450.10", "budget": 150000, "revenue": 760000},
        {"desk": "Rates", "month": "2026-09-01", "pnl": "295500.50", "budget": 400000, "revenue": 1120000},
        {"desk": "FX", "month": "2026-09-01", "pnl": "164250.00", "budget": 100000, "revenue": 540000},
        {"desk": "Credit", "month": "2026-09-01", "pnl": "88200.00", "budget": 150000, "revenue": 395000}]`),
});

// The tone colours are the page's: the Built-in Chrome sets none (ADR-0721).
const tones: CSSProperties & Record<'--ex-tone-positive-color' | '--ex-tone-negative-color', string> = {
    '--ex-tone-positive-color': 'light-dark(#1a7f37, #4ac26b)',
    '--ex-tone-negative-color': 'light-dark(#cf222e, #ff7b72)',
};

/** A Board whose input computes two columns from its own (ADR-0802): a grid, a pivot, a chart and two figures read them. */
export function BoardComputed(): ReactElement {
    return (
        <>
            <DemoNav route="board-computed" />
            <h1>Computed columns on a Board</h1>
            <div style={tones}>
                <ExBoard board={board} data={data} width={1100} locale="en-US" temporal={Temporal} />
            </div>
        </>
    );
}
